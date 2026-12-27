SET @employee_first_name_exists = (
  SELECT COUNT(*)
  FROM information_schema.COLUMNS
  WHERE TABLE_SCHEMA = DATABASE()
    AND TABLE_NAME = 'Employees'
    AND COLUMN_NAME = 'FirstName'
);
SET @employee_first_name_sql = IF(
  @employee_first_name_exists = 0,
  'ALTER TABLE `Employees` ADD COLUMN `FirstName` varchar(160) NULL AFTER `FullName`',
  'SELECT 1'
);
PREPARE employee_first_name_stmt FROM @employee_first_name_sql;
EXECUTE employee_first_name_stmt;
DEALLOCATE PREPARE employee_first_name_stmt;

SET @employee_last_name_exists = (
  SELECT COUNT(*)
  FROM information_schema.COLUMNS
  WHERE TABLE_SCHEMA = DATABASE()
    AND TABLE_NAME = 'Employees'
    AND COLUMN_NAME = 'LastName'
);
SET @employee_last_name_sql = IF(
  @employee_last_name_exists = 0,
  'ALTER TABLE `Employees` ADD COLUMN `LastName` varchar(160) NULL AFTER `FirstName`',
  'SELECT 1'
);
PREPARE employee_last_name_stmt FROM @employee_last_name_sql;
EXECUTE employee_last_name_stmt;
DEALLOCATE PREPARE employee_last_name_stmt;

UPDATE `Employees`
SET
  `FirstName` = CASE
    WHEN TRIM(COALESCE(`FullName`, '')) = '' THEN ''
    ELSE SUBSTRING_INDEX(TRIM(`FullName`), ' ', 1)
  END,
  `LastName` = CASE
    WHEN LOCATE(' ', TRIM(COALESCE(`FullName`, ''))) > 0
      THEN TRIM(SUBSTRING(TRIM(`FullName`), LOCATE(' ', TRIM(`FullName`)) + 1))
    ELSE ''
  END
WHERE (`FirstName` IS NULL OR `FirstName` = '')
  AND (`LastName` IS NULL OR `LastName` = '');

ALTER TABLE `Employees`
  MODIFY COLUMN `FirstName` varchar(160) NOT NULL DEFAULT '',
  MODIFY COLUMN `LastName` varchar(160) NOT NULL DEFAULT '';
