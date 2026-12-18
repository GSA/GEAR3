-- Business system lifecycle questionnaire: upgrade for databases created from the
-- first draft of 2026-12-17_system_lifecycle_questionnaire.sql.
--
-- Why: that draft lacked the questionnaire version, audit (who/when), and save-conflict
-- columns the API now requires; CREATE TABLE IF NOT EXISTS won't add them to existing tables.
--
-- Only run where the tables already exist without these columns (dev, as of 2026-12-18).
-- New environments should run 2026-12-17_system_lifecycle_questionnaire.sql instead.
-- Created_By/Updated_By have no default, so this must run while the tables are empty.

ALTER TABLE gear_schema.obj_system_lifecycle
  ADD COLUMN Template_Version VARCHAR(16) NOT NULL
      COMMENT 'Questionnaire version the answers were given against'
      AFTER Fiscal_Year,
  ADD COLUMN Revision INT UNSIGNED NOT NULL DEFAULT 1
      COMMENT 'Incremented on every save; guards against overwriting another POC''s changes'
      AFTER TIME_Quadrant,
  ADD COLUMN Created_By VARCHAR(255) NOT NULL AFTER Revision,
  ADD COLUMN Updated_By VARCHAR(255) NOT NULL AFTER Created_DTG,
  ADD COLUMN Submitted_By VARCHAR(255) NULL AFTER Updated_DTG,
  ADD COLUMN Submitted_DTG TIMESTAMP NULL AFTER Submitted_By;

ALTER TABLE gear_schema.obj_system_lifecycle_answer
  ADD COLUMN Source_Value TEXT NULL
      COMMENT 'General tab only: the GEAR value shown when the correction was entered'
      AFTER Additional_Comments;
