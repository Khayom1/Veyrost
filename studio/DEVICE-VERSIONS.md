# Device project versions

Device projects use the existing browser IndexedDB library. No new service, migration, account permission or cloud quota is required.

## Workflow
1. Save a project to the device.
2. Before saving a later edit, select **Keep previous version**. The previous saved revision is retained atomically with the new save.
3. Open **Projects → Device projects → Versions**. Export the current or previous version as JSON, duplicate it into an independent device project, or open it as an unsaved copy in the editor. The original saved project is not overwritten by recovery.
4. Clear earlier versions with explicit confirmation, or delete the device project to delete its entire record. Already exported backups and independent copies remain.

The project library supports case-insensitive name search and newest, oldest or name sorting. The version controls use the existing three supported languages.

## Storage and isolation
- Previous versions are opt-in, unencrypted by the application, and stored on the same browser/device. Do not store secrets or private third-party information on a shared device.
- The existing project limits remain unchanged. Previous versions are separately bounded to eight snapshots and 32 MiB serialized workspace data per project. Invalid or over-budget snapshots may be omitted; the save reports this. Browser quota errors do not overwrite the previous record because IndexedDB commits the update transactionally.
- Snapshot operations re-read the record and verify its revision before export, recovery, duplication or deletion. Clearing history advances the record revision so stale tabs cannot overwrite it silently.
- Version recovery validates the workspace and runs the existing conservative credential and path preflight; this is not a comprehensive secret detector.
- Local library controls are hidden during authenticated cloud use; account transitions close the version dialog. Cloud version history, external provider activation and deployment are outside this change.

## Verification
Run `node --test tests/studio-device-versions.test.mjs` and `node scripts/studio-import-smoke.mjs` in the existing CI environment. The latter checks save, reload, opt-in version retention, filter, download, duplicate, recovery and clear history on desktop and mobile. The integration candidate must pass all existing required checks on its exact head before release.

For a step-by-step import, edit and export example, see [Try Studio without moving your repository](PROJECT-PORTABILITY.md).
