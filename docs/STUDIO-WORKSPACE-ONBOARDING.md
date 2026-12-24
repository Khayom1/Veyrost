# Private Studio: getting started

This is the real Account-gated onboarding, not a guest prototype. The public worker remains unchanged. A private product host opts in with `workspaceOnboarding: true` once the release gates below are satisfied. Default: off.

## Behavior

- `/workspace-start` offers sign-in via the existing Account flow to a signed-out browser. With the flag on, the existing post-sign-in `/repositories` alias leads here. The private navigation also links here; disabling the flag restores the original repository landing.
- Personal work creates a durable **private developer profile**, using the existing private profile endpoint. A previously created profile is not overwritten or published. Existing private repositories are the personal work area; the flow does not create a personal shared project, hidden organization or public developer page.
- Company/team creates an organization through the canonical membership API, confirms the actor's owner relationship, then creates a first shared project via the canonical project service. Later projects, people and identity-bound invitations remain in the existing tools. This is not legal registration; invitation email is not sent by onboarding.
- First project creation is ordered under the existing PostgreSQL project write lock. A same-actor exact retry of the first project returns the same ID without a second record or extra audit event. A different first project conflicts; ordinary project management is unchanged. On an uncertain HTTP result, refresh from the database before continuing.
- The onboarding document binds its requests to the Studio session used to serve it. It submits the existing secure cookie as before. Switching accounts in another tab cannot cause an old onboarding form to write to the next account. No customer facts, invitations, tokens, IDs or draft inputs are saved in web storage. Only the established session-scoped language preference is shared.
- Mobile layout and keyboard support in Tajik, Russian and English; form errors are short and do not disclose service internals.

## Verification

`node --test tests/studio-workspace-onboarding.test.mjs tests/studio-product-backend.test.mjs` verifies isolated routing and the unchanged public guest result.

Run `bash scripts/studio-product-integration-postgres.sh` with the documented disposable PostgreSQL 17, Chromium, Playwright, Axe and Node prerequisites. It uses synthetic Account sessions, applies canonical schemas to an empty local database, and verifies the actual HTTP composition and browser interactions. Do not substitute provider production connections or reuse credentials. A synthetic Account gateway provides verified-session fixtures, not evidence of live production signup or OAuth.

## Release gates

Keep the flag off until the approved private Studio host serves the original Studio domain, the real VEYROST Account enrollment and authorized flow are verified in isolation, and the approved TLS PostgreSQL pools and collaboration/profile/project schemas are in place. Verify no signed-out impact on the guest editor and independently check namespace ownership, stale tabs, invitation boundaries and rollback before public release. The source change does not provision or activate any provider.

Existing initialized private environments must upgrade only the reviewed `studio_project_private.command(text,jsonb)` function with an owner-approved transaction and retain its current owner, ACL, locked search path and row-security settings. Do not rerun the full foundational schema over existing data; capture the previous definition and test rollback. A new empty staging database uses the updated base schema as usual.
