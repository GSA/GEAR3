SELECT
  systems.`ex:GEAR_ID`                              AS SystemId,
  CASE
    WHEN systems_ext.Normalized_Name IS NULL THEN systems.`ex:System_Name`
    ELSE systems_ext.Normalized_Name
  END                                               AS SystemName,
  systems.`ex:Status`                               AS SystemStatus,
  cap.capability_Id                                 AS CapabilityId,
  cap.Capability_Name                               AS CapabilityName,
  cap.Capability_Ref_Id                             AS CapabilityReferenceNum,
  cap.Capability_Level                              AS CapabilityLevel,
  parent_cap.Capability_Name                        AS ParentCapabilityName

FROM gear_schema.obj_fisma_archer                               AS systems

INNER JOIN zk_systems_subsystems_capabilities       AS cap_mapping ON systems.`ex:GEAR_ID` = cap_mapping.obj_systems_subsystems_Id
INNER JOIN obj_capability                           AS cap         ON cap_mapping.obj_capability_Id = cap.capability_Id

LEFT JOIN gear_schema.obj_systems_subsystems        AS systems_ext  ON systems.`ex:GEAR_ID` = systems_ext.GEAR_ID
LEFT JOIN obj_capability                            AS parent_cap   ON cap.Parent_Id = parent_cap.capability_Id

WHERE systems.`ex:BusinessApplication` = 'Yes'
  AND systems.`ex:Status` = 'Active'

ORDER BY systems.`ex:GEAR_ID` ASC, cap.capability_Id ASC;
