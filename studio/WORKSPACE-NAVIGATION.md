# Studio workspace navigation

- Folder tree groups existing paths without altering the file format. Search matches full paths; expand/collapse is view-only.
- Duplicate file creates a conflict-free copy in the same directory, checks file and project capacity and credential preflight, and participates in Undo/Redo.
- Go to line uses one-based line numbers; Focus mode hides secondary navigation. Escape exits Focus mode.
- Font size, line wrapping and optional Tab indentation are non-sensitive preferences in sessionStorage. By default Tab moves keyboard focus.
- Documentation, SQL and TypeScript templates are local source files only. SQL and TypeScript are not executed or connected to a provider.
- Existing project storage, authorization, RLS, preview and deployment rules are unchanged. Empty folders are not persisted separately from their files.

## Post-deployment check

From the intended release revision, run `node scripts/studio-production-smoke.mjs`. The manual production verification workflow also runs it. It compares eight public, read-only HTTPS responses against the checked-out Studio Worker and reports mixed or stale assets, incorrect indexing headers and unexpected cookies without signing in or writing data.

For a zero-traffic candidate, run `node scripts/studio-production-smoke.mjs --candidate VERSION_UUID` from that exact source revision. The verifier requires the active JS asset to differ, checks the candidate's exact bytes, status, content type, security/cache headers and indexing policy, and does not make mutations. Use normal mode after rollout. No secret or access token is needed.
