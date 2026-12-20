ls -lh /c/Users/HP/rims-v2-upload/rims-app-49830b7d.tar.gz /c/Users/HP/rims-v2-upload/frontend-dist.tar.gz

# Live test of demo.rims.com.ng (18 Dec 2026)

Status: complete. Testing and clean-up finished on 18 Dec 2026.

- Site: `https://demo.rims.com.ng`, API `https://demo.rims.com.ng/api/v1`
- Live code: includes `45d49767` (perf branch): the container answers photo requests with
  `X-Photo-Cache: HIT`, which only that commit adds.
- Tester: Claude in the desktop app's browser pane, signed in as the admin `John Doe`, viewport
  1366x900 unless stated, plus a 375 px mobile pass.
- Test files: small PDF, JPG, PNG, a 6 MB PDF, a `.txt`, an empty PDF, and a `.pdf` that is really
  binary junk.
- Every record created is labelled `QA-TEST` and is listed under "Clean-up" at the end.

## Summary

| Severity                                | Count | IDs                                         |
| --------------------------------------- | ----- | ------------------------------------------- |
| Blocker                                 | 2     | B1, D9                                      |
| High                                    | 2     | D1, D8                                      |
| Medium                                  | 11    | D2, D3, D4, D5, S1, S2, A7, A12, P1, P4, O2 |
| Low                                     | 15    | D6, D7, S3, A1–A6, A8, A9, P2, P3, P5, O1  |
| Intentional (owner decision, no change) | 4     | S5, S4, A10, A11                            |

The owner confirmed on 18 Dec 2026 that S5, S4, A10 and A11 are intentional for now. They stay
in the report for the record, marked "Intentional", and are not on the fix list.

Fix first:

1. B1: the Add Qualification crash. This is the "500" reported on the staff portal.
2. D9: encrypted staff details were stored as plain text and can't be read.
3. D8: IPPIS is missing, which blocks first-time setup and public complaints.
4. D1: gender values.

## Fix status

Fixed in code on 18 Dec 2026, on branch `perf/demo-server-capacity`: not committed or deployed
yet. Everything except the four intentional items is covered below. Server steps are in `deploy/demo-server/README.md`, step 12.

| Finding        | Change                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| -------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| B1             | `CertificateField.tsx` and `StaffDocumentFormFields.tsx` import the icons as `FileIcon` / `ImageIcon`. `Dashboard.tsx` imports `MapIcon`. A lint rule in `eslint.config.js` now refuses lucide icons named like browser built-ins.                                                                                                                                                                                                                                                                                                    |
| D9             | New `rims:repair-staff-data` command encrypts the plain-text values in place. The migration (`RimsMigrationService::mapStaffData`) now encrypts those columns before its raw insert.                                                                                                                                                                                                                                                                                                                                                            |
| D8             | The same command copies IPPIS into `staff.ippis` and leaves numbers shared by several staff empty. The migration now fills `staff.ippis` too.                                                                                                                                                                                                                                                                                                                                                                                                   |
| D1             | The same command changes `M`/`male` → `Male` and `F`/`female` → `Female`. The migration now writes those values.                                                                                                                                                                                                                                                                                                                                                                                                                      |
| A12            | `StaffService::update` deletes the replaced photo, and `delete` deletes the staff member's photo, document and certificate files. Both delete only after the database change commits.                                                                                                                                                                                                                                                                                                                                                           |
| A7             | `StaffController::store`/`update` turn a failed photo or certificate upload into a 422 on that field, with no change request, and remove files already stored in that request.                                                                                                                                                                                                                                                                                                                                                                  |
| O2             | `docker/start.sh` gives `storage` and `bootstrap/cache` to `www-data` after the root Artisan steps, and runs the queue worker as `www-data`. Takes effect on rebuild.                                                                                                                                                                                                                                                                                                                                                                     |
| S3             | `ChangeRequest::toArray` shows password fields as `(set)`. The stored request keeps the hash.                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| A6             | Document and certificate images stay JPEG/PNG (re-encoded smaller only when that helps). Only photos become WebP (`config/uploads.php`, `format`).                                                                                                                                                                                                                                                                                                                                                                                              |
| P5             | The stored size comes from the upload, not a second read from the CDN.                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| S1             | The public ID card (`/staff/id-card/{no}`) needs `?code=`, an HMAC of the service number with `APP_KEY`. The printed QR carries it. Without it, or with a wrong one, the answer is the same 404 as for an unknown number. Throttle 30/min. **Cards printed before the update stop verifying. Changing `APP_KEY` breaks every card.**                                                                                                                                                                                                  |
| S2             | New permission `staff.export_sensitive` (super-admin only by default). Without it, exports leave out NIN, BVN, addresses, pension, bank and next of kin. Every export is logged.                                                                                                                                                                                                                                                                                                                                                                  |
| P4             | New `GET /staff/export/csv` writes the CSV on the server, 1,000 staff at a time, reading only the exported columns (~3.5 s per 5,000 staff locally with every encrypted field filled, so about 25 s for all, under PHP-FPM's 60 s limit). Numbers with a leading zero are written so Excel keeps them, and formula-like text is neutralised. The directory's Export button uses it. **The file is now CSV, not .xlsx.** The old JSON `GET /staff/export` is still there but unused (also limited by S2); remove it once nothing calls it. |
| P1             | `auth/session` counts as fresh for 1 minute and refreshes every 10 minutes. Badge polls: Help Desk every 2 min, admin Approvals every 2 min, a staff member's own pending count every 5 min, none while the tab is hidden.                                                                                                                                                                                                                                                                                                                        |
| P2             | The unread count is cached per user for 60 s. Any change to a ticket, message or read marker invalidates it (`ComplaintUnreadCache`).                                                                                                                                                                                                                                                                                                                                                                                                             |
| P3             | The LGA breakdown returns the top 30 plus one "Other LGAs" row. The chart still shows the top 10.                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| A1             | Status filter has **Active** (`status = 1`, the dashboard's rule).                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| A2             | Staff record tabs have `role="tab"`, `aria-selected` and a name even when the label is hidden on small screens.                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| A3             | Any successful save refreshes the change-request lists and badges (`queryClient` mutation cache).                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| A4             | Request details show date-only values as the day, without a time.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| A5             | A file with an error shows "Can't be uploaded" instead of "Ready to upload".                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| A8             | An admin opening `/change-requests` lands on Approvals.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| A9             | Opening another staff record starts on the first tab.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| D2             | Repair command and migration: "0" in free-text detail columns → NULL, rank/level 0 → NULL, marital status spelled one way, department spellings that differ only in case or punctuation merged into the most used one. **Left for the owner:** merges between different words (e.g. "General Duty" vs "GD") and unknown marital values such as `complicated`.                                                                                                                                                                             |
| D7             | One list: the `degree_types` table. The Edit Staff education tab now uses it, and the repair command and migration map migrated types onto it. Unknown types are kept and stay selectable.                                                                                                                                                                                                                                                                                                                                                        |
| D3, D4, D5, D6 | Not fixable without reading the old database. New read-only `rims:data-audit` prints counts and code values for each (runbook step 12.7). Already found: the migration's `mapZone` has an empty mapping, so every `zone_id` is NULL; it gets filled from the audit's zone values. D5 will stay a report: no staff member's status is changed automatically. For D6 the audit prints both totals, the status counts and the staff not counted as active, which shows where the one-row gap comes from.                                         |
| O1             | The runbook's deploy step writes `app/COMMIT`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |

Shared rules live in `app/Support/LegacyStaffValues.php`. After this round: 581 backend tests
pass, lint has 0 errors (7 warnings that were already there), and `tsc -b` and the frontend
build pass. Nothing is deployed yet. The forgot-password removal (commit `69801833`) is
unchanged.

## Server snapshot (read-only, run by the owner at ~02:47 UTC)

| Item                                                                                       | Result                                                                            |
| ------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------- |
| `app/COMMIT`                                                                             | `aa6be922` (see O1)                                                             |
| Containers                                                                                 | `rims-v2-api-1` up 11 min, `rims-v2-redis-1` up 52 min                        |
| GD JPEG / PNG / WebP                                                                       | yes / yes / yes                                                                   |
| Cache / session / queue                                                                    | redis / redis / redis                                                             |
| Staff in old / new database                                                                | 33,270 / 33,270                                                                   |
| IPPIS filled: old `staff` / new `staff.ippis` / new `staff_details.ippis` (non-null) | 25,069 / 0 / 33,269                                                               |
| Files in `storage` not owned by www-data                                                 | compiled views in `storage/framework/views` (see O2)                            |
| Errors in today's log                                                                      | only `Decryption failed: The payload is invalid.`, many per staff view (see D9) |

## Findings

### Bugs

**B1. "Add Qualification" crashes to the "500" page, in both portals.** Blocker.

- **Fixed in code, 18 Dec 2026 (not yet deployed):** see "Fix status" at the top.
- Steps: Qualifications → Add Qualification → pick a staff member (admin), or Qualifications →
  Add (staff). The form crashes as soon as it renders the certificate field.
- It is not a server error. No API call is made, and the browser console shows
  `TypeError: Right-hand side of 'instanceof' is not callable` (chunk `QualificationsRouter-*.js`).
  The app's ErrorBoundary (`App.tsx`, `FallbackComponent={ServerError}`) shows every render crash
  as a big "500", which is why it looks like a server error.
- Cause: `frontend-new/src/components/qualifications/CertificateField.tsx` imports the `File`
  icon from `lucide-react` (line 6), which hides the browser's `File` class in that module. Line 54
  then runs `values.url instanceof File` against the icon component.
- Fix: `import { File as FileIcon } from "lucide-react"` and rename its JSX uses, or write
  `globalThis.File` on line 54. Also make the ErrorBoundary say "Something went wrong" rather than
  "500", so render crashes aren't mistaken for server errors.
- The backend is fine: `POST /staff-education` called directly with the same data returned 201
  in 1,227 ms, and the change request approved cleanly.
- Reproduced on the staff portal as 10003: Qualifications → Add Qualification shows the same
  "500" page with the same console error. This is the reported staff 500.
- `StaffDocumentFormFields.tsx` also imports the `File` icon but only uses it as JSX, so the
  Add Document form works in both portals. As 10003, Add Document with a PDF returned 201 in
  860 ms, and bulk upload of two PDFs returned 201. The reported 500 on personnel documents
  could not be reproduced. A possible earlier cause is O2 (root-owned files in `storage`): the
  API container had been restarted about 11 minutes before the snapshot, which would also clear
  that kind of fault. If it comes back, the log line will tell.

### Data migration

**D1. Gender values were not normalised. The Gender filter misses 97% of staff.** High.

- **Fixed in code, 18 Dec 2026 (not yet deployed):** see "Fix status" at the top.
- `GET /statistics/gender` returns `M` 17,764, `F` 3,727, `male` 452, `female` ~117, and
  `Not Specified` 11,204.
- The directory's Gender filter sends `sex=Female` or `sex=Male`, so it finds 117 women and
  452 men out of 33,269.
- The Edit Staff form shows `M`/`F` staff as "Select Gender" (staff 10003). Saving that form
  sends only changed fields, so it doesn't wipe the value, but the record looks blank.
- Fix: map `M`/`male` → `Male` and `F`/`female` → `Female` in the migration
  (`app/Services/RimsMigrationService.php`), and fix the existing rows with one UPDATE.

**D9. Encrypted staff details were stored as plain text, so the app can't read any of them.**
Blocker.

- **Fixed in code, 18 Dec 2026 (not yet deployed):** see "Fix status" at the top.
- `StaffDetail` encrypts these fields with the `App\Casts\Encrypted` cast:

  - IPPIS, NIN, BVN and pension PIN
  - bank name, account number and account name
  - addresses
  - next-of-kin and spouse phone numbers
- The migration writes `staff_details` with a raw bulk insert (`RimsMigrationService.php`
  line 251, `bulkInsertIgnore`), which skips model casts. The values went in unencrypted.
- On every read, `Encrypted::get()` tries to decrypt the plain text, fails, writes
  `Decryption failed: The payload is invalid.` to the log, and returns `null`. So every one of
  these fields shows as empty in both portals and in exports. Opening five staff records
  produced 15 log errors in the snapshot.
- Encryption at rest is also not happening for this data: NIN, BVN and bank details of 33,269
  staff sit in plain text in `rims_v2.staff_details`.
- If someone edits a staff member's details, the form sends the field as empty, so the old
  value can be overwritten with nothing.
- Fix:

  - One Artisan command that walks `staff_details` in chunks and, for each of the cast columns,
    encrypts any value that doesn't decrypt. It must use `encrypt()`, as the cast does, not
    `Crypt::encryptString`: the cast stores a serialised value.
  - Change the migration to call `encrypt()` on those columns before the bulk insert.
  - Back up `staff_details` first.

**D8. IPPIS is empty for every staff member checked, so first-time setup and public complaints
cannot work.** High.

- **Fixed in code, 18 Dec 2026 (not yet deployed):** see "Fix status" at the top.
- 0 of 2,000 staff (pages 1, 20, 40, 60 of the directory) have `staff.ippis`, and none of the 5
  staff records opened have `details.ippis`.
- Server counts: the old database has IPPIS for **25,069** staff. In the new database
  `staff.ippis` is filled for **0**. `staff_details.ippis` is set for 33,269, but as unreadable
  plain text (D9).
- `POST /auth/staff/confirm-service-number` and `set-password` (`StaffAuthController.php`
  lines ~93–132) and `POST /complaints/public` (`ComplaintController::storePublic`) all look the
  staff member up by `staff.ippis`. With it empty, every staff member gets "do not match our
  records".
- The migration writes IPPIS only to `staff_details.ippis` (`RimsMigrationService.php` line 202),
  never to `staff.ippis`, which those lookups read. The sampled details are empty too, so the old
  data may also be sparse. Check the counts in both databases (command in the server snapshot).
- Fix: copy IPPIS into `staff.ippis` in the migration, and decide what identifies a staff member
  for these flows when IPPIS is missing (e.g. service number + file number + date of birth).
  Today all passwords were reset to the service number, so first-time setup is less urgent. The
  public complaint form is unusable, though.

**D2. Other columns were copied without normalising.** Medium.

- Department has variants such as `GD`, `G/D` and `GD.` (218 distinct values,
  `/statistics/department`).
- Initial rank is `0` for 21,476 staff (`/statistics/initial-rank`). The edit form shows it as
  "Select Initial Rank".
- Level has values like `GL-0` (`/statistics/level`).
- Marital status is 98% unset and includes `complicated`.
- Next-of-kin relationship and address show `0` where the old value was empty. Staff 10003 shows
  RELATIONSHIP `0` and NEXT OF KIN ADDRESS `0`.
- Fix: map these to the new reference tables (ranks, levels, marital statuses) or to NULL, and
  never write `0` for an empty text field.

**D3. About a third of staff have no details at all.** Medium.

- ~11,200 staff (33.6%) are `Not Specified` for gender, rank, state of origin, department and
  level together.
- Needs checking: either the old `staff` rows really are empty, or the migration didn't read
  their details. Compare a few service numbers in the old database.

**D4. Postings, zones, work distribution, directorate and status are empty for almost everyone.**
Medium.

- 33,242 are "Not Posted".
- `/statistics/zone` is empty, and `zone_id`, `directorate_id` and `work_distribution_id`
  filters return 0 staff.
- Work distribution, directorate and training institute are "Unassigned" for all 33,269.
- `/statistics/staff-status` gives "No Status Set" for 100%.
- The old system's posting (prison/state) data needs mapping, or this needs saying plainly to
  users.

**D5. Ages and retirement status look wrong.** Medium.

- 7,715 staff are over 60 and 21 are under 18 (`age_range`, `/statistics/age-groups`).
- All of them are "Active".
- Staff 10003 was born 15/12/1949 (aged 77) and is Active.
- Either the dates of birth are wrong, or retired staff were migrated as active.
  `/statistics/retirement-eligibility` puts 8,500 staff in "Due in 1 year (59+)".

**D6. The staff count is one lower than migrated.** Low.

- Migrated: 33,270. The dashboard and directory showed 33,269 total, 33,268 active (the
  directory showed 33,270 later in the run, after the QA-TEST staff was added).
- The server snapshot shows 33,270 rows in both the old and new databases, so nothing was lost.
  The dashboard's 33,269 comes from a filter (likely `status`), and one migrated staff member
  has a status the dashboard doesn't count. Low priority.

**D7. Qualification types don't match between migrated data and the forms.** Low.

- Migrated qualifications use types such as `Bachelor`s`, `Professional Certification`, `O Level`and`Associate`.
- The Qualifications page's type options are values like `Bachelor Degree`, so filtering by type
  misses migrated records.
- The Edit Staff → Education tab uses a third list: `Primary / Secondary / Tertiary / Professional / Other`.
- Fix: one list of qualification types, and map the migrated values onto it.

### Security

**S5. Every staff password is the service number, with no lockout and no forced change.**
Intentional (owner decision, 18 Dec 2026). Recorded only; no change for now.

- All passwords were reset to the service number for launch. Service numbers are sequential
  and printed on ID cards.
- Seven wrong passwords in a row for one account were all answered "Invalid login details",
  with no lockout. The only limit is the per-IP `auth` throttle (3,000 a minute on the demo).
- After signing in with the service number, 10003 went straight to the dashboard: nothing
  asks for a new password. `StaffAuthController::changePassword` also accepts the same password
  again.
- So anyone who knows or guesses a service number can sign in as that staff member, read their
  record, and submit change requests in their name.
- Fix before announcing:
  - Add a `must_change_password` flag, set by `staff:reset-passwords`, which the frontend
    enforces after sign-in, and refuse the old value as the new password.
  - Lock an account for 15 minutes after 5 failed attempts (`RateLimiter` keyed by service
    number).
  - Lower `auth_per_ip` back toward the default.

**S4. Staff can request changes to their own rank, level and "verified" flag.** Intentional
(owner decision, 18 Dec 2026): every change still goes through approval.

- As 10003, `PUT /staff/10003` with `present_rank`, `level`, `status` and `is_verified`
  returned 200 and created change request #13 with exactly those fields.
- In the staff Edit Profile form, Date of Birth, Service No, IPPIS, File No, Status, Initial
  Rank and Level are locked, but **Present Rank is editable**.
- Only the approver stops it, and bulk approve makes that easy to miss.
- Fix: for staff users, allow-list the fields `UpdateStaffRequest` accepts (contact details,
  addresses, next of kin and similar), and lock Present Rank in the form.
- Request #13 was rejected during clean-up, and rank and level stayed CCA / GL 10.

**S1. The public ID-card endpoint can be used to list staff.** Medium.

- `GET /api/v1/staff/id-card/{serviceNo}` needs no sign-in and returns name, rank, sex and the
  photo path. It is limited to 60 requests a minute per IP.
- Service numbers are sequential (10003, 10004…), so anyone can walk the whole staff list in
  about 9 hours from one IP, or faster from several.
- Fix: return only what the printed card's QR check needs (e.g. name and a valid/invalid flag),
  or sign the QR link (`?sig=`) so only scanned cards resolve. Lower the rate limit.

**S2. Staff export includes NIN, BVN, bank and next-of-kin details.** Medium.

- `GET /staff/export` returns 5,000 rows per page, with `details` (NIN, BVN, bank account, next
  of kin) for every row. The browser builds the Excel file from that.
- Any admin with `staff.export` can download every staff member's identity and bank data in
  about 35 seconds.
- Fix: leave those fields out of the export by default, or put them behind a separate permission,
  and record an audit entry for each export.

**S3. Pending admin-user requests carry the new password's hash.** Low.

- Creating an admin user stores `data.password` (a bcrypt hash) in the change request.
  `GET /change-requests` returns it to every approver, and the request detail view can show it.
- Fix: hide the field (`$hidden` or strip it in the resource), and show "password set" instead.

### Admin portal

**A7. A failed photo upload on "Add Staff" is silently dropped.** Medium.

- `StaffController::store` (lines ~48–73): if `uploadFile()` returns false, the code keeps going
  and submits the change request without the photo. The same applies to education files. The
  admin sees "submitted for approval", and the photo is missing with no message.
- The `UploadedFile` object also stays in `$data` and is saved into the change request JSON.
- Fix: use `storeUploadOrFail()` (as the qualification and document controllers already do), so
  a failed upload returns 422 with the reason.

**A12. Deleting a staff member leaves their photo publicly served.** Medium.

- Deleted the QA-TEST staff member `QATEST001` (delete request #19, approved). The record is
  gone (404), but `GET /api/v1/staff/photo/photos/QATEST001_photo_1797561451.webp` still returns
  200 with `X-Photo-Cache: MISS`. So the file is still on the CDN, not just in the cache.
- Deleting documents and qualifications does remove their files (all six checked: 404), so only
  the staff delete path misses it.
- Fix: delete the photo (and any education files of that staff member) in the staff delete
  path, e.g. in the `ChangeRequestService` DELETE handler for `Staff` or a `Staff::deleting`
  event. Also purge the nginx photo cache entry.

**A1. The Status filter has no "Active" option.** Low.

- The list offers only exit/disciplinary statuses (Retirement, Death, Dismissal…), so active
  staff can't be listed.
- Combined with D4 (no status set), every status filter returns 0.

**A2. The staff record's tab buttons have no accessible names.** Low.

- Screen readers and the accessibility tree show the tab buttons as unnamed.
- Add `aria-label` or `role="tab"` with the label.

**A3. The Approvals badge in the sidebar goes stale.** Low.

- It showed 3 while the Approvals list had 4 pending. It refreshes only on its 60 s poll, not
  after a request is submitted or approved.
- Fix: invalidate the summary query after submit, approve and reject.

**A4. Date-only values show a made-up time in the request details.** Low.

- An education start date of `2010-01-01` shows as "Jan 1, 2010, 1:00 AM".
- The value is parsed as UTC midnight and shown in local time (WAT, +1).
- Fix: format date-only fields without a time, or parse them as local dates.

**A5. The file box says "Ready to upload" next to an error.** Low.

- After choosing a 6 MB PDF, the box shows a green "Ready to upload" and also the red "File size
  must be less than 5MB".
- Fix: don't show the ready state when the file failed validation.

**A6. Images uploaded as documents are converted to WebP.** Low.

- A PNG and a JPG uploaded as personnel documents were stored as `.webp` and download as
  `QA-TEST bulk JPG.webp`.
- Some older Windows viewers and office tools can't open WebP. Keep the original format for
  documents (re-encode only photos), or at least keep JPEG.

**A8. `/change-requests` sends admins to the dashboard.** Low.

- The URL exists in the app but redirects. Either remove it or point it at Approvals.

**A9. The selected tab stays selected when opening another staff record.** Low.

- Open staff A on "Banking", go back, open staff B: B opens on "Banking". Minor, but confusing.

### Staff portal

**A10. "Forgot password" needs an email address that most staff don't have.** Intentional
(owner decision, 18 Dec 2026).

- The staff forgot-password call asks for `email`. Staff 10003 has no email, and the old data
  has few. Mail is also set to `log` on the demo, so no reset email is ever sent.
- Today the reset depends on an admin using "Reset password". Say so on the login page, or let
  staff reset with service number + file number + date of birth.

**A11. Retirement details show "Not available" although the date of birth is known.**
Intentional (owner decision, 18 Dec 2026).

- 10003's dashboard shows "RETIREMENT INFO: Not available. Complete your profile", and Profile
  shows "Years to Retire" blank. The date of birth (1949) is set, but the date of first
  appointment is empty for migrated staff.
- Work out retirement from the date of birth alone when the appointment date is missing
  (whichever comes first, 60 years of age or 35 years of service).

### Operations

**O1. `app/COMMIT` says `aa6be922`, but the live code includes `45d49767`.** Low.

- Photo responses carry `X-Photo-Cache`, which only `45d49767` adds. The marker file wasn't
  updated when the perf build was deployed.
- Update `COMMIT` in the deploy step, so the next person knows what is running.

**O2. Compiled views in `storage` belong to root.** Medium.

- `find storage ! -user 33` lists files in `storage/framework/views`. `start.sh` runs Artisan
  (`view:cache` and so on) as root.
- When the web user later needs to rewrite one of those files (after a deploy, or for a log
  file created by root), PHP gets "Permission denied" and the request ends in a 500.
- Fix: run the Artisan steps in `start.sh` as `www-data` (`su -s /bin/sh www-data -c …`), or
  `chown -R www-data:www-data storage bootstrap/cache` at the end of `start.sh`.

### Performance

**P1. Background polling never stops while a page is open.** Medium.

- Measured on an idle dashboard over 14 minutes:
  - `complaints/unread-count`: every 20 s.
  - `change-requests?…summary=1`: every 60 s.
  - `auth/session`: in bursts of 4–6 calls within a few seconds, every time the window regains
    focus or visibility.
- With thousands of staff signed in, this is the main steady load: about 3–4 requests per
  minute per open tab, each 100–500 ms.
- Measured outliers: `auth/session` 3,158 ms, `complaints/unread-count` 11,303 ms.
- Code: `frontend-new/src/hooks/useAuth.ts` (`staleTime: 0`, `refetchInterval`),
  `lib/api/complaints/complaintsService.ts` (`LIST_POLL_MS`),
  `lib/api/change-requests/changeRequestService.ts`.
- Fix:
  - Give `auth/session` a `staleTime` of a few minutes and turn off `refetchOnWindowFocus`.
  - Stop polling when the tab is hidden (`refetchIntervalInBackground: false`).
  - Poll unread counts every 60–120 s.
  - Don't poll admin badges for staff users.

**P4. Staff export is built in the browser from 5,000-row JSON pages.** Medium.

- One `GET /staff/export` page: 5.1 s and 5.9 MB of JSON. The full list is 7 pages, about 35 s
  and ~40 MB, then the browser builds the Excel file in memory. On a weak connection or a small
  laptop this can fail.
- Fix: generate the file on the server, streamed as CSV or produced by a queued job that stores
  the file on the CDN and sends a signed link. Select only the exported columns, not whole models
  with relations.

**P2. Even trivial API calls take 100–300 ms.** Low.

- `complaints/unread-count` returns 55 bytes in ~250 ms, and `auth/session` takes ~120–250 ms.
- Most of that is per-request framework boot plus the database round trip through the Docker
  gateway.
- Check that `config:cache`/`route:cache` are in place (they are, in `start.sh`) and that Redis
  is really used for cache and sessions (see the server snapshot).
- Consider caching the unread count per user for 30 s.

**P3. Large statistics responses.** Low.

- `GET /statistics` is 173 KB and `GET /statistics/lga` is 153 KB (gzip shrinks them in
  transfer). `statistics?section=locations` is 156 KB.
- The overview call returns every breakdown, including all LGAs, even when the page shows only
  the top few.
- Return the top N, with an "other" bucket or paging.

**P5. Uploads take 1.2–1.5 s for tiny files.** Low.

- A 394-byte PDF took 1,461 ms, a PNG + JPG bulk upload 1,431 ms, and a qualification with a
  certificate 1,227 ms. Calls without files take 150–300 ms.
- The time goes on the CDN write, the `size()` call that reads it back, and the image re-encode.
- Fix: take the size from the uploaded file rather than asking the CDN, and consider doing the
  WebP re-encode in a queued job.
- First view of a photo is 719 ms (cache miss), then ~100 ms. The 96 px thumbnail is a separate
  miss on first view. Warming the photo cache for active staff would help the first day.

## What works

**Admin portal**

- Dashboard: all cards and tables load, with no console errors.
- Staff directory:
  - Paging works (10 and 100 per page, last page 3,327).
  - Search works by name and service number. `'` and `%` are treated literally. Empty results
    display correctly.
  - Combined filters work with the Search button. Each call takes 120–300 ms.
- Staff view 10003:
  - All eight sections render.
  - The photo loads from the CDN through the photo cache.
  - Missing photos fall back to initials.
  - The public profile `/staff/10003` works.
- Add Staff:
  - Required-field checks work.
  - A duplicate service number is refused ("The service no has already been taken.", 422, and
    the form jumps back to the field).
  - A new staff member with a photo goes to Approvals. The photo is stored on the CDN as WebP,
    and approval creates the staff member with an initial-rank career entry.
- Edit Staff: only changed fields are sent, as a change request, and approval applies them.
- Career history: creating an entry works (201).
- Staff postings:
  - Create (with a "Posting Date is required" check), approve and complete all work.
  - The staff record shows the posting.
- Roles on staff: assigning and removing the Staff Member role works.
- Reset staff password: a short password is refused (min 5).
- Qualifications: list (234), stats, view, and certificate signed links all work. The backend
  create, approve and reject flows also work; the form is broken (B1).
- Personnel documents:
  - Single and bulk upload work.
  - Wrong-type, fake-PDF, empty and too-large files are refused on both client and server.
  - Verify, reject, view (inline) and download (attachment) all work.
- Approvals:
  - Single approve, reject and bulk approve all work.
  - A rejected request's file is deleted from the CDN.
- Signed file links: valid for 30 minutes. Links without a signature are refused (403), and path
  traversal attempts are refused.
- Statistics: all 22 endpoints return 200 in 130–300 ms.
- Staff reports: the options load. Export needs `format` and `columns`.
- Admin users:
  - A duplicate email is refused, and a short password is refused.
  - Create goes through approval.
  - Edit and deactivate (approved) work, and the list shows the user as Inactive.
  - Assigning and removing a role works.
- Roles: create, edit, attach, detach and sync permissions all work.
- Help desk:
  - Create a ticket, reply, change status (invalid status refused), view and unread count all
    work.
  - HTML in replies is escaped (`<script>` stored as text).
- Mobile (375 px): no page scrolls sideways. Lists, filters and the approval center stack
  correctly.
- `/health` and the 404 page work.

**Staff portal (as 10003)**

- Login: empty fields → 422, unknown service number → "Invalid login details". Calls without a
  token → 401.
- Dashboard, profile, change requests (own only, 12 shown with correct counts), help desk,
  qualifications list and personnel documents all load.
- Add Document and Bulk Upload work (201). HTML renamed `.pdf`, SVG renamed `.png` and a past
  expiry date are refused (422).
- A document or qualification sent for another service number is saved against the signed-in
  staff member instead (the server replaces `service_no`). Bulk upload for another staff member
  is refused (403).
- Access control: typing `/staff`, `/admin-users`, `/admin/roles`, `/statistics` or
  `/approvals` sends staff to their profile. API calls for the staff list, another staff
  record, statistics, admin users, roles, export, report options, approve, verify, role
  assignment and admin password reset all return 403. Lists of change requests, documents and
  qualifications only contain 10003's own records. Signing a link to another staff member's
  certificate returns 403 ("You do not have access to this file").
- Change password: wrong current password, mismatched confirmation and a 3-character password
  are all refused with clear messages.
- Help desk: a ticket created as staff (201) shows in the staff's own list.
- API responses are gzipped, and `generic-data` is cached (`max-age=600`).

**Cross-portal (admin, after the staff session)**

- Requests submitted by 10003 appear in Approvals.
- Approving #11, #14 and #18 puts the items on 10003's record. The approved certificate opens
  (sign 200, file 200, `application/pdf`).
- Rejecting #12, #13, #15, #16 and #17 works. The rejected file is removed from the CDN (404),
  and the rejected rank/level change leaves the record unchanged.
- Deleting documents and qualifications removes their files from the CDN.

## Not yet tested / not concluded

- Upload larger than `post_max_size` (60 MB): the 70 MB test didn't finish before the page
  reloaded, so the server's answer is unknown.
- Deleting a role that has users (tested only on the QA-TEST role, which had none).
- The full change-password round trip for 10003 and the admin "reset staff password" on 10003.
  Both need a real password typed in, and the owner left passwords as they are. Validation
  (wrong current password, mismatch, under 5 characters) was tested.
- Signed links expiring after 30 minutes: the expiry time is in the URL and was checked, but
  waiting for one to lapse was not.

## Clean-up (done 18 Dec 2026)

| Record created during the test                                        | Result                                                                                                       |
| --------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------ |
| Staff `QATEST001` (staff id 33271), with posting and career entries | Deleted (request #19 approved), `GET /staff/QATEST001` → 404. **Photo file still on the CDN** (A12) |
| Qualifications on 10003: staff_education 235, 236                     | Deleted, certificate files → 404                                                                            |
| Personnel documents on 10003: staff_documents 1–4                    | Deleted, files → 404                                                                                        |
| Rejected uploads (#3, #15)                                            | Files removed on rejection → 404                                                                            |
| Admin user `qa-test-admin@example.invalid` (users id 4)             | Deleted (request #20 approved) → 404                                                                        |
| Role `QA-TEST Role 2` (roles id 3)                                  | Deleted. Roles left: Staff Member, Super Administrator                                                       |
| Help desk tickets 1, 2                                                | Deleted, help desk shows 0 tickets                                                                           |
| Change requests #2–#20                                               | Kept as history (the app has no delete). None pending                                                        |

Final checks: searching staff, admin users, documents and qualifications for `QA-TEST` returns
0. Staff 10003 is back to its original state (rank CCA, GL 10, no QA documents), and its
password was never changed.

One leftover, needs the server: the photo `photos/QATEST001_photo_1797561451.webp` on the CDN.
Remove it with:

```bash
cd /home/mount-point/rims-v2/app/deploy/demo-server && docker compose exec -T api php artisan tinker --execute='echo Storage::disk("public")->delete("photos/QATEST001_photo_1797561451.webp") ? "deleted" : "not found"; echo PHP_EOL;'
```

## Coverage

| Area                                                                                      | Result                   | Notes                                                                               |
| ----------------------------------------------------------------------------------------- | ------------------------ | ----------------------------------------------------------------------------------- |
| Server snapshot                                                                           | Passed                   | D9, D8, O1, O2 came from it                                                         |
| Known 500 (staff qualification / document)                                                | Failed                   | Qualification: B1, reproduced in both portals. Document: worked, 500 not reproduced |
| Dashboard                                                                                 | Passed                   | Counts: D6                                                                          |
| Staff directory (paging, search, filters)                                                 | Passed with findings     | D1, D4, A1                                                                          |
| Staff export                                                                              | Passed with findings     | S2, P4                                                                              |
| Staff view, photo, public profile, ID card                                                | Passed with findings     | S1, D2, A2, A9                                                                      |
| Staff add (validation, duplicate, photo)                                                  | Passed with findings     | A7 (code review)                                                                    |
| Staff edit                                                                                | Passed                   | Only changed fields sent                                                            |
| Staff delete                                                                              | Failed                   | A12 photo left on CDN                                                               |
| Staff roles, reset password validation                                                    | Passed                   | Full reset round trip not tested (owner)                                            |
| Career history                                                                            | Passed                   |                                                                                     |
| Staff postings (create, approve, complete)                                                | Passed                   | Edit and delete of a posting not tested separately; removed with the staff          |
| Qualifications (list, view, signed links, backend create/approve/reject/delete)           | Failed                   | B1 (form), D7                                                                       |
| Personnel documents (single, bulk, invalid files, verify, reject, view, download, delete) | Passed with findings     | A5, A6                                                                              |
| Approvals (approve, reject, bulk, file removal on reject)                                 | Passed with findings     | A3, A4, S3                                                                          |
| Statistics (22 endpoints)                                                                 | Passed with findings     | P3, D2–D5                                                                          |
| Staff reports                                                                             | Passed                   | Options and export validation only                                                  |
| Admin users (create, duplicate, weak password, edit, deactivate, roles, delete)           | Passed                   | S3                                                                                  |
| Roles and permissions (create, edit, attach, detach, sync, delete)                        | Passed                   | Limited-role UI hiding not tested                                                   |
| Help desk (create, reply, status, unread, delete, HTML escaping)                          | Passed                   |                                                                                     |
| Profile (admin)                                                                           | Passed                   | Viewed only                                                                         |
| Mobile (375 px)                                                                           | Passed                   |                                                                                     |
| Staff login errors                                                                        | Passed                   | S5 (intentional)                                                                    |
| First-time setup / forgot password                                                        | Failed                   | D8; A10 (intentional)                                                               |
| Public complaint form                                                                     | Failed                   | D8 (IPPIS)                                                                          |
| Staff dashboard, profile, edit profile                                                    | Passed with findings     | S4, A11 (intentional)                                                               |
| Staff uploads (single, bulk, invalid, other staff)                                        | Passed                   |                                                                                     |
| Staff change requests and help desk                                                       | Passed                   |                                                                                     |
| Staff change password                                                                     | Partly tested            | Validation only; round trip not done (owner)                                        |
| Access control (staff → admin pages and APIs, other staff files)                         | Passed                   |                                                                                     |
| Signed-out checks (401, unsigned file 403, traversal)                                     | Passed                   | S1 public ID card                                                                   |
| Cross-portal approve/reject                                                               | Passed                   |                                                                                     |
| Clean-up                                                                                  | Passed with one leftover | A12 photo                                                                           |
| Upload over 60 MB                                                                         | Not tested               | Test didn't complete                                                                |
| Performance review                                                                        | Done                     | P1–P5                                                                              |
