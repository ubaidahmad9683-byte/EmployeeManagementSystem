-- Reverses 045_project_task_assignee_fk.sql.
-- MySQL may retain the supporting index created for the foreign key; retaining
-- it is safe and avoids dropping an index that may have become useful.
ALTER TABLE ProjectTasks
  DROP FOREIGN KEY FK_ProjectTasks_AssignedEmployee;
