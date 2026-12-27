# MySQL Architecture, Normalization, and ACID Assessment

## Scope and evidence

This is an application-schema assessment, not a production migration approval. The configured `u713143537_crm` database is hosted. The audit was limited to `information_schema`/server metadata; no business rows, credentials, or user data were read, and no live DDL or DML was run.

The metadata snapshot reported 79 base tables, all using InnoDB; no views, stored procedures, functions, or triggers; one check constraint; `REPEATABLE READ`; autocommit enabled; `innodb_flush_log_at_trx_commit=1`; and `sync_binlog=1`. The reported server version was `26.10.0`. Re-run `mysql/validate_integrity.sql` against an approved test copy before rollout because schema metadata can change.

The repository does not contain a complete MySQL baseline or MySQL migration-history runner. `Database/001_initial_schema.sql` is SQL Server syntax, and the later MySQL files are incremental. Do not replay the SQL Server baseline against MySQL or assume the visible migration filenames reflect what is installed.

## Normalization assessment

| Form | Assessment | Evidence and action |
| --- | --- | --- |
| 1NF | Mostly represented; legacy exceptions need a compatibility migration. | Skills, job-post skills, and public-application interests/locations use child/association tables. Legacy `Employees.Skills`, `Referrals.Skills`, `EmployeeWorkExperiences.SkillsAndTechnologiesJson`, and JSON checklist fields may hold multiple values in one column. `Employees.FullName` duplicates first/last names. Do not drop or rewrite these fields until application readers/writers, stored data, and backfill behavior are verified. |
| 2NF | No confirmed violation from the inspected key/constraint metadata. | Association tables are used for many-to-many data. Functional dependencies require data/domain verification; metadata alone cannot prove them. |
| 3NF | No safe decomposition was established. | Catalog relationships are represented separately. Billing and invoice tax/address/name snapshots are intentional historical snapshots, not redundant live lookups; preserving them protects issued-document meaning. |
| BCNF | No confirmed determinant that is not a candidate key. | Requires verified functional dependencies and data, which were outside the metadata-only scope. |
| 4NF | The principal independent multi-valued relationships are already separated. | Employee skills, job-post skills, and public application interests/locations use separate relations. Remaining JSON/string fields are flagged above, not changed without compatibility/backfill evidence. |
| 5NF | No non-trivial join dependency requiring decomposition was identified. | No decomposition is recommended based on available schema evidence. |

Other compatibility-sensitive structures include `EmploymentHistory` alongside `EmployeeWorkExperiences`. They may be legacy compatibility/history structures; their rows and call sites must be compared before consolidation. No table was split, renamed, or removed.

## ACID assessment and changes

**Database:** The audited tables use InnoDB, providing transactional storage. The observed `REPEATABLE READ` default and durability settings are appropriate baseline settings; autocommit is normal for single-statement operations. This does not make multi-statement application workflows atomic by itself.

**Application:** A reusable transaction helper now commits on success, attempts rollback on failure, reports rollback failure as an `AggregateError`, and always releases the connection. Project create/update now persist the project row and corresponding activity row in the same transaction. Rollback failures are also surfaced in client-enquiry submission/update, employee-application update, approver update, invoice creation, and billing creation rather than being silently ignored.

The change does not claim that every endpoint in the application is transactionally audited. Each remaining multi-statement workflow should be checked against its business-level atomicity requirements before further refactoring.

## Schema findings and migration

* `Invoices` has two unique indexes over `InvoiceNumber` in the audited metadata. Keeping one unique index protects the same invariant; the second is a redundant-index candidate. The exact deployed index definitions/names must be rechecked before removal. No index was dropped because no safe reversible change could be tied to verified index names.
* Project references without apparent foreign keys were found on `Projects.CreatedByUserId`, `ProjectTasks.AssignedToEmployeeId`, `ProjectTeams.ReportingManagerId`, `ProjectDocuments.UploadedByUserId`, and `ProjectActivities.ActorUserId`. Only the nullable task-assignee-to-employee relation has an included guarded migration: `mysql/045_project_task_assignee_fk.sql`. It checks InnoDB, compatible key definitions, nullability, and orphan rows before adding the FK with `ON DELETE SET NULL`. Other candidate references need key-type, orphan, ownership, and delete-policy review before constraints are introduced.
* The migration has **not** been applied to the hosted database. Test on a separate development copy, take a verified backup, run integrity checks, and obtain deployment approval first. Its reverse is `mysql/045_project_task_assignee_fk_rollback.sql`; this removes only the foreign key and deliberately leaves any supporting index.
* No table/column normalization migration is justified without inspecting actual stored values and all dependent API/ORM read-write paths. No duplicate table or API was introduced.

## Backup, integrity, compatibility, and performance

* `mysql/backup_mysql.ps1` makes a consistent InnoDB dump including routines, triggers, events, and binary values. It requires connection values in environment variables and an existing backup directory; it refuses to overwrite a timestamped backup. A successful dump still needs a restore test before it can be considered a verified backup.
* `mysql/validate_integrity.sql` is read-only. It reports table engines, foreign keys, orphaned task-assignee count, `InvoiceNumber` unique indexes, and whether a migration-history table exists.
* The backend test suite passed **113/113** tests, including the project update commit/rollback paths and transaction-helper rollback-error handling. These tests do not certify live API/database compatibility or other modules.
* No before/after query plans, production row counts, orphan counts, concurrent load, restore, or performance benchmark were run. These require an approved isolated database with representative data. No claim of zero orphans or performance improvement is made.
* Preserve existing API contracts and historical data. Apply the proposed migration only after its preflight succeeds on a non-production copy, validate record counts and references before/after, run module/API regression tests, and measure query plans before production rollout.

## Rollout checklist

1. Provision an isolated MySQL test database and confirm its schema/migration state.
2. Run `mysql/backup_mysql.ps1` against the test database and verify a restore.
3. Run `mysql/validate_integrity.sql`; investigate any orphan candidates and duplicate index definitions.
4. Apply `mysql/045_project_task_assignee_fk.sql` only if the key/type/orphan preflight succeeds; verify the FK and task assignment flows.
5. Run the backend/API regression suite and compare representative query plans and timings.
6. Schedule production rollout only with an approved backup, tested rollback, and a reviewed production maintenance plan.
