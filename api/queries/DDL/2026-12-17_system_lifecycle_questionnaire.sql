-- Business system lifecycle (TIME) questionnaire
--
-- Why: replaces the per-system "TIME Assessment" Google Sheet with an in-GEAR form.
-- Each system's POCs answer one questionnaire per fiscal year; answers are kept
-- year over year so GEAR can later show each fiscal year's TIME results.
--
-- Responses never write to obj_fisma_archer. General-tab corrections are stored as
-- answers alongside the GEAR value that was shown, so the source data stays intact.
--
-- zk_system_lifecycle_system intentionally has no foreign key to obj_fisma_archer:
-- the FISMA refresh truncates and reloads that table, which a foreign key would block.
-- Its Fiscal_Year copy exists only to enforce one questionnaire per system per year.
--
-- Applied to the dev database from an earlier draft of this file; see
-- 2026-12-18_system_lifecycle_questionnaire_upgrade.sql. Run once per new environment.

CREATE TABLE IF NOT EXISTS gear_schema.obj_system_lifecycle (
  Id INT NOT NULL AUTO_INCREMENT,
  Fiscal_Year SMALLINT UNSIGNED NOT NULL,
  Template_Version VARCHAR(16) NOT NULL COMMENT 'Questionnaire version the answers were given against',
  Status ENUM('Draft', 'Submitted') NOT NULL DEFAULT 'Draft',
  Business_Score DECIMAL(5,2) NULL,
  Technical_Score DECIMAL(5,2) NULL,
  TIME_Quadrant VARCHAR(32) NOT NULL DEFAULT 'Questions Incomplete',
  Revision INT UNSIGNED NOT NULL DEFAULT 1 COMMENT 'Incremented on every save; guards against overwriting another POC''s changes',
  Created_By VARCHAR(255) NOT NULL,
  Created_DTG TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  Updated_By VARCHAR(255) NOT NULL,
  Updated_DTG TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  Submitted_By VARCHAR(255) NULL,
  Submitted_DTG TIMESTAMP NULL,
  PRIMARY KEY (Id),
  KEY idx_system_lifecycle_fiscal_year (Fiscal_Year, Updated_DTG)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
  COMMENT='Annual business system lifecycle questionnaire submissions';

CREATE TABLE IF NOT EXISTS gear_schema.obj_system_lifecycle_answer (
  Id INT NOT NULL AUTO_INCREMENT,
  obj_system_lifecycle_Id INT NOT NULL,
  Question_Key VARCHAR(80) NOT NULL,
  Section VARCHAR(24) NOT NULL,
  Question_Number SMALLINT UNSIGNED NULL,
  Response TEXT NULL,
  Score DECIMAL(5,2) NULL,
  Additional_Comments TEXT NULL,
  Source_Value TEXT NULL COMMENT 'General tab only: the GEAR value shown when the correction was entered',
  PRIMARY KEY (Id),
  UNIQUE KEY uk_system_lifecycle_answer (obj_system_lifecycle_Id, Question_Key),
  CONSTRAINT fk_system_lifecycle_answer_submission
    FOREIGN KEY (obj_system_lifecycle_Id)
    REFERENCES gear_schema.obj_system_lifecycle (Id)
    ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
  COMMENT='Individual lifecycle questionnaire answers and respondent comments';

CREATE TABLE IF NOT EXISTS gear_schema.zk_system_lifecycle_system (
  obj_system_lifecycle_Id INT NOT NULL,
  obj_systems_subsystems_Id INT NOT NULL,
  Fiscal_Year SMALLINT UNSIGNED NOT NULL,
  PRIMARY KEY (obj_system_lifecycle_Id, obj_systems_subsystems_Id),
  UNIQUE KEY uk_system_lifecycle_system_year (obj_systems_subsystems_Id, Fiscal_Year),
  KEY idx_system_lifecycle_system_submission (obj_system_lifecycle_Id),
  CONSTRAINT fk_system_lifecycle_system_submission
    FOREIGN KEY (obj_system_lifecycle_Id)
    REFERENCES gear_schema.obj_system_lifecycle (Id)
    ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
  COMMENT='Many-to-many links between lifecycle questionnaires and GEAR systems';
