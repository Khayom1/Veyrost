# Studio editor history and project-wide replacement

This candidate extends the integrated Studio import candidate (PR #76). It does not activate a provider, change production bindings or add billing.

## Editor behavior
- Undo/Redo covers source edits, additions, deletions, renames, accepted imports into the current workspace and resource configuration edits. Selection alone is not an edit.
- Use the editor buttons on mobile or Ctrl/Cmd+Z, Ctrl/Cmd+Shift+Z and Ctrl/Cmd+Y in the code field. Each accepted edit is a history step.
- History is temporary, in memory only; it is not a durable version history or a backup. Each stack retains at most 24 entries and 24 MiB estimated snapshot weight; older entries can be evicted. History resets on new/open/restore workspace and authentication transitions. Export or save projects for durable storage.
- Search and replace remains literal and case-sensitive. The project-wide action counts affected matches/files before confirmation. It validates the complete proposed workspace and aborts rather than applying a partial edit on capacity failure.
- Undo and redo mark the project modified and require an explicit save for cloud/device persistence. They do not revert external provider state, Git commits or cloud deletions.
- New/renamed paths must not conflict case-insensitively or be an ancestor/descendant of another file. JSON restore and public GitHub import reject path conflicts and credential preflight findings. Detection is conservative, not a guarantee against secret exposure.
- Resource edits and file path changes are validated against the existing local workspace capacity before mutation. No local or cloud project quota was increased or reduced.

## Review and release
Run the full repository tests and Studio browser smoke on the exact PR head. New regression cases cover undo/redo, isolation/reset, bounded retention, literal replacement semantics, capacity failure, cancelled operations and mobile/desktop controls. Existing browser checks remain enabled. The candidate is not a production deployment; do not merge overlapping candidates independently. Review account isolation, existing migrations, provider configuration and production rollback before release.

## Current-file match navigation
Open Search, then use Previous/Next to select a literal match in the current file. Navigation wraps and announces the result. Ctrl/Cmd+F opens Studio search when the code field has focus; F3/Shift+F3 navigate when search is open. Replace selection changes exactly one selected match after confirmation, validates the full workspace and records an undoable edit. Existing all-file and project-wide replace actions remain separate. No external request or data upload is introduced.

## Local file outline (candidate)
Open **File outline** beneath the file tree. It lists likely declarations in JavaScript/TypeScript and Python, or Markdown headings outside fenced code. Clicking an entry moves the cursor to its line without editing source. Results use a bounded heuristic (100 symbols, first 20,000 lines, up to 512 characters per scanned line and existing 1 MiB input bound), not a complete parser, semantic IntelliSense or a debugger. Edits clear stale results; Refresh rebuilds the list. Account, workspace and edit-version checks prevent stale navigation. No source execution, transmission or dependency. Test: `tests/studio-file-outline.test.mjs`, mobile/desktop Studio browser smoke.


## Local dependency inventory (cycle 005 candidate)
Root package.json and npm lockfile v2/v3 may be inspected locally. Code Tools shows bounded direct/transitive package metadata, declaration discrepancies and conservative transport/integrity metadata findings. Reports omit raw URLs, credentials, scripts, and integrity values, and require explicit export. A workspace/revision/account change invalidates the report. No package installation, registry requests or vulnerability advisory matching; not a vulnerability scanner. Nine focused tests and desktop/mobile Chromium acceptance in [site CI](https://github.com/Khayom1/Veyrost/actions/runs/48492228177).
