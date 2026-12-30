import { EmailCheckMemo } from './memo.ts';
import { type EmailValidationOutcome, type MessageKind, type Status, type WarnLogger } from './shared.ts';
export declare const USER_AGENT = "email-validation-zod/1.1.10";
/** The server check's options (`deliverableEmail()`, `emailResult()`). */
export interface ServerOptions {
    /**
     * Your secret API key, or a function that returns it (read on each check). Default: `EV_API_KEY` from the
     * environment (`process.env`), read on each check. Never give this key to browser code.
     */
    apiKey?: string | (() => string | undefined);
    /** `US_BASE_URL` (default) or `EU_BASE_URL` (EU data residency, the same key). Default: `EV_BASE_URL`, else US. */
    baseUrl?: string;
    /** The statuses that refuse. Default `['invalid', 'disposable']`; `[]` refuses nothing. */
    stopStatuses?: readonly Status[];
    /** A check that cannot be made lets the address pass (default `true`); `false` refuses it (`email_unavailable`). */
    failOpen?: boolean;
    /** Seconds our API may spend on the check, 5 to 15. Default 5. */
    timeout?: number;
    /** Seconds to wait for our answer, body included, above 0, at most 60. Default 8, or `timeout` + 3 when more. */
    clientTimeout?: number;
    /** Replaces the sentence of a refusal, by kind. */
    messages?: Partial<Record<MessageKind, string>>;
    /** The memo to use (`createMemo()`): share one between rules, or make one per request. Default: one of its own. */
    memo?: EmailCheckMemo;
    /** Where the warning lines go. Default `console`; `false` logs nothing. */
    logger?: false | WarnLogger;
    /** The `fetch` used to call our API (a proxy, or a test's stub). Default: the global `fetch`. Used as it is. */
    fetch?: typeof globalThis.fetch;
}
export interface ServerConfig {
    readonly apiKey: string | (() => string | undefined) | undefined;
    readonly baseUrl: string | undefined;
    readonly stop: readonly Status[];
    readonly failOpen: boolean;
    readonly timeout: number;
    readonly clientTimeoutMs: number;
    readonly messages: Readonly<Record<MessageKind, string>>;
    readonly memo: EmailCheckMemo;
    readonly logger: WarnLogger | null;
    readonly fetch: typeof globalThis.fetch | undefined;
}
/**
 * The options checked and filled in once, when the rule is made (module load, usually). A mistake throws a TypeError
 * then, instead of letting addresses through unchecked. The messages name the option, never its value.
 */
export declare function configureServer(o: Record<string, unknown>, where: string): ServerConfig;
/** The check, with its own pause after a 429 or 503: one per rule, shared by every parse of the schema. */
export declare class ServerChecker {
    #private;
    readonly config: ServerConfig;
    constructor(config: ServerConfig);
    /**
     * Checks a value: one that is not shaped like an address is `not_an_address` (nothing sent); an address already
     * held in the memo is not sent again. Never rejects.
     */
    outcome(value: unknown): Promise<EmailValidationOutcome>;
}
