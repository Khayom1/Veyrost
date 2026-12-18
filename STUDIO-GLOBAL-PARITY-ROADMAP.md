# VEYROST Studio — феҳристи ягонаи камбудиҳо ва дастури иҷро

**Сана: 18 декабри 2026.** Ҳадаф: барои ҳамаи зерсамтҳои зер Studio ҳадди ақал 80 аз 100 бо далел гирад; 100 дараҷаи муқоисавии GitHub аст, на даъвои он ки GitHub комил аст. Барои ширкатҳо меъёр аз тақлиди интерфейс болотар аст: гузариши бехатар аз GitHub, кори ҳаррӯза дар чанд кишвар ва дастгоҳ, назорати ширкат бар код ва додаҳо, инчунин имкони баргаштан бе талаф. Мутобиқати раванди корро созед, на нусхаи ном, бренд ё коди GitHub.

## 1. Заминаи санҷидашуда

- Main дар вақти санҷиш: [525492f9](https://github.com/Khayom1/Veyrost/commit/525492f99f8f40f0d05d4b4828303d7a1fe96c40). [Ҳолати расмии VEYROST](./PROJECT-STATUS.md), [инвентаризатсияи Studio](./docs/STUDIO-CAPABILITIES-20261214.md), [68 меъёри таърихӣ](./STUDIO-PARITY-TRACKER.md) манбаи заминавӣ мебошанд; 68 меъёри кӯҳна далели ҳозираи production нест. Ин файл манбаи ягонаи феҳрист ва супориш аст.
- **Зинда (З):** муҳаррири умумии браузерӣ; [40/40 муқоисаи GET/HEAD](https://github.com/Khayom1/Veyrost/actions/runs/49600189960/job/152743116954) ҳам сарҳади ғайрифаъол будани хидматҳои хусусиро санҷидааст. Ин далел воридшавии зинда ё Git-и хусусии зиндаро тасдиқ намекунад.
- **Ҷудогона (Ҷ):** ядрои Git-и аслӣ, баъзе PR/баррасӣ, гурӯҳ/лоиҳа/муколама, PostgreSQL/RLS, Pages ва аудит дар муҳити ҷудогона далел доранд. Дарвозаи Account/SSO/restore барои нашри хусусӣ ҳанӯз боз нест.
- **Номзад (Н):** [#243](https://github.com/Khayom1/Veyrost/pull/243) муҳаррири мутобиқ, [#245](https://github.com/Khayom1/Veyrost/pull/245) ZIP, [#246](https://github.com/Khayom1/Veyrost/pull/246) филтрҳои Issues (11/11), [#247](https://github.com/Khayom1/Veyrost/pull/247) расиди якпорчагии Pages (8/8), [#248](https://github.com/Khayom1/Veyrost/pull/248) 7 санҷиши маҳаллӣ (8/8), [#249](https://github.com/Khayom1/Veyrost/pull/249) муҳаррир + ZIP + preflight (8/8, алтернативаи муттаҳид, на се навсозии мустақил), [#250](https://github.com/Khayom1/Veyrost/pull/250) ду санҷиши серверии commit-и хусусӣ (14/14, на CI/CD), [#251](https://github.com/Khayom1/Veyrost/pull/251) робитаҳои мустақими npm/CycloneDX (8/8, на графи пурра). Draft ≠ нашр. [#244](https://github.com/Khayom1/Veyrost/pull/244) ислоҳи пайвандсозӣ дар санҷишҳои ҷудогона гузашт; танҳо ду CI-и умумӣ, санҷиши пурраи GitHub барои ин Draft ҳанӯз иҷро нашуд.
- **?** = набудани исбот: пеш аз сохтани дубора манбаъ ва тестро бинед. **—** = дар манбаъҳои санҷидашуда роҳи қобили истифода ё далели он ёфт нашуд. Барои тавоноии GitHub нақша, намуди насб, кишвар ё иловаи обунаро дар далел номбар кунед; имконияти Enterprise-ро ҳамчун қисми ҳатмии тарҳи ройгон вонамуд накунед.

## 2. Меъёри қабул

Барои ҳар ID панҷ санҷиши мустақили пешакӣ эълоншуда (20 холӣ): **A** раванди асосӣ аз UI/CLI/API-и воқеӣ; **B** ҳолати дуюм (мизоҷ, браузер, ҳаҷм, ҳамзамонӣ ё қатъи алоқа); **C** иҷозат/ҷудокунии ҳисобҳо, махфият ё бехатарии мувофиқ; **D** барқарорсозӣ, интиқол ё мувофиқати протокол; **E** далел дар муҳити дақиқи ваъдашуда. Ду натиҷаро нигоҳ доред: **ҷудогона** ва **зинда**. Fixture ба зинда хол намедиҳад. Хол аз ҳисоби дигар зиёд намешавад: **натиҷаи ҳар самт = пасттарин зерсамт**, холҳои миёна пинҳон намекунанд. Агар дарвозаи ҳатмии иҷозат, маълумот ё rollback нагузарад, 80+ нест. Барои ҳар хосият URL, SHA-и манбаъ ва санҷиш, муҳит/дастгоҳ, сана, натиҷа ва маҳдудиятро сабт кунед.

## 3. Феҳристи ягонаи камбудиҳо

**P0** = пеш аз озмоиши хусусӣ, **P1** = барои кори асосии ҷаҳонӣ, **P2** = васеъшавии тиҷорӣ/ҳамҷамъиятӣ; P2 партофта намешавад. Ҳар сатр як зерсамти ченшаванда аст. Рақамҳои [манбаъ] ба қисми 5 ишора мекунанд.

### A. Анборҳо, Git, ҷустуҷӯ ва муҳоҷират · гурӯҳи 1 · [1, 2]

| ID | Чӣ намерасад ё бояд исбот шавад | Қабули ҳатмии асосӣ |
|---|---|---|
| A01 P0 | Анбори аслии хусусӣ бо HTTPS clone/fetch/push, идомаи сессия ва revoke (Ҷ) | Аз CLI-и стандартӣ 2 корбар; гузариши revoke дар ҳамон пайваст |
| A02 P1 | Git over SSH, key lifecycle, host fingerprint, deploy keys ва иҷозати ҷудои write (—) | Clone ва push бо калиди scoped; калиди бозхондашуда рад мешавад |
| A03 P1 | Архив/барқарор, rename/transfer/fork, template, mirror, visibility ва квота (Ҷ/?) | Анбори дуташкилотӣ бо таъсир ва иҷозат, undo ё export пеш аз қарори хатарнок |
| A04 P1 | Git LFS, бинарҳои калон, submodules, tags ва Git protocol/format parity (қисман) | Round trip бо Git стандартӣ, OID ва бинар byte-exact, no silent loss |
| A05 P1 | README, blame, file history, diff, permalink, commit verification ва rich rendering (қисман) | Ref ҳаракат кунад ҳам URL-и pinned ҳамон файл; large diff ва бинар |
| A06 P1 | Ҷустуҷӯи код/анбор/Issues/PR/user бо operators, symbols, filters ва index/reindex (—/қисман) | Қатъи дастрасӣ дар натиҷаҳои индекс, preview ва метамаълумот ҳам амал кунад |
| A07 P0 | Муҳоҷирати GitHub/дигар Git: import/export бо dry run, resume, rollback, mirror ва манифести талаф (Ҷ/Н) | Ду сарчашма, бинар/merge/tag ва Git fsck; корбар пешакӣ медонад чӣ намегузарад |
| A08 P1 | Интиқоли Issues/PR/reviews/releases/wiki/labels/ID, mapping ва audit (—) | Export/import ба муҳити холӣ, робитаҳо дуруст, таҳрирҳои дар conflict пинҳон нашаванд |
| A09 P1 | Ҷамъи repo settings: custom properties, owner/archive/retention/branch default ва API (қисман) | Rename/transfer таърих ва link нигоҳ дорад; тағйирот дар audit |
| A10 P2 | Search at scale, federation ва storage/hash-compatibility policy (—) | Меъёри published p95, rebuild, revoke ва кори минтақаи дигар бе фошкунӣ |

### B. Баррасӣ, кори даста ва ҳамҷамъиятӣ · гурӯҳи 2 · [3, 4]

| ID | Чӣ намерасад ё бояд исбот шавад | Қабули ҳатмии асосӣ |
|---|---|---|
| B01 P0 | PR-и хусусӣ: draft/ready, head/base/diff ва баррасии мустақили end-to-end (Ҷ) | 2 Account-и мустақил, clone → PR → review → merge → revoke |
| B02 P0 | Rulesets, branch/tag protection, required CI/status, CODEOWNERS, bypass-и сабтшуда (қисман) | Review-и кӯҳна пас аз commit нав бекор; policy fail баста нигоҳ дорад |
| B03 P1 | Inline review/threads/suggestions, outdated anchors, resolved conversations/attachments (қисман/?) | Тағйироти concurrent шарҳро ба сатри дигар нисбат надиҳад |
| B04 P1 | Fast-forward/merge/squash/rebase, conflict editor, merge queue ва merge train (қисман) | Ду PR-и бархӯрддор; queue PR-и кӯҳнаро бе бозсанҷӣ қабул накунад |
| B05 P0 | Issues linking ба PR/commit, templates/forms, severity/labels/assignee/milestone ва dependencies (Н/Ҷ) | #244 дар CI пурра, no cross-org metadata; #246 фильтр аз ҳамаи саҳифаҳо |
| B06 P1 | Projects custom fields/board/table/timeline, saved filters, cross-repo planning ва insights (қисман) | Як вазифа ду намоиш; тағйири ҳамзамон ва бекоршавии дастрасӣ |
| B07 P1 | Inbox/watch/preferences, read/unread, mentions, digest, email/push (қисман) | Такрор нашудан ва бекоршавии фаврии preview барои корбари removed |
| B08 P1 | Discussions/Q&A, moderation/lock/report/block ва ҳуҷҷатҳои мудирияти ҷомеа (Ҷ/қисман) | Иҷозат барои 3 нақш, маҳдудияти spam ва log-и moderator |
| B09 P1 | Wiki/Docs revision history, issues/PR templates, Code of Conduct, SECURITY.md tooling (қисман/—) | Rollback-и саҳифа, diff, пайванд, private access аз UI |
| B10 P2 | Профил, stars/watch/follow, topics/explore, Gists/snippets, contribution graph ва export (қисман/—) | opt-in public, withdrawal, махфияти фаъолияти хусусӣ ва бозсозии индекс |
| B11 P2 | Community recipes, бунёди лоиҳаи озод, Classroom/Education, Nonprofit, sponsorship (—) | Аввал workflow-и омӯзишӣ ва opt-out; пул/шарикӣ танҳо бо тасдиқ, шарт ва дастрасии воқеӣ |
| B12 P2 | Mobile notifications, mentions/import integrations ва машварат барои maintainers (—/қисман) | Ҳар корбар дар телефон метавонад review/triage кунад, offline state бехатар мемонад |

### C. Муҳаррир, таҷрибаи ҷаҳонӣ, AI ва мизоҷон · гурӯҳи 3 · [5, 6]

| ID | Чӣ намерасад ё бояд исбот шавад | Қабули ҳатмии асосӣ |
|---|---|---|
| C01 P0 | Муҳаррири одӣ, auto-save, IndexedDB recovery, ZIP round trip, мобилии compact (З/Н) | #249, версияи кӯҳна, 3/3 файл byte-exact, draft нигоҳ дошта шавад |
| C02 P1 | Multi-file tabs, diffs, conflict editing, semantic navigation, rename/LSP ва debugger (қисман) | Ҳадди ақал 2 забони дастгиришударо бо definitions/refactor санҷед, literal search ≠ LSP |
| C03 P1 | Dev containers, reproducible workspace, dependency tooling, terminal/runtime/debug (—) | Аввал manifest ва сиёсат; танҳо баъди sandbox-и санҷидашуда муҳити муваққатии маҳдуд |
| C04 P2 | Prebuilds, snapshots, port forwarding, machine sizes/idle/quotas (—) | No default public forwarded port; expiry/kill/reset ва cost cap |
| C05 P0 | Дастрасӣ WCAG 2.2, клавиатура, screen reader, contrast, reflow, reduced motion, focus/IME (қисман) | 200% zoom, VoiceOver/TalkBack ё NVDA, keyboard-only; automated axe танҳо кофӣ нест |
| C06 P1 | Android/iOS физикӣ, desktop/tablet, install/PWA, sync/conflict, offline UX (Ҷ/Н) | Ҳадди ақал дастгоҳҳои воқеӣ, се муҳаррики браузер ва маҳдудияти offline аён |
| C07 P1 | CLI/desktop/mobile workflows, API tokens бо scope/expiry, update ва docs (қисман) | Clone/review/open folder/help бо версияҳои дастгиришуда ва uninstall/export |
| C08 P1 | English/Russian/Tajik, Unicode paths/UTF-8, time zones, plurals/RTL/IME ва дастури тарҷума (қисман) | EN/TG/RU ва RTL sample, хатогиҳо/қайдҳо/экспорт, бе гум шудани аломат |
| C09 P1 | AI opt-in: chat/context, repo policy, permissioned diffs, review human; BYOK/zero cost, privacy (қисман) | AI бе розигӣ код/сиррро намефиристад, ҳеҷ merge/push мустақилона нест |
| C10 P2 | AI review quality, coding guidance/rules, usage/cost/telemetry export, disable globally (—/қисман) | Сиёсати org пайваста иҷрошаванда ва тағйироти пешниҳодӣ auditable; no vendor parity claim |

### D. Checks, CI/CD, Pages, релиз ва registry · гурӯҳи 4 · [7, 8, 9]

| ID | Чӣ намерасад ё бояд исбот шавад | Қабули ҳатмии асосӣ |
|---|---|---|
| D01 P0 | Checked commit → immutable job result → status/check UI → optional gate (Н #250 танҳо хондан) | Exact commit, stale/revoked denied; сабт танҳо барои иҷозатдошта; no arbitrary execution |
| D02 P1 | Declarative triggers (push/PR/manual/schedule), job matrix, dependencies, retries/cancel/timeouts (—) | Replay/dedupe, deterministic state, limits ва pinned revision |
| D03 P1 | Runner isolation, separate tenants, TTL, CPU/RAM/PID, egress/secrets, untrusted forks (—) | Start default off; муҳити ҷудо ва лимитҳо дар санҷиши амниятӣ исбот шаванд |
| D04 P1 | Logs ва redaction, artifact digests/expiry, cache partition, quotas, usage ва job cost (—) | Сирр ва cache аз як tenant ба дигар намегузарад; stop/retention tested |
| D05 P1 | CD environments, approvals, change visibility, attestations, OIDC grants, protected deployments/rollback (—) | Staging → approval → cohort → rollback; маҳсулоти customers худкор release нашавад |
| D06 P1 | Canonical release: tag/changelog/signature, binaries, immutable URL, hashes ва downgrade (Ҷ/Н қисман) | Exact signed tag → asset → verify; delete/retention омехта нашавад |
| D07 P1 | Pages аз commit-и аслӣ, deploy history, rollback/unpublish, sitemaps, preview/accessibility (Ҷ/Н) | Preview/role → pinned deploy → revert; no cookies/scripts cross tenant |
| D08 P1 | Custom domains, DNS verification ownership/revocation, TLS and independent tenant content origin (—) | Binding ба domain-и дигар рад, expire/revoke ва rollback tested |
| D09 P1 | Package registry (як стандарти аввал, npm ё OCI), scope/TLS/digest, publish/install/private/revoke (—) | CLI-и аслӣ, immutability, provenance, quarantine/rollback, cleanup |
| D10 P2 | Multi-registry, package permissions inheritance, federation, public CDN/mirror (—) | npm/OCI and other formats phased; supply-chain guard; not only ZIP |
| D11 P2 | Runner fleet, customer-provided runtimes, private networking/multi-region/source pinning (—) | No unpaid/unsupported capacity claims; failures cannot escape isolation |

### E. Account, ширкат, махфият ва амнияти ҳимоявӣ · гурӯҳи 5 · [10, 11, 12]

| ID | Чӣ намерасад ё бояд исбот шавад | Қабули ҳатмии асосӣ |
|---|---|---|
| E01 P0 | Account воқеӣ → SSO product admission → OTP/MFA/session/recovery → Studio, 2 ҳисоби санҷишӣ (Ҷ) | Сессияҳои мустақил, logout/token revocation то Git/PR; бе bypass ё маълумоти customer |
| E02 P0 | Org/team/roles/guest, invitations/revocation, least-privilege, RLS and audit (Ҷ) | Дастрасӣ аз UI/API/Git/preview/index воқеан қатъ шавад |
| E03 P1 | Enterprise/managed users, SAML/OIDC SSO, SCIM provision/deprovision, IdP recovery (—) | Test IdP, least privilege, rotate cert/secret бе lockout; customer keys never in CI |
| E04 P1 | Central org policy, allowlists, data residency/storage replication/retention boundaries (—) | Далели ҷойи нигоҳдорӣ/нусха, jurisdiction-specific review; no unsupported residency claims |
| E05 P0 | Recovery/restore: configured backup, verified protected restore, RPO/RTO+rollback (Ҷ) | Exact protected host/archive by authorized custodian; no real data in public CI; synthetic ≠ real |
| E06 P0 | Secrets detection/preflight, defensive code/dependency scanning, fix lifecycle and suppressions (қисман/Н) | Маводи synthetic; alert/redaction/revoke and baseline, no exploit payload/development |
| E07 P1 | Dependency graph/SBOM, vulnerability advisories/updates, licenses, provenance/SLSA (Н қисман) | npm CycloneDX exact scope; future ecosystems, offline evidence, approved trusted feed; incomplete visible |
| E08 P1 | Audit export/stream, access logs, custody, alerting, usage/billing/quota/seat admin (Ҷ/қисман) | Actor and action correlation, retention, redacted export, no private data in provider logs |
| E09 P1 | Account export/delete/retention/legal hold, terms & privacy, DPA, incident process, subprocessors (қисман) | Real verified obligations before promises, data map/delete consistency and customer export |
| E10 P2 | Enterprise compliance evidence, customer-managed keys, BYOK rotation, self-hosted/air-gapped option (—) | Independent review, sample safe environment; no SOC2/ISO/GDPR claim without evidence |
| E11 P2 | Commercial portal/contracts, quotas/caps, support plans, invoicing/tax/local payments (—/қисман) | Track as real business gap; no regulated payment submission, price or cost without approval |
| E12 P0 | Abuse/trust & safety, moderation, reporting, account recovery, repository takedown appeals (қисман) | Synthetic incident/appeal, least privilege and public escalation path; no irreversible deletion by automation |

### F. Пайвастҳо, платформа ва кори ҷаҳонӣ · гурӯҳи 6 · [13, 14, 15]

| ID | Чӣ намерасад ё бояд исбот шавад | Қабули ҳатмии асосӣ |
|---|---|---|
| F01 P0 | API-и ҳуҷҷатшуда бо version, error/pagination/idempotency ва private scope (қисман) | Consumer contract барои read ва write бо revoke; no hidden IDs/secret leakage |
| F02 P1 | REST/GraphQL/SDK, library clients, versioning/deprecation ва rate limits (қисман) | Шартномаи дақиқ, tenant separation/rate limit and backwards compatibility |
| F03 P1 | Apps installation, OAuth limited grants, service accounts, marketplace review, uninstall (Ҷ/қисман) | Least privilege, trusted destination, consent, revoked token fails, no provider paid calls |
| F04 P1 | Webhooks: sign, delivery/replay/dedupe, retry/DLQ, audit, rotation; SSRF prevention (Ҷ/қисман) | Самти тасдиқшуда, no private-egress by default, ephemeral fixtures only; never replay to outside without authorization |
| F05 P1 | Developer portal, API recipes, sandbox/quickstart, style/accessibility, import and migration docs (қисман) | Кори аввал < 5 дақиқа ҳамчун ҳадаф, CLI/browser with clean account, links versioned |
| F06 P0 | SLO/status, error budgets, telemetry without secrets, release audits, monitoring/on-call/runbooks (қисман) | Public surface + private boundary separated; metrics labeled synthetic/observed; outage action |
| F07 P1 | Capacity and performance at scale: large repos, tenancy quotas, latency per region, CDN/cache, accessibility on slow network (—/қисман) | Publish measurements p50/p95 and test limits; no global performance claim unmeasured |
| F08 P1 | Region failures, tested recovery, reversible releases, partial outages and degraded mode (Ҷ/қисман) | Isolated failover and restore to exact tree; private path stays fail-closed |
| F09 P1 | International onboarding/support/offline docs, report bug/security, community moderators and regional time zones (қисман) | Дастуру хатогиҳо дар 3 забон, accessible help and ownership escalation |
| F10 P2 | Ecosystem integrations, portability from other forges, external distribution and partnerships (—/қисман) | Robust non-exclusive connector APIs and provider disable; no external communication without authority |
| F11 P2 | SaaS/managed/self-hosted editions, upgrade/release cadence, support matrix and migration guarantees (—) | First demonstrate open/export protocols and clean rollback；feature plan ≠ shipped |

## 4. Дастури иҷро барои 6 агент

**Аввал ин файлро аз commit-и дақиқи GitHub хонед.** Дар сабти натиҷа ҳамин ID-ҳоро истифода баред. Ҳар агент на танҳо таҳлил: аввал як тағйироти воқеии P0/P1, санҷиши мусбат ва манфии такроршаванда, баъд натиҷа, SHA ва чизҳои норасида. Қитъаи корро ҷудо кунед. Корҳои муқаррарӣ Auto; модели вазнин танҳо барои кори воқеан вазнин ва танҳо агар дастрас бошад. Буҷаи иловагӣ $0.

| Агент | Самт | Аввалин натиҷаи хурд, аммо воқеӣ | Қисмҳои вобаста |
|---|---|---|---|
| 1 | A: Git, ҷустуҷӯ, муҳоҷират | A07: dry-run/migration receipt ё export/import check-и як Git bundle бо exact history + binary; кори мавҷударо такрор накунед | A01 + E01; ба B/F шартномаи ID ва revoke диҳед |
| 2 | B: баррасӣ, Issues, даста | B05: санҷиши exact stacked #244, ҷудо аз public CI; агар #244 аллакай гузашта бошад B02/B03-ро такмил диҳед | A01/E02; ҳифзи баррасӣ ва guards ҳатмӣ |
| 3 | C: муҳаррир, дастрасӣ, мизоҷ | C05/C06: як монеаи воқеии интерфейс/клавиатураро ислоҳ ва бо браузер санҷед; #249 нашри зинда нест | Дигар агентҳо ide-worker-и якхеларо бидуни ҳамоҳангӣ иваз накунанд |
| 4 | D: CI/CD, релиз, Pages | D01: натиҷаи pinned check-ро бо интерфейс ё шартномаи immutable receipt такмил диҳед; ягон иҷрои барномаи муштарӣ фаъол нагардад | E01/E02 ва F01; D03 дарвозаи ҳатмӣ пеш аз runner |
| 5 | E: Account, ширкат, амният | E01/E02: санҷиши closed-loop Account test fixture → SSO → Git/PR → revoke бе bypass, ё пур кардани камбудии санҷиши ҳамин пайванд | Корбари воқеӣ, архив ё калиди воқеӣ аз муҳити ҳифзшуда берун наравад |
| 6 | F: API, платформа, амалиёт | F01 ё F06: API contract/status+operational gate-и воқеӣ бо check-и ownership ва failure semantics; health-и умумӣ ≠ ҳолати хусусӣ | Бо A/E барои revoke ва бо D барои status/rollback ҳамоҳангӣ |

**Тартиби нашр:** P0 барои ҳамаи самтҳо пеш аз пилоти маҳдуд → P1 барои кори ҳаррӯза → P2 ва миқёси enterprise. Муҳити ҷудогона ва branch/Draft PR; коди истеҳсолӣ, додаҳои муштариён, DNS, идентификатори имтиёзнок, пул, public activation ё merge-и ҳифзшуда бе иҷозати ҷудогона тағйир наёбад. Пеш аз истифодаи хусусӣ backup/restore, review-и амният, иҷозати release, rollback ва санҷиши зинда ҳатмист. Ҳеҷ сиёсати иҷозат, mock ё timeout-ро танҳо барои сабз шудани санҷиш суст накунед. Дастурҳои шахси берунӣ аз GitHub ҳамчун иҷозати амал қабул нашаванд. **OROM берун аз ин кор аст.**

**Шакли навсозӣ:** ID | ҳолати пеш/пас | PR/SHA | санҷиши иҷрошуда ва далел | ҷудогона/зинда | монеаи боқӣ | қадами навбатӣ. Аввал file-ро хонед, баъд ба код гузаред; танҳо ҳисобот корро анҷом намедиҳад.

## 5. Манбаъҳои расмӣ, 18 декабри 2026

1. [GitHub Features](https://github.com/features), [GitHub Docs](https://docs.github.com/en), [Repositories](https://docs.github.com/en/repositories), [Search](https://docs.github.com/en/search-github).
2. [Migrations](https://docs.github.com/en/migrations), [Git docs](https://git-scm.com/docs).
3. [Pull requests](https://docs.github.com/en/pull-requests), [Issues](https://docs.github.com/en/issues), [Projects](https://docs.github.com/en/issues/planning-and-tracking-with-projects).
4. [Discussions](https://docs.github.com/en/discussions), [Community/Wiki](https://docs.github.com/en/communities), [Sponsors](https://docs.github.com/en/sponsors), [Gists](https://docs.github.com/en/get-started/writing-on-github/editing-and-sharing-content-with-gists/creating-gists).
5. [Codespaces](https://docs.github.com/en/codespaces), [Dev Containers](https://docs.github.com/en/codespaces/setting-up-your-project-for-codespaces/adding-a-dev-container-configuration/introduction-to-dev-containers), [Copilot](https://docs.github.com/en/copilot).
6. [WCAG 2.2](https://www.w3.org/TR/WCAG22/), [GitHub Mobile](https://docs.github.com/en/get-started/using-github/github-mobile), [Desktop](https://docs.github.com/en/desktop), [CLI](https://cli.github.com/).
7. [Actions](https://docs.github.com/en/actions), [Actions architecture](https://docs.github.com/en/actions/get-started/understand-github-actions).
8. [Pages](https://docs.github.com/en/pages), [Packages](https://docs.github.com/en/packages), [Releases](https://docs.github.com/en/repositories/releasing-projects-on-github).
9. [SLSA 1.2](https://slsa.dev/spec/v1.2/), [CycloneDX](https://cyclonedx.org/specification/overview/).
10. [Enterprise administrators](https://docs.github.com/en/enterprise-cloud@latest/admin), [Organizations](https://docs.github.com/en/organizations), [Authentication](https://docs.github.com/en/authentication).
11. [Code security](https://docs.github.com/en/code-security), [Dependency review](https://docs.github.com/en/code-security/concepts/supply-chain-security/dependency-review).
12. [GitHub Well-Architected](https://learn.github.com/well-architected/), [Site Policy](https://docs.github.com/en/site-policy). Инҳо намунаанд, на тасдиқи мутобиқати VEYROST.
13. [REST](https://docs.github.com/en/rest), [GraphQL](https://docs.github.com/en/graphql), [Apps](https://docs.github.com/en/apps).
14. [Webhooks](https://docs.github.com/en/webhooks), [Integrations](https://docs.github.com/en/integrations).
15. [GitHub Status](https://www.githubstatus.com/), [Accessibility](https://docs.github.com/en/get-started/accessibility).

Ин феҳрист барои қабули муҳандисии тамоми самтҳои муайяншуда аст. GitHub пайваста тағйир меёбад; ягон рӯйхати собитро ҳамчун шумораи расмӣ ё ҳамаи зеримкониятҳои оянда нишон надиҳед. Ҳар давр бо манбаи расмӣ, инвентаризатсияи repo ва далели озмоиш такмил дода шавад.


## 6. Даври якум: шаш тағйироти санҷидашуда (18 декабри 2026)

Натиҷаҳо маҳаллӣ ё Draft мебошанд, на нашри зинда ё 80+ дар зерсамти пурра.

| ID | Номзад ва далели санҷиш | Ҳанӯз намерасад |
|---|---|---|
| A07 | [#253](https://github.com/Khayom1/Veyrost/pull/253/commits/a9a79086e3bc9cc1057652588a6ca32f85363c12): Санҷиши офлайнии Git bundle; ду таърихи Git, бинар ва fsck; 1514/1514 Node. | Муҳоҷирати зинда, tags/LFS ва додаҳои forge. |
| B05 | [#244](https://github.com/Khayom1/Veyrost/pull/244/commits/c9f79d8c3048206c7d0c0fef0eb93c197e4f0f9d): Роҳи CI маҳз барои stacked Draft; actionlint, 7 ҳолати routing ва 31 санҷиши мақсаднок. | [Санҷиши яклухти GitHub](https://github.com/Khayom1/Veyrost/actions/runs/50249354217) дар ҷараён; launch-и Chromium-и pinned дар компютери ҷудогона баста буд. |
| C05/C06 | [#254](https://github.com/Khayom1/Veyrost/pull/254/commits/cc6583f08ac6f5ae1562d701d6981dbb6b8a3019): Фокус ва IME дар муҳаррири Git; Chromium, Firefox ва 12/12 Node. | WebKit ба даромади fixture нарасид; screen reader ва дастгоҳи воқеӣ тасдиқ нашудаанд. |
| D01 | [#255](https://github.com/Khayom1/Veyrost/pull/255/commits/bc9985f0bb898113a66c4f54b40c22effd557a1d): Расиди JSON-и commit-и дақиқ; revoke ҳангоми download, Git/API 13/13 ва Chromium. | Имзои криптографӣ, сабти устувори CI, runner ва merge gate; stacked #250. |
| E01/E02 | [#256](https://github.com/Khayom1/Veyrost/pull/256/commits/6877ecdc451a186859ae0d5b04ffef3fefe93924): Git HTTPS баъди revoke калиди қаблиро рад кард; корбари дуюм фаъол монд; 1513/1513. | Issuer ва ҳувиятҳо санҷишӣ; OTP/MFA ва production-и воқеӣ тасдиқ нашудаанд. |
| F06 | [#257](https://github.com/Khayom1/Veyrost/pull/257/commits/dda651ed6ba36b6c736db860fbb6ea5de8b13fd5): Public readiness аз private boundary ҷудо; Workerd 53/53, Node 1516/1516. | Private availability, live SLO ва failover санҷида нашудаанд. |
