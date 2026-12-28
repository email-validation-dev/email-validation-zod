// What the server check (index.ts) and the browser check (react-hook-form.ts) share: the statuses, the sentences, the
// address shape, the issue a refusal adds to a Zod parse, and one HTTP exchange bounded by a hard deadline.
//
// No Zod, no React and no Node.js module: web standards only (fetch, URL, Headers, AbortController), so the same
// code runs on Node.js, Cloudflare Workers, Deno, Bun and in browsers. The Zod parts are typed structurally (a check
// is a function of Zod's parse payload, `{ value, issues }`), so no Zod version's types are baked into this package.
export const US_BASE_URL = 'https://api.email-validation.org';
export const EU_BASE_URL = 'https://api-eu.email-validation.org';
export const STATUSES = Object.freeze(['valid', 'invalid', 'catch_all', 'unknown', 'disposable']);
/** The statuses that refuse unless `stopStatuses` says otherwise (the same default as our framework packages). */
export const DEFAULT_STOP_STATUSES = Object.freeze(['invalid', 'disposable']);
// `unknown` results that mean our side could not finish the check, not something about the address: they never
// refuse, even when `unknown` is in `stopStatuses`.
export const OUR_SIDE_REASONS = Object.freeze(['timeout', 'internal_error']);
// Plain http only to this machine (a local stand-in of our API for tests).
const LOOPBACK_ORIGIN = /^http:\/\/(?:localhost|127\.0\.0\.1|\[::1\])(?::\d{1,5})?$/;
// Clearly not an address: nothing is sent (the Express, Fastify and Hono packages use the same shape and length).
const ADDRESS_SHAPE = /^[^@\s]+@[^@\s]+$/;
export const MAX_ADDRESS_LENGTH = 254;
/** The API's own time budget for one check, in seconds (`timeout` in the request body). */
export const API_TIMEOUT = Object.freeze({ min: 5, max: 15, default: 5 });
/** The most a check may wait for our answer, in seconds (also keeps every timer far below setTimeout's limit). */
export const MAX_CLIENT_TIMEOUT_S = 60;
// After a 429 or 503 (not `key_daily_cap`) without Retry-After no check is sent for this long; a longer Retry-After
// is cut to MAX_PAUSE_S.
export const DEFAULT_PAUSE_S = 30;
export const MAX_PAUSE_S = 300;
export const MESSAGES = Object.freeze({
    invalid: 'This address cannot receive email. Please check it for typos.',
    disposable: 'Please use a permanent email address, not a disposable one.',
    catch_all: 'We could not confirm that this address can receive email. Please use another address.',
    unknown: 'We could not confirm that this address can receive email. Please try again or use another address.',
    valid: 'Please use a different email address.',
    unavailable: 'We could not check this address right now. Please try again in a moment.',
    not_an_address: 'Please enter a valid email address.',
});
export function typeError(where, what) {
    throw new TypeError(`${where}: ${what}`);
}
/** An own property that is set: an inherited value is never used (never an unchecked `fetch` with the key). */
export function own(o, key) {
    return Object.hasOwn(o, key) && o[key] !== undefined;
}
/** The options object, checked: a plain object (or nothing). */
export function optionsObject(value, where) {
    if (value === undefined)
        return {};
    if (value === null || typeof value !== 'object' || Array.isArray(value))
        typeError(where, 'options must be an object');
    return value;
}
/** Our US or EU origin, or a loopback http origin; null for anything else. */
export function allowedOrigin(value) {
    if (typeof value !== 'string')
        return null;
    const origin = value.trim().replace(/\/+$/, '');
    if (origin === US_BASE_URL || origin === EU_BASE_URL || LOOPBACK_ORIGIN.test(origin))
        return origin;
    return null;
}
/** The address trimmed when it is shaped like one (`x@y`, at most 254 characters), else null. */
export function addressOf(value) {
    if (typeof value !== 'string')
        return null;
    const email = value.trim();
    return email.length <= MAX_ADDRESS_LENGTH && ADDRESS_SHAPE.test(email) ? email : null;
}
/** No value to check: null, undefined or a blank string (an optional field left empty). */
export function isMissing(value) {
    return value === undefined || value === null || (typeof value === 'string' && value.trim() === '');
}
/**
 * The key of an answer: the address with its domain in lower case (the local part's case may name another mailbox, so it
 * stays as it is). A domain that then holds a final sigma or is not in NFC keeps a key of its own: as typed, with a space.
 */
export function memoKey(email) {
    const at = email.lastIndexOf('@') + 1;
    const domain = email.slice(at).toLowerCase();
    const own = domain.includes('\u03c2') || domain !== domain.normalize('NFC');
    return email.slice(0, at) + (own ? `${email.slice(at)} ` : domain);
}
export function checkStopStatuses(value, where) {
    if (!Array.isArray(value))
        typeError(where, `stopStatuses must be an array of statuses: ${STATUSES.join(', ')}`);
    const wrong = value.filter((s) => !STATUSES.includes(s));
    if (wrong.length > 0) {
        typeError(where, `stopStatuses: ${wrong.map((s) => JSON.stringify(s)).join(', ')} is not a status (${STATUSES.join(', ')})`);
    }
    return Object.freeze([...new Set(value)]);
}
export function checkMessages(value, where) {
    const messages = { ...MESSAGES };
    if (value === undefined)
        return Object.freeze(messages);
    if (value === null || typeof value !== 'object')
        typeError(where, 'messages must be an object');
    for (const [kind, text] of Object.entries(value)) {
        if (!Object.hasOwn(MESSAGES, kind)) {
            typeError(where, `messages: ${JSON.stringify(kind)} is not one of ${Object.keys(MESSAGES).join(', ')}`);
        }
        if (typeof text !== 'string' || text.trim() === '')
            typeError(where, `messages.${kind} must be a non-empty string`);
        messages[kind] = text;
    }
    return Object.freeze(messages);
}
/** `timeout` (the API's budget, whole seconds 5 to 15) and `clientTimeout` (seconds above 0, at most 60), checked. */
export function checkTimeouts(o, where, defaultClient) {
    const timeout = own(o, 'timeout') ? o.timeout : API_TIMEOUT.default;
    if (typeof timeout !== 'number' ||
        !Number.isInteger(timeout) ||
        timeout < API_TIMEOUT.min ||
        timeout > API_TIMEOUT.max) {
        typeError(where, `timeout must be a whole number of seconds, ${API_TIMEOUT.min} to ${API_TIMEOUT.max}`);
    }
    const clientTimeout = own(o, 'clientTimeout') ? o.clientTimeout : defaultClient(timeout);
    // the upper bound also keeps the timer far below setTimeout's 2^31 - 1 ms (a larger delay fires at once)
    if (typeof clientTimeout !== 'number' || !(clientTimeout > 0) || clientTimeout > MAX_CLIENT_TIMEOUT_S) {
        typeError(where, `clientTimeout must be a number of seconds above 0, at most ${MAX_CLIENT_TIMEOUT_S}`);
    }
    return { timeout, clientTimeoutMs: Math.round(clientTimeout * 1000) };
}
export function checkLogger(o, where, fallback) {
    if (!own(o, 'logger'))
        return fallback;
    const given = o.logger;
    if (given === false)
        return null;
    if (given === null || typeof given !== 'object' || typeof given.warn !== 'function') {
        typeError(where, 'logger must be false or an object with a warn(message) method');
    }
    return given;
}
/** One line to the logger; a logger that throws or rejects never breaks a parse. */
export function warn(logger, line) {
    if (!logger)
        return;
    try {
        const returned = logger.warn(line);
        // an async logger's rejection is handled too, never left unhandled
        if (returned && typeof returned.then === 'function')
            returned.then(undefined, () => undefined);
    }
    catch {
        // a broken logger never breaks the parse
    }
}
/** A 200 that is really a result: an object with one of the five public statuses. */
export function isResult(value) {
    return (value !== null &&
        typeof value === 'object' &&
        !Array.isArray(value) &&
        STATUSES.includes(value.status));
}
/** Whether a result refuses: its status is listed, and it is not an `unknown` our side could not finish. */
export function stops(result, stop) {
    return stop.includes(result.status) && !(result.status === 'unknown' && OUR_SIDE_REASONS.includes(result.reason));
}
export function notChecked(why, details, stopped) {
    return Object.freeze({
        checked: false,
        stopped,
        result: null,
        notChecked: Object.freeze({
            why,
            code: details.code ?? null,
            httpStatus: details.httpStatus ?? null,
            requestId: details.requestId ?? null,
            retryAfterSeconds: details.retryAfterSeconds ?? null,
        }),
    });
}
export function checkedOutcome(result, stop) {
    return Object.freeze({ checked: true, stopped: stops(result, stop), result, notChecked: null });
}
/** The params of the issue for an outcome: our codes and result fields, not the address (`didYouMean` is a suggested one). */
export function paramsFor(outcome) {
    const r = outcome.result;
    const why = outcome.notChecked?.why;
    const kind = r ? r.status : why === 'not_an_address' ? 'not_an_address' : 'unavailable';
    return Object.freeze({
        code: `email_${kind}`,
        status: r ? r.status : null,
        reason: r && typeof r.reason === 'string' ? r.reason : null,
        didYouMean: r && typeof r.did_you_mean === 'string' ? r.did_you_mean : null,
        requestId: r ? (typeof r.request_id === 'string' ? r.request_id : null) : (outcome.notChecked?.requestId ?? null),
    });
}
/** The issue a refused outcome adds: one of `messages` (never the address, the key or our API's own error text). */
export function issueFor(messages, params) {
    const kind = params.code.slice('email_'.length);
    const message = (Object.hasOwn(messages, kind) ? messages[kind] : undefined) ?? MESSAGES.valid;
    // No `input`: Zod copies a check's `input` into the issue when a parse asks for `reportInput`, and the address must
    // never be in an issue this package raises. `continue: true`, as for a refinement: Zod 4 starts a value's later
    // checks without waiting for an async one, so a refusal could not stop them anyway (no `abort` option here).
    return { code: 'custom', message, path: [], params, continue: true };
}
/** True for an issue this package raised (in a ZodError's `issues`, or a Standard Schema result's). */
export function isEmailIssue(issue) {
    if (issue === null || typeof issue !== 'object')
        return false;
    const i = issue;
    return (i.code === 'custom' &&
        i.params !== null &&
        typeof i.params === 'object' &&
        typeof i.params.code === 'string' &&
        /^email_[a-z_]+$/.test(i.params.code) &&
        Object.hasOwn(i.params, 'didYouMean'));
}
/** A check function's payload, or a TypeError that says how the function is meant to be used. */
export function payloadOf(payload, where, usage) {
    if (payload === null ||
        typeof payload !== 'object' ||
        !('value' in payload) ||
        !Array.isArray(payload.issues)) {
        typeError(where, `pass it to a Zod 4 schema's .check(): ${usage}`);
    }
    return payload;
}
// Retry-After as an HTTP date: IMF-fixdate, RFC 850 or asctime.
const HTTP_DATES = [
    /^(Mon|Tue|Wed|Thu|Fri|Sat|Sun), \d{2} (Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec) \d{4} \d{2}:\d{2}:\d{2} GMT$/,
    /^(Monday|Tuesday|Wednesday|Thursday|Friday|Saturday|Sunday), \d{2}-(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)-\d{2} \d{2}:\d{2}:\d{2} GMT$/,
    /^(Mon|Tue|Wed|Thu|Fri|Sat|Sun) (Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec) [ \d]\d \d{2}:\d{2}:\d{2} \d{4}$/,
];
/** Retry-After in seconds: delay-seconds, or an HTTP date; anything else is null. */
export function retryAfterSeconds(value) {
    if (typeof value !== 'string')
        return null;
    const text = value.trim();
    if (/^\d+$/.test(text))
        return Number(text);
    if (!HTTP_DATES.some((form) => form.test(text)))
        return null;
    // asctime has no zone: it is GMT
    const at = Date.parse(/GMT$/.test(text) ? text : `${text} GMT`);
    return Number.isNaN(at) ? null : Math.max(0, Math.ceil((at - Date.now()) / 1000));
}
/** The pause a 429 or 503 answer asks for, in milliseconds. */
export function pauseMs(retryAfter) {
    return Math.min(retryAfter === null ? DEFAULT_PAUSE_S : retryAfter, MAX_PAUSE_S) * 1000;
}
/**
 * One POST, never retried, never following a redirect, bounded as a whole by `deadlineMs`: the signal covers a fetch
 * that honours it, a timer covers one that does not (a custom fetch), body included. Rejects with a `TimeoutError`
 * past the deadline, or with whatever the fetch rejected with.
 */
export async function exchange(send, url, init, deadlineMs) {
    const controller = new AbortController();
    let timer;
    const deadline = new Promise((_resolve, reject) => {
        timer = setTimeout(() => {
            const err = new Error('the deadline passed');
            err.name = 'TimeoutError';
            controller.abort(err);
            reject(err);
        }, deadlineMs);
    });
    try {
        const run = (async () => {
            // called on its own, as the developer passed it, never as a method of anything of ours
            const response = await send(url, { ...init, redirect: 'manual', signal: controller.signal });
            const text = await response.text();
            let body = null;
            try {
                body = JSON.parse(text);
            }
            catch {
                // not JSON (e.g. an error page in front of the API)
            }
            return { status: response.status, headers: response.headers, body };
        })();
        // the losing side's rejection is handled, never left unhandled
        run.catch(() => undefined);
        return await Promise.race([run, deadline]);
    }
    finally {
        clearTimeout(timer);
    }
}
/** True when `text` holds 12 or more characters of the key in a row: such a value is never kept. */
function sharesKey(text, key) {
    const run = 12;
    if (key.length < run)
        return key !== '' && text.includes(key);
    for (let i = 0; i + run <= key.length; i++)
        if (text.includes(key.slice(i, i + run)))
            return true;
    return false;
}
/** Our error code as sent (lowercase, digits, `_`), never cleaned into shape: anything else is no code. */
function codeOf(value, key) {
    return typeof value === 'string' && /^[a-z][a-z0-9_]{0,63}$/.test(value) && !sharesKey(value, key) ? value : '';
}
/** A request id of our shape (`req_` and letters or digits), else null. */
function requestIdOf(value, key) {
    return typeof value === 'string' && /^req_[A-Za-z0-9]{1,60}$/.test(value) && !sharesKey(value, key) ? value : null;
}
/** A copy of a value without any string or name that holds a run of the key (dropped from objects and arrays). */
function withoutKey(value, key) {
    if (typeof value === 'string')
        return sharesKey(value, key) ? undefined : value;
    if (Array.isArray(value))
        return value.map((v) => withoutKey(v, key)).filter((v) => v !== undefined);
    if (value === null || typeof value !== 'object')
        return value;
    const copy = {};
    for (const [name, v] of Object.entries(value)) {
        if (sharesKey(name, key))
            continue; // a name can quote the key too
        const kept = withoutKey(v, key);
        if (kept !== undefined)
            copy[name] = kept;
    }
    return copy;
}
/**
 * The API's result without anything that quotes the key (a broken or hostile proxy in front of our API): such a
 * field is dropped, the reason kept only in our shape and the request id only as ours.
 */
export function keyFree(result, key) {
    const copy = withoutKey(result, key);
    copy.reason = typeof copy.reason === 'string' && /^[a-z_]{1,64}$/.test(copy.reason) ? copy.reason : '';
    if (copy.request_id !== undefined) {
        const id = requestIdOf(copy.request_id, key);
        if (id === null)
            delete copy.request_id;
        else
            copy.request_id = id;
    }
    if (copy.did_you_mean === undefined && result.did_you_mean !== undefined)
        copy.did_you_mean = null;
    return copy;
}
/** Our API's error code and request id from an error answer (never a value that quotes the key). */
export function errorDetails(answer, key) {
    const b = answer.body;
    const error = b !== null && typeof b === 'object' && b.error && typeof b.error === 'object' ? b.error : {};
    return {
        code: codeOf(error.code, key) || null,
        httpStatus: answer.status,
        requestId: requestIdOf(error.request_id, key) ?? requestIdOf(answer.headers.get('x-request-id'), key),
    };
}
/** A thrown fetch error as a reason: our deadline or an abort is `timeout`, anything else no connection. */
export function failureOf(err) {
    return err instanceof Error && (err.name === 'TimeoutError' || err.name === 'AbortError')
        ? 'timeout'
        : 'network_error';
}
