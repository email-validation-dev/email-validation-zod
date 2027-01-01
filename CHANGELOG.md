# Changelog

All notable changes to `@email-validation/zod`. Semantic Versioning.

## [1.1.11] - 2027-01-01

- The instructions in the download now install the package from npm. No change in the code. Please update to
  1.1.11.

## [1.1.10] - 2026-12-30

- Security fixes. Please add `method="post"` to your own form.

## [1.1.9] - 2026-12-29

- When a key that is not a browser key stands in the page, the console message now says what to do: take it out, then
  revoke it or roll it with “Stop the old key now”.

## [1.1.8] - 2026-12-26

- Security fixes. Please update to 1.1.8.
- In the browser, an answer is kept for 24 hours at most. After that, the next blur or submit checks the address again.

## [1.1.7] - 2026-12-25

- No change in the code.

## [1.1.6] - 2026-12-25

- Security fixes. Please update to 1.1.6.

## [1.1.5] - 2026-12-24

- Fixes. Please update to 1.1.5.

## [1.1.4] - 2026-12-24

- The browser's console now says when addresses are not checked because of the API key or the credits.

## [1.1.3] - 2026-12-22

### Security

- Security fixes. Please update to 1.1.3.

## [1.1.2] - 2026-12-22

### Security

- Security fixes. Please update to 1.1.2.

## [1.1.1] - 2026-12-22

### Security

- Security fixes. Please update to 1.1.1.

### Changed

- Needs Zod 4.6.6 or later: the peer range is `^4.6.6` (was `^4.0.0`). On an older one, run `npm install zod@4`. This
  package's code is unchanged.

## [1.1.0] - 2026-12-19

### Security

- Security fixes. Please update to 1.1.0. With an `EV_BASE_URL` that is set but empty or blank no check is made, and
  `failOpen` decides: unset it or give an endpoint. New `notChecked.why` value: `base_url_empty`.

## [1.0.0] - 2026-12-06

First version.

- `deliverableEmail(options)`: a Zod 4 check for `.check()` (classic `zod` and `zod/mini`, 4.0 or later). It runs
  only for a value no earlier check of the schema failed (the format check decides first; nothing is sent for a value
  it refused), sends one `POST /v1/validate` per address with the secret key from `EV_API_KEY` (or `apiKey`), and adds
  one `custom` issue for the statuses in `stopStatuses` (`invalid` and `disposable` by default) with `params`
  `{ code, status, reason, didYouMean, requestId }`, not the address (`didYouMean` is the API's suggested one). Async: a sync `parse()` that reaches it throws
  Zod's own "Use .parseAsync() instead." error.
- One check per address per parse: each rule's memo shares a check in flight and keeps an answer for ten minutes, at
  most 500 addresses (`createMemo()` for your own, shared or per request); it never keeps a check that could not be
  made or an `unknown` our side could not finish.
- `emailResult(options)`: a transform that puts our status, reason and typo suggestion into the parsed data, with the
  same refusals (`stopStatuses: []` for data only).
- Fails open: a check that cannot be made adds no issue (the rule passes) and logs one line with codes only;
  `failOpen: false` adds an `email_unavailable` issue. A pause after 429 and 503. Timeouts bounded (`timeout` 5 to 15,
  `clientTimeout` at most 60 seconds). The key only to our two API origins; redirects never followed.
- `emailCheckHandler(schema, options)`: a `(Request) => Response` endpoint around your server schema for the browser,
  refusing other methods, other web origins, non-JSON and oversized bodies before the schema runs.
- `@email-validation/zod/react-hook-form`: `createEmailCheck({ endpoint })` or `({ browserKey })`, a rule for a
  `zodResolver` schema (`.check(emailCheck.check)`) or a field's `validate`, and `register()` to wrap the field: it
  checks on leaving the field or submitting its form, never on a keystroke, once per distinct address per page, and
  passes on anything that is not an answer. A key that is not a browser key sends nothing. `peek()` for the typo
  suggestion. Imports neither React nor React Hook Form.
- Passes no value (null, undefined, blank), so optional fields stay optional; a sync `parse()` of a value an earlier
  check refused answers normally.
- Tested with Zod 4.0.0 and 4.6.7, React Hook Form 7.91.0, `@hookform/resolvers` 7.0.2 and React 19.3.1 in happy-dom.
