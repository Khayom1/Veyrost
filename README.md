# VEYROST

**[VEYROST](https://veyrost.com/) is a digital technology and software development brand in Tajikistan, founded by Khayom Abdurahmonov.** We build digital products, applications, web platforms, developer tools and automation software. We do not currently manufacture hardware or physical products. Accepted development work is currently free of charge within the agreed scope and available capacity; paid services are planned but not currently offered. We deliver the agreed result for small, clearly scoped jobs and a working MVP for larger projects. This repository contains the corporate website, client portal and browser-based coding workspace.

## VEYROST Studio — browser-based coding workspace

[VEYROST Studio](https://studio.veyrost.com/about) complements development requests with an independent browser-based workspace. Users can create and edit source files from a phone, tablet or computer, choose web, Python or Node.js source templates, search code, run local diagnostics, import supported public GitHub files and export ZIP or JSON. Templates do not execute Python or Node.js. Private cloud storage requires a verified account and MFA and has resource limits. Code execution, hosting, automatic publishing and AI integration are not currently available; personal GitHub authorization is not yet generally available.

- [Public Studio overview](https://studio.veyrost.com/about)
- [Open the workspace](https://studio.veyrost.com/)

## Official company updates

[Company & newsroom](https://veyrost.com/company) — dated announcements, documented product status, roadmap and official contact links. Update the dated news and roadmap sections in `company.html`, including the RU/TJ translations, and verify the production URL after publishing. Do not publish customer data, unverified metrics or promised release dates.

## Customer orders and project requests

**[Place an order / start a project](https://veyrost.com/orders)** — submit a project brief, create an account, track review status and receive updates. Scope and delivery terms are agreed after review; submission is not automatic acceptance. The [official service FAQ](https://veyrost.com/services#ordering-faq) explains what you can order and why submitting a brief is not the same as posting a command to an AI assistant.


<p align="center">
  <strong>TECHNOLOGY · INTELLIGENCE · INDEPENDENT ENGINEERING</strong><br>
  <em>Build useful technology. Connect ideas. Engineer what comes next.</em>
</p>

<p align="center">
  <a href="https://veyrost.com/"><img src="https://img.shields.io/badge/Website-veyrost.com-8b7cf6?style=for-the-badge&logo=googlechrome&logoColor=white" alt="Official website"></a>
  <a href="https://github.com/Khayom1/Veyrost"><img src="https://img.shields.io/badge/Platform-VEYROST-171923?style=for-the-badge&logo=github" alt="VEYROST"></a>
  <a href="https://github.com/Khayom1/SkillGuard"><img src="https://img.shields.io/badge/AI%20Security-SkillGuard-8b7cf6?style=for-the-badge" alt="SkillGuard"></a>
  <a href="https://github.com/Khayom1/VEYROST-DEVKIT"><img src="https://img.shields.io/badge/Engineering-DEVKIT-46b9d4?style=for-the-badge" alt="VEYROST DEVKIT"></a>
  <a href="https://veyrost.com/request-help"><img src="https://img.shields.io/badge/Request-Open--Source%20Help-10b981?style=for-the-badge" alt="Request open-source help"></a>
</p>

<p align="center">
  <a href="https://veyrost.com/"><img src="https://raw.githubusercontent.com/Khayom1/Veyrost/main/assets/veyrost-ecosystem.svg" width="100%" alt="Animated VEYROST ecosystem architecture"></a>
</p>

---

## Request open-source help

**VEYROST builds practical open-source tools, websites, automation and software for real problems. Open-source requests are reviewed separately from other project briefs.**

Have a concrete need? Submit a public request. Selected work is published as open source so everyone benefits.

- **[Request form (English)](https://veyrost.com/request-help)**
- **[GitHub Help Request template](https://github.com/Khayom1/Veyrost/issues/new?template=help-request.md)**
- Russian / Tajik versions available on the site.

Requests are reviewed case-by-case according to fit, safety, feasibility and available capacity. Acceptance is not guaranteed.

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
| [VEYROST](https://veyrost.com/) | Ecosystem | The central identity, product directory and long-term engineering direction. |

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

VEYROST is an independent, early-stage technology initiative. SkillGuard and VEYROST-DEVKIT are separate public repositories with their own code, documentation, licenses and release histories. This repository connects them at the ecosystem and discovery level; it does not merge their source code or imply shared runtime dependencies.

## Engineering prototypes

The 3D simulation and spatial interface remain in the repository for development. The public site focuses on services, the project portfolio and the customer portal.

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
- **Request open-source help:** https://veyrost.com/request-help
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
