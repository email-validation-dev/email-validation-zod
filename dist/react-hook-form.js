// email-validation.org for React Hook Form: the same "can receive mail" rule in the browser, checked when the
// person leaves the email field or submits the form, never on a keystroke, once per distinct address (again only after
// no clear result, or a day later), and never with your secret key.
//
//   const emailCheck = createEmailCheck({ endpoint: '/api/check-email' });   // or { browserKey }
//   const schema = z.object({ email: z.email().check(emailCheck.check) });   // with zodResolver(schema)
//   <input type="email" {...emailCheck.register(register('email'))} />
//
// Two ways to reach our API:
// - `endpoint`: your own server route, made with `emailCheckHandler()` from `@email-validation/zod` around the same
//   server rule (`deliverableEmail()`): the key stays on the server, and the server decides as it will on submit.
// - `browserKey`: a browser key straight from the page (a key made for a public web page: Validate addresses only,
//   allowed origins, a daily credit cap), with the request our form guard sends. Any other key sends nothing.
//
// Why the gate: React Hook Form validates on every keystroke in `onChange` and `all` modes, and in every mode after
// the first submit (`reValidateMode: 'onChange'`), and a resolver parses the whole form each time. A check per
// keystroke would pay for every half-typed address. So the rule asks our API only for the value the field held when
// it was left (blur) or when its form was submitted; while the person types, it answers with what it already knows
// for that value, or lets it pass for now. Nothing here imports React or React Hook Form.
import { addressOf, allowedOrigin, checkedOutcome, checkMessages, checkStopStatuses, checkTimeouts, DEFAULT_STOP_STATUSES, EU_BASE_URL, errorDetails, exchange, failureOf, isMissing, isResult, issueFor, keyFree, MESSAGES, memoKey, optionsObject, own, paramsFor, pauseMs, payloadOf, retryAfterSeconds, STATUSES, typeError, US_BASE_URL, warn, } from './shared.js';
export { DEFAULT_STOP_STATUSES, EU_BASE_URL, isEmailIssue, MESSAGES, STATUSES, US_BASE_URL, } from './shared.js';
/** Said once when `browserKey` is not a browser key (as the form guard writes one). */
export const NOT_BROWSER_KEY_WARNING = 'email-validation: Not a browser key; nothing is checked in the browser. If it is another key of yours, everyone can read it here: take it out, then revoke it or roll it with “Stop the old key now”.';
/** Said once by a rule, when our API refuses the key. */
const KEY_REFUSED_WARNING = 'email-validation.org: addresses are not checked on this page: our API refused the browser key, or no credits are left. See your dashboard.';
// A browser key carries the word `browser` right after `ev_live_` and the 22-character account part; only our server
// mints one, and only for a key limited to Validate, allowed origins and a daily credit cap (the form guard's rule).
const BROWSER_KEY = /^ev_live_[0-9A-Za-z]{22}browser[0-9A-Za-z]{50}$/;
// addresses remembered per page, the oldest out first
const MAX_REMEMBERED = 200;
// how long an answer counts at most, as our API counts a full mailbox and a catch-all
const KEEP_MS = 24 * 60 * 60 * 1000;
function configure(o, where) {
    const hasEndpoint = own(o, 'endpoint');
    // `browserKey: undefined` (a build without its public variable) is a key mode with no key: nothing is checked,
    // as the form guard does without one, instead of a TypeError that would break the page
    const hasKey = Object.hasOwn(o, 'browserKey') && !(hasEndpoint && o.browserKey === undefined);
    if (hasEndpoint === hasKey)
        typeError(where, 'give endpoint (your own route) or browserKey, one of the two');
    let mode;
    if (hasEndpoint) {
        if (typeof o.endpoint !== 'string' || o.endpoint.trim() === '')
            typeError(where, 'endpoint must be a URL string');
        for (const name of ['region', 'baseUrl', 'stopStatuses', 'timeout']) {
            if (own(o, name))
                typeError(where, `${name} is for browserKey; with endpoint your server's rule decides`);
        }
        mode = { kind: 'endpoint', url: o.endpoint.trim() };
    }
    else {
        if (o.browserKey !== undefined && typeof o.browserKey !== 'string')
            typeError(where, 'browserKey must be a string');
        if (own(o, 'region') && o.region !== 'us' && o.region !== 'eu')
            typeError(where, "region must be 'us' or 'eu'");
        if (own(o, 'region') && own(o, 'baseUrl'))
            typeError(where, 'give region or baseUrl, not both');
        if (own(o, 'baseUrl') && allowedOrigin(o.baseUrl) === null) {
            typeError(where, `baseUrl must be ${US_BASE_URL} or ${EU_BASE_URL} (plain http only to localhost, 127.0.0.1 or [::1])`);
        }
        const key = typeof o.browserKey === 'string' ? o.browserKey.trim() : '';
        const origin = own(o, 'baseUrl')
            ? allowedOrigin(o.baseUrl)
            : o.region === 'eu'
                ? EU_BASE_URL
                : US_BASE_URL;
        mode = { kind: 'key', key, origin, browserKey: BROWSER_KEY.test(key) };
    }
    const stop = own(o, 'stopStatuses') ? checkStopStatuses(o.stopStatuses, where) : DEFAULT_STOP_STATUSES;
    const { timeout, clientTimeoutMs } = checkTimeouts(o, where, (t) => (hasEndpoint ? 10 : Math.max(8, t + 3)));
    const messages = checkMessages(o.messages, where);
    let logger = null;
    if (own(o, 'logger')) {
        const given = o.logger;
        if (given !== false) {
            if (given === null || typeof given !== 'object' || typeof given.warn !== 'function') {
                typeError(where, 'logger must be false or an object with a warn(message) method');
            }
            logger = given;
        }
    }
    if (own(o, 'fetch') && typeof o.fetch !== 'function')
        typeError(where, 'fetch must be a function');
    return Object.freeze({
        mode,
        stop,
        messages,
        timeout,
        clientTimeoutMs,
        logger,
        fetch: own(o, 'fetch') ? o.fetch : undefined,
    });
}
/** The only two lines this helper writes to the console unasked. */
function sayInConsole(line) {
    try {
        console.warn(line);
    }
    catch {
        // no console
    }
}
const passing = (why) => Object.freeze({ stop: false, message: null, params: null, checked: false, notChecked: why });
/**
 * The browser rule for one email field. Make it once, beside your schema (module scope is fine: nothing runs until
 * the field is left or the form submitted); one per field.
 */
export function createEmailCheck(options) {
    const where = 'createEmailCheck';
    const cfg = configure(optionsObject(options ?? null, where), where);
    const remembered = new Map();
    // the value the gate is open for: set by leaving the field or submitting its form, closed by the next change
    let gate = null;
    // set after a refused key or no credits (browser key): nothing more is sent from this page
    let off = null;
    let said = false;
    let pausedUntil = 0;
    if (cfg.mode.kind === 'key' && cfg.mode.key === '') {
        off = 'no_api_key';
    }
    else if (cfg.mode.kind === 'key' && !cfg.mode.browserKey) {
        off = 'not_a_browser_key';
        sayInConsole(NOT_BROWSER_KEY_WARNING);
    }
    async function ask(email) {
        try {
            return cfg.mode.kind === 'endpoint' ? await askEndpoint(cfg, cfg.mode.url, email) : await askApi(email);
        }
        catch {
            return passing('internal_error');
        }
    }
    async function askApi(email) {
        const mode = cfg.mode;
        if (off)
            return passing(off === 'not_a_browser_key' || off === 'no_api_key' ? off : 'stopped_on_page');
        if (Date.now() < pausedUntil)
            return passing('paused');
        let answer;
        try {
            answer = await exchange(cfg.fetch ?? ((url, init) => globalThis.fetch(url, init)), `${mode.origin}/v1/validate`, {
                method: 'POST',
                headers: { Authorization: `Bearer ${mode.key}`, 'Content-Type': 'application/json' },
                body: JSON.stringify({ email, timeout: cfg.timeout }),
                // no cookies; the page's origin at most, never its URL (which could hold an address in its query)
                credentials: 'omit',
                referrerPolicy: 'strict-origin',
            }, cfg.clientTimeoutMs);
        }
        catch (err) {
            return unfinished(failureOf(err), {});
        }
        if (answer.status === 200 && isResult(answer.body)) {
            return verdictOf(checkedOutcome(keyFree(answer.body, mode.key), cfg.stop));
        }
        const details = errorDetails(answer, mode.key);
        const status = answer.status;
        // a refused key, no credits, a forbidden origin: the page stops checking (the form guard does the same)
        const refused = status === 401 || status === 402 || status === 403;
        if (refused)
            off = 'api_error';
        // the key's daily cap is said too, but the page goes on asking
        if ((refused || details.code === 'key_daily_cap') && !said) {
            said = true;
            sayInConsole(KEY_REFUSED_WARNING);
        }
        if ((status === 429 || status === 503) && details.code !== 'key_daily_cap') {
            const after = retryAfterSeconds(answer.headers.get('retry-after'));
            pausedUntil = Date.now() + pauseMs(after);
            return unfinished('rate_limited', { ...details, retryAfterSeconds: after });
        }
        const unexpected = status === 0 || (status >= 200 && status < 400);
        return unfinished(unexpected ? 'unexpected_response' : 'api_error', details);
    }
    function unfinished(why, details) {
        warn(cfg.logger, `email-validation: the address was not checked (${why}); the rule passed [code=${details.code ?? 'none'} http=${details.httpStatus ?? 'none'} request_id=${details.requestId ?? 'none'}]`);
        return passing(why);
    }
    function verdictOf(outcome) {
        const params = paramsFor(outcome);
        if (!outcome.stopped)
            return Object.freeze({ stop: false, message: null, params, checked: true, notChecked: null });
        return Object.freeze({
            stop: true,
            message: issueFor(cfg.messages, params).message,
            params,
            checked: true,
            notChecked: null,
        });
    }
    /** The entry for an address: a check that runs, or an answer less than a day old. Every other answer goes. */
    function held(email) {
        const now = Date.now();
        for (const [key, { verdict, at }] of remembered) {
            if (verdict && !(now >= at && now - at < KEEP_MS))
                remembered.delete(key);
        }
        return remembered.get(memoKey(email));
    }
    /** The verdict for an address: the one remembered, a check if the gate is open for it, else a pass for now. */
    function verdictFor(value) {
        const email = addressOf(value);
        if (email === null)
            return passing('not_an_address');
        const key = memoKey(email);
        const left = gate === email.toLowerCase();
        // each blur or submit is for one look: a later parse of the form (a letter in another field) asks nothing
        if (left)
            gate = null;
        const known = held(email);
        if (known)
            return known.verdict ?? known.promise;
        // typing: no check for a half-typed address; the blur or the submit checks it. Compared without case, so a
        // schema that lowercases the address before the rule still matches the field's value.
        if (!left)
            return passing('waiting');
        const entry = { verdict: null, at: 0, promise: ask(email) };
        while (remembered.size >= MAX_REMEMBERED)
            remembered.delete(remembered.keys().next().value);
        remembered.set(key, entry);
        entry.promise.then((v) => {
            entry.verdict = v;
            entry.at = Date.now();
            // an answer stays for a day at most; no answer is forgotten, and the gate closes, so only the next blur or submit
            // tries again (never each later parse of the form)
            // `email_unavailable` is your server failing closed during an outage: not an answer about the address either
            if (!v.checked || v.params?.code === 'email_unavailable') {
                if (remembered.get(key) === entry)
                    remembered.delete(key);
                if (gate === email.toLowerCase())
                    gate = null;
            }
        });
        return entry.promise;
    }
    function open(value) {
        const email = addressOf(value);
        gate = email === null ? null : email.toLowerCase();
    }
    const check = function emailCheck(payload) {
        const p = payloadOf(payload, where, 'z.email().check(emailCheck.check)');
        // an earlier check of this value failed (the format check), or no value: nothing to ask, and a plain return
        if (p.issues.length > 0 || isMissing(p.value))
            return undefined;
        return Promise.resolve(verdictFor(p.value)).then((v) => {
            if (v.stop && v.params && v.message) {
                p.issues.push({ code: 'custom', message: v.message, path: [], params: v.params, continue: true });
            }
        });
    };
    const validate = async function emailValidate(value) {
        const v = await verdictFor(value);
        return v.stop && v.message ? v.message : true;
    };
    function register(registered) {
        if (registered === null || typeof registered !== 'object' || typeof registered.onBlur !== 'function') {
            typeError(where, "register() takes what React Hook Form's register('email') returns");
        }
        let element = null;
        let form = null;
        // capture phase on the form: runs before React's own submit handler (and so before handleSubmit validates)
        const onSubmit = () => open(element?.value);
        const wrapped = {
            ...registered,
            onChange: (...args) => {
                gate = null;
                return registered.onChange(...args);
            },
            onBlur: (...args) => {
                const event = args[0];
                open(event?.target && 'value' in event.target ? event.target.value : element?.value);
                return registered.onBlur(...args);
            },
            ref: (instance) => {
                const el = instance;
                if (form)
                    form.removeEventListener('submit', onSubmit, true);
                element = el && typeof el === 'object' ? el : null;
                form = element?.form && typeof element.form.addEventListener === 'function' ? element.form : null;
                if (form)
                    form.addEventListener('submit', onSubmit, true);
                return registered.ref(instance);
            },
        };
        return wrapped;
    }
    function peek(value) {
        const email = addressOf(value);
        return email === null ? null : (held(email)?.verdict ?? null);
    }
    return Object.freeze({ check, validate, register, peek });
}
/** One POST to your endpoint: `{ ok: true }` (`checked: false` beside it), or `{ ok: false, code, message, … }`. */
async function askEndpoint(cfg, url, email) {
    let answer;
    try {
        answer = await exchange(cfg.fetch ?? ((u, init) => globalThis.fetch(u, init)), url, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
            body: JSON.stringify({ email }),
            credentials: 'same-origin',
        }, cfg.clientTimeoutMs);
    }
    catch (err) {
        return logPass(cfg, failureOf(err), null);
    }
    const b = answer.body;
    if (answer.status !== 200 || b === null || typeof b !== 'object' || typeof b.ok !== 'boolean') {
        return logPass(cfg, answer.status === 0 || answer.status < 400 ? 'unexpected_response' : 'api_error', answer.status);
    }
    if (b.ok && b.checked === false)
        return logPass(cfg, 'not_checked_on_server', 200);
    if (b.ok)
        return Object.freeze({ stop: false, message: null, params: null, checked: true, notChecked: null });
    const code = typeof b.code === 'string' && /^[a-z_]{1,64}$/.test(b.code) ? b.code : null;
    if (code === null)
        return logPass(cfg, 'unexpected_response', 200);
    const status = STATUSES.includes(b.status) ? b.status : null;
    const kind = code.startsWith('email_') ? code.slice('email_'.length) : '';
    const fallback = Object.hasOwn(cfg.messages, kind) ? cfg.messages[kind] : MESSAGES.not_an_address;
    const message = typeof b.message === 'string' && b.message.trim() !== '' && b.message.length <= 500 ? b.message : fallback;
    return Object.freeze({
        stop: true,
        message,
        params: Object.freeze({
            code,
            status,
            reason: typeof b.reason === 'string' ? b.reason : null,
            didYouMean: typeof b.did_you_mean === 'string' ? b.did_you_mean : null,
            requestId: null,
        }),
        checked: true,
        notChecked: null,
    });
}
function logPass(cfg, why, httpStatus) {
    warn(cfg.logger, `email-validation: the address was not checked (${why}); the rule passed [http=${httpStatus ?? 'none'}]`);
    return passing(why);
}
