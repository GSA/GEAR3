SELECT
  systems.`ex:GEAR_ID`                              AS SystemId,
  CASE
    WHEN systems_ext.Normalized_Name IS NULL THEN systems.`ex:System_Name`
    ELSE systems_ext.Normalized_Name
  END                                               AS SystemName,
  systems.`ex:Status`                               AS SystemStatus,
  systems.`ex:BusinessApplication`                  AS BusinessApplication,
  tech.Id                                           AS ITStandardId,
  IFNULL(tech.softwareReleaseName, tech.Keyname)    AS ITStandardName,
  obj_technology_status.Keyname                     AS ITStandardStatus,
  obj_standard_type.Keyname                         AS ITStandardType

FROM gear_schema.obj_fisma_archer                               AS systems

INNER JOIN zk_systems_subsystems_technology_xml     AS mappings ON systems.`ex:GEAR_ID` = mappings.`ex:obj_systems_subsystems_Id`
INNER JOIN obj_technology                           AS tech     ON mappings.`ex:obj_technology_Id` = tech.Id

LEFT JOIN gear_schema.obj_systems_subsystems        AS systems_ext ON systems.`ex:GEAR_ID` = systems_ext.GEAR_ID
LEFT JOIN obj_technology_status                     ON tech.obj_technology_status_Id = obj_technology_status.Id
LEFT JOIN obj_standard_type                         ON tech.obj_standard_type_Id = obj_standard_type.Id

WHERE systems.`ex:BusinessApplication` = 'Yes'
  AND systems.`ex:Status` = 'Active'

ORDER BY systems.`ex:GEAR_ID` ASC, tech.Id ASC;
