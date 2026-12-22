IF OBJECT_ID(N'[dbo].[PassportDetails]', N'U') IS NULL
BEGIN
    CREATE TABLE [dbo].[PassportDetails]
    (
        [EmployeeId] UNIQUEIDENTIFIER NOT NULL,
        [PassportNumber] NVARCHAR(50) NOT NULL,
        [PassportType] NVARCHAR(30) NOT NULL,
        [IssueDate] DATE NOT NULL,
        [ExpiryDate] DATE NOT NULL,
        [PlaceOfIssue] NVARCHAR(160) NOT NULL,
        [IssuingCountry] NVARCHAR(160) NOT NULL,
        [Nationality] NVARCHAR(160) NOT NULL,
        [DocumentFileName] NVARCHAR(260) NULL,
        [DocumentStorageKey] NVARCHAR(500) NULL,
        [DocumentMediaType] NVARCHAR(100) NULL,
        [DocumentSize] BIGINT NULL,
        [CreatedAt] DATETIMEOFFSET NOT NULL CONSTRAINT [DF_PassportDetails_CreatedAt] DEFAULT SYSUTCDATETIME(),
        [UpdatedAt] DATETIMEOFFSET NULL,
        CONSTRAINT [PK_PassportDetails] PRIMARY KEY ([EmployeeId]),
        CONSTRAINT [FK_PassportDetails_Employees] FOREIGN KEY ([EmployeeId])
            REFERENCES [dbo].[Employees] ([Id]) ON DELETE CASCADE,
        CONSTRAINT [UQ_PassportDetails_PassportNumber] UNIQUE ([PassportNumber]),
        CONSTRAINT [CK_PassportDetails_Dates] CHECK ([ExpiryDate] > [IssueDate])
    );
END;
