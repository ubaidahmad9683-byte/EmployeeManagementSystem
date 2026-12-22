# ERP Node.js backend

This directory contains an incomplete Node.js/Express API. The .NET source was removed before
the migration was complete, so this backend has no complete API fallback. All active API data
access uses MySQL (`mysql2`) and the `ERPDelivery` database. The MySQL schema was populated from
the legacy database; no legacy database connection is required at runtime.

Authentication verifies ASP.NET Core Identity password hashes and preserves login lockout,
refresh-token rotation, and security-stamp behavior using MySQL. Password reset and client
OTP/setup workflows remain incomplete and return explicit service-unavailable responses.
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
`MYSQL_DATABASE=ERPDelivery`, `MYSQL_USER`, and `MYSQL_PASSWORD`. Never commit `.env` or use
production credentials for testing. Configure `JWT_SECRET` with at least 32 bytes and set
issuer/audience values to match the original API.

From this directory, install dependencies and run the test suite:

```powershell
npm install
npm test
```

The API listens on `PORT` (default `8081`). `GET /api/v1/migration-status` checks MySQL
connectivity. The `../Database/migrate_sqlserver_to_mysql.js` script is a separate one-time data
import utility and is not used by the running API.

See [`API_MIGRATION_STATUS.md`](../API_MIGRATION_STATUS.md) for the endpoint inventory and known
gaps.
