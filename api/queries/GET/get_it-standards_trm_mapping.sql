SELECT
  tech.Id                                           AS ITStandardId,
  IFNULL(tech.softwareReleaseName, tech.Keyname)    AS ITStandardName,
  obj_technology_status.Keyname                     AS ITStandardStatus,
  obj_standard_type.Keyname                         AS ITStandardType,
  trm.Technology_Category_Id                        AS TRMCategoryId,
  trm.TRM_Name                                      AS TRMName,
  trm.TRM_Area                                      AS TRMArea,
  trm.TRM_Domain                                    AS TRMDomain,
  trm.TRM_Level                                     AS TRMLevel,
  trm.TRM_Type                                      AS TRMType

FROM obj_technology                 AS tech
INNER JOIN zk_technology_TRM        AS ttrm ON tech.Id = ttrm.obj_technology_Id
INNER JOIN obj_TRM                  AS trm  ON ttrm.obj_TRM_Id = trm.Technology_Category_Id

LEFT JOIN obj_technology_status     ON tech.obj_technology_status_Id = obj_technology_status.Id
LEFT JOIN obj_standard_type         ON tech.obj_standard_type_Id = obj_standard_type.Id

ORDER BY tech.Id ASC, trm.Technology_Category_Id ASC;
