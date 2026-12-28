// email-validation.org for Zod: "this address can receive mail" as one more rule of a Zod 4 schema, on the server.
//
//   const signup = z.object({ email: z.email().check(deliverableEmail()) });
//   const data = await signup.parseAsync(body);   // async: the rule calls our API
//
// `deliverableEmail()` is a check for `.check()`: it runs only for a value no earlier check of the schema has failed
// (so `z.email()`'s own format check decides first, and a string that is not an address costs nothing), sends one
// `POST /v1/validate` per address, and adds one `custom` issue with our status and reason in `params` when the status
// is one you stop. `emailResult()` is a transform that puts our status into the parsed data. `emailCheckHandler()` is
// the small endpoint the React Hook Form helper (`@email-validation/zod/react-hook-form`) calls from the browser, so
// the secret key never leaves the server. Zod itself is never imported: this package works on the schemas you build
// with the Zod you have (`zod` or `zod/mini`, 4.6.6 or later).
import { tell } from './heard.js';
import { configureServer, ServerChecker } from './server.js';
import { isMissing, issueFor, notChecked, optionsObject, paramsFor, payloadOf, } from './shared.js';
export { emailCheckHandler } from './handler.js';
export { createMemo, DEFAULT_MEMO_ENTRIES, DEFAULT_MEMO_TTL_S, EmailCheckMemo } from './memo.js';
export { USER_AGENT } from './server.js';
export { DEFAULT_STOP_STATUSES, EU_BASE_URL, isEmailIssue, MESSAGES, STATUSES, US_BASE_URL, } from './shared.js';
export { VERSION } from './version.js';
const USAGE = 'z.email().check(deliverableEmail())';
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
export function deliverableEmail(options) {
    const where = 'deliverableEmail';
    const checker = new ServerChecker(configureServer(optionsObject(options, where), where));
    const cfg = checker.config;
    return function deliverableEmailCheck(payload) {
        const p = payloadOf(payload, where, USAGE);
        // An earlier sync check of this value failed (the format check, a length, your own refinement): no check, no
        // credit, and a plain return (not a Promise), so a sync parse of such a value answers with its issues instead of
        // throwing Zod's async error. Nothing (null, undefined, a blank string: an optional field left empty) passes too.
        if (p.issues.length > 0 || isMissing(p.value))
            return undefined;
        // what was checked: a later step of the schema may have changed `p.value` by the time the answer is here
        const { value } = p;
        return checker.outcome(value).then((outcome) => {
            tell(value, outcome);
            if (outcome.stopped)
                p.issues.push(issueFor(cfg.messages, paramsFor(outcome)));
        });
    };
}
/**
 * A Zod 4 transform that checks the address and gives our status as data:
 * `z.email().transform(emailResult(options))` parses to `{ email, checked, status, reason, didYouMean, outcome }`.
 * A transform runs only when the schema before it passed, so the format check always decides first. It refuses
 * the same way and with the same defaults as `deliverableEmail()`; `stopStatuses: []` only adds the data (a value not
 * shaped like an address is still refused).
 */
export function emailResult(options) {
    const where = 'emailResult';
    const checker = new ServerChecker(configureServer(optionsObject(options, where), where));
    const cfg = checker.config;
    return async function emailResultTransform(value, ctx) {
        const p = payloadOf(ctx, where, 'z.email().transform(emailResult())');
        // Zod 4.6.7 runs no transform after a failed check, but Zod 4.0.0 does when that check's issue lets later checks
        // continue (a format check's does): an earlier issue means no check and no credit here too
        const outcome = p.issues.length > 0 ? notChecked('not_an_address', {}, false) : await checker.outcome(value);
        tell(value, outcome);
        if (outcome.stopped)
            p.issues.push(issueFor(cfg.messages, paramsFor(outcome)));
        const r = outcome.result;
        return Object.freeze({
            email: typeof value === 'string' ? value.trim() : '',
            checked: outcome.checked,
            status: r ? r.status : null,
            reason: r && typeof r.reason === 'string' ? r.reason : null,
            didYouMean: r && typeof r.did_you_mean === 'string' ? r.did_you_mean : null,
            outcome,
        });
    };
}
