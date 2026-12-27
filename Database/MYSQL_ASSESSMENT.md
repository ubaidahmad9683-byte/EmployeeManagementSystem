# MySQL Architecture, Normalization, and ACID Assessment

## Scope and evidence

The configured `u713143537_crm` database is hosted. The architecture audit used `information_schema`/server metadata only. After explicit authorization to apply changes to the hosted database, a consistent full backup was created before schema changes. Migrations 044 and 045 were then applied; they changed schema only, not existing business rows. The live application smoke tests read existing records only.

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
* Project references without apparent foreign keys were found on `Projects.CreatedByUserId`, `ProjectTasks.AssignedToEmployeeId`, `ProjectTeams.ReportingManagerId`, `ProjectDocuments.UploadedByUserId`, and `ProjectActivities.ActorUserId`. Migration `mysql/045_project_task_assignee_fk.sql` was applied after confirming InnoDB, compatible key definitions, nullability, and zero orphan assignees. It adds the FK with `ON DELETE SET NULL`. Its reverse, `mysql/045_project_task_assignee_fk_rollback.sql`, removes only the FK and deliberately leaves any supporting index. Other candidate references need key-type, orphan, ownership, and delete-policy review before constraints are introduced.
* Migration `mysql/044_job_posting_classification.sql` was absent and was applied after confirming both classification columns, indexes, and FKs were missing and the referenced keys were compatible. It adds nullable Department/Designation columns and their indexes/FKs; existing jobs had no classification values after migration. `mysql/044_job_posting_classification_rollback.sql` refuses to drop the columns if either has been populated.
* Migrations 037–043 were confirmed present; the database has no migration-history table. The applied migrations were verified from `information_schema` rather than by replaying earlier scripts.
* No table/column normalization migration is justified without inspecting actual stored values and all dependent API/ORM read-write paths. No duplicate table or API was introduced.

## Backup, integrity, compatibility, and performance

* A consistent `mysqldump` backup was created in the user-designated private folder before DDL. It contains 79 table definitions and is approximately 1.4 MB. It has not been restored into a separate database; verify restoreability before treating the backup as fully proven.
* `mysql/backup_mysql.ps1` can create a consistent InnoDB dump including routines, triggers, events, and binary values. It requires connection values in environment variables and `mysqldump.exe` on `PATH`, and refuses to overwrite a timestamped backup.
* `mysql/validate_integrity.sql` is read-only. Post-migration checks confirmed both job-classification columns/indexes/FKs, the task-assignee FK, zero orphaned assignees, and no temporary migration routines left behind. Existing job rows remained present.
* The backend test suite passed **113/113** tests. A live Job Management UI smoke test loaded two existing jobs, search narrowed to one, sorting toggled, and the edit form prepopulated; the form was canceled without saving. No live create/update/delete or other write workflow was tested, to avoid test data changes on the hosted database.
* No separate development database was available for a restore-and-migrate rehearsal. Before/after query plans, performance benchmarks, concurrent load, and live tests for other modules were not run. No claim of a performance improvement or full-module API certification is made.
* Existing API contracts and historical rows were preserved. The applied DDL was additive and preflighted; run further module/API regression tests and measure query plans on an approved isolated copy before additional schema changes.

## Rollout checklist

1. Restore the verified dump to an isolated MySQL test instance and verify the restore.
2. Run `mysql/validate_integrity.sql`; investigate candidate orphan relationships and the duplicate `InvoiceNumber` indexes.
3. Exercise task assignment and job classification on the isolated copy, including rollback scripts.
4. Run module/API regression tests and compare representative query plans and timings.
5. Review the remaining legacy multi-value fields and missing project-user FKs before proposing further migrations.
