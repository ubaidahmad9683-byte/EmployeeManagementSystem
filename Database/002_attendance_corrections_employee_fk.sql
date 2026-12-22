IF COL_LENGTH(N'dbo.AttendanceCorrections', N'EmployeeId') IS NULL
BEGIN
    ALTER TABLE dbo.AttendanceCorrections ADD EmployeeId uniqueidentifier NULL;
END;

EXEC sys.sp_executesql N'
    UPDATE correction
    SET EmployeeId = attendance.EmployeeId
    FROM dbo.AttendanceCorrections AS correction
    INNER JOIN dbo.Attendance AS attendance ON attendance.Id = correction.AttendanceId
    WHERE correction.EmployeeId IS NULL;

    IF EXISTS
    (
        SELECT 1
        FROM sys.columns
        WHERE object_id = OBJECT_ID(N''dbo.AttendanceCorrections'')
          AND name = N''EmployeeId''
          AND is_nullable = 1
    )
    BEGIN
        IF EXISTS (SELECT 1 FROM dbo.AttendanceCorrections WHERE EmployeeId IS NULL)
        BEGIN
            THROW 51000, ''AttendanceCorrections.EmployeeId could not be populated from Attendance.'', 1;
        END;

        ALTER TABLE dbo.AttendanceCorrections ALTER COLUMN EmployeeId uniqueidentifier NOT NULL;
    END;

    IF NOT EXISTS
    (
        SELECT 1 FROM sys.foreign_keys
        WHERE name = N''FK_AttendanceCorrections_Employee''
          AND parent_object_id = OBJECT_ID(N''dbo.AttendanceCorrections'')
    )
    BEGIN
        ALTER TABLE dbo.AttendanceCorrections
            ADD CONSTRAINT FK_AttendanceCorrections_Employee
            FOREIGN KEY (EmployeeId) REFERENCES dbo.Employees(Id);
    END;

    IF NOT EXISTS
    (
        SELECT 1 FROM sys.indexes
        WHERE name = N''IX_AttendanceCorrections_EmployeeId''
          AND object_id = OBJECT_ID(N''dbo.AttendanceCorrections'')
    )
    BEGIN
        CREATE INDEX IX_AttendanceCorrections_EmployeeId
            ON dbo.AttendanceCorrections(EmployeeId);
    END;
';
