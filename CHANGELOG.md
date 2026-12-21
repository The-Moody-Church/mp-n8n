# Changelog

## 0.4.0 — 2026-12-21

### Fixed

- **SMS sends no longer fail with an opaque HTTP 500** (#11). The Text Phone Number ID lived under Additional Options with a default of 0, and the payload builder dropped it when falsy, so every SMS left on the defaults went out without `TextPhoneNumberId` and MP answered `500: Property 'TextPhoneNumberId' is required and must be populated`. SMS now has a top-level **SMS Number** field (a dropdown of active `dp_SMS_Numbers`, default first, or a typed ID), and the node refuses an SMS without a valid number before sending. Saved SMS nodes that set the number under Additional Options keep working: that option stays, marked deprecated, and is used when SMS Number is empty. SMS Number is not flagged `required` in the editor, because n8n blocks a node with a required-parameter issue from running, which would stop those older nodes. A test runs saved parameters through n8n's own `NodeHelpers.getNodeParameters` to pin this.
- **SMS text goes where MP reads it.** MP delivers the `Subject` as the SMS text, while the node labelled Subject an email subject line and Body as "HTML supported". For SMS the form now shows one **Message Text** field (max 500 characters, the `dp_Communications.Subject` width) and sends it as both `Subject` and `Body`. Reply-To is optional for SMS and defaults to From; Is Bulk Email is email-only.
- **Clear errors instead of MP 500s** for an Author User ID, From Contact ID or (Email) Reply-To Contact ID that is not a positive whole number, and for a Communication Type set by expression to anything but `Email`/`SMS`. Messages are fixed text that never echoes the value. The invalid-recipient error now names the entry's position (`entry 2 is not`) instead of repeating its value. Email values are validated but sent exactly as supplied, so Email payloads are unchanged.

### Added

- **Send To Contact Parents** option on Communication → Send (`SendToContactParents`, maps to `dp_Communications.Send_To_Parents`).
- `tests/communication.test.ts`: payload rules, plus end-to-end tests that pass saved node parameters through n8n's parameter normalization, including the live Mandated Reporter Email node's shape and a pre-0.4.0 SMS node.
- Postman: separate **Send Email** and **Send SMS** requests.
- The SMS Number dropdown explains a refused read: the API client's user needs read access to MP's **Outbound SMS Numbers** page (`dp_SMS_Numbers`), or the number can be entered By ID. README Prerequisites documents the grant, and the Mass Text Quota the API client's user needs (MP checks it against that user, not the Author User ID).

### Changed

- **n8n 3.x readiness (build tooling only; no runtime change).** `@n8n/node-cli` is pinned to `0.58.9` instead of `"*"`, so a lockfile refresh can't pull new lint rules that fail CI. `@types/node` is now a direct devDependency instead of arriving through node-cli's dependencies. Fixes for the newer lint rules:
  - The node's error handler no longer re-throws the caught value as-is. A `NodeOperationError` keeps its identity, with the item index set. Any other error is wrapped in a `NodeOperationError`.
  - Removed stale `eslint-disable` lines from `tests/`.
  - The Get Many action reads "Get many records from a table".
  - `package.json` `author` has an email.
- Docs and the Table Name hint reflect MP's November 2–3, 2026 **Sent Message Archive**: `dp_Communication_Messages` now holds only unsent messages, and sent ones are in `dp_Communication_Messages_Archived`. The README explains how to check delivery after a Send.

## 0.3.0 — 2026-08-26

### Fixed

- **File → Get was broken: it always threw `ERR_INVALID_ARG_TYPE`.** `mpApiRequestBinary` requested `returnFullResponse: true`, so n8n's `httpRequest` resolved to a `{ body, headers, statusCode, statusMessage }` envelope while the transport cast it to `Buffer` and the node then called `Buffer.from(<envelope object>)`, which throws. Nothing consumed the envelope's headers or status, so the option is simply removed and the helper now resolves to the actual file Buffer. No test could have caught it — the `httpRequest` helper is typed `Promise<any>`, which let the cast compile silently.
- **Expired-token retry now sees MP's 500/IDX10223 error body.** `isTokenExpiredError` looked for the response body at `error.cause.response.data`, but `helpers.httpRequest` rethrows the raw AxiosError with the body at `error.response.data` — so the IDX10223 detection never fired and only the 401 path triggered a retry. The check now reads both shapes and decodes Buffer bodies (from binary requests) before matching.

### Added

- **File → Upload** (`POST /files/{table}/{recordId}`): attach one or more files to any MP record, replacing raw HTTP Request nodes for MP uploads. Table picker reuses the dynamic table dropdown; comma-separated **Input Binary Field** names upload multiple files in one request as multipart parts `file-0`, `file-1`, …; **Additional Fields** cover `$description` (applies to every file in the request), `$default` (set as default image), `$longestDimension` (server-side image resize), and Audit User ID → `$userId` (note: the `/files` endpoints use `$userId` for audit attribution, unlike `$User` on `/tables` writes). Emits one item per returned FileDescription, surfacing `FileId` and `UniqueFileId`. All four query params verified against live MP, including multi-file behavior and the 200×160→64px resize.
- **File → Get Many** (`GET /files/{table}/{recordId}`): list file attachment metadata for a record, with a **Default Only** toggle (`$default=true`). Returns metadata only — pair with File → Get and the returned `UniqueFileId` to download content.
- **Hand-rolled multipart encoder** (`shared/multipart.ts`): the community-nodes import allowlist bans the `form-data` package, so the multipart body is encoded into a Buffer directly (boundary from `node:crypto`, WHATWG-style escaping of workflow-controlled filenames as a header-injection guard, per-part Content-Type validation). A Buffer body also replays safely on the expired-token retry, unlike the streams n8n's HTTP Request node re-uses under filesystem/S3 binary mode. Uploads are size-checked against MP's ~20 MB request limit before sending.
- **Transport tests**: `tests/multipart.test.ts` pins the encoder's framing byte-for-byte; `tests/transport.test.ts` pins `buildQueryString`'s skip semantics and the widened `isTokenExpiredError` (both now exported for tests).

## 0.2.1 — 2026-08-03

### Fixed

- **Deterministic pagination on Get Many.** Multi-page fetches previously paged with `$top`/`$skip` and no enforced `$orderby`. SQL Server gives no ordering guarantee without an `ORDER BY`, and MP evaluates each page request independently — so results over 1000 rows could silently duplicate rows on one page and drop them from another (the count looked right; the data was wrong). Get Many now appends the table's primary key to `$orderby` as a sort tiebreaker on every page request, including manual `$skip` offset windows (whose contents are equally undefined without a total order, even when `$top` fits in a single batch). The PK is discovered from a `$top=1` default-select probe (first column in schema order), cached per execution, skipped when it already appears in the sort, and qualified with the table name so FK-join queries stay unambiguous.
- **Stored procedure results now emit rows, not result sets.** `/procs/{name}` always returns an array of result sets (`[[...rows], [...rows]]`), even for single-result-set procs. Execute previously passed that envelope straight through, so every emitted item's `json` was an entire result-set array instead of a row object.

### Added

- **Result Set Handling** option on Stored Procedure → Execute: **First Result Set** (default, one item per row of result set 0), **All Result Sets (Flattened)** (one item per row across all result sets, annotated with `_resultSetIndex`), **All Result Sets (Grouped)** (one item per result set: `{ resultSetIndex, rows }`). Non-envelope responses (error bodies, older MP versions) fall back to plain record handling instead of throwing.
- **`@` auto-prefix on stored procedure parameter names** — `{ "ContactID": 1 }` and `{ "@ContactID": 1 }` both work now. Parameters must be a JSON object (clear error otherwise), and expressions that resolve to an object are accepted directly.
- **Guard for grouped multi-page queries**: with `$groupby`, `$having`, aggregate functions in `$select`, or `$distinct` + `$select`, the PK tiebreaker can't legally be applied — if such a query spans multiple pages without a user-supplied `$orderby`, Get Many now stops with a clear error instead of returning nondeterministically-ordered pages.
- **Unit test suite** (vitest): `npm test`. Tests now gate the Release workflow alongside lint and build.

## 0.2.0 — 2026-05-06

- Internal node name renamed to `ministryPlatformTmc` and credential name to `ministryPlatformTmcApi` (displayName "Ministry Platform (Moody)"), so this package can be installed alongside ACST's official `n8n-nodes-ministryplatform`.

## 0.1.0 — 2026-05-06

- Initial release: Table Get Many / Get / Create / Update / Delete (single + bulk), Stored Procedure List / Execute, Communication Send (email/SMS), File Get (binary + thumbnail).
- Dropdown-driven UI: table/procedure pickers, GUI filter/column/sort builders, dynamic field mapping.
- Proactive OAuth2 token cache with expired-token retry (401 and MP's 500-with-IDX10223).
- Auto-pagination in 1000-row batches; automatic `POST /tables/{table}/get` fallback for URLs over the ~4096-char IIS limit; column auto-qualification against the selected table.
