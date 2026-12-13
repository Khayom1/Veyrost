# Studio MCP standards evidence — candidate 0.6

Scope: MCP connector and its owner consent, grant and proposal UI only. This is a targeted engineering self-assessment, not certification or full product conformance. No production route is installed.

| Reference | Implemented evidence | Remaining gate |
|---|---|---|
| MCP 2025-11-25 Streamable HTTP | UTF-8 JSON, stateless POST, protocol version rejection, origin validation, acceptable JSON responses, GET 405 without SSE, bounded messages | Official client/Inspector interoperability; newer protocol revisions not claimed |
| MCP authorization / OpenAI plugin auth | Scoped grants, resource metadata, exact audience, tool-level auth challenge, anonymous static discovery per OpenAI guidance | Generic MCP transport HTTP 401/403 behavior differs from the current ChatGPT mixed-auth tool challenge; test and resolve before general compatibility claim |
| RFC 9700 / RFC 7636 / RFC 8707 | Exact registered redirects, S256 PKCE, hashed single-use codes, audience binding | Live OAuth provider integration; refresh not offered; if added, rotation or sender constraint required |
| OWASP API Security Top 10 2023 | Scoped project identities, parameterized SQL, role isolation, bounded inputs, transaction and limiter candidates | Production ingress, deployment, retention, independent review, no general security certification |
| WCAG 2.2 AA | Native controls, labels, live status, locale language tags, visible focus, 44px action targets, 24px checkbox, responsive reflow, wrapping code, light/dark palettes | Browser tests at 320/390/1280 CSS px, manual keyboard and assistive-technology audit, zoom and full-page evaluation before conformance statement |

Contrast candidate pairs: light text 16.27:1 (target 4.5:1); light secondary 7.00:1 (target 4.5:1); light primary 8.54:1 (target 4.5:1); light boundary 4.76:1 (target 3:1); light focus 6.85:1 (target 3:1); dark text 16.22:1 (target 4.5:1); dark secondary 10.24:1 (target 4.5:1); dark primary 9.36:1 (target 4.5:1); dark boundary 5.93:1 (target 3:1); dark focus 11.60:1 (target 3:1). Computed from authored CSS tokens, not a rendered whole-page audit.

Sources: https://modelcontextprotocol.io/specification/2025-11-25/basic/transports ; https://modelcontextprotocol.io/specification/2025-11-25/basic/authorization ; https://developers.openai.com/plugins/build/auth ; https://www.rfc-editor.org/rfc/rfc9700.html ; https://www.w3.org/TR/WCAG22/ ; https://owasp.org/projects/api-security-project/ .

Release gates: prior 0.5 CI 4/4 PASS; current code must pass full CI again, then secure staging and real ChatGPT connection. No new protocol version or WCAG/ISO certification may be advertised without evidence. Entire Studio UI, repository operations, deployment and legal compliance are outside this targeted pass.
