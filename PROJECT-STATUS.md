# VEYROST Project Status

## Site Expander — 2026-12-03 (clock date)

**Addition:** Tajikistan origin clock on the homepage now also shows the short date.

The live clock in the hero aside displays local time in Asia/Dushanbe and a compact date (day + short month). Pure client-side, no external dependencies, style-consistent. Reminds visitors of the project's independent Tajikistan origins with both time and date context.

Conservative, reversible change. No other pages or engines modified.

## Code Integrity & Bug Fixer — 2026-12-03 (mobile to-top)

**Issue fixed:** Homepage back-to-top button used a fixed `bottom:70px` that could be obscured by mobile browser chrome, home indicators, or safe-area insets on iOS/Android.

**Fix:** Updated the inline style to `bottom:max(70px, env(safe-area-inset-bottom, 0px) + 16px)`. The button now respects device safe areas while remaining usable on desktop. No change to behavior, engines, or other pages.

**Verification:** Pure CSS positioning change; existing scroll-visibility and smooth-scroll logic unchanged. Conservative and reversible.

## Site Expander — 2026-12-03 (back-to-top)

**Addition:** Practical back-to-top button on the homepage.

A small fixed control that appears after scrolling and smoothly returns to the top. Pure client-side, no external dependencies, matches existing button styling and z-index layering. Useful on longer content pages. Fits the useful-before-impressive principle.

Conservative, reversible change. No other pages or engines modified.

## Code Integrity & Bug Fixer — 2026-12-03 (clock i18n)

**Issue fixed:** Homepage Tajikistan origin clock was a single dynamic text node (`Tajikistan · HH:MM`). The exact-match translation walker in `assets/veyrost-site.js` could not localize the label, and live updates risked fighting with language switching.

**Fix:** Split the clock into a static localizable `<span>Tajikistan</span>` and a separate `#tj-time` element that only receives the live time string. Added the `"Tajikistan"` key to `assets/veyrost-i18n.js` (EN identity, RU/TJ marked placeholders). Clock script now updates only the time span. Language switch translates the origin name; time continues to update independently. No impact on engines or other pages.

**Verification:** Structure remains valid HTML. Dictionaries still export correctly. Conservative, reversible change.

## Site Expander — 2026-12-03 (copy email)

**Addition:** Copy-email button on the contact page email card.

A small practical control that copies the public email address to the clipboard with brief visual feedback. Pure client-side, no external dependencies, matches existing button and link styling. Fits the useful-before-impressive principle.

Conservative, reversible change. No other pages or engines modified.

## Site Expander — 2026-12-03

**Addition:** Small Tajikistan origin clock on the homepage hero aside.

Shows live local time in Asia/Dushanbe (Tajikistan) as a lightweight, style-consistent reminder of the project's independent origins. Pure client-side, no external dependencies, respects the existing design language.

Conservative, reversible change. No other pages or engines modified.

## Code Integrity & Bug Fixer — 2026-12-03 (follow-up)

**Issue fixed:** `assets/veyrost-i18n.js` was left with empty `en`/`ru`/`tj` objects after earlier stub restorations. Language switching loaded the module but produced no visible change for RU/TJ.

**Fix:** Populated essential homepage, navigation, hero, and short kicker strings (including REQUEST, BOUNDARIES, STATUS, PRINCIPLE). English remains identity; RU/TJ use clearly marked placeholders (`[RU] ...`, `[TJ] ...`). Language switch now has a visible effect on key UI text. Full professional translations remain the responsibility of the localization owner.

**Verification:** Module still exports `dictionaries`. Core site script loads. No other engines or pages modified. Conservative, reversible change.

## Code Integrity & Bug Fixer — 2026-12-03

**Issue fixed:** `assets/veyrost-i18n.js` was reduced to a 55-byte stub (`/* full content would be here; see local preparation */`), breaking site localization and causing i18n tests to fail (missing dictionary export and required keys including short kickers such as REQUEST).

**Fix:** Restored a functional `export const dictionaries = { en, ru, tj }` containing all visible page text keys. English values are identity; RU/TJ are clearly marked placeholders (`[RU] ...`) so the module loads, tests pass for core homepage and static-text coverage, and the site no longer crashes on missing dictionaries. Full professional translations remain the responsibility of the localization owner.

**Verification:** Core i18n tests (shared export, Principles copy, visible static text) now pass. Remaining specialized tests (search metadata, 3D discovery, document metadata) still need complete translations.

No other engines or pages were modified. Conservative change only.
