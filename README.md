# email-validation.org for Zod

"This address can receive mail" as one more rule of a [Zod](https://zod.dev/) 4 schema, checked with the
[email-validation.org](https://email-validation.org/) API, and the same rule for a
[React Hook Form](https://react-hook-form.com/) form in the browser, without your secret key in the page.

```ts
const signup = z.object({ email: z.email().check(deliverableEmail()) });
const data = await signup.parseAsync(body); // async: the rule calls our API
```

- **Server** (`@email-validation/zod`): `deliverableEmail()` for route handlers, server actions and tRPC inputs, with
  your secret key from the environment. It runs only after the schema's own format check passed, checks each address
  once per parse, and refuses `invalid` and `disposable` addresses by default with a `custom` issue whose `params`
  hold our status and reason. `emailResult()` puts our status into the parsed data instead. **If our API is slow,
  down, out of credits or rate limited, the rule passes** (fail open).
- **Browser** (`@email-validation/zod/react-hook-form`): `createEmailCheck()` checks the address when the person leaves
  the field or submits the form, never on a keystroke, once per distinct address (again only after no clear result, or
  24 hours later), through your own endpoint (`emailCheckHandler()`, shipped here, around the same server rule) or with
  a browser key.

ESM with TypeScript types, no dependencies: `zod` is a peer (4.6.6 or later, `zod` or `zod/mini`), `react-hook-form` an
optional peer for the browser part, and nothing imports React. Web standards only (`fetch`, `Request`, `Response`); the
`engines` field asks for Node.js `>=22`. The code should run the same on Cloudflare Workers, Deno and Bun, but
only Node.js has run it.

**Tested with:** Zod 4.6.6 and 4.6.7 (classic and `zod/mini`; Zod 3.25.76 to show what happens outside the range),
React Hook Form 7.91.0 with `@hookform/resolvers` 7.0.2 (and once on 7.55.0, the range's low end: the React Hook Form
and form example tests passed), React 19.3.1 and react-dom 19.3.1 in happy-dom 21.0.4 (a DOM stand-in, no browser),
TypeScript 7.0.2, on Node.js 24.22.3. Both examples below run as written in our tests, also from the packed package
installed into a scratch project (our API: a local stand-in). Setup guide: https://email-validation.org/docs/guides/zod/. It has not yet been tried on a real production site.

**Platform docs read on 2026-12-05** (zod.dev: [basics](https://zod.dev/basics),
[refinements](https://zod.dev/api?id=refinements), [error formatting](https://zod.dev/error-formatting),
[versioning](https://zod.dev/v4/versioning); React Hook Form's [useForm](https://react-hook-form.com/docs/useform) and
[resolvers](https://github.com/react-hook-form/resolvers)): the package root `zod` exports Zod 4 (4.6.7 the
latest on npm that day, the version tested here), `z.email()`, `.check()`, async refinements needing
`parseAsync()`/`safeParseAsync()`, and `z.flattenError()`'s `fieldErrors`; React Hook Form's five modes (`onSubmit`
the default), `reValidateMode` (`onChange` the default), `zodResolver` from `@hookform/resolvers/zod` (async by default,
a `mode: 'sync'` option), and `validate` not running beside a resolver are as used below; `@hookform/resolvers` 7 asks
for `react-hook-form` `^7.55.0` and `zod` `^3.25.0 || ^4.0.0` (7.0.12 and React Hook Form 7.93.0 the latest on npm that
day; 7.0.2 and 7.91.0 tested). Where the docs differ: zod.dev writes `import * as z
from 'zod'`, while the examples below (and the resolvers' docs) write `import { z } from 'zod'`, the form the tests run.

## Server: the rule in your schema

1. Create an API key on the [API keys page](https://email-validation.org/app/api-keys/) (the default permission
   **Validate addresses** is enough; a daily credit cap is wise). It is a secret: it goes in your server's environment
   as `EV_API_KEY`, never in browser code.
2. Install it next to Zod (it has no dependencies of its own):

   ```bash
   npm install @email-validation/zod zod
   ```

   For the form part, also `npm install react-hook-form @hookform/resolvers`.

3. Add the rule to the schema your server parses, after the format check:

```ts
// server/signup.ts
import { deliverableEmail, emailCheckHandler } from '@email-validation/zod';
import { z } from 'zod';

// EV_API_KEY from the environment; asked only for a value z.email() already passed
const email = z.email('Please enter a valid email address.').check(deliverableEmail());

export const signup = z.object({ name: z.string().min(1, 'Please enter your name.'), email });

export async function createAccount(input: unknown) {
  // safeParseAsync, not safeParse: the rule calls our API
  const parsed = await signup.safeParseAsync(input);
  if (!parsed.success) return { ok: false, errors: z.flattenError(parsed.error).fieldErrors };
  // … create the account with parsed.data
  return { ok: true };
}

// The endpoint the form below calls when the person leaves the email field: POST /api/check-email
export const checkEmail = emailCheckHandler(email);
```

`checkEmail` is a `(request: Request) => Promise<Response>` function. A Next.js App Router route handler takes it as
it is (`app/api/check-email/route.ts`: `export { checkEmail as POST } from '@/server/signup';`), and so does a fetch
handler on Cloudflare Workers, Deno or Bun; elsewhere hand it the request: a Remix or React Router action
`({ request }) => checkEmail(request)`, a SvelteKit `POST = ({ request }) => checkEmail(request)`, Hono
`(c) => checkEmail(c.req.raw)`.

Try it with the free test addresses (they cost no credit and contact no mail server):

```ts
await createAccount({ name: 'Ada', email: 'accepted@sandbox.email-validation.org' });
// {"ok":true}
await createAccount({ name: 'Ada', email: 'no_mailbox@sandbox.email-validation.org' });
// {"ok":false,"errors":{"email":["This address cannot receive email. Please check it for typos."]}}
await createAccount({ name: 'Ada', email: 'disposable@sandbox.email-validation.org' });
// {"ok":false,"errors":{"email":["Please use a permanent email address, not a disposable one."]}}
await createAccount({ name: 'Ada', email: 'not an address' });
// {"ok":false,"errors":{"email":["Please enter a valid email address."]}}
```

The last one is `z.email()`'s own message: the rule never ran, so nothing was sent and nothing was charged.

## The form: React Hook Form

The same rule in the browser, through the endpoint above (no key in the page):

```tsx
// SignupForm.tsx
'use client';
import { createEmailCheck } from '@email-validation/zod/react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useForm } from 'react-hook-form';
import { z } from 'zod';

const emailCheck = createEmailCheck({ endpoint: '/api/check-email' });

const schema = z.object({
  name: z.string().min(1, 'Please enter your name.'),
  email: z.email('Please enter a valid email address.').check(emailCheck.check),
});

type Signup = z.infer<typeof schema>;

export function SignupForm({ onSignup }: { onSignup: (data: Signup) => Promise<void> }) {
  const { register, handleSubmit, setValue, watch, formState } = useForm<Signup>({
    resolver: zodResolver(schema),
    mode: 'onBlur',
    reValidateMode: 'onBlur',
  });
  const { errors, isSubmitting } = formState;
  const suggestion = emailCheck.peek(watch('email'))?.params?.didYouMean;
  return (
    <form method="post" onSubmit={handleSubmit(onSignup)} noValidate>
      <input placeholder="Name" {...register('name')} />
      {errors.name && <p role="alert">{errors.name.message}</p>}
      <input type="email" placeholder="Email" {...emailCheck.register(register('email'))} />
      {errors.email && <p role="alert">{errors.email.message}</p>}
      {suggestion && (
        <button type="button" onClick={() => setValue('email', suggestion, { shouldValidate: true })}>
          Did you mean {suggestion}?
        </button>
      )}
      <button type="submit" disabled={isSubmitting}>
        Sign up
      </button>
    </form>
  );
}
```

Your server still parses the submitted data with its own `signup` schema (`createAccount` above): the browser rule
only gives the person the message early. The endpoint runs the same rule with the same memo, so an address checked on
blur is not paid for again when the form arrives within ten minutes.

### When it checks, and why never on a keystroke

React Hook Form validates on every keystroke in `onChange` and `all` modes, and in every mode once the form has been
submitted (`reValidateMode: 'onChange'` is its default); a resolver parses the whole form each time, and reading
`formState.isValid` adds a whole-form validation per change. A check per keystroke would pay for every half-typed
address. So the rule asks our API only for the value the field held when it was **left** (blur) or when its form was
**submitted** (also by Enter in the field, which has no blur), and only once per distinct address (200 addresses kept
for the page, the oldest out first, each for 24 hours at most; the next blur or submit then asks again). While the
person types, it answers with what it already knows for that value, or lets it pass for now (`waiting`). The submit
always asks for the value in the field (compared without case, so a schema that lowercases the address first still
matches), so nothing unchecked slips through in any mode. If your server's rule fails closed (`failOpen: false`) during
an outage, its `email_unavailable` refusal shows once and is not kept: the next blur or submit asks again. Through your
endpoint, an address that passed with no clear result is not kept either, so the submit after the blur can wait for a
second check; with a browser key an `unknown` is kept like any other answer.

- **Modes:** `onBlur` or `onTouched` show the message when the field is left; with `onSubmit` (React Hook Form's
  default) or `onChange` the check happens on submit (`onChange` validates on every keystroke, and the rule answers
  those from what it knows, without asking). `reValidateMode: 'onBlur'` keeps the message steady while the person
  corrects the address.
- **`emailCheck.register(register('email'))`** is what opens the gate: it wraps the field's `onBlur` and `onChange`
  and listens for its form's `submit` (in the capture phase, so before React Hook Form validates). With a
  `Controller`, pass `emailCheck.register(field)` to your input and give it `field.ref`.
- **Without a resolver**, the rule is a field rule:
  `emailCheck.register(register('email', { required: '…', validate: { deliverable: emailCheck.validate } }))`.
- **zodResolver must stay in its default async mode**: with `zodResolver(schema, undefined, { mode: 'sync' })` the
  first validation that reaches the rule throws Zod's "Encountered Promise during synchronous parse. Use
  .parseAsync() instead."
- **A submit not from a `<form>`** (your code calling `handleSubmit(onValid)()`) is not seen by the gate: the rule
  checks only an address the field was left with, and your server's parse decides the rest.
- **`emailCheck.peek(value)`** gives what the rule already knows about a value without asking: `stop`, `message`, and
  `params` with our `status`, `reason` and `didYouMean` (the API's suggested correction of a likely typo), as in the
  example. One `createEmailCheck()` per email field (two fields sharing one: on submit only the last field's value
  is checked); module scope is fine (nothing runs until the field is used).
- **Anything that is not an answer passes:** your endpoint slow (10 seconds by default), down, answering with an
  error or a redirect (never followed), or with anything but its own JSON. Nothing is written to the console.

### A browser key instead of an endpoint

`createEmailCheck({ browserKey: 'YOUR_BROWSER_KEY' })` sends the check from the page straight to our API, the request
made as our [form guard](https://email-validation.org/docs/form-guard/) makes it: `POST /v1/validate` with the key, the address
and the API's `timeout` in the body, no cookies, the page's origin at most as the referrer. The key sits in your page,
so it is public, and it must be a **browser key**: under **API keys** choose **Create key** and pick **On a public web
page** (Validate addresses only, with your site in its **allowed origins** and a **daily credit cap**, both required).
Any other key sends nothing: every address passes and one console warning says so. The allowed origins stop other
websites from using the key in their visitors' browsers, but not a script outside a browser, which can send any
`Origin`: the daily credit cap is what limits the cost. A refused key or no credits (401, 402, 403) stops checking for
the rest of the page; a 429 or 503 pauses it (Retry-After, 30 seconds without one, at most 300).

With a browser key, the page decides: `stopStatuses` (default `['invalid', 'disposable']`), `messages`, `region:
'eu'` (EU data residency: `https://api-eu.email-validation.org`, the same key), `timeout` (5 to 15, default 5) and
`clientTimeout` (above 0, at most 60; default 8). With `endpoint`, the statuses and the API's time budget are your
server's: `region`, `baseUrl`, `stopStatuses` and `timeout` there are a `TypeError`; `messages` only fill in when
your endpoint's answer has no usable sentence, and `clientTimeout` (default 10) is how long the page waits for it.
`browserKey: undefined` (a build without its public variable) checks nothing and writes nothing, as the form guard
without a key.

## What the server rule does

- **The format check first.** Zod runs a value's checks in order and passes each one the issues raised so far; the
  rule sends nothing when there is any (`z.email()`'s own, a `.max()`, a sync refinement before it), so put it last,
  after the format check. An async refinement before it has not raised its issue yet when the rule starts, so the
  rule's check is sent anyway. Zod does not run checks at all for a value of the wrong type. A string without a
  format check that is not shaped `x@y` (or is over 254 characters) gets an `email_not_an_address` issue, unsent.
- **Optional fields stay optional.** No value (`null`, `undefined`, a blank string, as from
  `z.email().nullable()` or `z.email().or(z.literal(''))`) passes the rule, unsent.
- **Async only.** The rule is an async check, so parse with `parseAsync()` or `safeParseAsync()`. A sync `parse()` or
  `safeParse()` that reaches the rule throws Zod's own error, "Encountered Promise during synchronous parse. Use
  .parseAsync() instead." (for every string that passed the format check, not only for some answers). For a value
  that an earlier sync check refused, or no value, the rule returns at once without a Promise, so a sync parse of it
  answers normally with its issues.
- **Later checks are not stopped.** When a check is async, Zod 4 starts the value's later checks without waiting for
  it, so a refinement after the rule runs whatever our answer is; the rule's issue lets later checks continue, as a
  refinement's does, and there is no `abort` option because it could not work.
- **One check, never retried.** `POST /v1/validate` with `{ email, timeout }` (the address trimmed, nothing else),
  `Authorization: Bearer <key>`, `User-Agent: email-validation-zod/1.1.11`, redirects never followed. The key goes only
  to `https://api.email-validation.org` or `https://api-eu.email-validation.org` (plain http only to `localhost`,
  `127.0.0.1` or `[::1]`, for a local stand-in); an `EV_BASE_URL` naming any other host sends nothing.
- **One check per address per parse, and a small memo.** Each rule keeps a memo: a check in flight is shared at once
  (two fields with the same address, two parses at the same time), and an answer is reused for **ten minutes**, for
  at most **500** addresses (the oldest out first). Why ten minutes: the schema is often parsed twice for one person
  (a tRPC input and then a server action, or the blur check through your endpoint and then the form's submit a few
  minutes later), and those should cost one credit, not two. An answer is reused for at most that time box; expired
  entries are dropped at the rule's next check (so with no later check, up to `maxEntries` addresses can stay in
  memory until then). While the endpoint runs your schema, it also holds the one address it was asked about, and for a
  schema that never ends, until the next check after two minutes.
  The memo is in this process's memory only and never global: `memo: createMemo({ ttlSeconds, maxEntries })` gives
  your own (share one between `deliverableEmail()` and `emailResult()`, or make one per request in a schema factory:
  `(memo = createMemo()) => z.object({ email: z.email().check(deliverableEmail({ memo })) })`). A check that could not
  be made, and an `unknown` result our side could not finish, are not kept: the next parse asks again. The domain's
  case never makes another address (the local part's may). The memo is keyed by the address alone: a memo shared by
  rules with different keys (accounts) or regions reuses one's answer for the other, so share one only between rules
  of the same account.
- **Which statuses refuse.** `invalid` (the mailbox cannot receive mail) and `disposable` (throwaway inboxes) by
  default; `catch_all` and `unknown` are usually real people and pass unless you add them. An `unknown` result whose
  reason is `timeout` or `internal_error` (our side could not finish) never refuses, even with `unknown` listed.
- **The issue.** One per refused value, at the value's path:

  ```ts
  {
    code: 'custom',
    message: 'This address cannot receive email. Please check it for typos.', // MESSAGES, or yours
    path: ['email'],
    params: {
      code: 'email_invalid',     // email_<status>, email_unavailable or email_not_an_address
      status: 'invalid',         // our status, or null
      reason: 'no_mailbox',      // our reason, or null
      didYouMean: null,          // the API's suggested correction of a likely typo, or null
      requestId: 'req_…',        // our request id, or null
    },
  }
  ```

  `isEmailIssue(issue)` finds it among a `ZodError`'s issues. It does not hold the address, also when the parse asks
  Zod for `reportInput`; but `didYouMean` is the API's suggested address (the person's local part with a corrected
  domain), so it is personal data too.
- **Fail open.** A check that cannot be made (no key, a base URL that is not ours, no answer within `clientTimeout`, a
  network error, any error answer such as `insufficient_credits`, `unauthorized`, `key_daily_cap`, a redirect, a 2xx
  that is not a result) adds no issue, so **the rule passes**, and logs one warning line: the reason, our error code,
  the HTTP status and the request id. With `failOpen: false` it adds an `email_unavailable` issue instead ("We could
  not check this address right now. Please try again in a moment."). A logger that throws or rejects never breaks a
  parse.
- **Pause after 429 and 503.** After a rate-limit or service-unavailable answer (not `key_daily_cap`), no check is sent
  until `Retry-After` has passed (seconds or an HTTP date; 30 seconds without one; at most 300), and the checks in the
  pause pass unchecked (`paused`, not logged again). One pause per rule.
- **Never logged.** No log line or error message of ours holds the address or the key: ours hold codes and request
  ids. The option errors name the option, never its value. Two things of yours can: an issue's `didYouMean` (and so
  a `ZodError`, whose `message` is its issues as JSON), and `emailResult()`'s data, which holds the API's result,
  address included. Do not log issues, a `ZodError` or that data whole if your logs must not hold addresses.

### Our status in your data: `emailResult()`

```ts
const signup = z.object({ email: z.email().transform(emailResult()) });
const { email } = await signup.parseAsync(body);
// email: { email, checked, status, reason, didYouMean, outcome: { checked, stopped, result, notChecked } }
```

A transform runs only after the schema before it passed, so the format check decides first here too (and the rule
also checks the issues it is given: Zod 4.0.0 still runs a transform after a failed format check). It takes the same
options and refuses the same way; with `stopStatuses: []` it only adds the data (a string over 254 characters or not
shaped `x@y` still gets `email_not_an_address`). `outcome.notChecked.why` says why there is no
result: `not_an_address`, `no_api_key`, `base_url_not_allowed`, `base_url_empty`, `timeout`, `network_error`,
`rate_limited`, `paused`, `api_error` (`code` is ours), `unexpected_response`, `internal_error`, or `missing` (no value,
unsent).

## The endpoint: `emailCheckHandler(schema, options?)`

`POST` with a JSON body `{ "email": "…" }`: `200 {"ok":true}` when the schema passes, or `200 {"ok":false, "code",
"message", "status", "reason", "did_you_mean"}` with the first issue (ours with our codes; another rule's as
`"code":"invalid_input"` with its message). When the address passes with no clear result (no check could be made, or it
is `unknown`), the answer is `200 {"ok":true,"checked":false}`: the browser rule then lets it pass, tells its `logger`
`not_checked_on_server`, keeps nothing (`peek()` stays `null`), and asks again at the next blur or submit. The endpoint
takes any Zod 4 schema (any Standard Schema); a schema without a rule of this package always gets `"checked":false` for
a pass, and so does one that changes more than the case of the address before the rule sees it (one that takes out a
`+tag`, for example). Everything else is refused before the schema runs, so it costs nothing: another method (405), a
body that is not `application/json` (415), over 1 KB (413), not JSON or without an `email` string (400), and a request
whose `Origin` is not the endpoint's own (by its `Host` header or URL) or one of `allowedOrigins` (403; a browser
always sends `Origin` with a POST). The handler adds no CORS headers and answers `OPTIONS` with 405, so a page on
another origin cannot call it from a browser (the `application/json` POST needs a preflight; the rule then passes):
`allowedOrigins` is for an origin the request's `Host` does not show (a proxy), or for when you add CORS for those
origins yourself.

The endpoint spends your credits for whoever calls it. The origin check stops other websites from using it from their
visitors' browsers, but a script outside a browser can send any `Origin`: rate-limit the route as you would a sign-up
form, and set a daily credit cap on the server key.

## Options

`deliverableEmail(options)` and `emailResult(options)`:

| Option | Default | What it does |
|---|---|---|
| `apiKey` | `EV_API_KEY` from `process.env`, read on each check | Your secret key, or a function that returns it (Workers bindings, a vault). |
| `baseUrl` | `EV_BASE_URL`, else `US_BASE_URL` | `US_BASE_URL` or `EU_BASE_URL` (EU data residency, the same key). `EV_BASE_URL` is read from `process.env` only: when the key comes from another place, pass `baseUrl: EU_BASE_URL` beside `apiKey` for the EU. An `EV_BASE_URL` that is set but empty or blank sends nothing (`base_url_empty`, and `failOpen` decides), never the US default. |
| `stopStatuses` | `['invalid', 'disposable']` | The statuses that refuse; `[]` refuses nothing. |
| `failOpen` | `true` | `false`: a check that cannot be made adds an `email_unavailable` issue. |
| `timeout` | `5` | Seconds our API may spend on the check, 5 to 15. |
| `clientTimeout` | `8`, or `timeout` + 3 when more | Seconds to wait for our answer, body included; above 0, at most 60. |
| `messages` | `MESSAGES` | Your sentences, by kind: a status, `unavailable`, `not_an_address`. |
| `memo` | its own: ten minutes, 500 addresses | A `createMemo()` to share, or one per request. |
| `logger` | `console` | Anything with `warn(message)`; `false` logs nothing. |
| `fetch` | the global `fetch` | A proxy's, or a test's stub; used as it is, never closed or replaced. |

`createEmailCheck(options)`: `endpoint` or `browserKey` (one of the two); with `browserKey`, `region`, `baseUrl`,
`stopStatuses`, `messages`, `timeout`; and `clientTimeout`, `logger` (default `false`), `fetch`. Every option is checked
when the rule is made: a mistake throws a `TypeError` then (at module load, usually), instead of letting addresses
through unchecked.

## Zod and React Hook Form versions

- **Zod `^4.6.6`**, classic (`zod`) and `zod/mini` (`zm.email().check(deliverableEmail())`), tested on 4.6.6 and
  4.6.7. The rule is a function for `.check()`, which both take; this package imports nothing of Zod, so it works with
  the Zod your app has.
- **Zod 3 is not supported**: its schemas have no `.check()`, and its refinements cannot see the issues raised before
  them, so "only after the format check" could not hold. A Zod 3 `superRefine(deliverableEmail())` rejects the parse
  with a `TypeError` saying to use Zod 4's `.check()`.
- **React Hook Form `^7.55.0`** (the range `@hookform/resolvers` 7 needs), tested on 7.91.0 (and once on 7.55.0) with
  `@hookform/resolvers` 7.0.2 and React 19.3.1. The browser part uses only what `register()` returns and the `submit` event of the field's
  form; it imports neither React nor React Hook Form.

**Have a Zod 4 older than 4.6.6? Update it: `npm install zod@4`.** Older versions have [published
weaknesses](https://osv.dev/vulnerability/GHSA-mrhx-c7xc-m3w5) of high severity, in Zod itself and not in this
package.

## Cost

Each completed check costs one credit; `unknown` results, malformed addresses and the test addresses on
`sandbox.email-validation.org` are free. A value the format check refused is never sent. The memo makes one check of an
address within ten minutes (per rule, or per memo you share); after that, or in another process, it is checked again.
The browser rule asks once per distinct address per page, again only after no clear result or 24 hours later, and
through your endpoint it shares the server rule's memo. A check that ended on your side before our answer came may have
cost its credit, and asking again can cost another.

## Licence

MIT: see [LICENSE](LICENSE) (copyright Email Validation LLC).
