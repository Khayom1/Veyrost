# Third-party notices — preliminary inventory

Reviewed against main f74344183d246221995919eef8d1e380908ee81a on 2026-12-13. This inventory records upstream licenses and unresolved attribution, not a new license for VEYROST. Preserve all original copyright and license notices. External services are not automatically software dependencies or grants to redistribute their content.

| Component | Observed use in source | Upstream evidence and status |
| --- | --- | --- |
| Three.js and addons | `3d/index.html` references 0.180.0; `spatial.html` references 0.187.0 via CDN | [r180 MIT license](https://github.com/mrdoob/three.js/blob/r180/LICENSE) and [r187 MIT license](https://github.com/mrdoob/three.js/blob/r187/LICENSE) verified in upstream source. Copyright 2010–2025 and 2010–2026, three.js authors, respectively. Verify actual CDN artifacts and addon notices before redistribution. |
| MediaPipe Tasks Vision | `aura-engine.mjs` references 1.2.2 JS/WASM CDN | [v1.2.2 Apache-2.0 source license](https://github.com/google-ai-edge/mediapipe/blob/v1.2.2/LICENSE) verified. Exact npm package/WASM binary notices and transitive components still require verification. |
| Hand Landmarker model | `aura-engine.mjs` references Google-hosted float16/1 model | [Official task documentation](https://ai.google.dev/edge/mediapipe/solutions/vision/hand_landmarker). Model bundle rights and complete notices are unresolved; code license alone is not evidence for the model. |
| Supabase JS client | `assets/veyrost-auth-client.mjs` references 2.120.0 CDN module | [v2.120.0 MIT source license](https://github.com/supabase/supabase-js/blob/v2.120.0/LICENSE) verified, copyright 2020 Supabase. Exact distributed ESM bundle and transitive notices still require verification. |
| Supabase functions-js edge runtime declarations | Auth and Proxy index.ts reference JSR package | [Upstream MIT LICENSE](https://github.com/supabase/functions-js/blob/main/LICENSE) verified; exact resolved JSR package/version and transitives not verified. |

Exact upstream tagged source licenses were obtained for Three.js, MediaPipe and Supabase JS. Exact CDN package responses were not accessible; do not treat source-tag verification as binary-level clearance. No vendored LICENSE/NOTICE files were found by path in the current recursive source tree. This is not an exhaustive SBOM, and no license texts have been substituted for the original upstream copies. Obtain the exact release artifacts, keep their copyright/license texts and any required notices when distributing, record digest/version and review transitive code. Record separate service terms for Google, GitHub, Cloudflare, Supabase, Brevo, CDN services and any external APIs as applicable.

See [licensing review and owner decisions](docs/CORPORATE-LICENSING-REVIEW.md).

## Build and test dependencies — separate from runtime distribution

Source licenses read at the following refs; this is not a claim about every transitive dependency, runner image, downloaded binary or bundled notice. No workflow change is made.

| Tool | Source evidence | Scope |
| --- | --- | --- |
| actions/checkout | [v7 MIT](https://github.com/actions/checkout/blob/v7/LICENSE), [credential audit pin MIT](https://github.com/actions/checkout/blob/3d3c42e5aac5ba805825da76410c181273ba90b1/LICENSE) | CI |
| actions/setup-node | [v7 MIT](https://github.com/actions/setup-node/blob/v7/LICENSE), [credential audit pin MIT](https://github.com/actions/setup-node/blob/8fccf151e3ba8038c300f83b40c8fd1e94f9c5ce/LICENSE) | CI |
| actions/setup-python | [v7 MIT](https://github.com/actions/setup-python/blob/v7/LICENSE) | CI |
| actions/upload-artifact | [Pinned MIT](https://github.com/actions/upload-artifact/blob/cf430e030ddbb5b0abf93d22962f4752f3646cd9/LICENSE) | CI |
| denoland/setup-deno | [v2.0.5 MIT](https://github.com/denoland/setup-deno/blob/v2.0.5/LICENSE) | CI |
| supabase/setup-cli | [v3.2.0 MIT](https://github.com/supabase/setup-cli/blob/v3.2.0/LICENSE) | CI |
| actionlint | [v1.7.12 MIT](https://github.com/rhysd/actionlint/blob/v1.7.12/LICENSE.txt) | CI |
| Playwright | [v1.56.1 Apache-2.0](https://github.com/microsoft/playwright/blob/v1.56.1/LICENSE) | Browser tests; Chromium separate notices |
| Requests | [Upstream Apache-2.0](https://github.com/psf/requests/blob/main/LICENSE) | Python tests; exact installed version not pinned in reviewed workflow |

Sources: main workflow files. Runtime Node, Python, Deno, PostgreSQL images, Chromium, Supabase CLI binaries and transitive build dependencies remain separate inventory items; CI-only use is not evidence of redistribution. Model documentation identifies the Hand Landmarker model; the exact float16/1 bundle's rights and notice inventory still need artifact-level evidence. Exact CDN package requests were rejected by the retrieval environment; do not claim binary clearance.

## Additional artifact-level verification attempt
On 13 December 2026 the exact npm registry and jsDelivr package-metadata requests for MediaPipe 1.2.2, Three.js 0.180.0/0.187.0 and Supabase JS 2.120.0 were not accessible through the retrieval environment. [MediaPipe npm package](https://www.npmjs.com/package/@mediapipe/tasks-vision) identifies Apache-2.0 at package level; this is not verification of the exact 1.2.2 tarball or its WASM notices. The [upstream MediaPipe web README](https://github.com/google-ai-edge/mediapipe/blob/master/mediapipe/tasks/web/vision/README.md) references the exact configured hand model URL, which establishes upstream provenance of the reference but not a redistribution grant. Retain the artifact-level review gate; do not vendor or assert blanket clearance.
