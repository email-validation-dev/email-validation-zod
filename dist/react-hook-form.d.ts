import { type CheckPayload, type EmailIssueParams, type MessageKind, type NotCheckedReason, type Status, type WarnLogger } from './shared.ts';
export { DEFAULT_STOP_STATUSES, type EmailIssueParams, EU_BASE_URL, isEmailIssue, MESSAGES, type MessageKind, STATUSES, type Status, US_BASE_URL, } from './shared.ts';
/** Said once when `browserKey` is not a browser key (as the form guard writes one). */
export declare const NOT_BROWSER_KEY_WARNING = "email-validation: Not a browser key; nothing is checked in the browser. If it is another key of yours, everyone can read it here: take it out, then revoke it or roll it with \u201CStop the old key now\u201D.";
export interface BrowserCheckOptions {
    /** Your endpoint (`emailCheckHandler()`), such as `/api/check-email`. Give this or `browserKey`. */
    endpoint?: string;
    /** A browser key (made for a public web page). Give this or `endpoint`; `undefined` checks nothing. */
    browserKey?: string | undefined;
    /** With `browserKey`: `'us'` (default) or `'eu'` (EU data residency, the same key). */
    region?: 'us' | 'eu';
    /** With `browserKey`: our API's origin instead of `region` (`US_BASE_URL`, `EU_BASE_URL`, or loopback http). */
    baseUrl?: string;
    /** With `browserKey`: the statuses that refuse. Default `['invalid', 'disposable']`. (`endpoint`: your server's.) */
    stopStatuses?: readonly Status[];
    /** With `browserKey`: the sentences, by kind. (`endpoint`: your server's, falling back to these.) */
    messages?: Partial<Record<MessageKind, string>>;
    /** With `browserKey`: seconds our API may spend on a check, 5 to 15. Default 5. */
    timeout?: number;
    /** Seconds to wait for an answer, above 0, at most 60. Default 10 (`endpoint`), or 8 / `timeout` + 3 (`browserKey`). */
    clientTimeout?: number;
    /** Where a line goes for a check that could not be made. Default `false` (the console only hears of a refused key). */
    logger?: false | WarnLogger;
    /** The `fetch` to use (a test's stub). Default: the page's `fetch`. */
    fetch?: typeof globalThis.fetch;
}
/** What the rule knows about one address. */
export interface EmailVerdict {
    /** True when the rule refuses the address. */
    readonly stop: boolean;
    /** The sentence shown when it refuses, else null. */
    readonly message: string | null;
    /** `email_<status>` and our result's fields (as on the server's issue): not the address; `didYouMean` is a suggested one. */
    readonly params: EmailIssueParams | null;
    /**
     * True when an answer came (from our API, or your endpoint); false when the address passed unchecked, also when your
     * endpoint says so. `peek()` never gives such a verdict: it stays null, and the next blur or submit asks again.
     */
    readonly checked: boolean;
    /** Why it passed unchecked, else null. */
    readonly notChecked: NotCheckedReason | null;
}
/** The least of what React Hook Form's `register()` and a `Controller`'s `field` return, as this helper uses it. */
export interface RegisteredField {
    onChange(...args: never[]): unknown;
    onBlur(...args: never[]): unknown;
    ref(instance: never): unknown;
}
export interface EmailCheck {
    /**
     * For a schema (`zodResolver`): `z.email().check(emailCheck.check)`. Adds one `custom` issue when the address is
     * refused; passes while the field is being typed in and when no answer can be had.
     */
    readonly check: (payload: CheckPayload) => Promise<void> | undefined;
    /** For a field's own rules (no resolver): `register('email', { validate: { deliverable: emailCheck.validate } })`. */
    readonly validate: (value: unknown) => Promise<true | string>;
    /** Wraps the field's `register()` (or a `Controller`'s `field`): leaving the field or submitting its form opens the gate. */
    register<R extends RegisteredField>(registered: R): R;
    /** What the rule already knows about a value, without asking (e.g. to offer `didYouMean`), or null. */
    peek(value: unknown): EmailVerdict | null;
}
/**
 * The browser rule for one email field. Make it once, beside your schema (module scope is fine: nothing runs until
 * the field is left or the form submitted); one per field.
 */
export declare function createEmailCheck(options: BrowserCheckOptions): EmailCheck;
