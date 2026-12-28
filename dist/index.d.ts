import { type ServerOptions } from './server.ts';
import { type CheckPayload, type EmailValidationOutcome, type Status } from './shared.ts';
export { emailCheckHandler, type HandlerOptions, type StandardSchemaLike } from './handler.ts';
export { createMemo, DEFAULT_MEMO_ENTRIES, DEFAULT_MEMO_TTL_S, EmailCheckMemo, type MemoOptions } from './memo.ts';
export { type ServerOptions, USER_AGENT } from './server.ts';
export { type CheckPayload, DEFAULT_STOP_STATUSES, type EmailIssue, type EmailIssueParams, type EmailValidationOutcome, EU_BASE_URL, isEmailIssue, MESSAGES, type MessageKind, type NotChecked, type NotCheckedReason, STATUSES, type Status, US_BASE_URL, type ValidationResult, type WarnLogger, } from './shared.ts';
export { VERSION } from './version.ts';
/**
 * A Zod 4 check that the address can receive mail: `z.email().check(deliverableEmail(options))`. Parse with
 * `parseAsync()` or `safeParseAsync()`: the check is async, so a sync `parse()` that reaches it throws Zod's
 * "Encountered Promise during synchronous parse. Use .parseAsync() instead."
 *
 * - Runs only when no earlier check of the schema failed for this value (put it after the format check), and only
 *   for a string shaped like an address (`x@y`, at most 254 characters; otherwise an `email_not_an_address` issue,
 *   nothing sent).
 * - One check per address: the rule's memo (ten minutes, 500 addresses by default; `memo` to pass your own) answers
 *   a second field with the same address, a second parse, and the submit after the browser's check.
 * - Passes a value that is not there (null, undefined, a blank string), so an optional field stays optional.
 * - Refuses the statuses in `stopStatuses` (`invalid` and `disposable` by default) with one `custom` issue: one of
 *   `MESSAGES` (or yours) and `params` `{ code, status, reason, didYouMean, requestId }`. Not the address, but
 *   `didYouMean` is the API's suggested address: personal data, so do not log issues or a ZodError whole.
 * - Fails open: a check that cannot be made (our API slow, down, out of credits, rate limited, a wrong key) adds no
 *   issue, so the rule passes; with `failOpen: false` it adds an `email_unavailable` issue.
 */
export declare function deliverableEmail(options?: ServerOptions): (payload: CheckPayload) => Promise<void> | undefined;
/** The data `emailResult()` puts in place of the address. */
export interface EmailWithResult {
    /** The address as the schema left it (trimmed). */
    readonly email: string;
    /** True when our API answered with a result. */
    readonly checked: boolean;
    /** Our status, or null when there is no result. */
    readonly status: Status | null;
    /** Our reason (e.g. `no_mailbox`, `accepted`), or null. */
    readonly reason: string | null;
    /** The API's suggested correction of a likely typo, or null. */
    readonly didYouMean: string | null;
    /** The whole outcome: the API's result as it sent it, or why there is none. */
    readonly outcome: EmailValidationOutcome;
}
/**
 * A Zod 4 transform that checks the address and gives our status as data:
 * `z.email().transform(emailResult(options))` parses to `{ email, checked, status, reason, didYouMean, outcome }`.
 * A transform runs only when the schema before it passed, so the format check always decides first. It refuses
 * the same way and with the same defaults as `deliverableEmail()`; `stopStatuses: []` only adds the data (a value not
 * shaped like an address is still refused).
 */
export declare function emailResult(options?: ServerOptions): (value: string, ctx: CheckPayload) => Promise<EmailWithResult>;
