# ERP Workspace

This workspace contains:

- The existing Angular frontend in `Frontend/`.
- An incomplete Node.js API in `Backend/`.
- The populated MySQL `ERPDelivery` database and a separate `Database/` directory of scripts.
- A second Angular project in `src/ERPAurstech.Web/`.

## Migration status

The .NET source and publish artifacts were removed before migration verification. The Node
migration is **not complete** and there is no .NET API fallback. Active API runtime access uses
MySQL (`mysql2`) and the `ERPDelivery` database, but full API/business workflow parity has not
been established. Do not direct production traffic to the Node API.

`Backend/.env.example` documents MySQL connection settings. A separate one-time import script
remains under `Database/`; the running API does not connect to the legacy database.

## Runtime compatibility

The Angular 19 app in `Frontend/ERPAurstech.Web/` builds under Node.js 18.20.8, 20.20.2, 22.18.0,
and 24.24.0 (the package engine range starts at 18.19.1 and 20.11.1).
The Node API targets Node.js 22.x and 24.x.

See [`Backend/README.md`](Backend/README.md) for backend runtime and configuration details.
