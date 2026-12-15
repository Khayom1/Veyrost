# VEYROST DEVKIT native product hub

This directory is the separate-origin installation and documentation hub for the existing native VEYROST-DEVKIT product. Deploy **only `hosting/devkit-site/public/`** as the root of `https://devkit.veyrost.com/`. It is not part of the corporate document root, Account, Studio or their authentication/runtime paths.

## Source and ownership

Task: VEYROST-DEVKIT-HUB-01, SOMON-REVIEW. Initial Veyrost base: `7841cec7d4ac13f0802555c132d54d63f261791c`. All 85 open PR changed-file inventories were checked before implementation; none touched this new directory. Existing corporate/auth/hosting files were not changed. Lead owns final integration, provider configuration, domain binding and status.

The distributed DEVKIT source is [9c97d4a8490401b14a00c2ba0c1f3b7451e25e2f](https://github.com/Khayom1/VEYROST-DEVKIT/tree/9c97d4a8490401b14a00c2ba0c1f3b7451e25e2f), version 0.3.0, MIT. [Public source installation run](https://github.com/Khayom1/VEYROST-DEVKIT/actions/runs/49587431248) verified the archive/install/native flow on Linux x64 / Node 26.13.1 / npm 11.20.0. Archive SHA-256: `ce0d0f0eaca02ed6b4ab6ea7d4ab1d57f07a75184d7ba1b5843811eb6001f492`.

There is no npm registry, Git tag or GitHub Release claim. The previous 0.2.0 source is a rollback reference, not a snapshot-format compatibility promise. This hub does not run a native scanner in a browser or imply Windows/macOS/physical Termux acceptance.

## Maintain the static documents

No package install or build service is required to serve the committed public directory. HTML contains all translated content and commands; JavaScript only enhances copy buttons.

- `site-data.json`: reviewed release facts, exact shell commands, and complete English/Tajik/Russian content.
- `template.mjs`: pure deterministic HTML/plaintext templates.
- `build.mjs`: Node built-in-only maintainer generator.
- `public/assets/hub.css`, `hub.mjs`: shared style and optional clipboard enhancement.
- `public/assets/veyrost-emblem.png`: exact existing corporate PNG blob `23e6be9a9e406f365d789ed5be789ee84d92b647`; no brand alteration.
- `public/404.html`, `_headers`, `_redirects`: explicit error and hosting metadata.

After editing the source data or templates:

```sh
node hosting/devkit-site/build.mjs
node hosting/devkit-site/build.mjs --check
```

The check only verifies generated-file freshness; it is not browser or product acceptance. Commit source and generated outputs together. Keep all three language versions complete and the copied command bytes identical. Avoid inventing dates, verification claims or new source hashes.

## Public contract

| Path | Content |
|---|---|
| `/` | Complete English guide |
| `/tg/` | Complete Tajik guide |
| `/ru/` | Complete Russian guide |
| `/404.html` | Trilingual recovery links; unknown routes must retain HTTP 404 |
| `/release.json` | Schema-1 source provenance, installation evidence and support scope |
| `/checksums.txt` | Archive SHA-256, filename `source.tar.gz` used by the recipe |
| `/offline-guide.txt`, `/tg/offline-guide.txt`, `/ru/offline-guide.txt` | Full localized native workflow for saving offline |

Stable section anchors: `install`, `review`, `reports`, `coverage`, `reference`, `privacy`, `source`. Stable command IDs: `command-install`, `command-path`, `command-before`, `command-after`, `command-compare`, `command-report`, `command-json`, `command-threshold`. Buttons use `data-copy` with the suffix; they remain hidden if JavaScript is unavailable. Each has a localized contextual accessible name.

Clipboard writes occur only on a user click. Missing/denied clipboard access focuses the corresponding command and selects its exact text, with localized live instructions. If selection APIs are unavailable, the message asks for manual selection without claiming success. No storage, cookies, telemetry, external fonts, automatic external requests or service worker are introduced. The offline guide and native reports support offline reading; website reload while offline is not promised.

## Installation boundary

The exact copied Linux recipe honors an absolute `DEVKIT_PREFIX`, defaults to a new user-local versioned directory, refuses an existing prefix, and never edits the shell profile. It verifies the immutable archive SHA-256 before tar/npm and uses offline packaging/installation with lifecycle scripts disabled. npm cache stays inside that prefix. The PATH command is separate and terminal-local.

curl 8.4.0 or newer is a documented prerequisite: its streaming file-size limit bounds the HTTPS download along with connect/total timeouts. GNU tar/sha256sum and an already installed Node/npm are required. A failed new installation directory is left for inspection; cleanup never deletes an existing installation.

Actual acceptance must execute the unchanged copied commands in a disposable absolute prefix containing spaces, inspect both native binaries, test checksum refusal, and exercise the documented project/sibling-artifact workflow. These are new hub integration risks; the earlier native benchmark is not repeated by this hub.

## Hosting and security contract

This is **assets-only hosting**. No Worker entry point, server code, database, auth or runtime binding is needed. The lead must keep `run_worker_first: false` and `cache_options.enabled: false` in provider assets settings; Workers Caching is a separate billable feature. No paid service, paid runner or storage artifact is introduced.

Apply `_headers` and `_redirects` as real provider metadata. The restrictive CSP allows only same-origin static scripts/styles/images and forbids connections, forms, frames, objects and base URLs. No inline script/style exception is needed. Every response uses nosniff, no-referrer and same-origin resource/opener policies. JSON and plaintext downloads have explicit UTF-8 content types. Use the real custom 404 response; do not rewrite arbitrary paths to index with status 200.

Local source/browser acceptance is separate from live acceptance. After deployment, verify exact asset bytes, localized routes, redirects, content types, real headers, HTTP 404 and immutable source provenance at the public origin. Do not describe an isolated browser pass as a live deployment.

## Primary references and applied decisions

Checked **2026-12-15**:

- [web.dev internationalization](https://web.dev/learn/design/internationalization): complete per-language documents, HTML `lang`, language links with `lang/hreflang`, alternate/canonical URLs, logical CSS and wrapping for longer translations.
- [web.dev accessibility](https://web.dev/learn/design/accessibility): semantic headings/landmarks, focusable skip target, keyboard-visible focus, relative text sizes, no hover-only instructions, reflow at narrow widths, reduced-motion-aware transitions.
- [W3C Clipboard API](https://www.w3.org/TR/clipboard-apis/): explicit user-initiated asynchronous copy, honest unavailable/denied fallback, no clipboard reads.
- [curl official manual](https://curl.se/docs/manpage.html#--max-filesize): 8.4.0 streaming-size behavior, bounded HTTPS download, verify before extraction.
- [Cloudflare static assets billing](https://developers.cloudflare.com/workers/static-assets/billing-and-limitations/): assets-only deployment; no paid Workers Caching.
- [Google OAuth best practices](https://developers.google.com/identity/protocols/oauth2/resources/best-practices): no identity scopes or login when this local-tool distribution does not need an account.

Independent acceptance lives in lead/VERIFY-owned files outside this directory. It covers real Chromium at 320/360/1280, all locales, keyboard/clipboard/no-JS/offline-loaded behavior, local links, accessibility checks, no automatic external requests and exact native commands. Browser engine, OS/device and assistive-technology claims must follow actual evidence.
