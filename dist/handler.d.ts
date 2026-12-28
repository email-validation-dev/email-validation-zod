/** A schema the handler can run: any Standard Schema (Zod 4 schemas are). */
export interface StandardSchemaLike {
    readonly '~standard': {
        readonly validate: (value: unknown) => {
            readonly issues?: ReadonlyArray<unknown> | undefined;
        } | Promise<{
            readonly issues?: ReadonlyArray<unknown> | undefined;
        }>;
    };
}
export interface HandlerOptions {
    /**
     * The web origins whose pages may call the endpoint, such as `https://www.example.com`. Default: only the
     * endpoint's own origin (the request's `Host`). A request whose `Origin` is not allowed, or that has none, is
     * refused with 403 and costs nothing.
     */
    allowedOrigins?: readonly string[];
}
/**
 * The endpoint for the browser helper: `POST` a JSON body `{ "email": "…" }`, answered `200 { ok: true }` when the
 * schema passes (`{ ok: true, checked: false }` when it passes with no clear result: no check could be made, or it is
 * `unknown`), `200 { ok: false, code, message, status, reason, did_you_mean }` when it refuses (the first issue:
 * ours with our codes, or another rule's with `code: "invalid_input"`). Anything else is refused before the schema
 * runs, so it costs nothing: another method (405), another web origin or none (403), a body that is not JSON
 * (415, 400) or over 1 KB (413), no `email` string (400).
 */
export declare function emailCheckHandler(schema: StandardSchemaLike, options?: HandlerOptions): (request: Request) => Promise<Response>;
