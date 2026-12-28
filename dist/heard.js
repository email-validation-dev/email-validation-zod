// What a rule tells the endpoint. A schema that passes gives no word on why, so while `emailCheckHandler()` runs one,
// it listens here for the address it was asked about: did a rule of this package have a clear result for it?
//
// A listener holds that one address and one flag, never another one's, and is dropped when its call ends. A schema
// that never ends (a stuck rule of your own) cannot hold it for good: it is dropped at the next check after two minutes.
import { addressOf } from './shared.js';
/** How long a listener is kept when its call does not end: twice the longest `clientTimeout`. */
export const LISTEN_MS = 120_000;
// one set for the process, so a second copy of the package (a shared schemas package's own) is heard too
const HEARD = Symbol.for('email-validation.zod.heard');
/** One key for an address, whatever its case: `A` to `Z` before the `@`, and the domain, in lower case. */
function lower(text) {
    const at = text.lastIndexOf('@') + 1;
    const name = text.slice(0, at).replace(/[A-Z]/g, (c) => c.toLowerCase());
    const domain = text.slice(at).replace(/[^\u0530-\u1dff\u1f00-\uffff]+/g, (typed) => typed.toLowerCase());
    const own = domain.includes('\u03c2') || domain !== domain.normalize('NFC');
    return name + (own ? `${text.slice(at)} ` : domain);
}
const home = globalThis;
function dropOld(all) {
    const now = Date.now();
    for (const l of all)
        if (l.until <= now)
            all.delete(l);
}
/** The set, made at the first call of an endpoint; none where `globalThis` takes nothing new (a frozen one). */
function listeners() {
    try {
        home[HEARD] ??= new Set();
    }
    catch {
        // nothing is heard then, so a pass is answered as one with no clear result
    }
    return home[HEARD];
}
/** Listens for the posted address: `clear()` is true when a rule had a clear result and none was without one. */
export function listen(posted) {
    const all = listeners();
    if (all)
        dropOld(all);
    const listener = {
        asked: lower(posted.trim()),
        until: Date.now() + LISTEN_MS,
        clear: null,
    };
    all?.add(listener);
    return { clear: () => listener.clear === true, stop: () => void all?.delete(listener) };
}
/**
 * A rule's word on its value: clear, unless no check could be made or the address is `unknown`. It only reads what an
 * endpoint made, so a schema parsed without one changes nothing outside this package.
 */
export function tell(value, outcome) {
    const all = home[HEARD];
    if (!all)
        return;
    dropOld(all);
    const email = addressOf(value);
    if (all.size === 0 || email === null)
        return;
    const key = lower(email);
    const clear = outcome.result !== null && outcome.result.status !== 'unknown';
    for (const l of all)
        if (l.asked === key)
            l.clear = clear && l.clear !== false;
}
