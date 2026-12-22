# Project Status

## Current State (2026-12-21)
- **Deployed 2026-12-21: 0.4.0** released to npm `latest` via the Release workflow (dry run first, then Trusted Publishing; GitHub release v0.4.0). TMC1 (n8n 2.48.4) updated through the n8n UI: pin `0.3.0` → `0.4.0`, and the running n8n served the 0.4.0 node description at once, so no container restart was needed. **Confirmed in production 2026-12-22**: the Mandated Reporter run (execution 78371, success) sent through 0.4.0's Send Expiring Soon Email step, creating Communication 63302 (Email, Author 4472, Status ReadyToSend), with the same payload as under 0.3.0. Send MDR Expired Email had no one to send to that day. The local test n8n holding a copy of the production credential was deleted.
- **SMS send fixed (#11, merged in #12).** An SMS left on the defaults went out without `TextPhoneNumberId` and MP answered with an opaque HTTP 500. Communication → Send now has a required top-level **SMS Number** field (`dp_SMS_Numbers` dropdown, default first, or a typed ID) and refuses an invalid SMS before sending. The legacy Additional Options option stays (deprecated) so pre-0.4.0 SMS nodes keep their number; SMS Number is therefore not flagged `required` in the editor. SMS text is one **Message Text** field, sent as both `Subject` and `Body` (MP delivers the Subject), max 500 characters. Reply-To defaults to From for SMS; Is Bulk Email is email-only. New **Send To Contact Parents** option. Payload rules live in the pure helper `shared/communication.ts` (tests in `tests/communication.test.ts`; suite now 114 tests).
- **No node version bump.** A read-only scan of the 11 live n8n workflows using this node found Communication → Send only in "Mandated Reporter" (two Email nodes, typeVersion 1). Their payload is pinned by a regression test. "My workflow 2" has MCP access off and was not inspected.
- **MP Nov 2-3, 2026 Sent Message Archive**: `dp_Communication_Messages` now holds only unsent messages; sent ones are in `dp_Communication_Messages_Archived`. `POST /communications` is unchanged. README, the Table Name hint and CLAUDE.md are updated.
- **SMS Number dropdown verified live (2026-12-21)** with the production n8n credential, read-only. At first MP refused the read (`User 'PowerAutomate' does not have access to the table`). The API client's user needed read access to the **Outbound SMS Numbers** page, which is how MP's GUI names `dp_SMS_Numbers`. After that was granted, the dropdown listed `Twilio MP Main` (ID 1, default). The dropdown now explains a refused read and points to By ID; README Prerequisites documents the grant.
- **Smoke-tested in a local n8n 2.48.4** (TMC1's version) with the production credential: Table → Get Many worked, and an SMS with no number was refused before any request.
- **Real SMS sent and delivered (2026-12-21)**, approved by the owner, to their own contact through the local n8n: Communication 63290, Sent 4 s later, 1 segment, row in `dp_Communication_Messages_Archived` and none in `dp_Communication_Messages`. The first two attempts were refused by MP with `exceeds the quota for the current user (0 messages)`, once with the owner and once with Church Administrator (user 5) as author: the **Mass Text Quota** is checked against the API client's user (`PowerAutomate`, 4472), not the author. The owner set that user's quota to 50. README Prerequisites documents both SMS requirements.
- **n8n 3.x readiness** (#13): no runtime changes needed. Pinned `@n8n/node-cli` 0.58.9, added `@types/node`, fixed the newer lint rules' errors. n8n 3.x went stable with 3.6.8 on 2026-12-18 (npm `latest` is still 2.x, so `npm run dev` is unaffected); **TMC1 upgraded to n8n 3.6.8 on 2026-12-22** (via 2.50.17 for the Migration Report, which was clean; trial on an isolated copy first). All 15 active workflows re-activated, the 0.4.0 package loaded, and scheduled runs succeeded right after the switch. Details and backups in `docs/ideas.md`.

## Earlier (2026-08-26)
- **File → Upload + File → Get Many** added (0.3.0): native multipart upload to `POST /files/{table}/{recordId}` (multi-file via comma-separated binary fields, `$description`/`$default`/`$longestDimension`/`$userId`) and metadata listing via `GET /files/{table}/{recordId}` (optional `$default`). Multipart body is hand-encoded into a Buffer in `shared/multipart.ts` — the community-nodes import allowlist bans the `form-data` package. All params verified against live MP on a scratch Contacts record (multi-file `$description` sharing, `IsDefaultImage`, 200×160→64px resize; `$userId` accepted but audit attribution unverifiable — the API user can't read `dp_Files`).
- **File → Get bug fixed**: `mpApiRequestBinary` set `returnFullResponse: true` and cast the response envelope to Buffer, so every File → Get threw `ERR_INVALID_ARG_TYPE`. Also fixed: `isTokenExpiredError` never saw MP's 500/IDX10223 body (it read `cause.response.data`; AxiosErrors carry it at `response.data`), so the expired-token retry only fired on 401s.
- **Contract source**: the live tenant swagger (`{baseUrl}/ministryplatformapi/swagger/docs/v1`) documents the `/files` endpoints that both the repo's ACST spec and the PowerAutomate connector spec lack — it settled `$userId` (files audit) vs `$User` (tables write audit) vs Query Options `$userId` (Global Filter on reads).
- Test suite now 71 tests across `shared/pagination.ts`, `shared/procedureResults.ts`, `shared/multipart.ts`, and `shared/transport.ts` (`buildQueryString` + `isTokenExpiredError` exported for tests).
- Purpose: workflow ezq1Omm71ACQjxtw ("Mandated Reporter IL Certification Intake") uploaded via a raw HTTP Request node with free-text `nodeCredentialType` — the last raw HTTP node pointed at MP, silently broken once by the a70f187 credential rename.
- **Deployed 2026-08-26**: 0.3.0 released to npm `latest` via the Release workflow (Trusted Publishing); TMC1 updated through the n8n UI (pin rewrote `^0.2.1` → `0.3.0`, no EACCES this time) + container restart. The raw HTTP upload node in ezq1Omm71ACQjxtw was swapped for native File → Upload via SQL on `workflow_entity.nodes` + the `workflow_history` draft row (same node id/name, so wiring and retryOnFail×3 survive; `$description` expression copied verbatim; the stale `ministryPlatformApi` credential leftover is gone). Runtime-verified in the live n8n with a scratch workflow + scratch contact (both removed after): File → Get downloads a 370 KB PDF under filesystem-v2 binary mode (it threw before 0.3.0), Get Many lists it, and Upload round-tripped the same PDF byte-identical (FileSize 370193) through `getBinaryDataBuffer` → hand-encoded multipart → `helpers.httpRequest` Buffer body — the exact production shape. **Confirmed in production the same day**: an end-to-end Mandated Reporter form submission ran the full workflow through the swapped native node — Create Participant Certification → File → Upload attached the 696 KB certificate PDF with the dated description (execution 26500, success).

## Earlier (2026-07-29)
- **Deterministic pagination**: Get Many appends the table's PK to `$orderby` as a sort tiebreaker on multi-page fetches (probed via `$top=1` default-select, cached per execution, skipped when already present, table-qualified via the auto-qualifier). Grouped/aggregate/distinct+select queries can't take the tiebreaker — they now throw a clear error when they span pages without a user `$orderby`, instead of silently returning duplicated/missing rows.
- **Stored Procedure Execute fixed**: unwraps MP's array-of-result-sets envelope via a new Result Set Handling option (First Result Set default / All Flattened with `_resultSetIndex` / All Grouped). `@` auto-prefix on parameter names; parameters validated as a JSON object; expression-produced objects accepted.
- **Unit tests**: vitest suite in `tests/` (53 tests over the pure helpers `shared/pagination.ts` + `shared/procedureResults.ts`); `npm test` gates the Release workflow. Note: n8n strict mode forbids modifying `eslint.config.mjs`, so test files carry a file-level eslint-disable for the community-nodes import allowlist.
- Version bumped to 0.2.0 (unpublished); `CHANGELOG.md` added.

## Earlier (2026-05-06)
- v0.2.0 renames internal node `name` to `ministryPlatformTmc` and credential `name` to `ministryPlatformTmcApi` so the package can be installed alongside the official `n8n-nodes-ministryplatform` (ACST) for side-by-side comparison
- displayName updated to "Ministry Platform (Moody)" / "Ministry Platform (Moody) API" so users distinguish the two packages in the editor and Credentials list
- Note: credentials are NOT shared between packages — each MP package has its own credential type. Configure both with the same Client ID / Secret values to use both side-by-side.

## Earlier (2026-04-30)
- v0.1.1-beta.1 base + fixes for URL encoding, error visibility, and SQL ambiguity (deployed dist/ to TMC1 n8n instance pending new release tag)
- Manual URL builder with `encodeURIComponent` keys+values (matches Swagger encoding) — replaces axios's default which left `$`, `,`, and `.` unencoded and broke some FK-join shapes
- MP error response body now surfaces in n8n error messages (e.g. `MP GET /tables/X failed (HTTP 500): Ambiguous column name 'Y'`)
- Auto-qualifier prefixes bare column references in `$filter` / `$orderby` / `$groupby` / `$having` with the selected table name (skips already-prefixed identifiers, SQL keywords, function calls, AS aliases, string literals). `$select` deliberately untouched — MP routes bare columns flexibly across joined tables
- Drops `Content-Type: application/json` from GET requests (mirrors mp-charts production code)
- Proactive token cache replaces n8n preAuthentication (fixes MP 500-for-expired-token bug)
- GUI builders for Filter, Columns to Return, and Sort By on Get Many
- Auto-pagination always on; $top respected as max record limit
- Postman collection added for direct API testing (all endpoints + auto-save token)
- Build and lint pass clean on n8n strict mode

## Deployed Operations
- Table: Get Many (filter/select/sort builders, auto-pagination, POST fallback), Get, Create, Update, Delete (single + bulk)
- Stored Procedure: List (with $search), Execute
- Communication: Send (Email/SMS; SMS requires an SMS Number since the #11 fix)
- File: Get (binary download with thumbnail), Get Many (metadata listing, optional default-only), Upload (multipart, multi-file, description/default/resize/audit params)

## Known Limitations
- Field mapping dropdown empty for tables with no records (use Manual mode)
- Columns to Return (multiOptions) requires close/reopen after selecting table to populate
- All operations shown regardless of per-table permissions (403 error explains what to fix)

## Released (2026-08-03)
- **0.2.1 is stable** (npm dist-tag `latest`; promoted from `0.2.1-beta.1` after a 5-day soak). TMC1's n8n runs the npm-managed 0.2.1.
- The old pre-rename `n8n-nodes-ministry-platform` package is fully retired from TMC1: all 5 dependent production workflows (17 nodes) were migrated to `ministryPlatformTmc` + the "Ministry Platform (Moody) account" credential via DB migration of the `workflow_history` draft rows + republish. See the 2026-07-29 session doc.

## Next Steps
- Live-MP smoke of the 0.2.1 fixes: a >1000-row Get Many (e.g. Contacts) and a multi-result-set proc via Execute.
- Implement Custom API Call operation
- Test POST /tables/{table}/get fallback with large filter
