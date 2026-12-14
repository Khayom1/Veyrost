# VEYROST open-PR reconciliation — 14 December 2026

## Advanced cycle reconciliation

The advanced product cycle started from merged PR193–205 at
`35eaf9cf1a29bc689fd1f9c883e9c66b0b1a0ae3`. New source work was split
by independent ownership and integrated normally after exact-head CI and
separate source review. The current checkpoints are in
[company status](../PROJECT-STATUS.md) and the
[engineering evidence record](ADVANCED-ENGINEERING-20261214.md).

| Candidate | Current disposition | Reason |
| --- | --- | --- |
| PR206,207,208,210,211,212,213,215,216,217,218,219,220,221,222,223 | Advanced source increments, each with its own reviewed and tested checkpoint | Organizations, shared authorization/projects/discussions, profiles, Account intake, canonical editor/public/import, private inbox and combined acceptance. See the current evidence record; no old branch-wide merge was used. |
| PR209 | Useful dated-document clarification selectively incorporated into this current documentation update; predecessor superseded, not merged wholesale | Preserve the mandatory read-current-status-first rule in AGENTS.md and all security/recovery/release gates. Its old status and capability snapshots predate this cycle and are not replayed. Historical hosting/acceptance records now identify their dates and refer to current source evidence. |
| PR214 | Separate AI-infrastructure Draft, left unmerged and unmodified | Its twelve AI bridge/provider files were identified as a separate active change. The author did not request production/merge. It has not passed this cycle's independent source/release review; its providers are not reported as activated or free verified inference. |
| The 79 predecessor PRs below | Historical dispositions retained against their recorded baseline | This cycle did not assert that every old semantic diff is redundant. No bulk closure, blind merge, force push or reopening of paused order intake. |

The documentation update does not authorize production, provider activation,
legal policy approval or spending. Its exact final head must pass its own
applicable checks before merge. Closing a superseded documentation predecessor
does not delete its branch or historical evidence.

## Earlier recorded comparison

Recorded baseline main: `0462376e4175be04044a2b43652cc98b18a8d1ea`. That earlier inventory contained 83 open PRs and excluded its four session branches #196–199, covering 79 preceding PRs. These counts describe that dated snapshot, not a continuously current open-PR total.

Method: read live GitHub metadata; compare each PR merge-base changed path with main by exact Git blob and mode; inspect selected current/old security and corporate source. Exact path equality is evidence of source incorporation, not current production deployment. Partial differences are not automatically classified as obsolete. No old PR was merged, closed, force-pushed or deployed.

| Group | PRs | Disposition and concrete reason |
|---|---|---|
| Exact source supersession | #175 | All three changed files match the current main blob and mode exactly: resource-admission module, contract, and test. No source port is needed; no closure was performed. |
| Studio predecessor candidates | #91, #94, #102, #103, #104, #105, #106, #107, #124, #127, #131, #132, #134, #138, #140, #141, #142, #143, #145, #148, #151, #154, #155, #159 | Useful core work is incorporated into the current Studio successor, but branches are not identical. Preserve the newer native Git, owner/session/audience and resource boundaries. Selective security diffs confirm canonical webhook delivery IDs and bounded admission, stronger credential detection, non-starving request-body admission, and bounded MCP admission. Old branch-wide merges would revert later code and status. This is selective reconciliation, not an assertion that every historical diff is redundant. |
| Account predecessor candidates | #62, #166, #170 | Current Account source includes supplementary breach screening and privacy lifecycle work. The inspected residual breach-screen diff adds caller cancellation; privacy CI adds actual backup/restore and delivery tests. Current direct-session and guarded rollback changes in PR197 supersede older proxy code. No production provider setting is inferred from source. |
| Existing-order and schema history | #24, #28, #33, #38, #40, #43, #44, #45, #46, #50, #51, #55, #56, #57 | Do not re-enable order intake or replay historical migrations. Dushanbe-local deadlines are implemented in order-date.mjs; notifications are now owner-scoped, bounded and guarded through dashboard-core.mjs rather than the old notification module. Remaining old ACL/default-grant entries are historical evidence to compare with the current migration ledger and safe provider metadata, not permission to apply them. Regression histories are retained; no blind merge or closure. |
| Corporate component predecessors | #15, #48, #53, #54, #65, #66, #69, #72, #116, #120, #121, #125, #129, #133, #135, #136 | Current corporate navigation, localized profiles, root-relative 404 recovery, metadata and motion controls differ substantially. Old-domain copy and old lastmod dates must not be restored. PR53 used the company emblem as Person.image; current SEO deliberately allows a branded Open Graph preview without presenting it as a portrait. PR136 contains an older production-evidence helper absent under that filename; it is not proof that the current deployment is verified. |
| Overlapping portal feature/release chains | #119, #130, #137, #144, #147, #149, #150, #152, #153, #156, #157, #158 | Do not merge 96-113-file predecessor candidates. The concrete protected HTML Range/conditional gap from PR147 was ported narrowly and fixed in merged PR195. The advancedSearch/publishedRouteMatch functions targeted by PR149 do not exist in the current simpler corporate search implementation, so its alias patch cannot be replayed alone. Advanced search summaries/scope controls and design-token tooling are potentially useful future feature sources, not isolated current bug fixes; stale domain, Account and release assumptions require a fresh implementation review. |
| Retired or conflicting architecture | #11, #19, #20, #59, #60, #95, #161, #162, #163 | Spatial prototypes, GPT-01 operations structures, Services/Studio split proposals, Mission release chains and order-intake expansion do not define current architecture. Extract only an independently evidenced compatible technical change. Do not restore agents, broaden service promises, reopen order intake or replace company/Account/product boundaries. |

## Source evidence

- PR175: all three changed paths are byte-for-byte and mode-identical to main.
- PR131/142: current marketplace-webhook.mjs retains delivery.toLowerCase() and adds strict signature shape, content encoding, byte/deadline/abort admission and strict UTF-8.
- PR143: current credential-preflight.mjs retains earlier credential/path protections and adds service-role JWT, provider token, path-segment and credential-in-path coverage.
- PR159: current cloud-repository-admission.mjs retains periodic event-loop yielding/deadline checks and adds shared bounded UTF-8 admission. Current direct Studio claims also reject client_id. MCP admission has explicit identity/limiter deadlines.
- PR170: current privacy workflow and breach screen add restoration/delivery coverage and caller cancellation; old core code would regress later authentication controls.
- PR53: its Person.image was the old-domain company emblem. Current scripts/seo-integrity.mjs explicitly permits omission of a portrait while requiring consistent supplied image metadata.
- PR55: current assets/dashboard-core.mjs verifies current owner and assurance, bounds queries and read markers, and ignores stale results. It replaces the old standalone notification module.
- PR147: the narrowly ported fix is merged as PR195; the predecessor branch itself remains a broad stale release candidate.

## Outcome

No additional small, independently reproducible missing defect was found in the selected residual source. No new PR was created solely to copy historical code. Optional legacy search/design enhancements remain identifiable, but they are not reported as completed or production-enabled. A full semantic review of every historical file is not claimed.

The table above retains the reviewed PR numbers, comparison baseline and reasons. Temporary raw comparisons were used for this review; they are not production evidence or permanent release artifacts.
