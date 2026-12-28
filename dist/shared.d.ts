export declare const US_BASE_URL = "https://api.email-validation.org";
export declare const EU_BASE_URL = "https://api-eu.email-validation.org";
/** Our five public statuses. */
export type Status = 'valid' | 'invalid' | 'catch_all' | 'unknown' | 'disposable';
export declare const STATUSES: readonly Status[];
/** The statuses that refuse unless `stopStatuses` says otherwise (the same default as our framework packages). */
export declare const DEFAULT_STOP_STATUSES: readonly Status[];
export declare const OUR_SIDE_REASONS: readonly string[];
export declare const MAX_ADDRESS_LENGTH = 254;
/** The API's own time budget for one check, in seconds (`timeout` in the request body). */
export declare const API_TIMEOUT: Readonly<{
    min: 5;
    max: 15;
    default: 5;
}>;
/** The most a check may wait for our answer, in seconds (also keeps every timer far below setTimeout's limit). */
export declare const MAX_CLIENT_TIMEOUT_S = 60;
export declare const DEFAULT_PAUSE_S = 30;
export declare const MAX_PAUSE_S = 300;
/** The refusals whose sentence `messages` can replace. */
export type MessageKind = Status | 'unavailable' | 'not_an_address';
export declare const MESSAGES: Readonly<Record<MessageKind, string>>;
/** The API's result as it sent it (the fields this package reads; every other field is kept as it came). */
export interface ValidationResult {
    readonly email: string;
    readonly status: Status;
    readonly reason: string;
    readonly did_you_mean?: string | null;
    readonly request_id?: string;
    readonly [field: string]: unknown;
}
/**
 * Why there is no result:
 * - `not_an_address`: the value is not shaped like an address (nothing sent);
 * - `missing`: no value (null, undefined, blank): nothing sent, the rule passes;
 * - `waiting` (browser): the field is being typed in; the address is checked when the field is left or the form sent;
 * - `no_api_key`, `base_url_not_allowed`, `base_url_empty`, `not_a_browser_key`: the settings;
 * - `timeout`, `network_error`: no answer in time, or no connection;
 * - `rate_limited`: a 429 or 503 answer (checks pause until its Retry-After); `paused`: a check during that pause;
 * - `api_error`: any other error answer (`code` holds ours, e.g. `insufficient_credits`, `unauthorized`,
 *   `forbidden`, `key_daily_cap`, `internal_error`); `stopped_on_page`: the browser key was refused earlier on this page;
 * - `unexpected_response`: a redirect, or a 2xx answer that is not a result;
 * - `not_checked_on_server` (browser, `endpoint`): your server let the address pass with no clear result;
 * - `internal_error`: an unexpected error inside the check.
 */
export type NotCheckedReason = 'not_an_address' | 'missing' | 'waiting' | 'no_api_key' | 'base_url_not_allowed' | 'base_url_empty' | 'not_a_browser_key' | 'timeout' | 'network_error' | 'rate_limited' | 'paused' | 'api_error' | 'stopped_on_page' | 'unexpected_response' | 'not_checked_on_server' | 'internal_error';
export interface NotChecked {
    readonly why: NotCheckedReason;
    /** Our API's error code, when it answered with one. */
    readonly code: string | null;
    /** The HTTP status of the answer, when there was one. */
    readonly httpStatus: number | null;
    /** Our API's request id, when there was one. */
    readonly requestId: string | null;
    /** The Retry-After of a 429 or 503 answer, in seconds. */
    readonly retryAfterSeconds: number | null;
}
/** What one check gives back. */
export interface EmailValidationOutcome {
    /** True when our API answered with a result. */
    readonly checked: boolean;
    /** True when the rule refuses the address. */
    readonly stopped: boolean;
    /** The API's result (the address included), or null when there is none. */
    readonly result: ValidationResult | null;
    /** Why there is no result, or null when there is one. */
    readonly notChecked: NotChecked | null;
}
export interface Details {
    code?: string | null;
    httpStatus?: number | null;
    requestId?: string | null;
    retryAfterSeconds?: number | null;
}
/** The params of the issue a refusal adds (`issue.params`): codes and our result's fields, not the address. */
export interface EmailIssueParams {
    /** `email_<status>`, `email_unavailable` or `email_not_an_address`. */
    readonly code: string;
    /** Our result's status, or null when there is no result. */
    readonly status: Status | null;
    /** Our result's reason (e.g. `no_mailbox`), or null. */
    readonly reason: string | null;
    /** The API's suggested correction of a likely typo, or null. */
    readonly didYouMean: string | null;
    /** Our API's request id, or null. */
    readonly requestId: string | null;
}
/** The issue a refusal adds to the parse: Zod's `custom` code, our sentence, our codes in `params`. */
export interface EmailIssue {
    readonly code: 'custom';
    readonly message: string;
    readonly path: PropertyKey[];
    readonly params: EmailIssueParams;
    readonly continue: boolean;
}
/**
 * Zod 4's parse payload as a check sees it (`.check(fn)`), structurally: the value at this point of the schema and
 * the issues already raised for it. Typed this way so no Zod version's own types are part of this package.
 */
export interface CheckPayload {
    value: unknown;
    issues: unknown[];
}
/** Where warning lines go: anything with `warn(message)`. */
export interface WarnLogger {
    warn(message: string): unknown;
}
export declare function typeError(where: string, what: string): never;
/** An own property that is set: an inherited value is never used (never an unchecked `fetch` with the key). */
export declare function own(o: object, key: string): boolean;
/** The options object, checked: a plain object (or nothing). */
export declare function optionsObject(value: unknown, where: string): Record<string, unknown>;
/** Our US or EU origin, or a loopback http origin; null for anything else. */
export declare function allowedOrigin(value: unknown): string | null;
/** The address trimmed when it is shaped like one (`x@y`, at most 254 characters), else null. */
export declare function addressOf(value: unknown): string | null;
/** No value to check: null, undefined or a blank string (an optional field left empty). */
export declare function isMissing(value: unknown): boolean;
/**
 * The key of an answer: the address with its domain in lower case (the local part's case may name another mailbox, so it
 * stays as it is). A domain that then holds a final sigma or is not in NFC keeps a key of its own: as typed, with a space.
 */
export declare function memoKey(email: string): string;
export declare function checkStopStatuses(value: unknown, where: string): readonly Status[];
export declare function checkMessages(value: unknown, where: string): Readonly<Record<MessageKind, string>>;
/** `timeout` (the API's budget, whole seconds 5 to 15) and `clientTimeout` (seconds above 0, at most 60), checked. */
export declare function checkTimeouts(o: Record<string, unknown>, where: string, defaultClient: (timeout: number) => number): {
    timeout: number;
    clientTimeoutMs: number;
};
export declare function checkLogger(o: Record<string, unknown>, where: string, fallback: WarnLogger | null): WarnLogger | null;
/** One line to the logger; a logger that throws or rejects never breaks a parse. */
export declare function warn(logger: WarnLogger | null, line: string): void;
/** A 200 that is really a result: an object with one of the five public statuses. */
export declare function isResult(value: unknown): value is ValidationResult;
/** Whether a result refuses: its status is listed, and it is not an `unknown` our side could not finish. */
export declare function stops(result: ValidationResult, stop: readonly Status[]): boolean;
export declare function notChecked(why: NotCheckedReason, details: Details, stopped: boolean): EmailValidationOutcome;
export declare function checkedOutcome(result: ValidationResult, stop: readonly Status[]): EmailValidationOutcome;
/** The params of the issue for an outcome: our codes and result fields, not the address (`didYouMean` is a suggested one). */
export declare function paramsFor(outcome: EmailValidationOutcome): EmailIssueParams;
/** The issue a refused outcome adds: one of `messages` (never the address, the key or our API's own error text). */
export declare function issueFor(messages: Readonly<Record<MessageKind, string>>, params: EmailIssueParams): EmailIssue;
/** True for an issue this package raised (in a ZodError's `issues`, or a Standard Schema result's). */
export declare function isEmailIssue(issue: unknown): issue is EmailIssue;
/** A check function's payload, or a TypeError that says how the function is meant to be used. */
export declare function payloadOf(payload: unknown, where: string, usage: string): CheckPayload;
/** Retry-After in seconds: delay-seconds, or an HTTP date; anything else is null. */
export declare function retryAfterSeconds(value: string | null): number | null;
/** The pause a 429 or 503 answer asks for, in milliseconds. */
export declare function pauseMs(retryAfter: number | null): number;
/** One answer: its status, headers and parsed JSON body (null when it is not JSON). */
export interface Answer {
    readonly status: number;
    readonly headers: Headers;
    readonly body: unknown;
}
/**
 * One POST, never retried, never following a redirect, bounded as a whole by `deadlineMs`: the signal covers a fetch
 * that honours it, a timer covers one that does not (a custom fetch), body included. Rejects with a `TimeoutError`
 * past the deadline, or with whatever the fetch rejected with.
 */
export declare function exchange(send: typeof globalThis.fetch, url: string, init: RequestInit, deadlineMs: number): Promise<Answer>;
/**
 * The API's result without anything that quotes the key (a broken or hostile proxy in front of our API): such a
 * field is dropped, the reason kept only in our shape and the request id only as ours.
 */
export declare function keyFree(result: ValidationResult, key: string): ValidationResult;
/** Our API's error code and request id from an error answer (never a value that quotes the key). */
export declare function errorDetails(answer: Answer, key: string): Details;
/** A thrown fetch error as a reason: our deadline or an abort is `timeout`, anything else no connection. */
export declare function failureOf(err: unknown): NotCheckedReason;
