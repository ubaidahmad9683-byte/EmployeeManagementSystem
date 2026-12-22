/*
    Adds the serialized skills and technologies field to employee work
    experiences. Safe to rerun; apply after 015_employee_work_experience_companies.sql.
*/

IF OBJECT_ID(N'dbo.EmployeeWorkExperiences', N'U') IS NULL
BEGIN
    THROW 51000, N'dbo.EmployeeWorkExperiences must exist before applying this upgrade.', 1;
END;

IF COL_LENGTH(N'dbo.EmployeeWorkExperiences', N'SkillsAndTechnologiesJson') IS NULL
BEGIN
    ALTER TABLE dbo.EmployeeWorkExperiences
        ADD SkillsAndTechnologiesJson nvarchar(max) NULL;
END;
