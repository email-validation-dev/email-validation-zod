// The memo of the server check: what each address got, so one parse (two fields with the same address, or the same
// schema parsed twice in one request) sends one check, and the browser's blur check through your endpoint and the
// form's submit a few minutes later cost one credit, not two. Small and time-boxed, never global: each
// `deliverableEmail()` / `emailResult()` makes its own unless you pass one (`createMemo()`), for example one per
// request from a schema factory. Keyed by the address alone: share one only between rules of the same account.
/** The default time box, in seconds: long enough for a sign-up form between its blur check and its submit. */
export const DEFAULT_MEMO_TTL_S = 600;
/** The default number of addresses kept; the oldest goes first. */
export const DEFAULT_MEMO_ENTRIES = 500;
const MAX_MEMO_TTL_S = 3600;
const MAX_MEMO_ENTRIES = 10_000;
/**
 * Work several calls share while it runs, by key. Cloudflare Workers drop a request's open work when the request ends
 * or its caller hangs up, and such work never ends: so each has a time after which it does not count, and nobody waits
 * for it longer. Newer versions of that runtime tell whoever waits at once, with an error: that work counts no more.
 */
class SharedWork {
    #entries = new Map();
    #now;
    constructor(now = () => Date.now()) {
        this.#now = now;
    }
    /** The work for `key` that runs now, if any. */
    get(key) {
        for (const [each, { until }] of this.#entries)
            if (this.#now() >= until)
                this.#entries.delete(each);
        return this.#entries.get(key);
    }
    /** What `shared` answers; undefined: nothing by its end (or by `end`, the caller's own), or dropped by the runtime. */
    async answer(shared, end = Number.POSITIVE_INFINITY) {
        const left = Math.min(shared.until, end) - this.#now();
        let timer;
        // no time left: only an answer that is there already
        const late = left <= 0
            ? undefined
            : new Promise((resolve) => {
                timer = setTimeout(() => resolve(undefined), Math.ceil(left));
            });
        try {
            return await Promise.race([shared.work, late]);
        }
        catch (error) {
            // its own failure is everybody's; any other error is the runtime's, about work it dropped
            if (shared.failed)
                throw error;
            for (const [key, each] of this.#entries)
                if (each === shared)
                    this.#entries.delete(key);
            return undefined;
        }
        finally {
            clearTimeout(timer);
        }
    }
    /** Shares `work` until it ends, at most until `until` (the longest it may take). Answers `work`. */
    add(key, until, work) {
        const shared = { work, until };
        this.#entries.set(key, shared);
        const done = () => {
            if (this.#entries.get(key) === shared)
                this.#entries.delete(key);
        };
        void work.then(done, () => {
            shared.failed = true;
            done();
        });
        return work;
    }
}
/** What the work for `key` that runs now answers, or else `start()`, which others then share (for `longest` ms). */
async function once(running, key, start, longest = 60_000, now = Date.now) {
    // of all who waited in vain one starts, and the others wait for that one
    for (let shared = running.get(key); shared; shared = running.get(key)) {
        const answer = await running.answer(shared);
        if (answer !== undefined)
            return answer;
    }
    return running.add(key, now() + longest, start());
}
/**
 * A bounded, time-boxed memo of checks by address. A check in flight is shared at once; once it settles, `keep`
 * decides whether its answer stays (results do; a check that could not be made is dropped, so the next parse tries
 * again). Holds addresses in this process's memory only, never more than `maxEntries`; an answer is reused for at
 * most `ttlSeconds`, and expired entries are dropped at the next check (not on a timer).
 */
export class EmailCheckMemo {
    ttlMs;
    maxEntries;
    #entries = new Map();
    #running = new SharedWork();
    constructor(options = {}) {
        if (options === null || typeof options !== 'object')
            throw new TypeError('createMemo: options must be an object');
        const ttl = options.ttlSeconds ?? DEFAULT_MEMO_TTL_S;
        if (typeof ttl !== 'number' || !(ttl > 0) || ttl > MAX_MEMO_TTL_S) {
            throw new TypeError(`createMemo: ttlSeconds must be a number of seconds above 0, at most ${MAX_MEMO_TTL_S}`);
        }
        const max = options.maxEntries ?? DEFAULT_MEMO_ENTRIES;
        if (typeof max !== 'number' || !Number.isInteger(max) || max < 1 || max > MAX_MEMO_ENTRIES) {
            throw new TypeError(`createMemo: maxEntries must be a whole number, 1 to ${MAX_MEMO_ENTRIES}`);
        }
        this.ttlMs = Math.round(ttl * 1000);
        this.maxEntries = max;
    }
    /** Addresses whose answer is held right now (expired ones are dropped first). */
    get size() {
        this.#sweep(Date.now());
        return this.#entries.size;
    }
    /** Forgets every address. */
    clear() {
        this.#entries.clear();
        this.#running = new SharedWork();
    }
    /**
     * The answer for `key`: the one held (in flight or settled, within the time box), or `start()`'s, which others wait
     * for (for `longest` ms).
     */
    run(key, start, keep, longest) {
        const now = Date.now();
        this.#sweep(now);
        const held = this.#entries.get(key);
        if (held)
            return Promise.resolve(held.answer);
        const running = this.#running;
        return once(running, key, async () => {
            const answer = await start();
            // not after `clear()`
            if (keep(answer) && this.#running === running) {
                while (this.#entries.size >= this.maxEntries) {
                    this.#entries.delete(this.#entries.keys().next().value);
                }
                this.#entries.set(key, { at: Date.now(), answer });
            }
            return answer;
        }, longest);
    }
    #sweep(now) {
        // insertion order is age order: stop at the first entry still inside the time box
        for (const [key, entry] of this.#entries) {
            if (now - entry.at < this.ttlMs)
                break;
            this.#entries.delete(key);
        }
    }
}
/** A memo to share between checks, or to make per request: `deliverableEmail({ memo: createMemo() })`. */
export function createMemo(options) {
    return new EmailCheckMemo(options);
}
