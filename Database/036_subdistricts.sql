/*
    Adds sub-district lookup records for districts.
*/

IF OBJECT_ID('dbo.SubDistricts', 'U') IS NULL
BEGIN
    CREATE TABLE dbo.SubDistricts
    (
        Id uniqueidentifier NOT NULL CONSTRAINT PK_SubDistricts PRIMARY KEY,
        DistrictId uniqueidentifier NOT NULL,
        Name nvarchar(100) NOT NULL,
        CONSTRAINT UQ_SubDistricts_District_Name UNIQUE (DistrictId, Name),
        CONSTRAINT FK_SubDistricts_District FOREIGN KEY (DistrictId) REFERENCES dbo.Districts(Id)
    );
END;
GO
