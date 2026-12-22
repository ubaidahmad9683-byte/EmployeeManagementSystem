IF COL_LENGTH('dbo.ClientEnquiries', 'AadhaarCardAttachmentId') IS NULL
BEGIN
    ALTER TABLE dbo.ClientEnquiries
        ADD AadhaarCardAttachmentId uniqueidentifier NULL;
END;
GO

IF COL_LENGTH('dbo.ClientEnquiries', 'PanCardAttachmentId') IS NULL
BEGIN
    ALTER TABLE dbo.ClientEnquiries
        ADD PanCardAttachmentId uniqueidentifier NULL;
END;
GO
