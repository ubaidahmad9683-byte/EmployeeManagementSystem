/*
    Converts legacy application-owned scalar Id primary keys and skill foreign
    keys from integer types to uniqueidentifier. Existing rows are preserved
    and assigned new GUIDs. Apply once to an existing database after
    015_employee_work_experience_companies.sql. Do not apply to a new database
    created from the current 001_initial_schema.sql, which already uses GUIDs.
*/

SET XACT_ABORT ON;
BEGIN TRANSACTION;

IF EXISTS (
    SELECT 1
    FROM sys.columns columnInfo
    INNER JOIN sys.types typeInfo ON typeInfo.user_type_id = columnInfo.user_type_id
    WHERE columnInfo.object_id = OBJECT_ID(N'dbo.Skills')
      AND columnInfo.name = N'Id'
      AND typeInfo.name = N'int')
   AND COL_LENGTH(N'dbo.Skills', N'GuidId') IS NULL
BEGIN
    CREATE TABLE #SkillIdMap
    (
        OldId int NOT NULL PRIMARY KEY,
        NewId uniqueidentifier NOT NULL UNIQUE
    );

    EXEC sys.sp_executesql N'
        INSERT INTO #SkillIdMap (OldId, NewId)
        SELECT Id, NEWID()
        FROM dbo.Skills;';

    ALTER TABLE dbo.Skills ADD GuidId uniqueidentifier NULL;
END;

IF COL_LENGTH(N'dbo.EmployeeSkills', N'SkillIdGuid') IS NULL
   AND EXISTS (
        SELECT 1
        FROM sys.columns columnInfo
        INNER JOIN sys.types typeInfo ON typeInfo.user_type_id = columnInfo.user_type_id
        WHERE columnInfo.object_id = OBJECT_ID(N'dbo.EmployeeSkills')
          AND columnInfo.name = N'SkillId'
          AND typeInfo.name = N'int')
BEGIN
    ALTER TABLE dbo.EmployeeSkills ADD SkillIdGuid uniqueidentifier NULL;
END;

IF COL_LENGTH(N'dbo.JobPostSkills', N'SkillIdGuid') IS NULL
   AND EXISTS (
        SELECT 1
        FROM sys.columns columnInfo
        INNER JOIN sys.types typeInfo ON typeInfo.user_type_id = columnInfo.user_type_id
        WHERE columnInfo.object_id = OBJECT_ID(N'dbo.JobPostSkills')
          AND columnInfo.name = N'SkillId'
          AND typeInfo.name = N'int')
BEGIN
    ALTER TABLE dbo.JobPostSkills ADD SkillIdGuid uniqueidentifier NULL;
END;

IF COL_LENGTH(N'dbo.ManpowerRequirementSkills', N'SkillIdGuid') IS NULL
   AND EXISTS (
        SELECT 1
        FROM sys.columns columnInfo
        INNER JOIN sys.types typeInfo ON typeInfo.user_type_id = columnInfo.user_type_id
        WHERE columnInfo.object_id = OBJECT_ID(N'dbo.ManpowerRequirementSkills')
          AND columnInfo.name = N'SkillId'
          AND typeInfo.name = N'int')
BEGIN
    ALTER TABLE dbo.ManpowerRequirementSkills ADD SkillIdGuid uniqueidentifier NULL;
END;

IF COL_LENGTH(N'dbo.AspNetUserClaims', N'GuidId') IS NULL
   AND EXISTS (
        SELECT 1
        FROM sys.columns columnInfo
        INNER JOIN sys.types typeInfo ON typeInfo.user_type_id = columnInfo.user_type_id
        WHERE columnInfo.object_id = OBJECT_ID(N'dbo.AspNetUserClaims')
          AND columnInfo.name = N'Id'
          AND typeInfo.name = N'int')
BEGIN
    ALTER TABLE dbo.AspNetUserClaims ADD GuidId uniqueidentifier NULL;
END;

IF COL_LENGTH(N'dbo.AspNetRoleClaims', N'GuidId') IS NULL
   AND EXISTS (
        SELECT 1
        FROM sys.columns columnInfo
        INNER JOIN sys.types typeInfo ON typeInfo.user_type_id = columnInfo.user_type_id
        WHERE columnInfo.object_id = OBJECT_ID(N'dbo.AspNetRoleClaims')
          AND columnInfo.name = N'Id'
          AND typeInfo.name = N'int')
BEGIN
    ALTER TABLE dbo.AspNetRoleClaims ADD GuidId uniqueidentifier NULL;
END;

IF COL_LENGTH(N'dbo.EmployeeProfileHistory', N'GuidId') IS NULL
   AND EXISTS (
        SELECT 1
        FROM sys.columns columnInfo
        INNER JOIN sys.types typeInfo ON typeInfo.user_type_id = columnInfo.user_type_id
        WHERE columnInfo.object_id = OBJECT_ID(N'dbo.EmployeeProfileHistory')
          AND columnInfo.name = N'Id'
          AND typeInfo.name = N'bigint')
BEGIN
    ALTER TABLE dbo.EmployeeProfileHistory ADD GuidId uniqueidentifier NULL;
END;

IF COL_LENGTH(N'dbo.AuditLogs', N'GuidId') IS NULL
   AND EXISTS (
        SELECT 1
        FROM sys.columns columnInfo
        INNER JOIN sys.types typeInfo ON typeInfo.user_type_id = columnInfo.user_type_id
        WHERE columnInfo.object_id = OBJECT_ID(N'dbo.AuditLogs')
          AND columnInfo.name = N'Id'
          AND typeInfo.name = N'bigint')
BEGIN
    ALTER TABLE dbo.AuditLogs ADD GuidId uniqueidentifier NULL;
END;

GO

IF OBJECT_ID(N'tempdb..#SkillIdMap') IS NOT NULL
BEGIN
    EXEC sys.sp_executesql N'
        UPDATE skill
        SET GuidId = map.NewId
        FROM dbo.Skills skill
        INNER JOIN #SkillIdMap map ON map.OldId = skill.Id;

        UPDATE employeeSkill
        SET SkillIdGuid = map.NewId
        FROM dbo.EmployeeSkills employeeSkill
        INNER JOIN #SkillIdMap map ON map.OldId = employeeSkill.SkillId;

        UPDATE jobPostSkill
        SET SkillIdGuid = map.NewId
        FROM dbo.JobPostSkills jobPostSkill
        INNER JOIN #SkillIdMap map ON map.OldId = jobPostSkill.SkillId;

        UPDATE manpowerSkill
        SET SkillIdGuid = map.NewId
        FROM dbo.ManpowerRequirementSkills manpowerSkill
        INNER JOIN #SkillIdMap map ON map.OldId = manpowerSkill.SkillId;';
END;

IF COL_LENGTH(N'dbo.AspNetUserClaims', N'GuidId') IS NOT NULL
    EXEC sys.sp_executesql N'UPDATE dbo.AspNetUserClaims SET GuidId = NEWID() WHERE GuidId IS NULL;';

IF COL_LENGTH(N'dbo.AspNetRoleClaims', N'GuidId') IS NOT NULL
    EXEC sys.sp_executesql N'UPDATE dbo.AspNetRoleClaims SET GuidId = NEWID() WHERE GuidId IS NULL;';

IF COL_LENGTH(N'dbo.EmployeeProfileHistory', N'GuidId') IS NOT NULL
    EXEC sys.sp_executesql N'UPDATE dbo.EmployeeProfileHistory SET GuidId = NEWID() WHERE GuidId IS NULL;';

IF COL_LENGTH(N'dbo.AuditLogs', N'GuidId') IS NOT NULL
    EXEC sys.sp_executesql N'UPDATE dbo.AuditLogs SET GuidId = NEWID() WHERE GuidId IS NULL;';

GO

IF COL_LENGTH(N'dbo.Skills', N'GuidId') IS NOT NULL
BEGIN
    ALTER TABLE dbo.EmployeeSkills DROP CONSTRAINT FK_EmployeeSkills_Skills;
    ALTER TABLE dbo.JobPostSkills DROP CONSTRAINT FK_JobPostSkills_Skills;
    ALTER TABLE dbo.ManpowerRequirementSkills DROP CONSTRAINT FK_ManpowerRequirementSkills_Skills;

    ALTER TABLE dbo.EmployeeSkills DROP CONSTRAINT PK_EmployeeSkills;
    ALTER TABLE dbo.JobPostSkills DROP CONSTRAINT PK_JobPostSkills;
    ALTER TABLE dbo.ManpowerRequirementSkills DROP CONSTRAINT PK_ManpowerRequirementSkills;
    ALTER TABLE dbo.Skills DROP CONSTRAINT PK_Skills;

    DROP INDEX IX_EmployeeSkills_SkillId ON dbo.EmployeeSkills;
    DROP INDEX IX_JobPostSkills_SkillId ON dbo.JobPostSkills;
    DROP INDEX IX_ManpowerRequirementSkills_SkillId ON dbo.ManpowerRequirementSkills;

    ALTER TABLE dbo.EmployeeSkills DROP COLUMN SkillId;
    ALTER TABLE dbo.JobPostSkills DROP COLUMN SkillId;
    ALTER TABLE dbo.ManpowerRequirementSkills DROP COLUMN SkillId;
    ALTER TABLE dbo.Skills DROP COLUMN Id;
END;

IF COL_LENGTH(N'dbo.AspNetUserClaims', N'GuidId') IS NOT NULL
BEGIN
    ALTER TABLE dbo.AspNetUserClaims DROP CONSTRAINT PK_AspNetUserClaims;
    ALTER TABLE dbo.AspNetUserClaims DROP COLUMN Id;
END;

IF COL_LENGTH(N'dbo.AspNetRoleClaims', N'GuidId') IS NOT NULL
BEGIN
    ALTER TABLE dbo.AspNetRoleClaims DROP CONSTRAINT PK_AspNetRoleClaims;
    ALTER TABLE dbo.AspNetRoleClaims DROP COLUMN Id;
END;

IF COL_LENGTH(N'dbo.EmployeeProfileHistory', N'GuidId') IS NOT NULL
BEGIN
    ALTER TABLE dbo.EmployeeProfileHistory DROP CONSTRAINT PK_EmployeeProfileHistory;
    ALTER TABLE dbo.EmployeeProfileHistory DROP COLUMN Id;
END;

IF COL_LENGTH(N'dbo.AuditLogs', N'GuidId') IS NOT NULL
BEGIN
    ALTER TABLE dbo.AuditLogs DROP CONSTRAINT PK_AuditLogs;
    ALTER TABLE dbo.AuditLogs DROP COLUMN Id;
END;

GO

IF COL_LENGTH(N'dbo.Skills', N'GuidId') IS NOT NULL
    EXEC sys.sp_rename N'dbo.Skills.GuidId', N'Id', N'COLUMN';

IF COL_LENGTH(N'dbo.EmployeeSkills', N'SkillIdGuid') IS NOT NULL
    EXEC sys.sp_rename N'dbo.EmployeeSkills.SkillIdGuid', N'SkillId', N'COLUMN';

IF COL_LENGTH(N'dbo.JobPostSkills', N'SkillIdGuid') IS NOT NULL
    EXEC sys.sp_rename N'dbo.JobPostSkills.SkillIdGuid', N'SkillId', N'COLUMN';

IF COL_LENGTH(N'dbo.ManpowerRequirementSkills', N'SkillIdGuid') IS NOT NULL
    EXEC sys.sp_rename N'dbo.ManpowerRequirementSkills.SkillIdGuid', N'SkillId', N'COLUMN';

IF COL_LENGTH(N'dbo.AspNetUserClaims', N'GuidId') IS NOT NULL
    EXEC sys.sp_rename N'dbo.AspNetUserClaims.GuidId', N'Id', N'COLUMN';

IF COL_LENGTH(N'dbo.AspNetRoleClaims', N'GuidId') IS NOT NULL
    EXEC sys.sp_rename N'dbo.AspNetRoleClaims.GuidId', N'Id', N'COLUMN';

IF COL_LENGTH(N'dbo.EmployeeProfileHistory', N'GuidId') IS NOT NULL
    EXEC sys.sp_rename N'dbo.EmployeeProfileHistory.GuidId', N'Id', N'COLUMN';

IF COL_LENGTH(N'dbo.AuditLogs', N'GuidId') IS NOT NULL
    EXEC sys.sp_rename N'dbo.AuditLogs.GuidId', N'Id', N'COLUMN';

GO

ALTER TABLE dbo.Skills ALTER COLUMN Id uniqueidentifier NOT NULL;
ALTER TABLE dbo.EmployeeSkills ALTER COLUMN SkillId uniqueidentifier NOT NULL;
ALTER TABLE dbo.JobPostSkills ALTER COLUMN SkillId uniqueidentifier NOT NULL;
ALTER TABLE dbo.ManpowerRequirementSkills ALTER COLUMN SkillId uniqueidentifier NOT NULL;
ALTER TABLE dbo.AspNetUserClaims ALTER COLUMN Id uniqueidentifier NOT NULL;
ALTER TABLE dbo.AspNetRoleClaims ALTER COLUMN Id uniqueidentifier NOT NULL;
ALTER TABLE dbo.EmployeeProfileHistory ALTER COLUMN Id uniqueidentifier NOT NULL;
ALTER TABLE dbo.AuditLogs ALTER COLUMN Id uniqueidentifier NOT NULL;

GO

IF NOT EXISTS (SELECT 1 FROM sys.key_constraints WHERE name = N'PK_Skills' AND parent_object_id = OBJECT_ID(N'dbo.Skills'))
    ALTER TABLE dbo.Skills ADD CONSTRAINT PK_Skills PRIMARY KEY (Id);

IF NOT EXISTS (SELECT 1 FROM sys.key_constraints WHERE name = N'PK_EmployeeSkills' AND parent_object_id = OBJECT_ID(N'dbo.EmployeeSkills'))
    ALTER TABLE dbo.EmployeeSkills ADD CONSTRAINT PK_EmployeeSkills PRIMARY KEY (EmployeeId, SkillId);

IF NOT EXISTS (SELECT 1 FROM sys.key_constraints WHERE name = N'PK_JobPostSkills' AND parent_object_id = OBJECT_ID(N'dbo.JobPostSkills'))
    ALTER TABLE dbo.JobPostSkills ADD CONSTRAINT PK_JobPostSkills PRIMARY KEY (JobPostId, SkillId);

IF NOT EXISTS (SELECT 1 FROM sys.key_constraints WHERE name = N'PK_ManpowerRequirementSkills' AND parent_object_id = OBJECT_ID(N'dbo.ManpowerRequirementSkills'))
    ALTER TABLE dbo.ManpowerRequirementSkills ADD CONSTRAINT PK_ManpowerRequirementSkills PRIMARY KEY (ManpowerRequirementId, SkillId);

IF NOT EXISTS (SELECT 1 FROM sys.key_constraints WHERE name = N'PK_AspNetUserClaims' AND parent_object_id = OBJECT_ID(N'dbo.AspNetUserClaims'))
    ALTER TABLE dbo.AspNetUserClaims ADD CONSTRAINT PK_AspNetUserClaims PRIMARY KEY (Id);

IF NOT EXISTS (SELECT 1 FROM sys.key_constraints WHERE name = N'PK_AspNetRoleClaims' AND parent_object_id = OBJECT_ID(N'dbo.AspNetRoleClaims'))
    ALTER TABLE dbo.AspNetRoleClaims ADD CONSTRAINT PK_AspNetRoleClaims PRIMARY KEY (Id);

IF NOT EXISTS (SELECT 1 FROM sys.key_constraints WHERE name = N'PK_EmployeeProfileHistory' AND parent_object_id = OBJECT_ID(N'dbo.EmployeeProfileHistory'))
    ALTER TABLE dbo.EmployeeProfileHistory ADD CONSTRAINT PK_EmployeeProfileHistory PRIMARY KEY (Id);

IF NOT EXISTS (SELECT 1 FROM sys.key_constraints WHERE name = N'PK_AuditLogs' AND parent_object_id = OBJECT_ID(N'dbo.AuditLogs'))
    ALTER TABLE dbo.AuditLogs ADD CONSTRAINT PK_AuditLogs PRIMARY KEY (Id);

IF NOT EXISTS (SELECT 1 FROM sys.default_constraints WHERE parent_object_id = OBJECT_ID(N'dbo.Skills') AND parent_column_id = COLUMNPROPERTY(OBJECT_ID(N'dbo.Skills'), N'Id', 'ColumnId'))
    ALTER TABLE dbo.Skills ADD CONSTRAINT DF_Skills_Id DEFAULT NEWSEQUENTIALID() FOR Id;

IF NOT EXISTS (SELECT 1 FROM sys.default_constraints WHERE parent_object_id = OBJECT_ID(N'dbo.AspNetUserClaims') AND parent_column_id = COLUMNPROPERTY(OBJECT_ID(N'dbo.AspNetUserClaims'), N'Id', 'ColumnId'))
    ALTER TABLE dbo.AspNetUserClaims ADD CONSTRAINT DF_AspNetUserClaims_Id DEFAULT NEWSEQUENTIALID() FOR Id;

IF NOT EXISTS (SELECT 1 FROM sys.default_constraints WHERE parent_object_id = OBJECT_ID(N'dbo.AspNetRoleClaims') AND parent_column_id = COLUMNPROPERTY(OBJECT_ID(N'dbo.AspNetRoleClaims'), N'Id', 'ColumnId'))
    ALTER TABLE dbo.AspNetRoleClaims ADD CONSTRAINT DF_AspNetRoleClaims_Id DEFAULT NEWSEQUENTIALID() FOR Id;

IF NOT EXISTS (SELECT 1 FROM sys.default_constraints WHERE parent_object_id = OBJECT_ID(N'dbo.EmployeeProfileHistory') AND parent_column_id = COLUMNPROPERTY(OBJECT_ID(N'dbo.EmployeeProfileHistory'), N'Id', 'ColumnId'))
    ALTER TABLE dbo.EmployeeProfileHistory ADD CONSTRAINT DF_EmployeeProfileHistory_Id DEFAULT NEWSEQUENTIALID() FOR Id;

IF NOT EXISTS (SELECT 1 FROM sys.default_constraints WHERE parent_object_id = OBJECT_ID(N'dbo.AuditLogs') AND parent_column_id = COLUMNPROPERTY(OBJECT_ID(N'dbo.AuditLogs'), N'Id', 'ColumnId'))
    ALTER TABLE dbo.AuditLogs ADD CONSTRAINT DF_AuditLogs_Id DEFAULT NEWSEQUENTIALID() FOR Id;

IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = N'IX_EmployeeSkills_SkillId' AND object_id = OBJECT_ID(N'dbo.EmployeeSkills'))
    CREATE INDEX IX_EmployeeSkills_SkillId ON dbo.EmployeeSkills(SkillId);

IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = N'IX_JobPostSkills_SkillId' AND object_id = OBJECT_ID(N'dbo.JobPostSkills'))
    CREATE INDEX IX_JobPostSkills_SkillId ON dbo.JobPostSkills(SkillId);

IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = N'IX_ManpowerRequirementSkills_SkillId' AND object_id = OBJECT_ID(N'dbo.ManpowerRequirementSkills'))
    CREATE INDEX IX_ManpowerRequirementSkills_SkillId ON dbo.ManpowerRequirementSkills(SkillId);

IF NOT EXISTS (SELECT 1 FROM sys.foreign_keys WHERE name = N'FK_EmployeeSkills_Skills' AND parent_object_id = OBJECT_ID(N'dbo.EmployeeSkills'))
    ALTER TABLE dbo.EmployeeSkills ADD CONSTRAINT FK_EmployeeSkills_Skills FOREIGN KEY (SkillId) REFERENCES dbo.Skills(Id);

IF NOT EXISTS (SELECT 1 FROM sys.foreign_keys WHERE name = N'FK_JobPostSkills_Skills' AND parent_object_id = OBJECT_ID(N'dbo.JobPostSkills'))
    ALTER TABLE dbo.JobPostSkills ADD CONSTRAINT FK_JobPostSkills_Skills FOREIGN KEY (SkillId) REFERENCES dbo.Skills(Id);

IF NOT EXISTS (SELECT 1 FROM sys.foreign_keys WHERE name = N'FK_ManpowerRequirementSkills_Skills' AND parent_object_id = OBJECT_ID(N'dbo.ManpowerRequirementSkills'))
    ALTER TABLE dbo.ManpowerRequirementSkills ADD CONSTRAINT FK_ManpowerRequirementSkills_Skills FOREIGN KEY (SkillId) REFERENCES dbo.Skills(Id);

COMMIT TRANSACTION;
