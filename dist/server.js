// The server check: one `POST /v1/validate` per address, with your secret key, for `deliverableEmail()` and
// `emailResult()`. Never retried; a check that cannot be made lets the address pass unless `failOpen` is false.
// One warning line for such a check, with our error code and request id, never the address or the key.
import { EmailCheckMemo } from './memo.js';
import { addressOf, allowedOrigin, checkedOutcome, checkLogger, checkMessages, checkStopStatuses, checkTimeouts, DEFAULT_STOP_STATUSES, EU_BASE_URL, errorDetails, exchange, failureOf, isMissing, isResult, keyFree, memoKey, notChecked, OUR_SIDE_REASONS, own, pauseMs, retryAfterSeconds, typeError, US_BASE_URL, warn, } from './shared.js';
import { VERSION } from './version.js';
export const USER_AGENT = `email-validation-zod/${VERSION}`;
/**
 * The options checked and filled in once, when the rule is made (module load, usually). A mistake throws a TypeError
 * then, instead of letting addresses through unchecked. The messages name the option, never its value.
 */
export function configureServer(o, where) {
    if (own(o, 'apiKey') && typeof o.apiKey !== 'string' && typeof o.apiKey !== 'function') {
        typeError(where, 'apiKey must be a string or a function that returns one');
    }
    if (own(o, 'baseUrl') && allowedOrigin(o.baseUrl) === null) {
        typeError(where, `baseUrl must be ${US_BASE_URL} or ${EU_BASE_URL} (plain http only to localhost, 127.0.0.1 or [::1])`);
    }
    const stop = own(o, 'stopStatuses') ? checkStopStatuses(o.stopStatuses, where) : DEFAULT_STOP_STATUSES;
    if (own(o, 'failOpen') && typeof o.failOpen !== 'boolean')
        typeError(where, 'failOpen must be true or false');
    // a few seconds above the API's timeout, so a slow check comes back `unknown` (free) instead of failing open
    const { timeout, clientTimeoutMs } = checkTimeouts(o, where, (t) => Math.max(8, t + 3));
    const messages = checkMessages(o.messages, where);
    if (own(o, 'memo') && !(o.memo instanceof EmailCheckMemo))
        typeError(where, 'memo must come from createMemo()');
    const logger = checkLogger(o, where, console);
    if (own(o, 'fetch') && typeof o.fetch !== 'function')
        typeError(where, 'fetch must be a function');
    return Object.freeze({
        apiKey: own(o, 'apiKey') ? o.apiKey : undefined,
        baseUrl: own(o, 'baseUrl') ? (allowedOrigin(o.baseUrl) ?? undefined) : undefined,
        stop,
        failOpen: own(o, 'failOpen') ? o.failOpen : true,
        timeout,
        clientTimeoutMs,
        messages,
        memo: own(o, 'memo') ? o.memo : new EmailCheckMemo(),
        logger,
        fetch: own(o, 'fetch') ? o.fetch : undefined,
    });
}
/** A setting from the environment (`EV_API_KEY`, `EV_BASE_URL`), where the runtime has `process.env`. */
function env(name) {
    const p = globalThis.process;
    const value = p?.env?.[name];
    return typeof value === 'string' ? value : undefined;
}
/** The check, with its own pause after a 429 or 503: one per rule, shared by every parse of the schema. */
export class ServerChecker {
    config;
    #pausedUntil = 0;
    constructor(config) {
        this.config = config;
    }
    /**
     * Checks a value: one that is not shaped like an address is `not_an_address` (nothing sent); an address already
     * held in the memo is not sent again. Never rejects.
     */
    async outcome(value) {
        if (isMissing(value))
            return notChecked('missing', {}, false);
        const email = addressOf(value);
        if (email === null)
            return notChecked('not_an_address', {}, true);
        let sent;
        try {
            sent = await this.config.memo.run(memoKey(email), () => this.#send(email), keepSent, this.config.clientTimeoutMs + 1000);
        }
        catch {
            // Nothing in #send throws on purpose; if something does, the parse is not held up by it.
            sent = this.#unfinished('internal_error', {});
        }
        if ('result' in sent)
            return checkedOutcome(sent.result, this.config.stop);
        return notChecked(sent.why, sent.details, !this.config.failOpen);
    }
    /** One `POST /v1/validate`, never retried. */
    async #send(email) {
        const cfg = this.config;
        let given;
        try {
            given = typeof cfg.apiKey === 'function' ? cfg.apiKey() : (cfg.apiKey ?? env('EV_API_KEY'));
        }
        catch {
            given = undefined;
        }
        const apiKey = typeof given === 'string' ? given.trim() : '';
        // printable ASCII without spaces, as the Authorization header needs
        if (!/^[\x21-\x7e]+$/.test(apiKey))
            return this.#unfinished('no_api_key', {});
        const envBase = env('EV_BASE_URL');
        // a present but empty or blank EV_BASE_URL is a mistake, never the US default: nothing is sent
        if (cfg.baseUrl === undefined && envBase !== undefined && envBase.trim() === '')
            return this.#unfinished('base_url_empty', {});
        // the key goes to our two API origins only (plain http only to this machine)
        const origin = cfg.baseUrl ?? (envBase === undefined ? US_BASE_URL : allowedOrigin(envBase));
        if (origin === null)
            return this.#unfinished('base_url_not_allowed', {});
        if (Date.now() < this.#pausedUntil)
            return this.#unfinished('paused', {}, true);
        let answer;
        try {
            answer = await exchange(cfg.fetch ?? globalThis.fetch, `${origin}/v1/validate`, {
                method: 'POST',
                headers: {
                    Authorization: `Bearer ${apiKey}`,
                    'Content-Type': 'application/json',
                    Accept: 'application/json',
                    'User-Agent': USER_AGENT,
                },
                body: JSON.stringify({ email, timeout: cfg.timeout }),
            }, cfg.clientTimeoutMs);
        }
        catch (err) {
            // Never retried: the check may have run and been charged, and the person is waiting.
            return this.#unfinished(failureOf(err), {});
        }
        if (answer.status === 200 && isResult(answer.body))
            return { result: keyFree(answer.body, apiKey) };
        const details = errorDetails(answer, apiKey);
        const status = answer.status;
        if ((status === 429 || status === 503) && details.code !== 'key_daily_cap') {
            const after = retryAfterSeconds(answer.headers.get('retry-after'));
            this.#pausedUntil = Date.now() + pauseMs(after);
            return this.#unfinished('rate_limited', { ...details, retryAfterSeconds: after });
        }
        // a 2xx that is not a result, a redirect (a 3xx, or status 0 for one a runtime hides), anything else is an error
        const unexpected = status === 0 || (status >= 200 && status < 400);
        return this.#unfinished(unexpected ? 'unexpected_response' : 'api_error', details);
    }
    /** A check that could not be made: one warning line (not for `paused`). */
    #unfinished(why, details, quiet = false) {
        if (!quiet) {
            const parts = [
                `code=${details.code ?? 'none'}`,
                `http=${details.httpStatus ?? 'none'}`,
                `request_id=${details.requestId ?? 'none'}`,
            ];
            warn(this.config.logger, `email-validation: the address was not checked (${why}); the rule ${this.config.failOpen ? 'passed (fail open)' : 'refused it (fail closed)'} [${parts.join(' ')}]`);
        }
        return { why, details };
    }
}
/**
 * What the memo keeps: results, but not an `unknown` our side could not finish (it may finish next time), and not a
 * check that could not be made (the next parse tries again).
 */
function keepSent(sent) {
    return 'result' in sent && !(sent.result.status === 'unknown' && OUR_SIDE_REASONS.includes(sent.result.reason));
}
