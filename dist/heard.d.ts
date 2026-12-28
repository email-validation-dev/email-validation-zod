import { type EmailValidationOutcome } from './shared.ts';
/** How long a listener is kept when its call does not end: twice the longest `clientTimeout`. */
export declare const LISTEN_MS = 120000;
/** Listens for the posted address: `clear()` is true when a rule had a clear result and none was without one. */
export declare function listen(posted: string): {
    clear(): boolean;
    stop(): void;
};
/**
 * A rule's word on its value: clear, unless no check could be made or the address is `unknown`. It only reads what an
 * endpoint made, so a schema parsed without one changes nothing outside this package.
 */
export declare function tell(value: unknown, outcome: EmailValidationOutcome): void;
