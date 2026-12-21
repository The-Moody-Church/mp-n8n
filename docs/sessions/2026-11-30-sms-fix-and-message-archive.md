# 2026-11-30 — SMS send fix (#11) and MP's Sent Message Archive

## Prompt
The owner asked us to check whether MP's schema changed "around communications and messages", pointing at the August 2026 release notes and a fresh SQLDox schema dump (2026-11-05). They also suspected the SMS bug fixed in the sibling apps applied here.

## Findings
- **The schema change is MP's November 2-3, 2026 release, not August.** `dp_Communication_Messages` now holds only unsent messages. Sent ones move at send time to `dp_Communication_Messages_Archived` (FK `Original_Communication_ID`, no `Body` column). A migration of historical sent messages was scheduled for about Nov 16. Templates and Communication records did not change, so `POST /communications` is unaffected. The August `#schema-0` section only covers Widgets and three deprecated User/Congregation fields. August also added `dp_SMS_Numbers.Sender_Label` and a texting character limit set per security role.
- **The message-type half of the sibling fix was already right here.** In mp-charts #220 / mp-senior-care #103 the type list held `'Text'`/`'Letter'`, which MP's enum doesn't have. This node only offers `Email`/`SMS`.
- **The required-number half was not (issue #11).** `TextPhoneNumberId` sat under Additional Options with a default of 0, and the payload builder dropped it when falsy, so MP answered `500: Property 'TextPhoneNumberId' is required and must be populated`.
- **MP delivers the Subject as the SMS text.** Sources: the ACST swagger description, and tmc-app's live test plus its production payload (Subject = Body = the text). Whether MP ever uses Body for SMS is unverified, so the node sends both.
- **Live blast radius** (read-only n8n MCP scan): of the 11 workflows using this node, only "Mandated Reporter" (`ENb9AVrYgJIdL64R`) uses Communication → Send. It has two Email nodes, typeVersion 1, with `communicationType` unset and `additionalOptions: {}`. There are no SMS nodes. "My workflow 2" (`KGdEJMhuw7SOo1SP`) has MCP access off and was not inspected.

## Changes
- New `shared/communication.ts`, a pure payload builder with fixed, non-echoing error messages:
  - Type must be Email or SMS.
  - Author, From and (Email) Reply-To must be positive whole numbers; expression strings are coerced.
  - SMS requires a number, from the top-level field or the legacy collection.
  - SMS text is sent as Subject and Body, max 500 characters; Reply-To defaults to From; no IsBulkEmail.
  - SendToContactParents is sent only when set.
- `send.ts`:
  - SMS Number resource locator: a list via the new `listSearch/getSmsNumbers.ts`, or an ID.
  - Per-type fields: Email gets Subject, Body and a required Reply-To. SMS gets Message Text and an optional Reply-To.
  - Is Bulk Email shows for Email only. New Send To Contact Parents option. The legacy number option is removed from the UI.
- No node version bump: parameter names and the Email default are unchanged.
- Docs: README (SMS steps, "Checking delivery after Send"), CLAUDE.md quirks, Table Name hint, CHANGELOG (Unreleased), ideas backlog (`/texts`, `/messages`, attachments, StartDate time zone, empty column pickers), Postman Send Email / Send SMS.

## Review
An independent review (3 reviewers, each finding adversarially verified) confirmed 5 issues in the first draft. All were fixed:
1. Removing the legacy Additional Options option made n8n strip the saved value before `execute()` (`Workflow` constructor → `NodeHelpers.getNodeParameters`), so the fallback was dead. The option was restored as deprecated, the required flag came off SMS Number (a required-parameter issue blocks execution), and an end-to-end test was added (mutation-checked: it fails without the option).
2. Email values were coerced to numbers (`"4472"` became `4472`). They now pass through unchanged.
3. The try/catch also wrapped parameter reads, which flattened expression errors. Reads now happen before the try, in `readCommunicationInput`.
4. The invalid-recipient error repeated the bad value. It now reports the position.
5. The docs said the Swagger marks `TextPhoneNumberId` optional. It says "Required for SMS" in the description but leaves the field out of the schema's `required` list.

## Verification
- `npm test` passes 114 tests; `npm run lint` and `npm run build` are clean (node-cli 0.23.1).
- Not yet done:
  - SMS Number dropdown against live MP.
  - A real test SMS to a staff contact (needs the owner's explicit approval).
  - Confirming the next Mandated Reporter email run after deploy.

## Follow-up (2026-12-21)
- Tested with the production n8n credential (exported from TMC1 into a throwaway local n8n 2.48.4; plaintext copies deleted after each use). Read-only: nothing was sent and nothing changed in MP or on TMC1.
- The SMS Number dropdown first failed: MP answered `User 'PowerAutomate' does not have access to the table or table does not exist.` The owner gave the API client's user read access to the **Outbound SMS Numbers** page (MP's GUI name for `dp_SMS_Numbers`), and the dropdown then listed `Twilio MP Main` (ID 1, default).
- Added: the dropdown turns that refusal into a message naming the Outbound SMS Numbers page and By ID mode (`isNoTableAccessError`, tests through the real transport). README Prerequisites documents the grant.
- Local n8n smoke test: Table → Get Many on `Contact_Statuses` succeeded; an SMS with no number was refused in 12 ms, before any request. Custom-folder nodes load as `CUSTOM.ministryPlatformTmc`.
- Live SMS test (owner-approved, to the owner's own contact 221795, from number 1):
  - Author 134 (owner) and then author 5 (Church Administrator): both refused, `The total number of texts (1 messages) exceeds the quota for the current user (0 messages)`. Nothing was created. The payload itself was accepted, so the #11 fix holds.
  - MP's docs (Security Role Fields, Email & Text Quotas, Care Connect setup): **Mass Text Quota** is 0 on every role at install, and the API user's role needs one. Texts from the MP GUI by user 134 were going out, so the check is on the API client's user (`PowerAutomate`, 4472), not the author.
  - The owner set PowerAutomate's quota to 50. The resend created Communication 63290 (ReadyToSend, Subject = Body = the text), Sent 4 s later, 1 segment, archived immediately.
  - Emails were unaffected throughout: Mandated Reporter runs succeeded daily, and PowerAutomate-authored Communications continued (334 Oct, 318 Nov, 168 Dec to date).

## n8n 3.x (researched this session; separate PR)
- No runtime code changes are needed. The node type-checks against n8n-workflow 3.4.1 and uses no removed API.
- Required before or around the TMC1 upgrade:
  - Keep `N8N_UNVERIFIED_PACKAGES_ENABLED=true`: 3.0 defaults it to false, and the package is unverified.
  - Pin `@n8n/node-cli` to a version whose `dev` runs Docker.
  - Fix the two lint errors newer node-cli reports (bare re-throw, author email).
  - Add `@types/node`.
