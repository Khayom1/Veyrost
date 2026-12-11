# VEYROST Studio — Supabase integration partner preparation

Status: implementation prepared; OAuth app not registered, not approved, not listed in Partner Catalog.

## Product description
VEYROST Studio is a mobile-friendly browser developer workspace. It helps people begin their own software projects without buying a server or installing a desktop editor. Existing features include source editing, templates, search and export. The planned Supabase integration connects exactly one customer-selected project for read-only project metadata (name, region and status). It does not manage databases, run SQL, retrieve credentials, create projects or modify the user's organization.

## Registration scope
- Product: VEYROST Studio (not a Supabase-branded product).
- Product URL: https://studio.veyrost.com/about
- Integration URL: https://studio.veyrost.com/supabase
- OAuth callback: https://studio.veyrost.com/supabase/callback
- OAuth permission: Projects — Read only (projects:read).
- Require project selection and member permissions. Never accept all current/future projects.
- Refuse null/multiple project_refs, extra scopes and the company's own project. Maintain a server-side block list for all other company-managed projects.
- Separate from internal Auth and cloud storage; no database passwords, service-role keys, secrets read, SQL or write permission.
- Short-lived encrypted HttpOnly session; no refresh token persistence.
- Disconnect clears the Studio session; revoke the OAuth grant in Supabase settings.
- No provider approval or formal partner status is claimed.

## Before enabling
Register an OAuth app in the owner's organization, confirm scoped access is available and enabled, request only Projects Read, and test selected-project grants, all-project rejection, provider revocation, callback state and PKCE with dedicated test projects. Configure STUDIO_SB_SCOPED_ACCESS, STUDIO_SB_OAUTH_CLIENT_ID, STUDIO_SB_OAUTH_CLIENT_SECRET, STUDIO_SB_SESSION_KEY, STUDIO_SB_BLOCKED_REFS only in the Studio Worker. Never paste credentials into chat or source code.

Apply to the official Integration Partner program at https://supabase.com/partners only with accurate legal and business details and required policies, support and maintainability commitments. Supabase determines listing eligibility. Dashboard integration installation is a separate partner arrangement; share the scoped redirect URL after approval.

References:
https://supabase.com/docs/guides/integrations/partner-catalog
https://supabase.com/docs/guides/integrations/build-a-supabase-oauth-integration
https://supabase.com/docs/guides/integrations/partner-integration-guide
https://supabase.com/docs/guides/integrations/build-a-supabase-oauth-integration/update-for-scoped-access

The optional selected-project reference is validated in a bounded URL-encoded POST form and forwarded to the provider as `project_ref` for consent preselection. Preselection is not authorization: the callback still requires exactly one granted project and the expected read-only scope. Duplicate or unexpected fields are rejected. The integration remains disabled until the existing owner and provider gates pass.
