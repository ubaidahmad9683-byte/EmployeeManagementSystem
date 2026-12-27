-- Reverses 044_job_posting_classification.sql only when no job has either
-- classification value. This prevents rollback from discarding assigned data.
DROP PROCEDURE IF EXISTS `RollbackJobPostingClassification`;
DELIMITER //
CREATE PROCEDURE `RollbackJobPostingClassification`()
BEGIN
  DECLARE populated_count bigint;

  SELECT COUNT(*) INTO populated_count
  FROM `JobPosts`
  WHERE `DepartmentId` IS NOT NULL OR `DesignationId` IS NOT NULL;

  IF populated_count > 0 THEN
    SIGNAL SQLSTATE '45000'
      SET MESSAGE_TEXT = 'Job classification values exist; rollback stopped to prevent data loss.';
  END IF;

  ALTER TABLE `JobPosts`
    DROP FOREIGN KEY `FK_JobPosts_Department`,
    DROP FOREIGN KEY `FK_JobPosts_Designation`,
    DROP INDEX `IX_JobPosts_DepartmentId`,
    DROP INDEX `IX_JobPosts_DesignationId`,
    DROP COLUMN `DepartmentId`,
    DROP COLUMN `DesignationId`;
END//
DELIMITER ;

CALL `RollbackJobPostingClassification`();
DROP PROCEDURE `RollbackJobPostingClassification`;
