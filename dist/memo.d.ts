/** The default time box, in seconds: long enough for a sign-up form between its blur check and its submit. */
export declare const DEFAULT_MEMO_TTL_S = 600;
/** The default number of addresses kept; the oldest goes first. */
export declare const DEFAULT_MEMO_ENTRIES = 500;
export interface MemoOptions {
    /** Seconds an answer is reused, above 0, at most 3600. Default 600 (ten minutes). */
    ttlSeconds?: number;
    /** Addresses kept at most, 1 to 10000; past it the oldest goes. Default 500. */
    maxEntries?: number;
}
/**
 * A bounded, time-boxed memo of checks by address. A check in flight is shared at once; once it settles, `keep`
 * decides whether its answer stays (results do; a check that could not be made is dropped, so the next parse tries
 * again). Holds addresses in this process's memory only, never more than `maxEntries`; an answer is reused for at
 * most `ttlSeconds`, and expired entries are dropped at the next check (not on a timer).
 */
export declare class EmailCheckMemo {
    #private;
    readonly ttlMs: number;
    readonly maxEntries: number;
    constructor(options?: MemoOptions);
    /** Addresses whose answer is held right now (expired ones are dropped first). */
    get size(): number;
    /** Forgets every address. */
    clear(): void;
    /**
     * The answer for `key`: the one held (in flight or settled, within the time box), or `start()`'s, which others wait
     * for (for `longest` ms).
     */
    run<T>(key: string, start: () => Promise<T>, keep: (answer: T) => boolean, longest?: number): Promise<T>;
}
/** A memo to share between checks, or to make per request: `deliverableEmail({ memo: createMemo() })`. */
export declare function createMemo(options?: MemoOptions): EmailCheckMemo;
