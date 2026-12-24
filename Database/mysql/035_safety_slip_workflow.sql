ALTER TABLE `SafetySlips`
    MODIFY COLUMN `ApprovalStatus` varchar(24) NOT NULL,
    ADD COLUMN `SafetyType` varchar(120) NULL AFTER `ApprovalStatus`,
    ADD COLUMN `Priority` varchar(16) NULL AFTER `SafetyType`,
    ADD COLUMN `DepartmentId` char(36) NULL AFTER `Priority`,
    ADD COLUMN `WorkLocation` varchar(300) NULL AFTER `DepartmentId`,
    ADD COLUMN `SupervisorEmployeeId` char(36) NULL AFTER `WorkLocation`,
    ADD COLUMN `WorkerCount` int unsigned NULL AFTER `SupervisorEmployeeId`,
    ADD COLUMN `WorkDescription` varchar(2000) NULL AFTER `WorkerCount`,
    ADD COLUMN `WorkCategory` varchar(80) NULL AFTER `WorkDescription`,
    ADD COLUMN `WorkStartDate` date NULL AFTER `WorkCategory`,
    ADD COLUMN `WorkEndDate` date NULL AFTER `WorkStartDate`,
    ADD COLUMN `WorkStartTime` time NULL AFTER `WorkEndDate`,
    ADD COLUMN `WorkEndTime` time NULL AFTER `WorkStartTime`,
    ADD COLUMN `PotentialHazards` json NULL AFTER `WorkEndTime`,
    ADD COLUMN `RiskLevel` varchar(16) NULL AFTER `PotentialHazards`,
    ADD COLUMN `SafetyPrecautions` varchar(4000) NULL AFTER `RiskLevel`,
    ADD COLUMN `PpeChecklist` json NULL AFTER `SafetyPrecautions`,
    ADD COLUMN `PpeInspectionRemarks` varchar(2000) NULL AFTER `PpeChecklist`,
    ADD COLUMN `SafetyChecklist` json NULL AFTER `PpeInspectionRemarks`,
    ADD COLUMN `SafetyOfficerEmployeeId` char(36) NULL AFTER `SafetyChecklist`,
    ADD COLUMN `ManagerEmployeeId` char(36) NULL AFTER `SafetyOfficerEmployeeId`,
    ADD COLUMN `ApprovalDate` datetime NULL AFTER `ManagerEmployeeId`,
    ADD COLUMN `ApprovedByUserId` char(36) NULL AFTER `ApprovalDate`,
    ADD COLUMN `RejectionReason` varchar(2000) NULL AFTER `ApprovedByUserId`,
    ADD COLUMN `ApprovalRemarks` varchar(2000) NULL AFTER `RejectionReason`,
    ADD COLUMN `ValidUntil` date NULL AFTER `ApprovalRemarks`,
    ADD COLUMN `Remarks` varchar(2000) NULL AFTER `ValidUntil`,
    ADD KEY `IX_SafetySlips_Status_ValidUntil` (`ApprovalStatus`, `ValidUntil`),
    ADD KEY `IX_SafetySlips_EmployeeId` (`EmployeeId`),
    ADD KEY `IX_SafetySlips_DepartmentId` (`DepartmentId`),
    ADD CONSTRAINT `FK_SafetySlips_Department` FOREIGN KEY (`DepartmentId`) REFERENCES `Departments` (`Id`),
    ADD CONSTRAINT `FK_SafetySlips_Supervisor` FOREIGN KEY (`SupervisorEmployeeId`) REFERENCES `Employees` (`Id`),
    ADD CONSTRAINT `FK_SafetySlips_SafetyOfficer` FOREIGN KEY (`SafetyOfficerEmployeeId`) REFERENCES `Employees` (`Id`),
    ADD CONSTRAINT `FK_SafetySlips_Manager` FOREIGN KEY (`ManagerEmployeeId`) REFERENCES `Employees` (`Id`),
    ADD CONSTRAINT `FK_SafetySlips_Approver` FOREIGN KEY (`ApprovedByUserId`) REFERENCES `AspNetUsers` (`Id`);

UPDATE `SafetySlips`
SET `ValidUntil` = `DocumentDate`
WHERE `ValidUntil` IS NULL;

ALTER TABLE `SafetySlips`
    MODIFY COLUMN `ValidUntil` date NOT NULL;

CREATE TABLE `SafetySlipDocuments` (
    `Id` char(36) NOT NULL,
    `SafetySlipId` char(36) NOT NULL,
    `AttachmentId` char(36) NOT NULL,
    `DocumentType` varchar(60) NOT NULL,
    `CreatedAt` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (`Id`),
    UNIQUE KEY `UQ_SafetySlipDocuments_AttachmentId` (`AttachmentId`),
    KEY `IX_SafetySlipDocuments_SafetySlipId` (`SafetySlipId`),
    CONSTRAINT `FK_SafetySlipDocuments_Slip`
        FOREIGN KEY (`SafetySlipId`) REFERENCES `SafetySlips` (`Id`) ON DELETE CASCADE,
    CONSTRAINT `FK_SafetySlipDocuments_Attachment`
        FOREIGN KEY (`AttachmentId`) REFERENCES `FileAttachments` (`Id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE `SafetySlipApprovals` (
    `Id` char(36) NOT NULL,
    `SafetySlipId` char(36) NOT NULL,
    `Status` varchar(24) NOT NULL,
    `Action` varchar(40) NOT NULL,
    `ActorUserId` char(36) NOT NULL,
    `RejectionReason` varchar(2000) NULL,
    `Remarks` varchar(2000) NULL,
    `CreatedAt` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (`Id`),
    KEY `IX_SafetySlipApprovals_Slip_CreatedAt` (`SafetySlipId`, `CreatedAt`),
    CONSTRAINT `FK_SafetySlipApprovals_Slip`
        FOREIGN KEY (`SafetySlipId`) REFERENCES `SafetySlips` (`Id`) ON DELETE CASCADE,
    CONSTRAINT `FK_SafetySlipApprovals_Actor`
        FOREIGN KEY (`ActorUserId`) REFERENCES `AspNetUsers` (`Id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
