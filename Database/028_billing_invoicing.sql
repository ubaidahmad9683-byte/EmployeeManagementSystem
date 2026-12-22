SET ANSI_NULLS ON;
SET ANSI_PADDING ON;
SET ANSI_WARNINGS ON;
SET ARITHABORT ON;
SET CONCAT_NULL_YIELDS_NULL ON;
SET NUMERIC_ROUNDABORT OFF;
SET QUOTED_IDENTIFIER ON;
SET XACT_ABORT ON;

BEGIN TRANSACTION;

IF OBJECT_ID(N'dbo.BillingTaxRules', N'U') IS NULL
BEGIN
    CREATE TABLE dbo.BillingTaxRules
    (
        Id uniqueidentifier NOT NULL CONSTRAINT PK_BillingTaxRules PRIMARY KEY DEFAULT NEWSEQUENTIALID(),
        Code nvarchar(32) NOT NULL,
        Name nvarchar(120) NOT NULL,
        CentralTaxPercentage decimal(7,4) NOT NULL,
        StateTaxPercentage decimal(7,4) NOT NULL,
        IntegratedTaxPercentage decimal(7,4) NOT NULL,
        EffectiveFrom date NOT NULL,
        EffectiveTo date NULL,
        IsActive bit NOT NULL CONSTRAINT DF_BillingTaxRules_IsActive DEFAULT 1,
        CreatedByUserId uniqueidentifier NOT NULL,
        CreatedAt datetimeoffset NOT NULL CONSTRAINT DF_BillingTaxRules_CreatedAt DEFAULT SYSUTCDATETIME(),
        ModifiedByUserId uniqueidentifier NULL,
        ModifiedAt datetimeoffset NULL,
        Version rowversion NOT NULL,
        CONSTRAINT CK_BillingTaxRules_Rates CHECK (
            CentralTaxPercentage BETWEEN 0 AND 100 AND
            StateTaxPercentage BETWEEN 0 AND 100 AND
            IntegratedTaxPercentage BETWEEN 0 AND 100),
        CONSTRAINT CK_BillingTaxRules_Dates CHECK (EffectiveTo IS NULL OR EffectiveTo >= EffectiveFrom),
        CONSTRAINT FK_BillingTaxRules_Creator FOREIGN KEY (CreatedByUserId) REFERENCES dbo.AspNetUsers(Id),
        CONSTRAINT FK_BillingTaxRules_Modifier FOREIGN KEY (ModifiedByUserId) REFERENCES dbo.AspNetUsers(Id)
    );
    CREATE UNIQUE INDEX UX_BillingTaxRules_Code ON dbo.BillingTaxRules(Code);
END;

ALTER TABLE dbo.BillingRecords DROP CONSTRAINT CK_BillingRecords_Status;
ALTER TABLE dbo.BillingRecords ALTER COLUMN Status nvarchar(32) NOT NULL;
ALTER TABLE dbo.BillingRecords ADD
    BillingNumber nvarchar(40) NULL,
    ClientLocation nvarchar(500) NULL,
    PlaceOfSupply nvarchar(100) NULL,
    BillingDate date NULL,
    CurrencyCode char(3) NOT NULL CONSTRAINT DF_BillingRecords_Currency DEFAULT 'INR',
    ServiceDetails nvarchar(2000) NOT NULL CONSTRAINT DF_BillingRecords_ServiceDetails DEFAULT N'',
    ServiceDescription nvarchar(2000) NOT NULL CONSTRAINT DF_BillingRecords_ServiceDescription DEFAULT N'',
    DiscountType nvarchar(16) NOT NULL CONSTRAINT DF_BillingRecords_DiscountType DEFAULT N'Fixed',
    DiscountValue decimal(19,4) NOT NULL CONSTRAINT DF_BillingRecords_DiscountValue DEFAULT 0,
    Subtotal decimal(19,2) NOT NULL CONSTRAINT DF_BillingRecords_Subtotal DEFAULT 0,
    DiscountAmount decimal(19,2) NOT NULL CONSTRAINT DF_BillingRecords_DiscountAmount DEFAULT 0,
    TaxAmount decimal(19,2) NOT NULL CONSTRAINT DF_BillingRecords_TaxAmount DEFAULT 0,
    GrandTotal decimal(19,2) NOT NULL CONSTRAINT DF_BillingRecords_GrandTotal DEFAULT 0,
    TaxRuleId uniqueidentifier NULL,
    TaxRuleNameSnapshot nvarchar(120) NULL,
    TaxRuleCodeSnapshot nvarchar(32) NULL,
    SellerStateCodeSnapshot nvarchar(16) NULL,
    CentralTaxPercentage decimal(7,4) NOT NULL CONSTRAINT DF_BillingRecords_CentralTaxPercentage DEFAULT 0,
    StateTaxPercentage decimal(7,4) NOT NULL CONSTRAINT DF_BillingRecords_StateTaxPercentage DEFAULT 0,
    IntegratedTaxPercentage decimal(7,4) NOT NULL CONSTRAINT DF_BillingRecords_IntegratedTaxPercentage DEFAULT 0,
    ModifiedByUserId uniqueidentifier NULL,
    ModifiedAt datetimeoffset NULL,
    IsActive bit NOT NULL CONSTRAINT DF_BillingRecords_IsActive DEFAULT 1;
GO

UPDATE billing
SET BillingNumber = CONCAT(
        N'BILL-', CONVERT(char(8), CONVERT(date, billing.CreatedAt), 112), N'-',
        LEFT(REPLACE(CONVERT(nvarchar(36), billing.Id), N'-', N''), 12)),
    ClientLocation = COALESCE(client.CompanyAddress, N''),
    PlaceOfSupply = N'',
    BillingDate = CONVERT(date, billing.CreatedAt)
FROM dbo.BillingRecords AS billing
JOIN dbo.Clients AS client ON client.Id = billing.ClientId;

ALTER TABLE dbo.BillingRecords ALTER COLUMN BillingNumber nvarchar(40) NOT NULL;
ALTER TABLE dbo.BillingRecords ALTER COLUMN ClientLocation nvarchar(500) NOT NULL;
ALTER TABLE dbo.BillingRecords ALTER COLUMN PlaceOfSupply nvarchar(100) NOT NULL;
ALTER TABLE dbo.BillingRecords ALTER COLUMN BillingDate date NOT NULL;

ALTER TABLE dbo.BillingRecords ADD
    CONSTRAINT CK_BillingRecords_Status CHECK (
        Status IN (N'Draft',N'Submitted for Approval',N'Approved',N'Invoiced',N'Cancelled')),
    CONSTRAINT CK_BillingRecords_Discount CHECK (
        DiscountType IN (N'Percentage',N'Fixed') AND DiscountValue >= 0 AND
        (DiscountType <> N'Percentage' OR DiscountValue <= 100)),
    CONSTRAINT CK_BillingRecords_Amounts CHECK (
        Subtotal >= 0 AND DiscountAmount >= 0 AND DiscountAmount <= Subtotal AND
        TaxAmount >= 0 AND GrandTotal = Subtotal - DiscountAmount + TaxAmount),
    CONSTRAINT FK_BillingRecords_TaxRules FOREIGN KEY (TaxRuleId) REFERENCES dbo.BillingTaxRules(Id),
    CONSTRAINT FK_BillingRecords_Modifier FOREIGN KEY (ModifiedByUserId) REFERENCES dbo.AspNetUsers(Id);

CREATE UNIQUE INDEX UX_BillingRecords_BillingNumber ON dbo.BillingRecords(BillingNumber);

ALTER TABLE dbo.BillingDetails ADD
    LineType nvarchar(16) NOT NULL CONSTRAINT DF_BillingDetails_LineType DEFAULT N'Additional',
    JobRole nvarchar(160) NULL,
    EmployeeCount int NULL,
    WorkingDays decimal(12,3) NULL,
    SortOrder int NOT NULL CONSTRAINT DF_BillingDetails_SortOrder DEFAULT 0,
    Unit nvarchar(32) NOT NULL CONSTRAINT DF_BillingDetails_Unit DEFAULT N'unit',
    LineAmount decimal(19,2) NOT NULL CONSTRAINT DF_BillingDetails_LineAmount DEFAULT 0,
    IsActive bit NOT NULL CONSTRAINT DF_BillingDetails_IsActive DEFAULT 1,
    IsDeleted bit NOT NULL CONSTRAINT DF_BillingDetails_IsDeleted DEFAULT 0;
GO
ALTER TABLE dbo.BillingDetails ADD
    CONSTRAINT CK_BillingDetails_LineType CHECK (LineType IN (N'Manpower',N'Additional')),
    CONSTRAINT CK_BillingDetails_WorkingDays CHECK (WorkingDays IS NULL OR WorkingDays > 0),
    CONSTRAINT CK_BillingDetails_LineAmount CHECK (LineAmount >= 0);

IF EXISTS
(
    SELECT 1
    FROM dbo.Invoices
    GROUP BY InvoiceNumber
    HAVING COUNT(*) > 1
)
BEGIN
    THROW 51002, 'Resolve duplicate invoice numbers before applying billing migration 028.', 1;
END;

IF EXISTS
(
    SELECT 1
    FROM dbo.Invoices
    WHERE BillingRecordId IS NOT NULL AND Status <> N'Cancelled'
    GROUP BY BillingRecordId
    HAVING COUNT(*) > 1
)
BEGIN
    THROW 51000, 'Resolve duplicate active invoice references before applying billing migration 028.', 1;
END;

IF EXISTS (SELECT 1 FROM dbo.Invoices WHERE DiscountTotal > Subtotal)
BEGIN
    THROW 51001, 'Reconcile invoices whose discount exceeds subtotal before applying billing migration 028.', 1;
END;

ALTER TABLE dbo.Invoices DROP CONSTRAINT CK_Invoices_Dates;
ALTER TABLE dbo.Invoices DROP CONSTRAINT CK_Invoices_Total;
ALTER TABLE dbo.Invoices DROP CONSTRAINT CK_Invoices_Status;
ALTER TABLE dbo.Invoices ADD
    PeriodStart date NULL,
    PeriodEnd date NULL,
    ClientAddressSnapshot nvarchar(1000) NULL,
    ClientGstNumberSnapshot nvarchar(64) NULL,
    PlaceOfSupply nvarchar(100) NULL,
    InvoiceType nvarchar(100) NOT NULL CONSTRAINT DF_Invoices_InvoiceType DEFAULT N'Service',
    TaxRuleId uniqueidentifier NULL,
    TaxRuleNameSnapshot nvarchar(120) NULL,
    TaxRuleCodeSnapshot nvarchar(32) NULL,
    SellerStateCodeSnapshot nvarchar(16) NULL,
    CentralTaxPercentage decimal(7,4) NOT NULL CONSTRAINT DF_Invoices_CentralTaxPercentage DEFAULT 0,
    StateTaxPercentage decimal(7,4) NOT NULL CONSTRAINT DF_Invoices_StateTaxPercentage DEFAULT 0,
    IntegratedTaxPercentage decimal(7,4) NOT NULL CONSTRAINT DF_Invoices_IntegratedTaxPercentage DEFAULT 0,
    TaxableAmount decimal(19,2) NULL,
    CgstAmount decimal(19,2) NOT NULL CONSTRAINT DF_Invoices_CgstAmount DEFAULT 0,
    SgstAmount decimal(19,2) NOT NULL CONSTRAINT DF_Invoices_SgstAmount DEFAULT 0,
    IgstAmount decimal(19,2) NOT NULL CONSTRAINT DF_Invoices_IgstAmount DEFAULT 0,
    ModifiedByUserId uniqueidentifier NULL,
    ModifiedAt datetimeoffset NULL;
GO

UPDATE invoice
SET PeriodStart = COALESCE(billing.PeriodStart, invoice.InvoiceDate),
    PeriodEnd = COALESCE(billing.PeriodEnd, invoice.DueDate),
    ClientAddressSnapshot = COALESCE(client.CompanyAddress, N''),
    ClientGstNumberSnapshot = client.GstNumber,
    PlaceOfSupply = COALESCE(billing.ClientLocation, N''),
    TaxableAmount = invoice.Subtotal - invoice.DiscountTotal
FROM dbo.Invoices AS invoice
JOIN dbo.Clients AS client ON client.Id = invoice.ClientId
LEFT JOIN dbo.BillingRecords AS billing ON billing.Id = invoice.BillingRecordId;

ALTER TABLE dbo.Invoices ALTER COLUMN PeriodStart date NOT NULL;
ALTER TABLE dbo.Invoices ALTER COLUMN PeriodEnd date NOT NULL;
ALTER TABLE dbo.Invoices ALTER COLUMN ClientAddressSnapshot nvarchar(1000) NOT NULL;
ALTER TABLE dbo.Invoices ALTER COLUMN PlaceOfSupply nvarchar(100) NOT NULL;
ALTER TABLE dbo.Invoices ALTER COLUMN TaxableAmount decimal(19,2) NOT NULL;
ALTER TABLE dbo.Invoices ADD
    CONSTRAINT CK_Invoices_Dates CHECK (DueDate >= InvoiceDate AND PeriodEnd >= PeriodStart),
    CONSTRAINT CK_Invoices_Status CHECK (
        Status IN (N'Draft',N'Generated',N'Sent',N'Partially Paid',N'Paid',N'Overdue',N'Cancelled')),
    CONSTRAINT CK_Invoices_Total CHECK (
        DiscountTotal <= Subtotal AND TaxableAmount = Subtotal - DiscountTotal AND
        TotalAmount = TaxableAmount + TaxTotal),
    CONSTRAINT FK_Invoices_TaxRules FOREIGN KEY (TaxRuleId) REFERENCES dbo.BillingTaxRules(Id),
    CONSTRAINT FK_Invoices_Modifier FOREIGN KEY (ModifiedByUserId) REFERENCES dbo.AspNetUsers(Id);

CREATE UNIQUE INDEX UX_Invoices_ActiveBillingRecord
    ON dbo.Invoices(BillingRecordId)
    WHERE BillingRecordId IS NOT NULL AND Status <> N'Cancelled';
CREATE UNIQUE INDEX UX_Invoices_InvoiceNumber ON dbo.Invoices(InvoiceNumber);

ALTER TABLE dbo.InvoiceDetails ADD
    ServiceName nvarchar(160) NULL,
    Unit nvarchar(32) NOT NULL CONSTRAINT DF_InvoiceDetails_Unit DEFAULT N'unit',
    SortOrder int NOT NULL CONSTRAINT DF_InvoiceDetails_SortOrder DEFAULT 0,
    TaxRuleId uniqueidentifier NULL,
    TaxRuleNameSnapshot nvarchar(120) NULL,
    TaxRuleCodeSnapshot nvarchar(32) NULL,
    CentralTaxPercentage decimal(7,4) NOT NULL CONSTRAINT DF_InvoiceDetails_CentralTaxPercentage DEFAULT 0,
    StateTaxPercentage decimal(7,4) NOT NULL CONSTRAINT DF_InvoiceDetails_StateTaxPercentage DEFAULT 0,
    IntegratedTaxPercentage decimal(7,4) NOT NULL CONSTRAINT DF_InvoiceDetails_IntegratedTaxPercentage DEFAULT 0,
    CgstAmount decimal(19,2) NOT NULL CONSTRAINT DF_InvoiceDetails_CgstAmount DEFAULT 0,
    SgstAmount decimal(19,2) NOT NULL CONSTRAINT DF_InvoiceDetails_SgstAmount DEFAULT 0,
    IgstAmount decimal(19,2) NOT NULL CONSTRAINT DF_InvoiceDetails_IgstAmount DEFAULT 0;
GO

UPDATE dbo.InvoiceDetails SET ServiceName = Description;
ALTER TABLE dbo.InvoiceDetails ALTER COLUMN ServiceName nvarchar(160) NOT NULL;
ALTER TABLE dbo.InvoiceDetails ADD
    CONSTRAINT FK_InvoiceDetails_TaxRules FOREIGN KEY (TaxRuleId) REFERENCES dbo.BillingTaxRules(Id);

COMMIT TRANSACTION;
