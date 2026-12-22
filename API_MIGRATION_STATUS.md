# API Migration Status

## Overall status: incomplete

Do not direct production traffic to the Node API. The .NET projects were removed from the active
workspace before migration and integration testing finished; the separate backup tree remains the
read-only source of truth. Route registration alone does not demonstrate behavior or database parity.

| .NET endpoint | Node endpoint | Method | Migration status | Test status |
|---|---|---:|---|---|
| `/api/v1/auth/login` | `/api/v1/auth/login` | POST | Partial: MySQL login, ASP.NET Identity hash verification, lockout, account checks, JWT and refresh-cookie issuance implemented | Unit tested |
| `/api/v1/client-auth/login` (AuthController alias) | `/api/v1/client-auth/login` | POST | Partial: uses the same login handler | Live browser login returned HTTP 200 and opened the Super Admin dashboard |
| `/api/v1/auth/refresh` | `/api/v1/auth/refresh` | POST | Partial: refresh-token validation, rotation and audit persistence implemented | Unit tested; not live-tested |
| `/api/v1/auth/logout` | `/api/v1/auth/logout` | POST | Partial: security-stamp rotation and refresh-token invalidation implemented | Not live-tested |
| `/api/v1/auth/password-reset/request` | `/api/v1/auth/password-reset/request` | POST | Not migrated; explicit 503 | Verified by unit test |
| `/api/v1/auth/password-reset/complete` | `/api/v1/auth/password-reset/complete` | POST | Not migrated; explicit 503 | Verified by unit test |
| `/api/v1/client-auth/*` OTP, setup and reset workflows | Matching `/api/v1/client-auth/*` paths | POST | Not migrated; explicit 503 responses (login is listed above) | Placeholder response tested |
| `GET /api/v1/notifications?take=10`; `POST /api/v1/notifications/{notificationId}/read` | Same paths | GET/POST | MySQL implementation exists; broader contract parity is unverified | Focused unit tests pass |
| Remaining admin, client, employee, billing, BRS, geography and operations APIs | Matching registered `/api/v1/*` routes | Mixed | Incomplete; many handlers still use MySQL or partial adapters | Not verified end-to-end |

## Verification and blockers

- Backend runtime database configuration is MySQL-only and targets `ERPDelivery`.
- The MySQL `ERPDelivery` database contains the imported application tables; the API does not
  require a connection to the legacy source database.
- Authentication and notification persistence now use MySQL queries and transactions.
- A local `JWT_SECRET` is stored in the ignored backend `.env` file; it is not included in source.
- The active Angular frontend now runs at `localhost:4200` and proxies to the Node API on `8081`;
  the backup frontend files remain unchanged.
- The dashboard still receives HTTP 500 from `/api/v1/admin/billing/dashboard`,
  `/api/v1/admin/invoices`, `/api/v1/admin/reports`, `/api/v1/admin/reports/revenue-trend`,
  and `/api/v1/admin/clients/dashboard`; these business endpoints remain incomplete.
- Complete per-endpoint mapping and Angular workflow integration testing remain outstanding.
