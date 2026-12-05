# Google sign-in setup for VEYROST Orders

The portal supports email/password registration for any valid email address, including Gmail. Google OAuth is wired into the page, but the Supabase project requires its own Google OAuth Client ID and Client Secret before sign-in can complete.

## Google Cloud

1. Create or select a Google Cloud project for VEYROST.
2. Configure the Google Auth Platform consent screen and create an OAuth 2.0 Web application client.
3. Add https://veyrost.is-a.dev as an Authorized JavaScript origin.
4. Add this exact Authorized redirect URI: https://ausqyjwouxfkbnzbyogf.supabase.co/auth/v1/callback
5. Copy the Google Client ID and Client Secret.

## Supabase

1. Open Authentication → Sign In / Providers → Google in the Veyrost project.
2. Enable Google and paste the Client ID and Client Secret.
3. Set Site URL to https://veyrost.is-a.dev.
4. Add https://veyrost.is-a.dev/account.html to the Redirect URLs allow list.
5. Keep email confirmation enabled and configure production email delivery.

Never put the Google Client Secret, service-role key or another server secret in the website source. The browser contains only the Supabase publishable key.

Gmail-address registration with email and password uses Supabase Auth. Google sign-in remains pending these credentials. The portal does not request Gmail mailbox or Google Drive access.
