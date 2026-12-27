CREATE TABLE IF NOT EXISTS `Positions` (
  `PositionId` char(36) NOT NULL,
  `PositionName` varchar(100) NOT NULL,
  `PositionCode` varchar(40) NOT NULL,
  `Description` varchar(500) NULL,
  `IsActive` tinyint(1) NOT NULL DEFAULT 1,
  `CreatedDate` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  `ModifiedDate` datetime(6) NULL DEFAULT NULL ON UPDATE CURRENT_TIMESTAMP(6),
  PRIMARY KEY (`PositionId`),
  UNIQUE KEY `UQ_Positions_PositionName` (`PositionName`),
  UNIQUE KEY `UQ_Positions_PositionCode` (`PositionCode`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

SET @position_column_exists = (
  SELECT COUNT(*)
  FROM information_schema.COLUMNS
  WHERE TABLE_SCHEMA = DATABASE()
    AND TABLE_NAME = 'Employees'
    AND COLUMN_NAME = 'PositionId'
);
SET @position_column_sql = IF(
  @position_column_exists = 0,
  'ALTER TABLE `Employees` ADD COLUMN `PositionId` char(36) NULL AFTER `DesignationId`',
  'SELECT 1'
);
PREPARE position_column_stmt FROM @position_column_sql;
EXECUTE position_column_stmt;
DEALLOCATE PREPARE position_column_stmt;

INSERT IGNORE INTO `Positions` (`PositionId`, `PositionName`, `PositionCode`, `Description`, `IsActive`)
VALUES
  (UUID(), 'Manager', 'MANAGER', 'Manages teams and business operations.', 1),
  (UUID(), 'Team Leader', 'TEAM_LEADER', 'Leads a team and coordinates delivery.', 1),
  (UUID(), 'HR', 'HR', 'Manages human resources activities.', 1),
  (UUID(), 'Admin', 'ADMIN', 'Manages administrative activities.', 1),
  (UUID(), 'Employee', 'EMPLOYEE', 'General employee position.', 1);

UPDATE `Employees` e
LEFT JOIN `Designations` d ON d.`Id` = e.`DesignationId`
JOIN `Positions` p ON p.`PositionCode` = CASE
  WHEN LOWER(TRIM(COALESCE(d.`Name`, ''))) LIKE '%manager%' THEN 'MANAGER'
  WHEN LOWER(TRIM(COALESCE(d.`Name`, ''))) LIKE '%team leader%' THEN 'TEAM_LEADER'
  WHEN LOWER(TRIM(COALESCE(d.`Name`, ''))) IN ('hr', 'human resources') THEN 'HR'
  WHEN LOWER(TRIM(COALESCE(d.`Name`, ''))) = 'admin' THEN 'ADMIN'
  ELSE 'EMPLOYEE'
END
SET e.`PositionId` = p.`PositionId`
WHERE e.`PositionId` IS NULL;

ALTER TABLE `Employees` MODIFY COLUMN `PositionId` char(36) NOT NULL;

SET @position_index_exists = (
  SELECT COUNT(*)
  FROM information_schema.STATISTICS
  WHERE TABLE_SCHEMA = DATABASE()
    AND TABLE_NAME = 'Employees'
    AND INDEX_NAME = 'IX_Employees_PositionId'
);
SET @position_index_sql = IF(
  @position_index_exists = 0,
  'CREATE INDEX `IX_Employees_PositionId` ON `Employees` (`PositionId`)',
  'SELECT 1'
);
PREPARE position_index_stmt FROM @position_index_sql;
EXECUTE position_index_stmt;
DEALLOCATE PREPARE position_index_stmt;

SET @position_fk_exists = (
  SELECT COUNT(*)
  FROM information_schema.KEY_COLUMN_USAGE
  WHERE TABLE_SCHEMA = DATABASE()
    AND TABLE_NAME = 'Employees'
    AND COLUMN_NAME = 'PositionId'
    AND REFERENCED_TABLE_NAME = 'Positions'
    AND REFERENCED_COLUMN_NAME = 'PositionId'
);
SET @position_fk_sql = IF(
  @position_fk_exists = 0,
  'ALTER TABLE `Employees` ADD CONSTRAINT `FK_Employees_Position` FOREIGN KEY (`PositionId`) REFERENCES `Positions` (`PositionId`)',
  'SELECT 1'
);
PREPARE position_fk_stmt FROM @position_fk_sql;
EXECUTE position_fk_stmt;
DEALLOCATE PREPARE position_fk_stmt;
