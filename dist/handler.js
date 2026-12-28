// The endpoint the browser helper calls (`@email-validation/zod/react-hook-form`, `endpoint` mode): it runs your
// server schema for the address, the one with `deliverableEmail()` in it, so the secret key stays on the server and
// the browser and the server decide with the same rule (and share its memo: the submit after a blur check costs no
// second credit). Web standards only: `(request: Request) => Promise<Response>`, a Next.js route handler or a fetch
// handler as it is; elsewhere hand it the request (`({ request }) => checkEmail(request)`, `(c) => checkEmail(c.req.raw)`).
//
//   export const POST = emailCheckHandler(email);   // email = z.email().check(deliverableEmail())
import { listen } from './heard.js';
import { isEmailIssue, optionsObject, own, typeError } from './shared.js';
// a body is `{"email":"…"}`: an address is at most 254 characters
const MAX_BODY_BYTES = 1024;
const ORIGIN = /^https?:\/\/[^/\s?#]+$/;
/**
 * The endpoint for the browser helper: `POST` a JSON body `{ "email": "…" }`, answered `200 { ok: true }` when the
 * schema passes (`{ ok: true, checked: false }` when it passes with no clear result: no check could be made, or it is
 * `unknown`), `200 { ok: false, code, message, status, reason, did_you_mean }` when it refuses (the first issue:
 * ours with our codes, or another rule's with `code: "invalid_input"`). Anything else is refused before the schema
 * runs, so it costs nothing: another method (405), another web origin or none (403), a body that is not JSON
 * (415, 400) or over 1 KB (413), no `email` string (400).
 */
export function emailCheckHandler(schema, options) {
    const where = 'emailCheckHandler';
    if (schema === null ||
        (typeof schema !== 'object' && typeof schema !== 'function') ||
        typeof schema['~standard']?.validate !== 'function') {
        typeError(where, 'schema must be a Zod 4 schema (any Standard Schema), such as z.email().check(deliverableEmail())');
    }
    const o = optionsObject(options, where);
    let allowed = null;
    if (own(o, 'allowedOrigins')) {
        const list = o.allowedOrigins;
        if (!Array.isArray(list) || list.some((x) => typeof x !== 'string' || !ORIGIN.test(x))) {
            typeError(where, 'allowedOrigins must be an array of origins such as https://www.example.com');
        }
        allowed = Object.freeze(list.map((x) => x.toLowerCase()));
    }
    return async function emailCheckEndpoint(request) {
        if (request.method !== 'POST')
            return answer(405, { ok: false, code: 'method_not_allowed' }, { allow: 'POST' });
        if (!originAllowed(request, allowed))
            return answer(403, { ok: false, code: 'forbidden_origin' });
        const type = (request.headers.get('content-type') ?? '').split(';')[0]?.trim().toLowerCase();
        if (type !== 'application/json')
            return answer(415, { ok: false, code: 'unsupported_media_type' });
        const text = await readText(request, MAX_BODY_BYTES);
        if (text === null)
            return answer(413, { ok: false, code: 'payload_too_large' });
        let body;
        try {
            body = JSON.parse(text);
        }
        catch {
            return answer(400, { ok: false, code: 'invalid_request' });
        }
        const email = body !== null && typeof body === 'object' && !Array.isArray(body) && Object.hasOwn(body, 'email')
            ? body.email
            : undefined;
        if (typeof email !== 'string')
            return answer(400, { ok: false, code: 'invalid_request' });
        let issues;
        const heard = listen(email);
        try {
            issues = await run(schema, email);
        }
        catch {
            // the schema threw (a rule of yours, or a sync-only check): the browser's rule passes, the submit decides
            return answer(500, { ok: false, code: 'internal_error' });
        }
        finally {
            heard.stop();
        }
        if (!issues || issues.length === 0) {
            return answer(200, heard.clear() ? { ok: true } : { ok: true, checked: false });
        }
        const first = issues.find(isEmailIssue) ?? issues[0];
        if (isEmailIssue(first)) {
            const p = first.params;
            return answer(200, {
                ok: false,
                code: p.code,
                message: first.message,
                status: p.status,
                reason: p.reason,
                did_you_mean: p.didYouMean,
            });
        }
        const message = first?.message;
        return answer(200, {
            ok: false,
            code: 'invalid_input',
            message: typeof message === 'string' ? message : 'Invalid input',
            status: null,
            reason: null,
            did_you_mean: null,
        });
    };
}
/**
 * The schema's issues for the value. A Zod schema's own `safeParseAsync()` when it has one: Zod's Standard Schema
 * `validate` tries a sync parse first and starts the async checks a second time (the rule's memo would still send
 * one check, but the first try is wasted work); any other Standard Schema through `~standard.validate`.
 */
async function run(schema, value) {
    const zod = schema;
    if (typeof zod.safeParseAsync === 'function') {
        const r = await zod.safeParseAsync(value);
        return r.success ? undefined : (r.error?.issues ?? []);
    }
    return (await schema['~standard'].validate(value)).issues;
}
/**
 * The page's origin is allowed: listed, or (with no list) the endpoint's own, by the request's `Host` header or its
 * URL. A browser always sends a truthful `Origin` with a POST, so this stops other websites from spending your
 * credits from their visitors' browsers; a script outside a browser can send any `Origin`, so rate-limit the route.
 */
function originAllowed(request, allowed) {
    const origin = request.headers.get('origin');
    if (origin === null || !ORIGIN.test(origin))
        return false;
    const o = origin.toLowerCase();
    if (allowed !== null)
        return allowed.includes(o);
    const host = request.headers.get('host');
    let url;
    try {
        url = new URL(o);
    }
    catch {
        return false;
    }
    if (host !== null && url.host === host.toLowerCase())
        return true;
    try {
        return url.origin === new URL(request.url).origin;
    }
    catch {
        return false;
    }
}
/** The body as text, or null when it is longer than `max` bytes (read no further than that). */
async function readText(request, max) {
    const declared = Number(request.headers.get('content-length'));
    if (Number.isFinite(declared) && declared > max)
        return null;
    if (request.body === null)
        return '';
    const reader = request.body.getReader();
    const chunks = [];
    let size = 0;
    for (;;) {
        const { done, value } = await reader.read();
        if (done)
            break;
        size += value.byteLength;
        if (size > max) {
            await reader.cancel().catch(() => undefined);
            return null;
        }
        chunks.push(value);
    }
    const bytes = new Uint8Array(size);
    let at = 0;
    for (const c of chunks) {
        bytes.set(c, at);
        at += c.byteLength;
    }
    return new TextDecoder().decode(bytes);
}
function answer(status, body, headers = {}) {
    return new Response(JSON.stringify(body), {
        status,
        headers: {
            'content-type': 'application/json; charset=utf-8',
            'cache-control': 'no-store',
            'x-content-type-options': 'nosniff',
            ...headers,
        },
    });
}
