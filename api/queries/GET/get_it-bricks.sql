-- IT Bricks (dynamic): one row per IT standard that has a Bricks status on its TRM Category link.
-- Blueprint = TRM Domain, Wall = TRM Area, Brick section = TRM Category.
-- Only IT standards with an Approved or Pilot status are returned.
-- The API derives the brick label (Manufacturer + Product) from ManufacturerName/SoftwareProductName/Keyname.
SELECT
  dom.Technology_Category_Id                      AS BlueprintId,
  dom.TRM_Name                                    AS Blueprint,
  dom.Description                                 AS BlueprintDescription,
  area.Technology_Category_Id                     AS WallId,
  area.TRM_Name                                   AS Wall,
  area.Description                                AS WallDescription,
  cat.Technology_Category_Id                      AS CategoryId,
  cat.TRM_Name                                    AS Category,
  tech.Id                                         AS ITStandardId,
  IFNULL(tech.softwareReleaseName, tech.Keyname)  AS ITStandardName,
  tech.manufacturerName                           AS ManufacturerName,
  NULLIF(TRIM(tech.softwareProductName), 'null')  AS SoftwareProductName,
  tech.Keyname                                    AS Keyname,
  tstat.Keyname                                   AS ITStandardStatus,
  bstat.Id                                        AS BricksStatusId,
  bstat.Keyname                                   AS BricksStatus
FROM gear_schema.zk_technology_TRM                  AS ttrm
INNER JOIN gear_schema.obj_technology_bricks_status AS bstat ON ttrm.obj_technology_bricks_status_Id = bstat.Id
INNER JOIN gear_schema.obj_technology               AS tech  ON ttrm.obj_technology_Id = tech.Id
INNER JOIN gear_schema.obj_technology_status        AS tstat ON tech.obj_technology_status_Id = tstat.Id
INNER JOIN gear_schema.obj_TRM                      AS cat   ON ttrm.obj_TRM_Id = cat.Technology_Category_Id
INNER JOIN gear_schema.obj_TRM                      AS area  ON cat.obj_technology_category_Parent_Id = area.Technology_Category_Id
INNER JOIN gear_schema.obj_TRM                      AS dom   ON area.obj_technology_category_Parent_Id = dom.Technology_Category_Id
WHERE cat.TRM_Type = 'Category'
  AND tstat.Keyname IN ('Approved', 'Pilot')
ORDER BY dom.Technology_Category_Id, area.TRM_Name, cat.TRM_Name, bstat.Id, ITStandardName
