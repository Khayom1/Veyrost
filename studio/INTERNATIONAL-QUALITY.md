# Studio international quality gates

Target: WCAG 2.2 AA, OWASP ASVS 5.0 (scope-based verification), and Core Web Vitals good thresholds. No certification is implied.

## UI acceptance
- Test at 320, 375, 768, 1024 and 1440 CSS px, including 200% zoom and 400% reflow; the code editor may require its own horizontal scrolling.
- Verify keyboard traversal, visible focus, sticky-header clearance, drawer focus restoration, and no keyboard traps.
- Verify accessible names, status announcements, errors, contrast, touch controls, forced colors and reduced motion in all three locales.
- Verify projects, repository history, editor, search, import/export, account, GitHub and Supabase flows using non-production fixtures. Do not expose secrets or private data.
- Record real browser and assistive technology evidence. Static assertions alone do not demonstrate WCAG compliance.

## Performance and release
- Target p75 LCP <= 2.5s, INP <= 200ms and CLS <= 0.1, segmented by mobile and desktop. Record field data separately from lab data.
- Require passing CI, regression review of open Studio PRs and staging smoke checks before deployment. Do not weaken auth, CSP, MFA, tenant isolation or branch protection.
- Keep current limitations visible; do not claim unsupported features or certifications.

References: https://www.w3.org/TR/WCAG22/ ; https://owasp.org/projects/asvs/ ; https://web.dev/articles/vitals
