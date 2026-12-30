# Studio shared projects and issues

## Scope and release state

This is an opt-in private backend candidate. It is not mounted by the serving Studio Worker, applies no live migration and enables no database login. It depends on the reviewed organization and Account-bound membership implementation in PR208. The existing browser-local issue workspace remains separate; it is not silently converted or copied.

The candidate adds shared projects, archived read-only projects, issues, four board states, priorities, active-member assignment, labels, milestones and due dates, literal text search, bounded keyset pages, shared comments, author-only comment editing and revisioned activity. Records persist in PostgreSQL and are visible to current members of the same organization. There are no fake records in the product UI.

It does not implement repository/commit/PR links, mentions, per-team project visibility, arbitrary board columns, notifications, attachments or realtime delivery. Native Git authorization and canonical data remain separate. Those capabilities must not be described as enabled by this change.

## Ask for help

In an active shared project, anyone who can create an issue can use **Ask for help** to post a problem and what they already tried. The form names the current organization and project; only current authorized members can see it. It saves an ordinary unassigned backlog issue with a small `[Help] ` title marker, rendered as a localized badge. The same issue permissions, limits, concurrency checks, comments and board statuses apply. One unsaved draft stays in page memory across Refresh and language selection for the same verified member and active project. Confirmation, switching project, lost access, or leaving the page clears it. An Account cookie switched by another tab cannot post a draft for the old actor. No notification, URL, Web Storage, access grant, public feed or new schema is created.

## Components and installation order

1. Retain the dedicated PostgreSQL 17 Studio schema and identity linkage.
2. Apply the reviewed `studio/collaboration-schema.sql`.
3. Apply the additive `studio/project-schema.sql` only after private recovery and release review.
4. In a private Node backend, compose `createStudioProjectBackend({enabled:true,pool,gateway,admit,origin})`. The same trusted Account gateway provides browser and live-session verification; the separate private collaboration pool uses `studio_collab_runtime_backend`.
5. The factory exposes `/projects`, `/project.js`, `/project.css`, POST `/api/projects` and the existing organizations candidate routes. No production route is installed automatically.

The pool must use TLS with certificate and hostname verification, SCRAM, max=2 connections, connectionTimeoutMillis=5000, query_timeout=6500 and an appropriate idle timeout. The application also applies SQL statement/lock/idle-transaction limits. The required `admit` callback must be the host's bounded shared rate limiter; absence, refusal or failure denies access. Do not substitute a browser flag or an always-true production callback.

## Authorization and concurrency

The verified Account subject remains the actor in both JavaScript and SQL. The request cannot choose an owner, role or author. The SQL command invokes the organization command for the same organization inside the same transaction. Its row SHARE lock holds membership stable through the final live-session check and commit; membership revocation then prevents subsequent operations. Organization and project UUIDs, labels, milestones, issues, comments and assignees are checked against their full tenant scope.

| Organization role | Shared project authority |
| --- | --- |
| Owner, Administrator, Maintainer | Create/configure/archive projects; manage labels/milestones; create/edit issues; comment |
| Developer | Read, create/edit issues, assign active organization members, comment |
| Reviewer | Read and comment |
| Read-only member | Read only |

Only the comment author may edit that comment, including when another actor is an administrator. Issue authors are immutable. Existing historical authors/assignments are retained after a membership is revoked; new assignment to a revoked identity is denied. An unrelated edit may retain that same historical assignee; the UI explicitly labels the former member instead of silently clearing the field. Account erasure and shared ownership require the separate approved privacy process.

A project revision serializes all writes; issues and comments also require their own expected revision. Conflicts return 409 without overwriting another user's edit. The browser retains the failed form for deliberate reconciliation. Explicit Save is required; there is no claim of autosave.

The independent project advisory lock serializes mutations and global quotas. Lock order is organization SHARE, project advisory, project row. No project operation upgrades the organization lock, requests a different organization or acquires the collaboration mutation lock.

## Persistence and resource limits

Six tables in `studio_project_private` have FORCE RLS: projects, labels, milestones, issues, comments and events. Only the non-login owner has a table policy. Runtime/backend roles have no direct table or column privileges; runtime has EXECUTE only on the fixed definer command. Catalog checks reject table/column/function grant drift, unsafe roles, missing FORCE RLS and altered command ownership/search path. The fixed SQL command independently enforces authorization even if called without the HTTP layer.

| Limit | Bound |
| --- | --- |
| Projects | 16 per organization; 128 globally |
| Issues | 128 per project; 1,024 globally |
| Comments | 64 per issue; 2,048 globally |
| Labels / milestones | 32 of each per project |
| Labels on one issue | 8 |
| Issue title / body | 160 / 4,000 characters |
| Comment body | 2,000 characters |
| Application text payload | 8 MiB globally, measured in PostgreSQL octets |
| Ordinary audit writes | Project revision 4,000; 32,768 events globally |
| Security archive reserve | An unarchived project may still be archived with unchanged metadata after ordinary capacity; no unarchive at exhausted capacity |
| Issue / comment page | 32 / 16 records plus one look-ahead row |
| Recent activity | 50 records |
| HTTP body / response | 32 KiB / 256 KiB |
| Admission / body / operation deadline | 3.5 s / 3 s / 8 s |
| SQL statement / lock / idle transaction | 5 s / 2 s / 10 s |

These are application bounds, not evidence of a provider's remaining disk budget. Validate live provider usage, row/index overhead and existing data headroom before activation. No paid resource, overage permission or provider provisioning is part of this migration.

## Browser and transport

The TG/RU/EN UI renders all source, comments and metadata as text; it accepts no HTML, external image or link markup. Search is fixed text, not an executable regular expression. It stores no private data or token in browser storage. Same-origin POST, secure private cookie admission, no bearer override, no encoded request bodies, no URL-carried organization identifiers, no-store responses and strict CSP apply. On denial or page exit private state clears. A persisted page must reverify before loading data again. Polling is manual Refresh; no WebSocket or uncontrolled background timer is installed.

## Acceptance and recovery

The dedicated workflow `studio-projects.yml` runs actual PostgreSQL 17 over TLS/SCRAM inside a network-disabled, read-only-root, unprivileged container with CPU, RAM, PID and disk bounds. It applies both migrations to synthetic data, uses the restricted runtime pool and tests three subjects/two organizations, cross-tenant and role denials, assignment boundaries, write races, comment ownership, pagination, final-live rollback, revoked membership ordering, privilege drift, quotas, archive and audit continuity. Chromium calls the actual API and PostgreSQL store; only Account session verification is a synthetic fixture. Browser checks cover shared persistence, stale-edit preservation, TG/RU/EN, four widths, accessibility, literal/XSS handling, CSRF, admission failure and page/session lifetime.

Test outcomes must be recorded from the exact published head. Merely reading this runbook or creating a PR is not acceptance evidence.

Rollback: disable project routes, drain the private pool, restore the backend role to NOLOGIN, and retain both private schemas and their audit rows. Do not drop shared records or replay an older schema over new data. The isolated fixture verifies disabled routes, rejection of a new connection after NOLOGIN, and retained issue counts. Restoring private production data still requires the owner's verified recovery process, approved suppression/retention policy and separate release permission.
