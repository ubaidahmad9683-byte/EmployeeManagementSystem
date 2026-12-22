SET XACT_ABORT ON;

IF OBJECT_ID(N'dbo.PublicEmployeeApplications', N'U') IS NULL
BEGIN
    ;THROW 51000, N'dbo.PublicEmployeeApplications must exist before applying this upgrade.', 1;
END;

IF OBJECT_ID(N'dbo.FileAttachments', N'U') IS NULL
BEGIN
    ;THROW 51000, N'dbo.FileAttachments must exist before applying this upgrade.', 1;
END;

IF OBJECT_ID(N'dbo.PublicEmployeeApplicationAadhaarCards', N'U') IS NULL
BEGIN
    CREATE TABLE dbo.PublicEmployeeApplicationAadhaarCards
    (
        ApplicationId uniqueidentifier NOT NULL,
        AttachmentId uniqueidentifier NOT NULL,
        CONSTRAINT PK_PublicEmployeeApplicationAadhaarCards PRIMARY KEY (ApplicationId),
        CONSTRAINT UQ_PublicEmployeeApplicationAadhaarCards_Attachment UNIQUE (AttachmentId),
        CONSTRAINT FK_PublicEmployeeApplicationAadhaarCards_Applications
            FOREIGN KEY (ApplicationId) REFERENCES dbo.PublicEmployeeApplications(Id) ON DELETE CASCADE,
        CONSTRAINT FK_PublicEmployeeApplicationAadhaarCards_Attachments
            FOREIGN KEY (AttachmentId) REFERENCES dbo.FileAttachments(Id)
    );
END;

IF OBJECT_ID(N'dbo.PublicEmployeeApplicationPanCards', N'U') IS NULL
BEGIN
    CREATE TABLE dbo.PublicEmployeeApplicationPanCards
    (
        ApplicationId uniqueidentifier NOT NULL,
        AttachmentId uniqueidentifier NOT NULL,
        CONSTRAINT PK_PublicEmployeeApplicationPanCards PRIMARY KEY (ApplicationId),
        CONSTRAINT UQ_PublicEmployeeApplicationPanCards_Attachment UNIQUE (AttachmentId),
        CONSTRAINT FK_PublicEmployeeApplicationPanCards_Applications
            FOREIGN KEY (ApplicationId) REFERENCES dbo.PublicEmployeeApplications(Id) ON DELETE CASCADE,
        CONSTRAINT FK_PublicEmployeeApplicationPanCards_Attachments
            FOREIGN KEY (AttachmentId) REFERENCES dbo.FileAttachments(Id)
    );
END;
