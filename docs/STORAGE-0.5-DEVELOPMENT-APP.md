# Runnable asynchronous development app

9 November 2026. Separate localhost development application, not a production update or completed milestone 0.5 release.

## Run

From the repository, run `node scripts/serve-development.cjs` and open http://127.0.0.1:8095. The server binds only to localhost. AROGYA_DEV_PORT selects another port. Keep the same origin/port to retain the same development browser database; changing it creates a separate storage origin. Use fictional records.

The development app uses IndexedDB `arogya-dev-integrated-v1`. It does not load or migrate production localStorage, and does not register a service worker. The localhost runner serves the existing validators, field schema and canonical output renderer through a hidden read-only model frame. Its production storage module is replaced with a read-only bootstrap, and its legacy draft startup/listeners and update-worker registration are disabled. This keeps shared validation/output behavior without activating old synchronous storage writers. No changes to production asset routes or Android app packaging are made.

## Connected workflows

The integrated interface supports all captured consultation fields, editable medicine rows, output settings, asynchronous autosave, History drafts, atomic finalization, saved issued output/print, patient lookup, fresh consultations, resume, repeat medicines and linked amendments. Repeat clears previous observations and uses the current profile. Clinic, catalogue and custom-template workflows share the same storage session. There are no seeded patients or treatment templates; catalogue entries are user-created in this development build.

History lookup uses independent patient IDs, names and mobile numbers. Clinic saves are captured into the current editable draft; issued snapshots remain unchanged. Backup export and restore flush the consultation debounce first. Restore displays counts/replacements and requires explicit confirmation; a changed revision requires a fresh preview. Existing issued encounter meaning/output is protected by the command layer. The form retains its captured settings after restore instead of silently changing already-entered consultation content.

Save before reload explicitly awaits pending consultation saves. Visibility-triggered flush is best effort only. Offline installation/service-worker update flow and Android lifecycle integration are not implemented for this separate runner; do not treat this control as update-activation acceptance.

## Recovery

The consultation panel retains entered text on save conflicts and supports explicit saved-data review/load or keep-as-new, plus unencrypted entered-consultation export. The application can also export a distinct recovery package containing both the retained staging source and active database envelope. This works even when active data fails startup validation. It does not clear or overwrite unreadable data.

Recovery and ordinary backups are unencrypted and require protected handling. The recovery envelope is diagnostic retained data, not an ordinary importable backup. Encrypted portable backup design, native database/key selection and a guided recovery import remain open. No security certification is implied.

## Evidence

`scripts/check-development-app.cjs` starts the actual development server and operates the application in headless Edge at 390px width with fictional records. Passed: empty separate database; production-key sentinel remains untouched; clinic/catalogue/template workflows; complete field persistence/reload including vitals; atomic issuance and working-copy clearing; saved-output dialog; medicine repeat/provenance with cleared observations; backup download; restore counts and application; patient lookup; retained recovery export; concurrent-window stale-save failure retaining text; unreadable-active startup with raw recovery export; no page errors or service-worker registration; no horizontal overflow.

The rendered integrated app was visually inspected. Screenshot: verification/integrated-development-app.png (ignored fictional artifact). Existing prototype, session/command/recovery-panel and migration suites passed after integration. The existing production browser suite also passed, including PDF downloads, backup/restore, offline launch/recovery and guarded stale-worker activation. Its test calendar is now installed before dated fixtures are created; previously, creating today's age observation and later moving the test clock to yesterday caused a false future-date rejection. These production offline/update checks do not establish offline support for the separate development runner. No Android rebuild is needed for this unbundled runner, and physical acceptance remains deferred.

## Consultation workflow check, 29 November 2026

Medicine search and blank entry are now beside the prescription rows. Medicine edits update the draft as the clinician types. The catalogue settings still handle creating and deleting catalogue entries.

In headless Edge, a fictional new-patient case with two medicines went from 21,934 to 10,608 vertical pixels of cumulative scrolling at 390px width and from 19,744 to 9,769 at 1280px. The scripted check centered each control before using it and ended when the saved prescription was visible. The repeat-visit case kept the same route through History. After issuing the repeat with a changed dose, the original issue still had its original dose and the new draft had started with the old complaint cleared. These are browser interaction measurements. The 60-second physician target still needs a manual timing session.

## Remaining gate

This is a functioning integrated engineering build, not the final product layout. Review field labels/control types, long-form phone usability, keyboard/screen-reader handling, History scaling and printing on physical devices. Integrate a deliberate offline/update strategy for this storage version and prove old-client transition before any production storage switch. Test interrupted multi-store migration, actual prior versions, native lifecycle and upgrade recovery. Encryption/security/content review and Android release acceptance remain open. Production deployment is still disabled.
