# Licensing review — unresolved rights register

Source baseline f74344183d246221995919eef8d1e380908ee81a. Public repository visibility must remain unchanged. This is a rights investigation, not a licensing grant or revocation.

| Category | Evidence | Decision / missing evidence |
| --- | --- | --- |
| Historical MIT declaration | [Initial CITATION.cff](https://github.com/Khayom1/Veyrost/blob/5d6030c46ec6960cc99d3cf644b7de7b790a6e0c/CITATION.cff) explicitly stated MIT. [Immediate subsequent citation change](https://github.com/Khayom1/Veyrost/commit/40a7841d6377ff9acac6e2b3d64197b76e9c1122) removed that field; [later citation change](https://github.com/Khayom1/Veyrost/commit/869a1c8660f0d4008ad2e355d579a31d9453e8e2) and current citation do not state a license. The main-path LICENSE history query returned no commits. | Identify exact historical trees, public release dates, copyright holders and valid grants. Do not claim the historical declaration is retroactively revoked, or infer all current files are MIT. |
| Current first-party source and content | Current tree has no root LICENSE or LICENSE.md and no license/notice filename found in recursive path inventory. | File-by-file provenance and contributor permissions not established. Do not declare proprietary or open-source licensing. |
| Third-party runtime dependencies | [Inventory](../THIRD-PARTY-NOTICES.md) records upstream MIT and Apache-2.0 code licenses and version-specific gaps. | Obtain exact notices and transitive bundle evidence; model redistribution rights and WASM notices remain unresolved. |
| Brand and editorial assets | assets/veyrost-emblem.png, assets/veyrost-logo.png, assets/veyrost-emblem.svg, assets/veyrost-mark.svg, assets/veyrost-symbol.svg, assets/veyrost-social-preview.svg, assets/veyrost-ecosystem.svg, assets/horizon.svg; posts/banner-*.jpg. | Provenance, authorship, permissions and any third-party elements not verified. Public presence is not proof of rights. Obtain original creation records and usage permissions; do not add blanket rights statements. |
| Procedural GLB models | [Asset documentation](../3d/assets/README.md) identifies deterministic generator and models. | Generator and output provenance/rights require owner verification. Generated files are not automatically licensed. |
| Separate public projects | README links SkillGuard, DEVKIT and portfolio projects; separate repos own license and release histories. | Verify each project's actual license before reuse or redistribution; do not apply their terms to this repository. |
| Build tooling and external services | Workflows, scripts, CDN and provider calls; no root package manifest/lockfile found. | Inventory pinned action/tool versions, dependencies, external terms, any copied code/media/font licenses and release artifacts. |

## Required completion
Generate path-level inventory across historical and current trees, classify historical MIT candidates, confirmed first-party rights, third-party components and unverified files. Record evidence of authorship and license/notice requirements for each version, including deleted/renamed files. Resolve any conflicting rights privately; do not publish contributor personal data or credentials. Confirm exact notices, supply original upstream license texts where required, and review redistribution of model/WASM and media. Obtain owner/legal decision before issuing a new repository license or modifying a valid existing license. Historical evidence is preserved; no LICENSE file is introduced.

## Historical MIT scope — exact tree evidence

The non-truncated tree at the initial MIT declaration commit contains exactly six blobs. The subsequent commit that removes the license field has six blobs and changes only CITATION.cff. All six historical paths still exist on current main, but only one blob is identical. The historical declaration is evidence for review, not proof of an enforceable grant by every rights holder or a blanket license for later content.

| Historical path | Current state relative to historical blob |
| --- | --- |
| CITATION.cff | Modified |
| README.md | Modified |
| index.html | Modified |
| robots.txt | Modified |
| sitemap.xml | Modified |
| googlecd88ff81f0b6c527.html | Identical |

Preserve any valid historical MIT permissions and original versions. The rights holder must confirm the original public availability and authority, exact portions carried into modified files, and independently license later additions before a new license is adopted. Current main contains 406 blobs; the other 400 paths are absent from this six-path historical snapshot and cannot be assigned MIT on that evidence alone. Separate provenance and license checks remain necessary.
