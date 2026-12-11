# VEYROST portal design system — foundations candidate

Status: C (candidate), not live verification. Baseline main: ea1f51600b92a4ac382c33927500ce9f379a99a6. Google Material Design is a quality reference, not a brand or component-copying target.

## Architecture
- Existing shared presentation file remains the published source; no duplicate CSS bundle, no new public route, no provider or billing.
- Semantic roles: surface, alternate surface, canvas, text, muted, accent, border, focus, primary/on-primary, error/success/warning and their surfaces. Existing vu aliases remain compatible.
- Typography: system fonts, readable line-height, large-text preference, wrapping for Tajik/Russian/English. Existing logo, translations, account gates and JS unchanged.
- Spacing/radii/target/focus tokens; 44px preferred minimum for designated controls (not a WCAG certification).
- Light mode across corporate, request, services, orders, workspace, document and profile. Article remains light reading surface by design.
- Feedback contract: data-vds-feedback=error|success|warning; include visible status words and correct role (status for nonurgent announcements, alert only for urgent dynamic errors). Never communicate by color alone.
- Fields require explicit labels; validation needs aria-invalid and linked error description. Do not add aria roles to native buttons.
- Respect forced colors and reduced motion, no new tracking/storage/network.

## Verification
Run node --test tests/portal-design-system.test.mjs and node scripts/portal-design-system-smoke.mjs after Playwright/Chromium install. Synthetic fixture checks themes, all eight families, focus, target size and reflow; existing full-route responsive smoke remains required. Palette pair checks are not full-page accessibility or gradient contrast tests. Verify independently with keyboard, screen reader, 200/400% zoom, Firefox/WebKit, real content and release artifact.

## Integration
Open PR #116 and portal successor #149 overlap with shared styling; reconcile rather than discard their fixes. Do not merge/deploy before exact-head CI, review, release artifact validation, staging and production evidence. Account, Help Center and Studio have separate style contracts and are not migrated by this change. Do not change production, auth, DNS or main directly. Revert this commit if regression occurs.

References: https://m3.material.io/ ; https://www.w3.org/TR/WCAG22/ ; https://www.designtokens.org/tr/2025.10/format/ (future interchange, no claim of format compliance).

## Interchange and governance
Use `node scripts/export-portal-design-tokens.mjs > /tmp/veyrost-colors.tokens.json` for design-tool interchange. It exports only the 32 semantic colors as DTCG-style sRGB tokens, derived from the actual CSS, and fails on missing/duplicate roles. It is not a full design-tool library or a claim of complete DTCG compliance. CSS remains canonical until a repository-wide token migration is reviewed.

Component lifecycle: proposed → reviewed → candidate → released → deprecated. Each new component requires semantic HTML, keyboard behavior, visible focus, light/dark and forced-colors checks, three-language text, empty/error/loading states as applicable, and release artifact evidence. Existing selectors must remain compatible; breaking changes require migration instructions. Product-specific behavior belongs in the owning feature, not token CSS.

Known scope limits: existing gradients and image overlays need per-element contrast checks; account, help, and Studio have independent layers; typography and spacing are not yet exported. Do not publish invented component completeness percentages.
