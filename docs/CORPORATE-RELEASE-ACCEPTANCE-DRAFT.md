# Product release acceptance — DRAFT / ЛОИҲА / ПРОЕКТ

This is a proposed internal acceptance record, not a deployment command, a release promise, or a legal approval. Use one record per product and environment. Keep evidence that contains credentials, personal information or provider configuration in an approved private location. In the public repository record only non-sensitive summaries. The owner must approve the process and exact production release separately.

## Mandatory gates
| Gate | Evidence required | Reject or defer when |
| --- | --- | --- |
| Scope | Product, intended users, reviewed SHA, intended domain, explicit feature list and limitations | Product and corporate/Account responsibilities are mixed; candidate represented as live |
| Isolation | Product-specific client registration, independent data boundary, owner-binding and denial tests | Shared privileged credentials, cross-product or cross-owner access |
| Reliability | Complete CI at exact head, critical journey, accessibility and failure-mode results | Missing required workflow, changed head or unsupported functionality |
| Privacy | Approved product-specific notice, inventory, legally reviewed data location/transfers, applicable retention, statutory request deadlines and deletion/restore paths | Unverified processor or unsupported privacy promise |
| Rights | Review of source, assets, licenses, exact dependency notices | Rights or distribution terms unresolved for the shipped artifact |
| Support | Confirmed monitored private channel and responsible handler | No verified support or incident route |
| Deployment | Exact artifact identifier, authorized environment, read-only acceptance evidence and independent rollback plan | Unapproved production changes, cost or unresolved Account dependency |

## Acceptance record template (non-sensitive fields)
- Product and environment:
- Source commit and reviewed PR:
- Scope and explicitly unavailable features:
- Evidence for each of seven gates above (verified, blocked or not applicable with explanation):
- Known residual risks and owner decision:
- Release decision (blocked / approved for a separately authorized release):
- Acceptance date and reviewed artifact identifier:
- Post-release verification and rollback decision:

Do not set any gate to verified on the basis of source alone. Keep existing customer access and history intact; new custom orders remain paused. A production release, account migration, new order intake or paid service is never authorized by this template. Follow [company status](../PROJECT-STATUS.md), [rollback](ROLLBACK.md) and [privacy draft](CORPORATE-PRIVACY-DRAFT.md).

## Тоҷикӣ — меъёри қабул
Барои ҳар маҳсулот ва муҳит сабти мустақил тартиб диҳед: доираи имкониятҳо, commit-и санҷидашуда, ҳудуди ҷудогонаи дастрасӣ ва маълумот, санҷишҳои пурра, махфият, ҳуқуқи истифодаи мавод, канали тасдиқшудаи дастгирӣ ва нақшаи барқарорсозӣ. Ҳар монеаро алоҳида сабт кунед. Санҷиши код далели нашри воқеӣ нест. Нашри production, кӯчонидани ҳисобҳо, қабули фармоишҳои нав ва хароҷот иҷозати алоҳидаи соҳибро талаб мекунанд.

## Русский — критерии приёмки
Для каждого продукта и окружения фиксируйте объём функций, проверенный коммит, независимую границу доступа и данных, полные проверки, конфиденциальность, права на материалы, подтверждённый канал поддержки и план отката. Каждый блокирующий фактор фиксируется отдельно. Проверки исходного кода не подтверждают действующее развёртывание. Производственный выпуск, миграция учётных записей, возобновление заказов и расходы требуют отдельного разрешения владельца.

Review the [legal acceptance register](CORPORATE-LEGAL-REVIEW.md) before approval. Do not treat a source-only privacy review as legal clearance.
