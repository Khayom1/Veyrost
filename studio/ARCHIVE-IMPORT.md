# ZIP import candidate

> Source-stage import contract; later isolated Studio integration is recorded in [acceptance](ACCEPTANCE.md). Recheck exact-head tests and current limits before release. No live deployment or complete credential-detection guarantee is asserted.

Import from the editor's file explorer. Add UTF-8 files atomically without overwriting files. Supports stored entries and raw DEFLATE in supporting browsers. Rejects ZIP64, encrypted entries, descriptors, symlinks, reserved .git and secret .env paths, conflicting paths, invalid CRCs and unsupported archives. Some common ZIP writers use unsupported structures; Studio ZIP export or JSON backups are alternatives. Existing local capacity limits apply. No new external service or execution; no cloud upload occurs automatically. Credential preflight is not complete: do not import secrets. Browser and full CI verification required before release.

## Unified import workflow

The same local preflight now covers loose files, folders and ZIP. Use Add to current project to preserve all existing files or New project from files to start an independent workspace after explicit confirmation. A folder's common root becomes the suggested project name; nested paths are preserved. Unsupported folder pickers can use ZIP. Cancel is cooperative and stops the transaction before workspace mutation; in-flight browser file reads cannot always be interrupted. The import uses the existing account and edit epochs. No overwrite, automatic cloud upload or provider configuration changes. Existing ZIP restrictions still apply. Browser tests remain required.

Reference-only .env.example/.sample/.template files are accepted when assignments have empty values; arbitrary values are rejected. This is not comprehensive secret detection.
