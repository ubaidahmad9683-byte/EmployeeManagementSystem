SET @job_department_column_exists = (
  SELECT COUNT(*)
  FROM information_schema.COLUMNS
  WHERE TABLE_SCHEMA = DATABASE()
    AND TABLE_NAME = 'JobPosts'
    AND COLUMN_NAME = 'DepartmentId'
);
SET @job_department_column_sql = IF(
  @job_department_column_exists = 0,
  'ALTER TABLE `JobPosts` ADD COLUMN `DepartmentId` char(36) NULL AFTER `Location`',
  'SELECT 1'
);
PREPARE job_department_column_stmt FROM @job_department_column_sql;
EXECUTE job_department_column_stmt;
DEALLOCATE PREPARE job_department_column_stmt;

SET @job_designation_column_exists = (
  SELECT COUNT(*)
  FROM information_schema.COLUMNS
  WHERE TABLE_SCHEMA = DATABASE()
    AND TABLE_NAME = 'JobPosts'
    AND COLUMN_NAME = 'DesignationId'
);
SET @job_designation_column_sql = IF(
  @job_designation_column_exists = 0,
  'ALTER TABLE `JobPosts` ADD COLUMN `DesignationId` char(36) NULL AFTER `DepartmentId`',
  'SELECT 1'
);
PREPARE job_designation_column_stmt FROM @job_designation_column_sql;
EXECUTE job_designation_column_stmt;
DEALLOCATE PREPARE job_designation_column_stmt;

SET @job_department_index_exists = (
  SELECT COUNT(*)
  FROM information_schema.STATISTICS
  WHERE TABLE_SCHEMA = DATABASE()
    AND TABLE_NAME = 'JobPosts'
    AND INDEX_NAME = 'IX_JobPosts_DepartmentId'
);
SET @job_department_index_sql = IF(
  @job_department_index_exists = 0,
  'CREATE INDEX `IX_JobPosts_DepartmentId` ON `JobPosts` (`DepartmentId`)',
  'SELECT 1'
);
PREPARE job_department_index_stmt FROM @job_department_index_sql;
EXECUTE job_department_index_stmt;
DEALLOCATE PREPARE job_department_index_stmt;

SET @job_designation_index_exists = (
  SELECT COUNT(*)
  FROM information_schema.STATISTICS
  WHERE TABLE_SCHEMA = DATABASE()
    AND TABLE_NAME = 'JobPosts'
    AND INDEX_NAME = 'IX_JobPosts_DesignationId'
);
SET @job_designation_index_sql = IF(
  @job_designation_index_exists = 0,
  'CREATE INDEX `IX_JobPosts_DesignationId` ON `JobPosts` (`DesignationId`)',
  'SELECT 1'
);
PREPARE job_designation_index_stmt FROM @job_designation_index_sql;
EXECUTE job_designation_index_stmt;
DEALLOCATE PREPARE job_designation_index_stmt;

SET @job_department_fk_exists = (
  SELECT COUNT(*)
  FROM information_schema.KEY_COLUMN_USAGE
  WHERE TABLE_SCHEMA = DATABASE()
    AND TABLE_NAME = 'JobPosts'
    AND COLUMN_NAME = 'DepartmentId'
    AND REFERENCED_TABLE_NAME = 'Departments'
    AND REFERENCED_COLUMN_NAME = 'Id'
);
SET @job_department_fk_sql = IF(
  @job_department_fk_exists = 0,
  'ALTER TABLE `JobPosts` ADD CONSTRAINT `FK_JobPosts_Department` FOREIGN KEY (`DepartmentId`) REFERENCES `Departments` (`Id`)',
  'SELECT 1'
);
PREPARE job_department_fk_stmt FROM @job_department_fk_sql;
EXECUTE job_department_fk_stmt;
DEALLOCATE PREPARE job_department_fk_stmt;

SET @job_designation_fk_exists = (
  SELECT COUNT(*)
  FROM information_schema.KEY_COLUMN_USAGE
  WHERE TABLE_SCHEMA = DATABASE()
    AND TABLE_NAME = 'JobPosts'
    AND COLUMN_NAME = 'DesignationId'
    AND REFERENCED_TABLE_NAME = 'Designations'
    AND REFERENCED_COLUMN_NAME = 'Id'
);
SET @job_designation_fk_sql = IF(
  @job_designation_fk_exists = 0,
  'ALTER TABLE `JobPosts` ADD CONSTRAINT `FK_JobPosts_Designation` FOREIGN KEY (`DesignationId`) REFERENCES `Designations` (`Id`)',
  'SELECT 1'
);
PREPARE job_designation_fk_stmt FROM @job_designation_fk_sql;
EXECUTE job_designation_fk_stmt;
DEALLOCATE PREPARE job_designation_fk_stmt;
