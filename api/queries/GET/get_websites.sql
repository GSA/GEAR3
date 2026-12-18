SELECT
	id			              AS website_id,
  domain,
  office,
  sub_office,
  contact_email,
  site_owner_email,
  production_status,
  type_of_site,
  digital_brand_category,
  redirects_to,
  cms_platform,
  required_by_law_or_policy,
  has_dap,
  mobile_friendly,
  has_search,
  repository_url,
  hosting_platform,
  https,
  customer_centricity, 
  mobile_performance, 
  google_analytics, 
  accessibility, 
  uswds, 
  required_links,
  target_decommission_date,
  sitemap_url,
  (
    -- Same name rule as get_systems.sql: prefer the normalized name over Archer's
    SELECT GROUP_CONCAT(DISTINCT COALESCE(systems_ext.Normalized_Name, systems.`ex:System_Name`)
      ORDER BY COALESCE(systems_ext.Normalized_Name, systems.`ex:System_Name`) SEPARATOR ', ')
    FROM gear_schema.zk_systems_subsystems_websites AS websites_mapping
    INNER JOIN gear_schema.obj_fisma_archer AS systems ON systems.`ex:GEAR_ID` = websites_mapping.obj_systems_subsystems_Id
    LEFT JOIN gear_schema.obj_systems_subsystems AS systems_ext ON systems_ext.GEAR_ID = systems.`ex:GEAR_ID`
    WHERE websites_mapping.obj_websites_Id = websites.id
  )                     AS related_systems,
  (
    -- Distinct because a system and its subsystems can share one FISMA identifier
    SELECT GROUP_CONCAT(DISTINCT NULLIF(TRIM(systems.`ex:FISMA_System_Identifier`), '')
      ORDER BY NULLIF(TRIM(systems.`ex:FISMA_System_Identifier`), '') SEPARATOR ', ')
    FROM gear_schema.zk_systems_subsystems_websites AS websites_mapping
    INNER JOIN gear_schema.obj_fisma_archer AS systems ON systems.`ex:GEAR_ID` = websites_mapping.obj_systems_subsystems_Id
    WHERE websites_mapping.obj_websites_Id = websites.id
  )                     AS fisma_system_identifiers
FROM obj_websites AS websites