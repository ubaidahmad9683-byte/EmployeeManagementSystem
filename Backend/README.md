# ERP Node.js backend

This directory contains an incomplete Node.js/Express API. The .NET source was removed before
the migration was complete, so this backend has no complete API fallback. All active API data
access uses MySQL (`mysql2`) and the database selected by `MYSQL_DATABASE`. For the hosted
database, set `MYSQL_DATABASE=u713143537_crm` and import the application schema/data there;
no legacy database connection is required at runtime.

Authentication verifies ASP.NET Core Identity password hashes and preserves login lockout,
refresh-token rotation, and security-stamp behavior using MySQL. Global password-reset
requests and completions use single-use, hashed tokens stored in MySQL. Client OTP/setup
workflows use hashed OTP challenges in MySQL and require configured SMTP and Brevo SMS
delivery.
The API also applies the source API's 300-request/minute global and 10-request/minute
authentication limits, and rejects browser origins not listed in `CORS_ORIGINS`.

The Node API migration remains incomplete: route registration does not guarantee business
workflow or contract parity. Do not direct production traffic to this backend until endpoint
parity and end-to-end workflows have been implemented and verified. The active Angular
frontend's dev proxy targets this API.

The backend targets Node.js 22.x and 24.x. Backend tests and MySQL connectivity were verified on
Node.js 22.18.0. The Angular 19 frontend is independently buildable on Node.js 18.x, 20.x, 22.x,
and 24.x.

## Configuration and checks

Copy `.env.example` to `.env`, then configure `MYSQL_HOST`, `MYSQL_PORT`,
`MYSQL_DATABASE=u713143537_crm`, `MYSQL_USER`, and `MYSQL_PASSWORD`. Never commit `.env` or use
production credentials for testing. Configure `JWT_SECRET` with at least 32 bytes and set
issuer/audience values to match the original API.
To enable global password reset, configure `SMTP_HOST`, `SMTP_PORT`, `SMTP_SENDER_ADDRESS`,
and an HTTPS `FRONTEND_BASE_URL` (HTTP localhost is allowed only in development). If SMTP
authentication is used, set both `SMTP_USER` and `SMTP_PASSWORD`. Client first-login and
password-reset verification also require `BREVO_API_KEY` and `BREVO_SMS_SENDER`; OTP timing
and lockout settings have defaults in `.env.example`.

From this directory, install dependencies and run the test suite:

```powershell
npm install
npm test
```

The API listens on `PORT` (default `8081`). `GET /api/v1/migration-status` checks MySQL
connectivity. The `../Database/migrate_sqlserver_to_mysql.js` script is a separate one-time data
import utility and is not used by the running API.

## Serving the Angular application

Install the frontend dependencies from `../Frontend/ERPAurstech.Web`, then run
`npm run build:frontend` from this directory. The command builds Angular and copies its browser
output into `Backend/public`. Deploy the backend with that `public` directory included; Express
serves the UI at `/` and supports Angular deep links, while `/api/...` remains reserved for API
routes. Rebuild and redeploy `public` whenever the frontend changes.

See [`API_MIGRATION_STATUS.md`](../API_MIGRATION_STATUS.md) for the endpoint inventory and known
gaps.
