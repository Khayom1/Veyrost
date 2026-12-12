# VEYROST

**[VEYROST](https://veyrost.com/) is a digital technology and software development brand in Tajikistan, founded by Khayom Abdurahmonov.** We build digital products, applications, web platforms, developer tools and automation software. We do not currently manufacture hardware or physical products. VEYROST currently focuses on its own digital products. Custom development services and new orders are postponed; existing customers retain access to their order history. The intended domain structure is documented below; existing customer access is maintained during the transition.

## Company architecture

- **[veyrost.com](https://veyrost.com/)** — the corporate website: company information, official announcements and product discovery.
- **[account.veyrost.com](https://account.veyrost.com/)** — the intended central registration, sign-in and account management service. Its production readiness must be verified independently; an isolated implementation is not a production release.
- **Project subdomains** — independent company products, including the browser workspace currently named Studio. Each product has its own scope, release status and security requirements.

Historical agent assignments, mission labels and dated progress percentages are not authoritative company status. Use current source, CI, deployed behavior and explicit owner decisions.

## VEYROST Studio — browser-based coding workspace

[VEYROST Studio](https://studio.veyrost.com/about) is an independent browser-based workspace. Users can create and edit source files from a phone, tablet or computer, choose web, Python or Node.js source templates, search code, run local diagnostics, import supported public GitHub files and export ZIP or JSON. Templates do not execute Python or Node.js. Private cloud storage requires a verified account and MFA and has resource limits. Code execution, hosting, automatic publishing and AI integration are not currently available; personal GitHub authorization is not yet generally available.

- [Public Studio overview](https://studio.veyrost.com/about)
- [Open the workspace](https://studio.veyrost.com/)

## Official company updates

[Company & newsroom](https://veyrost.com/company) — dated announcements, documented product status, roadmap and official contact links. Update the dated news and roadmap sections in `company.html`, including the RU/TJ translations, and verify the production URL after publishing. Do not publish customer data, unverified metrics or promised release dates.

## Existing customer orders

New custom development orders are paused. Existing customers can [track their orders](https://veyrost.com/orders) and access support through their account.


<p align="center">
  <strong>TECHNOLOGY · INTELLIGENCE · INDEPENDENT ENGINEERING</strong><br>
  <em>Build useful technology. Connect ideas. Engineer what comes next.</em>
</p>

<p align="center">
  <a href="https://veyrost.com/"><img src="https://img.shields.io/badge/Website-veyrost.com-8b7cf6?style=for-the-badge&logo=googlechrome&logoColor=white" alt="Official website"></a>
  <a href="https://github.com/Khayom1/Veyrost"><img src="https://img.shields.io/badge/Platform-VEYROST-171923?style=for-the-badge&logo=github" alt="VEYROST"></a>
  <a href="https://github.com/Khayom1/SkillGuard"><img src="https://img.shields.io/badge/AI%20Security-SkillGuard-8b7cf6?style=for-the-badge" alt="SkillGuard"></a>
  <a href="https://github.com/Khayom1/VEYROST-DEVKIT"><img src="https://img.shields.io/badge/Engineering-DEVKIT-46b9d4?style=for-the-badge" alt="VEYROST DEVKIT"></a>
  <a href="https://veyrost.com/request-help"><img src="https://img.shields.io/badge/Community-Contributions-10b981?style=for-the-badge" alt="Community contributions"></a>
</p>

<p align="center">
  <a href="https://veyrost.com/"><img src="https://raw.githubusercontent.com/Khayom1/Veyrost/main/assets/veyrost-ecosystem.svg" width="100%" alt="Animated VEYROST ecosystem architecture"></a>
</p>

---

## Community contributions

VEYROST focuses on its own digital products. New custom development orders are paused. Contributions to existing public projects are welcome through bug reports, suggestions, documentation and code review, subject to each project's license and contribution process.

- [Community contribution guidance](https://veyrost.com/request-help)
- [Public project directory](https://veyrost.com/projects)

Contributions do not guarantee acceptance or delivery. Do not publish private information or credentials.

---

## The vision

**VEYROST is a digital technology and software development brand founded by Khayom Abdurahmonov in Tajikistan.**

It is being developed as an ecosystem, not a single application. The goal is to turn research, experimentation and engineering into useful software and systems—with clear documentation, honest product status and an emphasis on practical value.

The ecosystem begins with software, AI security and developer tooling. Its direction can expand as real projects are built and validated.

## The ecosystem

[Products](https://veyrost.com/products) · [Projects](https://veyrost.com/projects) · [Services](https://veyrost.com/services)

| Product | Domain | Purpose |
| --- | --- | --- |
| [VEYROST Studio](https://studio.veyrost.com/about) | Developer workspace | Browser-based source editing, templates, local diagnostics and export. |
| [SkillGuard](https://github.com/Khayom1/SkillGuard) | AI security | Local-first static security scanning for AI agent skills and their bundled files. |
| [VEYROST-DEVKIT](https://github.com/Khayom1/VEYROST-DEVKIT) | Developer tooling | Local-first repository health, quality and selected security checks with explainable reports. |
| [VEYROST](https://veyrost.com/) | Corporate website | Company information and product discovery; not a product workspace. |

### SkillGuard — AI security

SkillGuard inspects AI agent skill bundles for prompt-injection patterns, exposed secrets, hidden Unicode, risky execution chains, persistence mechanisms and permission concerns.

- Offline scanning; no API key required.
- Explainable findings with rule IDs, severity and file locations.
- CLI, JSON and SARIF reporting.
- Integrity lock and verification workflow.
- GitHub Actions integration.

**Repository:** https://github.com/Khayom1/SkillGuard

### VEYROST-DEVKIT — repository intelligence

VEYROST-DEVKIT helps developers understand the condition of a repository before they ship it.

- Repository hygiene and project-structure checks.
- Heuristic detection for selected exposed-secret patterns.
- Explainable health scoring and prioritized remediation.
- Text, JSON, Markdown, HTML and SVG reports.
- Local execution without sending repository contents to an external service.

**Repository:** https://github.com/Khayom1/VEYROST-DEVKIT

## Engineering principles

1. **Useful before impressive.** Every feature should solve a real problem.
2. **Local-first where practical.** Minimize unnecessary data transfer and external dependencies.
3. **Explainable by design.** Reports should tell people what was found and why it matters.
4. **Security is a process.** Heuristic scanners are helpful layers—not certifications or guarantees.
5. **Honest project status.** Released features, active work and future concepts must be clearly distinguished.
6. **Small, verifiable steps.** Tests, documentation and reproducible releases matter more than inflated claims.

## Current stage

VEYROST focuses on developing its own digital products. SkillGuard and VEYROST-DEVKIT are separate public repositories with their own code, documentation, licenses and release histories. This repository connects them at the ecosystem and discovery level; it does not merge their source code or imply shared runtime dependencies.

## Engineering prototypes

The 3D simulation and spatial interface remain in the repository for development. These are development prototypes, not company-wide readiness criteria or released product commitments.

## CI and release verification

- **Site validation** runs the complete CommonJS and ES-module Node test suites, checks JavaScript module syntax, audits local HTML/CSS references and fragment targets, validates self-canonical URLs, reciprocal HTML/sitemap hreflang mappings, Open Graph/Twitter share metadata, same-origin article banner assets, homepage Organization/WebSite JSON-LD and Article/BlogPosting metadata, validates sitemap XML, and calculates source-evidence progress.
- **AURA checks** run focused AURA and shared interaction tests. They remain active on every pull request to `main`; pushes to `main` and feature branches are limited to AURA-related paths.
- **Matter checks** run focused engine and protected-control tests, Supabase Edge Function tests with Deno, and Python generator safety tests. They also remain active on every pull request to `main`, while push runs are path-filtered.
- **3D checks** validate the service simulation, regenerate the three committed GLB models deterministically, compare the generated files byte-for-byte, and verify that each compressed GLB expands to its committed raw model.
- **Deployment smoke tests** run after main-branch pushes. They check canonical page content, first-party stylesheet/script/media responses and MIME types, same-origin redirects, sitemap coverage and published HTML locations, and the public crawler policy in `robots.txt`.
- **Workflow validation** runs checksum-verified actionlint across every repository workflow. Official checkout, setup-node, setup-python and Deno actions use their current Node 24-compatible releases; project test runtimes remain explicitly versioned.
- **Supabase Edge Functions production deploy** is manual-only and main-only. It requires a protected GitHub `production` environment, reviewer approval, and the `SUPABASE_ACCESS_TOKEN` environment secret. A source/config/test preflight runs before the pinned Supabase CLI deploys only `veyrost-auth` and `veyrost-proxy`. Provider keys remain in Supabase, never in GitHub Actions. See [Supabase deployment](supabase/DEPLOYMENT.md) and the [production release checklist](supabase/RELEASE-CHECKLIST.md).
- Workflows use read-only repository permissions, cancel superseded non-production runs on the same ref, and set explicit job timeouts. The Supabase production deployment intentionally does not cancel an in-progress deployment. Third-party assets are not fetched by the first-party deployment verifier.

## Official links

- **Website:** https://veyrost.com/
- **Central repository:** https://github.com/Khayom1/Veyrost
- **SkillGuard:** https://github.com/Khayom1/SkillGuard
- **VEYROST-DEVKIT:** https://github.com/Khayom1/VEYROST-DEVKIT
- **Community contributions:** https://veyrost.com/request-help
- **Official service information:** https://veyrost.com/services · [Русский](https://veyrost.com/services-ru) · [Тоҷикӣ](https://veyrost.com/services-tg)
- **Official founder information:** [English](https://veyrost.com/person) · [Русский](https://veyrost.com/person-ru) · [Тоҷикӣ](https://veyrost.com/person-tg)
- **Founder:** https://github.com/Khayom1

## Founder

**Khayom Abdurahmonov** — Founder of VEYROST.

VEYROST began as independent experimentation with limited resources. The operating principle remains simple:

> Build first. Verify what works. Improve what matters.

---

<p align="center">
  <strong>VEYROST</strong><br>
  <sub>Independent technology. Connected engineering. A larger horizon.</sub>
</p>
