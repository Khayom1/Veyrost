# Studio workspace navigation

- Folder tree groups existing paths without altering the file format. Search matches full paths; expand/collapse is view-only.
- Duplicate file creates a conflict-free copy in the same directory, checks file and project capacity and credential preflight, and participates in Undo/Redo.
- Go to line uses one-based line numbers; Focus mode hides secondary navigation. Escape exits Focus mode.
- Font size, line wrapping and optional Tab indentation are non-sensitive preferences in sessionStorage. By default Tab moves keyboard focus.
- Documentation, SQL and TypeScript templates are local source files only. SQL and TypeScript are not executed or connected to a provider.
- Existing project storage, authorization, RLS, preview and deployment rules are unchanged. Empty folders are not persisted separately from their files.

## Files on compact screens

At widths up to 760 CSS px, the editor starts with Files collapsed. Open **Files** to browse the tree, filter it, or use import, outline and diagnostics. Opening focuses a file button (or Add file when no selected row is visible), not the filter keyboard. Choosing a file closes the compact panel and focuses the source. Escape inside the panel returns to Files. Larger screens start with a sidebar and leave it open while switching files. Each layout keeps its own open/closed state while the workspace is mounted, including across rotation. Changing layout does not save, reload, or modify the document.
