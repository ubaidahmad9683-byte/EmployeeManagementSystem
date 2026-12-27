-- Add the missing project-task assignee relationship only after validating the
-- deployed schema and data. Apply once to a non-production copy first.
DROP PROCEDURE IF EXISTS `ApplyProjectTaskAssigneeForeignKey`;
DELIMITER //
CREATE PROCEDURE `ApplyProjectTaskAssigneeForeignKey`()
BEGIN
  DECLARE task_engine varchar(64);
  DECLARE employee_engine varchar(64);
  DECLARE task_column_type varchar(255);
  DECLARE employee_column_type varchar(255);
  DECLARE employee_key_type varchar(3);
  DECLARE task_collation varchar(64);
  DECLARE employee_collation varchar(64);
  DECLARE existing_reference varchar(64);
  DECLARE existing_constraint varchar(64);
  DECLARE orphan_count bigint;

  SELECT ENGINE INTO task_engine
  FROM information_schema.TABLES
  WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'ProjectTasks';

  SELECT ENGINE INTO employee_engine
  FROM information_schema.TABLES
  WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'Employees';

  IF task_engine IS NULL OR employee_engine IS NULL
     OR task_engine <> 'InnoDB' OR employee_engine <> 'InnoDB' THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'ProjectTasks and Employees must both use InnoDB.';
  END IF;

  SELECT COLUMN_TYPE, COLLATION_NAME INTO task_column_type, task_collation
  FROM information_schema.COLUMNS
  WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'ProjectTasks'
    AND COLUMN_NAME = 'AssignedToEmployeeId';

  SELECT COLUMN_TYPE, COLLATION_NAME, COLUMN_KEY
  INTO employee_column_type, employee_collation, employee_key_type
  FROM information_schema.COLUMNS
  WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'Employees'
    AND COLUMN_NAME = 'Id';

  IF task_column_type IS NULL OR employee_column_type IS NULL
     OR task_column_type <> employee_column_type
     OR NOT (task_collation <=> employee_collation) THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Assignee and employee key definitions are missing or incompatible.';
  END IF;

  IF employee_key_type IS NULL OR employee_key_type NOT IN ('PRI', 'UNI') THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Employees.Id must be a primary or unique key.';
  END IF;

  SELECT REFERENCED_TABLE_NAME, CONSTRAINT_NAME
  INTO existing_reference, existing_constraint
  FROM information_schema.KEY_COLUMN_USAGE
  WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'ProjectTasks'
    AND COLUMN_NAME = 'AssignedToEmployeeId'
    AND REFERENCED_TABLE_NAME IS NOT NULL
  LIMIT 1;

  IF existing_reference IS NOT NULL AND existing_reference <> 'Employees' THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'ProjectTasks assignee column already references a different table.';
  END IF;

  IF existing_reference = 'Employees'
     AND existing_constraint <> 'FK_ProjectTasks_AssignedEmployee' THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'An assignee foreign key already exists under a different name.';
  END IF;

  IF existing_reference IS NULL THEN
    IF EXISTS (
      SELECT 1 FROM information_schema.COLUMNS
      WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'ProjectTasks'
        AND COLUMN_NAME = 'AssignedToEmployeeId' AND IS_NULLABLE <> 'YES'
    ) THEN
      SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'AssignedToEmployeeId must be nullable for ON DELETE SET NULL.';
    END IF;

    SELECT COUNT(*) INTO orphan_count
    FROM ProjectTasks task
    LEFT JOIN Employees employee ON employee.Id = task.AssignedToEmployeeId
    WHERE task.AssignedToEmployeeId IS NOT NULL AND employee.Id IS NULL;

    IF orphan_count > 0 THEN
      SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Orphaned project-task assignees exist; migration stopped without changing data.';
    END IF;

    ALTER TABLE ProjectTasks
      ADD CONSTRAINT FK_ProjectTasks_AssignedEmployee
      FOREIGN KEY (AssignedToEmployeeId) REFERENCES Employees (Id)
      ON DELETE SET NULL;
  END IF;
END//
DELIMITER ;

CALL `ApplyProjectTaskAssigneeForeignKey`();
DROP PROCEDURE `ApplyProjectTaskAssigneeForeignKey`;
