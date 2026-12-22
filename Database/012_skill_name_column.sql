/*
    Aligns the Skills catalog column with the SkillsName database name.
    Safe to run when the column has already been renamed.
*/

SET XACT_ABORT ON;
BEGIN TRANSACTION;

IF OBJECT_ID('dbo.Skills', 'U') IS NULL
    THROW 50001, 'The dbo.Skills table must exist before renaming its name column.', 1;

IF COL_LENGTH('dbo.Skills', 'Name') IS NOT NULL
   AND COL_LENGTH('dbo.Skills', 'SkillsName') IS NULL
BEGIN
    EXEC sys.sp_rename 'dbo.Skills.Name', 'SkillsName', 'COLUMN';
END
ELSE IF COL_LENGTH('dbo.Skills', 'Name') IS NOT NULL
    AND COL_LENGTH('dbo.Skills', 'SkillsName') IS NOT NULL
    THROW 50002, 'dbo.Skills contains both Name and SkillsName columns; resolve the duplicate before continuing.', 1;
ELSE IF COL_LENGTH('dbo.Skills', 'SkillsName') IS NULL
    THROW 50003, 'dbo.Skills has neither Name nor SkillsName column.', 1;

COMMIT TRANSACTION;
GO
