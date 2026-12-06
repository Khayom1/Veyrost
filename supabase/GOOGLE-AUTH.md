# Google sign-in setup for VEYROST

The VEYROST account page now includes one Google button for both sign-in and registration. Supabase Auth creates the user on the first successful Google authorization and reuses the same account on later sign-ins. Supabase can automatically link a verified Google identity to an existing account with the same email address.

The browser uses the shared Supabase PKCE client and returns to `/account.html` on the same origin that initiated sign-in (the legacy hostname or `https://veyrost.com`). The user's saved destination is restored after the callback. The app requests basic Google sign-in only; it does not request Gmail inbox or Google Drive access.

**Activation requirement:** the frontend integration is committed, but Google OAuth cannot complete until a Google OAuth Web Client ID and Client Secret are created and configured in the Supabase project. Never put the client secret in this repository or in browser code.

## 1. Google Cloud

1. Open [Google Cloud Console](https://console.cloud.google.com/).
2. Create or select a project for VEYROST.
3. Configure Google Auth Platform and its consent screen. Choose the audience appropriate for the intended users.
4. Create an OAuth 2.0 Client ID with application type **Web application**.
5. Authorize both JavaScript origins during migration:
   - `https://veyrost.com`
   - `https://veyrost.is-a.dev`
6. Add this exact authorized redirect URI:
   `https://ausqyjwouxfkbnzbyogf.supabase.co/auth/v1/callback`
7. Copy the Client ID and Client Secret. Keep the secret private.

## 2. Supabase Authentication

Open the [VEYROST Supabase project](https://supabase.com/dashboard/project/ausqyjwouxfkbnzbyogf/auth/providers).

1. Go to **Authentication → Sign In / Providers → Google**.
2. Enable Google.
3. Paste the Google Client ID and Client Secret and save.
4. Open **Authentication → URL Configuration**.
5. Keep the legacy **Site URL** until the new deployment passes login and order tests, then set **Site URL** to `https://veyrost.com`.
6. Authorize these exact **Redirect URLs**, keeping the legacy entries until retirement:
   - `https://veyrost.com/account.html`
   - `https://veyrost.com/account.html?recovery=1`
   - `https://veyrost.com/orders.html`
   - `https://veyrost.is-a.dev/account.html`
   - `https://veyrost.is-a.dev/account.html?recovery=1`
   - `https://veyrost.is-a.dev/orders.html`

The account page handles Google OAuth and email confirmations; password-reset emails include `?recovery=1`. Preserve the orders URLs as already configured for legacy compatibility. If additional application routes are introduced as auth callback destinations, add their exact URLs to this allow list before using them.

## 3. Expected user experience

- **Google:** the user selects a Google account and is returned to the previously requested VEYROST page. On first authorization, Supabase creates the account; later authorizations reuse it.
- **Email registration:** the user enters full name, email, password and password confirmation once, then confirms the email.
- **Email sign-in:** only email and password are shown. Full name and password confirmation are hidden and are not required.
- **Persistent session:** Supabase stores the session in the shared browser storage and refreshes it automatically. A user who is already signed in on the same origin should not be asked to fill the form again. The new origin cannot read sessions stored by the old one; sign in again with the same account to see the same orders.
- **Orders:** the same Supabase user ID owns the customer's orders. Google and email sign-in must resolve to the same verified email identity to avoid duplicate accounts.

## Security

Never put the Google Client Secret, Supabase service-role key or another server secret in the website source. The browser contains only the Supabase publishable key. Google authentication does not grant VEYROST access to the user's Gmail mailbox or Drive.

References:
- [Supabase Google sign-in guide](https://supabase.com/docs/guides/auth/social-sign-in/auth-google)
- [Supabase identity linking](https://supabase.com/docs/guides/auth/auth-identity-linking)
- [Supabase redirect URL configuration](https://supabase.com/docs/guides/auth/redirect-urls)
