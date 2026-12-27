CREATE TABLE IF NOT EXISTS `PassportDetails` (
  `EmployeeId` char(36) NOT NULL,
  `PassportNumber` varchar(50) NOT NULL,
  `PassportType` varchar(30) NOT NULL,
  `IssueDate` date NOT NULL,
  `ExpiryDate` date NOT NULL,
  `PlaceOfIssue` varchar(160) NOT NULL,
  `IssuingCountry` varchar(160) NOT NULL,
  `Nationality` varchar(160) NOT NULL,
  `DocumentFileName` varchar(260) NULL,
  `DocumentStorageKey` varchar(500) NULL,
  `DocumentMediaType` varchar(100) NULL,
  `DocumentSize` bigint NULL,
  `CreatedAt` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  `UpdatedAt` datetime(6) NULL,
  PRIMARY KEY (`EmployeeId`),
  UNIQUE KEY `UQ_PassportDetails_PassportNumber` (`PassportNumber`),
  CONSTRAINT `FK_PassportDetails_Employees`
    FOREIGN KEY (`EmployeeId`) REFERENCES `employees` (`Id`) ON DELETE CASCADE,
  CONSTRAINT `CK_PassportDetails_Dates` CHECK (`ExpiryDate` > `IssueDate`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
