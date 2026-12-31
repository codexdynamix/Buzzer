# Buzzer

Buzzer uses Supabase Auth for email accounts and Supabase Postgres for app data. The Express API remains in place and verifies Supabase access tokens before handling authenticated requests. Only the server uses the Supabase service-role key.

## Connect a Supabase project

1. Create a Supabase project with the VS Code Supabase extension or the Supabase dashboard.
2. Run [`supabase/migrations/20261028000000_initial_schema.sql`](./supabase/migrations/20261028000000_initial_schema.sql) in the project's SQL editor. It creates the private `app_records` table, enables row-level security, and creates a profile record for each new Auth user.
3. Run [`supabase/migrations/20261030010000_app_records_service_role_permissions.sql`](./supabase/migrations/20261030010000_app_records_service_role_permissions.sql) to ensure the server role can perform all required record operations, including account deletion.
4. Run [`supabase/migrations/20261031000000_atomic_app_record_updates.sql`](./supabase/migrations/20261031000000_atomic_app_record_updates.sql) to enable atomic document updates and upserts.
5. Copy `.env.example` to `.env` and set:
   - `SUPABASE_URL`: the project URL.
   - `SUPABASE_SERVICE_ROLE_KEY`: the server-only service-role key.
   - `VITE_SUPABASE_URL`: the same project URL.
   - `VITE_SUPABASE_ANON_KEY`: the project's anon/public key.
   - `INITIAL_SUPERADMIN_EMAIL`: optional until initial setup; temporarily set it to the verified account authorized to claim first-admin access.
   - `CORS_ORIGIN`: comma-separated frontend origins for cross-origin deployments. Set this to your production frontend origin; the default only allows local development origins.
6. In Supabase Auth settings, set the site URL to your frontend URL and allow its `/auth/reset-password` and `/admin/setup?mode=signin` URLs as redirects. Configure email confirmation and SMTP according to your deployment needs.
7. Install dependencies and start Buzzer:

   ```sh
   npm install
   npm run dev
   ```

To create the first administrator's login credentials:

1. Temporarily set `INITIAL_SUPERADMIN_EMAIL` to the email address you intend to use in the server environment.
2. Open `/admin/setup`, enter your name, email, and a password of at least 8 characters, and create the login. Confirm the email using the message sent by Supabase.
3. Return to `/admin/setup`, sign in with those credentials, and claim first-admin access. The server only grants superadmin to the verified, configured email, once.
4. Remove `INITIAL_SUPERADMIN_EMAIL` from the environment after setup. The one-time claim is retained in the private `app_records` store.

For Hostinger Web Apps, set the Node.js entry file to `index.mjs`. It registers `tsx` so the Express server can start from `server.ts`; the build script generates the production frontend in `registropolis-main/dist`.

Without Supabase environment variables, the server uses its local development data store. Supabase authentication and cloud persistence are unavailable in that mode.

The credential form first creates a normal Supabase Auth account; first-admin access is granted only after email verification and the one-time `/admin/setup` claim. For manual recovery only, a project owner can run this SQL with the exact account email:

```sql
UPDATE public.app_records
SET document = jsonb_set(
      jsonb_set(document, '{role}', '"admin"'::jsonb, true),
      '{staffRole}',
      '"superadmin"'::jsonb,
      true
    ),
    updated_at = now()
WHERE collection = 'users'
  AND lower(document ->> 'email') = lower('admin@example.com');
```

## Account access

The client sign-in page does not offer demo-account shortcuts. New users create their own Supabase Auth account with an email address they control and confirm it using the verification email. Staff use the separate `/admin/login` page; after the initial superadmin is set up, additional staff must be granted an appropriate role by that superadmin. Seed profiles and sample listings used during local development are example data, not login credentials or verified customer identities.

Superadmins manage the staff directory from **Admin → Staff & Access**. They can grant roles to existing accounts or provision new staff by invitation or direct password; the department is derived from the selected role, and grants, role changes, and revocations are written to the administrator audit log. Use individual accounts, assign the least-privileged role, and revoke access promptly during offboarding. Staff cannot change their own role, and only a superadmin can manage the staff directory.

Superadmins can either send an invitation email or set an account password directly from **Staff & Access**. Direct password setup sends no email; it creates a confirmed Auth account or updates the password for the existing account, and the password must be shared through the company's approved secure channel. The plaintext password is not stored in Buzzer records or audit logs.

The built-in departments are Executive & Governance (superadmin), Platform Operations & Partnerships (operations), Trust & Safety (moderator), Customer Experience (support), and IT Department (IT). Role permissions are enforced by the Express API, not only hidden in the interface.

Operations staff can access CRM and advertising but not consent-based outreach or account exports. Moderators can review listings, reports, verification, and user restrictions, but cannot delete listings. Support staff can handle tickets and perform basic account lookup, without CRM access. IT staff can access platform operations and all non-superadmin accounts, including read-only visibility into other staff accounts; they cannot manage staff access, deactivate accounts, restrict users, or delete listings. Superadmin accounts remain hidden from IT, and staff-work assignments remain self-only or unassigned. Overview counts are limited to metrics relevant to each role.

Keep the Supabase service-role key only in the server's private environment variables. Never commit it, place it in a `VITE_` variable, or expose it in frontend source. If a service-role key has been committed previously, rotate it in Supabase before deploying.

## Data model

To keep the existing API behavior intact during migration, app records are stored as JSON documents in `app_records`, keyed by collection name and record ID. The table is not exposed to browser roles; the Express server accesses it with the service-role key. Supabase Auth owns credentials and sessions, while the app API continues to enforce profile, listing, messaging, and admin permissions.
