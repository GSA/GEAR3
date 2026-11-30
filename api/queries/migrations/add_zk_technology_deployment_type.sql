-- Migration: Add zk_technology_deployment_type junction table for multi-select deployment types
-- Run this script to create the table and backfill data from the existing FK column.
-- DO NOT drop obj_technology.obj_deployment_type_Id until data has been verified in production.

-- Step 1: Create the junction table
CREATE TABLE IF NOT EXISTS zk_technology_deployment_type (
  obj_technology_Id    INT          NOT NULL,
  obj_deployment_type_Id INT        NOT NULL,
  PRIMARY KEY (obj_technology_Id, obj_deployment_type_Id),
  CONSTRAINT fk_zk_techdt_tech
    FOREIGN KEY (obj_technology_Id)
    REFERENCES obj_technology (Id)
    ON DELETE CASCADE,
  CONSTRAINT fk_zk_techdt_dt
    FOREIGN KEY (obj_deployment_type_Id)
    REFERENCES obj_deployment_type (Id)
    ON DELETE CASCADE
);

-- Step 2: Backfill from existing single-value FK column (skip NULLs)
INSERT INTO zk_technology_deployment_type (obj_technology_Id, obj_deployment_type_Id)
  SELECT Id, obj_deployment_type_Id
  FROM obj_technology
  WHERE obj_deployment_type_Id IS NOT NULL
ON DUPLICATE KEY UPDATE obj_deployment_type_Id = VALUES(obj_deployment_type_Id);
