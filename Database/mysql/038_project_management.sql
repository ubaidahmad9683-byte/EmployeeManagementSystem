CREATE TABLE IF NOT EXISTS `Projects` (
  `Id` char(36) NOT NULL,
  `ProjectCode` varchar(40) NOT NULL,
  `ProjectName` varchar(180) NOT NULL,
  `ClientId` char(36) NOT NULL,
  `ProjectManagerId` char(36) NULL,
  `ProjectType` varchar(80) NULL,
  `Status` varchar(24) NOT NULL DEFAULT 'Draft',
  `StartDate` date NULL,
  `EndDate` date NULL,
  `Budget` decimal(19,2) NULL,
  `BillingType` varchar(40) NULL,
  `Description` varchar(4000) NULL,
  `CreatedByUserId` char(36) NOT NULL,
  `CreatedAt` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  `UpdatedAt` datetime(6) NULL,
  `Version` varbinary(8) NOT NULL,
  PRIMARY KEY (`Id`),
  UNIQUE KEY `UQ_Projects_ProjectCode` (`ProjectCode`),
  KEY `IX_Projects_Client_Status` (`ClientId`, `Status`),
  KEY `IX_Projects_Manager_Status` (`ProjectManagerId`, `Status`),
  CONSTRAINT `FK_Projects_Client` FOREIGN KEY (`ClientId`) REFERENCES `Clients` (`Id`),
  CONSTRAINT `FK_Projects_Manager` FOREIGN KEY (`ProjectManagerId`) REFERENCES `Employees` (`Id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE IF NOT EXISTS `ProjectTeams` (
  `Id` char(36) NOT NULL,
  `ProjectId` char(36) NOT NULL,
  `EmployeeId` char(36) NOT NULL,
  `ProjectRole` varchar(120) NULL,
  `AllocationPercentage` decimal(5,2) NOT NULL DEFAULT 100,
  `StartDate` date NULL,
  `EndDate` date NULL,
  `ReportingManagerId` char(36) NULL,
  `Status` varchar(24) NOT NULL DEFAULT 'Active',
  `CreatedAt` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  `UpdatedAt` datetime(6) NULL,
  `Version` varbinary(8) NOT NULL,
  PRIMARY KEY (`Id`),
  KEY `IX_ProjectTeams_Project_Status` (`ProjectId`, `Status`),
  KEY `IX_ProjectTeams_Employee_Status` (`EmployeeId`, `Status`),
  CONSTRAINT `FK_ProjectTeams_Project` FOREIGN KEY (`ProjectId`) REFERENCES `Projects` (`Id`) ON DELETE CASCADE,
  CONSTRAINT `FK_ProjectTeams_Employee` FOREIGN KEY (`EmployeeId`) REFERENCES `Employees` (`Id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE IF NOT EXISTS `ProjectTasks` (
  `Id` char(36) NOT NULL,
  `ProjectId` char(36) NOT NULL,
  `Title` varchar(180) NOT NULL,
  `Description` varchar(4000) NULL,
  `AssignedToEmployeeId` char(36) NULL,
  `Status` varchar(24) NOT NULL DEFAULT 'Not Started',
  `Priority` varchar(24) NULL,
  `DueDate` date NULL,
  `CreatedAt` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  `UpdatedAt` datetime(6) NULL,
  PRIMARY KEY (`Id`),
  KEY `IX_ProjectTasks_Project_Status` (`ProjectId`, `Status`),
  CONSTRAINT `FK_ProjectTasks_Project` FOREIGN KEY (`ProjectId`) REFERENCES `Projects` (`Id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE IF NOT EXISTS `ProjectDocuments` (
  `Id` char(36) NOT NULL,
  `ProjectId` char(36) NOT NULL,
  `FileName` varchar(255) NOT NULL,
  `StorageKey` varchar(500) NULL,
  `MediaType` varchar(120) NULL,
  `ByteLength` bigint NULL,
  `UploadedByUserId` char(36) NULL,
  `UploadedAt` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  PRIMARY KEY (`Id`),
  KEY `IX_ProjectDocuments_Project` (`ProjectId`),
  CONSTRAINT `FK_ProjectDocuments_Project` FOREIGN KEY (`ProjectId`) REFERENCES `Projects` (`Id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE IF NOT EXISTS `ProjectMilestones` (
  `Id` char(36) NOT NULL,
  `ProjectId` char(36) NOT NULL,
  `Title` varchar(180) NOT NULL,
  `DueDate` date NULL,
  `Status` varchar(24) NOT NULL DEFAULT 'Pending',
  `CreatedAt` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  PRIMARY KEY (`Id`),
  KEY `IX_ProjectMilestones_Project` (`ProjectId`),
  CONSTRAINT `FK_ProjectMilestones_Project` FOREIGN KEY (`ProjectId`) REFERENCES `Projects` (`Id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE IF NOT EXISTS `ProjectActivities` (
  `Id` char(36) NOT NULL,
  `ProjectId` char(36) NOT NULL,
  `Action` varchar(80) NOT NULL,
  `Description` varchar(2000) NULL,
  `ActorUserId` char(36) NULL,
  `CreatedAt` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  PRIMARY KEY (`Id`),
  KEY `IX_ProjectActivities_Project_CreatedAt` (`ProjectId`, `CreatedAt`),
  CONSTRAINT `FK_ProjectActivities_Project` FOREIGN KEY (`ProjectId`) REFERENCES `Projects` (`Id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
