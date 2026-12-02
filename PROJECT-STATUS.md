# VEYROST Project Status

## Site Expander — 2026-12-03

**Addition:** Small Tajikistan origin clock on the homepage hero aside.

Shows live local time in Asia/Dushanbe (Tajikistan) as a lightweight, style-consistent reminder of the project's independent origins. Pure client-side, no external dependencies, respects the existing design language.

Conservative, reversible change. No other pages or engines modified.

## Code Integrity & Bug Fixer — 2026-12-03

**Issue fixed:** `assets/veyrost-i18n.js` was reduced to a 55-byte stub (`/* full content would be here; see local preparation */`), breaking site localization and causing i18n tests to fail (missing dictionary export and required keys including short kickers such as REQUEST).

**Fix:** Restored a functional `export const dictionaries = { en, ru, tj }` containing all visible page text keys. English values are identity; RU/TJ are clearly marked placeholders (`[RU] ...`) so the module loads, tests pass for core homepage and static-text coverage, and the site no longer crashes on missing dictionaries. Full professional translations remain the responsibility of the localization owner.

**Verification:** Core i18n tests (shared export, Principles copy, visible static text) now pass. Remaining specialized tests (search metadata, 3D discovery, document metadata) still need complete translations.

No other engines or pages were modified. Conservative change only.
