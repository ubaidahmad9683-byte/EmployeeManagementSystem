SET @employee_is_deleted_exists = (
  SELECT COUNT(*)
  FROM information_schema.COLUMNS
  WHERE TABLE_SCHEMA = DATABASE()
    AND TABLE_NAME = 'Employees'
    AND COLUMN_NAME = 'IsDeleted'
);
SET @employee_is_deleted_sql = IF(
  @employee_is_deleted_exists = 0,
  'ALTER TABLE `Employees` ADD COLUMN `IsDeleted` tinyint(1) NOT NULL DEFAULT 0 AFTER `Version`',
  'SELECT 1'
);
PREPARE employee_is_deleted_stmt FROM @employee_is_deleted_sql;
EXECUTE employee_is_deleted_stmt;
DEALLOCATE PREPARE employee_is_deleted_stmt;

SET @employee_deleted_at_exists = (
  SELECT COUNT(*)
  FROM information_schema.COLUMNS
  WHERE TABLE_SCHEMA = DATABASE()
    AND TABLE_NAME = 'Employees'
    AND COLUMN_NAME = 'DeletedAt'
);
SET @employee_deleted_at_sql = IF(
  @employee_deleted_at_exists = 0,
  'ALTER TABLE `Employees` ADD COLUMN `DeletedAt` datetime(6) NULL AFTER `IsDeleted`',
  'SELECT 1'
);
PREPARE employee_deleted_at_stmt FROM @employee_deleted_at_sql;
EXECUTE employee_deleted_at_stmt;
DEALLOCATE PREPARE employee_deleted_at_stmt;
