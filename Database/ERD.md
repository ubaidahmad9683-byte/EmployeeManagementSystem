# Initial ER Diagram

The diagram shows the principal ownership and workflow relationships. `FileAttachments` stores metadata; file bytes live in private storage. Status transitions and role checks are enforced by the application in addition to the database constraints. Apply `010_employee_work_experiences.sql` after `009_employee_catalogs.sql` to create the dedicated work-experience table and copy existing rows; the old `EmploymentHistory` table is retained for compatibility. Then apply `011_employee_catalog_foreign_keys.sql` to map employee designation, department, and qualification values to catalog foreign keys. Apply `014_employee_resume_and_profile_photograph.sql` to existing databases to create separate one-to-one resume and profile-photograph tables and migrate existing uploads; the current `001_initial_schema.sql` includes both tables for new databases. Apply `015_employee_work_experience_companies.sql` after `010_employee_work_experiences.sql` to create the company catalog and link existing work experiences; new databases get the catalog table from `001_initial_schema.sql`. Apply `016_guid_primary_keys.sql` once, after `015`, only to legacy databases whose scalar application `Id` keys and skill references are still integers; it preserves existing rows while assigning GUIDs. New databases created from the current `001_initial_schema.sql` already use GUID scalar `Id` primary keys and must not run migration 016. Apply `019_client_authentication.sql` to existing databases for first-login OTP challenges and password-history metadata; new databases get these objects from `001_initial_schema.sql`. Apply `022_employee_identity_document_tables.sql` after the existing employee identity-encryption script; it moves encrypted PAN/Aadhaar values from `Employees` into their own one-to-one tables and drops the old columns. To remove legacy attendance tables, data, and permissions, back up an existing database and run `027_remove_attendance_management.sql`; it is destructive and is not automatic. The Data Protection key ring must remain persistent and access-controlled. Composite relationship primary keys remain composite.
Billing/invoicing uses the existing `BillingRecords`, `BillingDetails`, `Invoices`, `InvoiceDetails`, and `Payments` tables, extended rather than duplicated. Apply `028_billing_invoicing.sql` to an existing database after a backup and duplicate/legacy-discount checks; fresh databases get the same model from `001_initial_schema.sql`. The migration has not yet been run against SQL Server. `BillingTaxRules` is intentionally empty until Finance supplies approved rates and effective dates. Issued invoice details preserve tax snapshots, and active billing references and invoice numbers are unique.

The MySQL project-management schema is introduced by `Database/mysql/038_project_management.sql`. On 2026-12-27, migrations `044_job_posting_classification.sql` and `045_project_task_assignee_fk.sql` were applied to the configured hosted database after a full backup and preflight checks. Their rollback scripts are `044_job_posting_classification_rollback.sql` and `045_project_task_assignee_fk_rollback.sql`. The MySQL schema inventory and normalization/ACID evidence are documented in `Database/MYSQL_ASSESSMENT.md`.

```mermaid
erDiagram
    AspNetUsers ||--o{ AspNetUserRoles : assigned
    AspNetUsers ||--o{ ClientAuthChallenges : authenticates
    AspNetUsers ||--o{ ClientPasswordHistory : password_changes
    AspNetRoles ||--o{ AspNetUserRoles : grants
    AspNetRoles ||--o{ RolePermissions : configured
    Permissions ||--o{ RolePermissions : defines
    AspNetUsers o|--o{ RolePermissions : last_updated_by
    AspNetUsers ||--o| Clients : client_account
    AspNetUsers ||--o| Employees : employee_account
    AspNetUsers o|--o{ Employees : created_by
    AspNetUsers ||--o{ FileAttachments : uploads
    AspNetUsers ||--o{ AuditLogs : performs

    Countries ||--o{ States : contains
    States ||--o{ Districts : contains
    Countries o|--o{ Employees : location
    States o|--o{ Employees : location
    Districts o|--o{ Employees : location

    Designations ||--o{ Employees : designation
    Departments ||--o{ Employees : department
    Qualifications ||--o{ Employees : qualification

    Clients ||--o{ ClientDocuments : provides
    FileAttachments ||--o| ClientDocuments : backs
    Employees ||--o{ EmployeeDocuments : supporting_documents
    FileAttachments ||--o| EmployeeDocuments : backs
    Employees ||--o| EmployeeResumes : has
    FileAttachments ||--o| EmployeeResumes : backs
    Employees ||--o| EmployeeProfilePhotographs : has
    FileAttachments ||--o| EmployeeProfilePhotographs : backs
    Employees ||--o| EmployeePanCards : has
    Employees ||--o| EmployeeAadhaarCards : has
    Employees ||--o{ EmployeeProfileHistory : changes
    Employees ||--o{ EducationalQualifications : has
    Employees ||--o{ EmployeeWorkExperiences : has
    Companies ||--o{ EmployeeWorkExperiences : employer
    Employees ||--o{ EmploymentHistory : legacy_records
    Employees ||--o{ EmployeeEmergencyContacts : has
    Employees ||--o{ EmployeeSkills : has
    Skills ||--o{ EmployeeSkills : describes

    Clients ||--o{ Projects : owns
    Employees o|--o{ Projects : manages
    Projects ||--o{ ProjectTeams : staffs
    Employees ||--o{ ProjectTeams : assigned
    Projects ||--o{ ProjectTasks : tracks
    Employees o|--o{ ProjectTasks : assigned
    Projects ||--o{ ProjectDocuments : stores
    Projects ||--o{ ProjectMilestones : tracks
    Projects ||--o{ ProjectActivities : records

    JobPosts ||--o{ JobPostSkills : requires
    Skills ||--o{ JobPostSkills : describes
    JobPosts ||--o{ JobApplications : receives
    Employees ||--o{ JobApplications : submits

    Clients ||--o{ ManpowerRequirements : requests
    ManpowerRequirements ||--o{ ManpowerRequirementSkills : requires
    Skills ||--o{ ManpowerRequirementSkills : describes
    ManpowerRequirements ||--o{ ManpowerRequirementDocuments : includes
    FileAttachments ||--o| ManpowerRequirementDocuments : backs
    ManpowerRequirements ||--o{ EmployeeAssignments : fulfilled_by
    Employees ||--o{ EmployeeAssignments : assigned
    Clients ||--o{ BillingRecords : billed
    BillingRecords ||--o{ BillingDetails : contains
    BillingTaxRules o|--o{ BillingRecords : configures
    Clients ||--o{ Invoices : receives
    BillingRecords o|--o{ Invoices : may_generate
    BillingTaxRules o|--o{ Invoices : configures
    Invoices ||--|{ InvoiceDetails : contains
    BillingTaxRules o|--o{ InvoiceDetails : configures
    Invoices ||--o{ Payments : paid_by

    Clients ||--o{ PostRecords : owns
    PostRecords ||--o{ SafetySlips : documents
    Employees o|--o{ SafetySlips : may_be_subject
    FileAttachments o|--o{ SafetySlips : attachment
    Employees ||--o{ PerformanceSheets : evaluated
    Clients o|--o{ PerformanceSheets : context
    PerformanceSheets ||--|{ PerformanceDetails : rates

    AspNetUsers ||--o{ Referrals : refers
    Referrals ||--o| ReferralRewards : may_earn
    AspNetUsers ||--o{ Notifications : receives
```
