# Third-party notices — preliminary inventory

Reviewed against main f74344183d246221995919eef8d1e380908ee81a on 2026-12-13. This inventory records upstream licenses and unresolved attribution, not a new license for VEYROST. Preserve all original copyright and license notices. External services are not automatically software dependencies or grants to redistribute their content.

| Component | Observed use in source | Upstream evidence and status |
| --- | --- | --- |
| Three.js and addons | `3d/index.html` references 0.180.0; `spatial.html` references 0.187.0 via CDN | [r180 MIT license](https://github.com/mrdoob/three.js/blob/r180/LICENSE) and [r187 MIT license](https://github.com/mrdoob/three.js/blob/r187/LICENSE) verified in upstream source. Copyright 2010–2025 and 2010–2026, three.js authors, respectively. Verify actual CDN artifacts and addon notices before redistribution. |
| MediaPipe Tasks Vision | `aura-engine.mjs` references 1.2.2 JS/WASM CDN | [v1.2.2 Apache-2.0 source license](https://github.com/google-ai-edge/mediapipe/blob/v1.2.2/LICENSE) verified. Exact npm package/WASM binary notices and transitive components still require verification. |
| Hand Landmarker model | `aura-engine.mjs` references Google-hosted float16/1 model | [Official task documentation](https://ai.google.dev/edge/mediapipe/solutions/vision/hand_landmarker). Model bundle rights and complete notices are unresolved; code license alone is not evidence for the model. |
| Supabase JS client | `assets/veyrost-auth-client.mjs` references 2.120.0 CDN module | [v2.120.0 MIT source license](https://github.com/supabase/supabase-js/blob/v2.120.0/LICENSE) verified, copyright 2020 Supabase. Exact distributed ESM bundle and transitive notices still require verification. |
| Supabase functions-js edge runtime declarations | Auth and Proxy index.ts reference JSR package | [Upstream project and MIT license](https://github.com/supabase/functions-js); exact resolved package/version and transitives not verified. |

Exact upstream tagged source licenses were obtained for Three.js, MediaPipe and Supabase JS. Exact CDN package responses were not accessible; do not treat source-tag verification as binary-level clearance. No vendored LICENSE/NOTICE files were found by path in the current recursive source tree. This is not an exhaustive SBOM, and no license texts have been substituted for the original upstream copies. Obtain the exact release artifacts, keep their copyright/license texts and any required notices when distributing, record digest/version and review transitive code. Record separate service terms for Google, GitHub, Cloudflare, Supabase, Brevo, CDN services and any external APIs as applicable.

See [licensing review and owner decisions](docs/CORPORATE-LICENSING-REVIEW.md).
