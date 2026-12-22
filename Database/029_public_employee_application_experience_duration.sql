IF OBJECT_ID(N'dbo.PublicEmployeeApplications', N'U') IS NULL
    THROW 50000, 'PublicEmployeeApplications table does not exist. Run 024_public_employee_applications.sql first.', 1;

IF COL_LENGTH(N'dbo.PublicEmployeeApplications', N'ExperienceYears') IS NULL
BEGIN
    ALTER TABLE dbo.PublicEmployeeApplications
        ADD ExperienceYears int NULL;
END;

IF COL_LENGTH(N'dbo.PublicEmployeeApplications', N'ExperienceMonths') IS NULL
BEGIN
    ALTER TABLE dbo.PublicEmployeeApplications
        ADD ExperienceMonths int NULL;
END;
