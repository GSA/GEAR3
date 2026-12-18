const routesPath = "./routes/";

const express = require("express");
const rateLimit = require("express-rate-limit");

const cap = require(routesPath + "capabilities.routes");
const chat = require(routesPath + "chat.routes");
const dashboard = require(routesPath + "dashboard.routes");
const dataFlow = require(routesPath + "dataflow.routes");
const fisma = require(routesPath + "fisma.routes");
const googleAuth = require(routesPath + "google.routes");
const ldapAPI = require(routesPath + "ldap.routes");
const its = require(routesPath + "it-standards.routes");
const investment = require(routesPath + "investments.routes");
const org = require(routesPath + "organizations.routes");
const poc = require(routesPath + "pocs.routes");
const records = require(routesPath + "records.routes");
const search = require(routesPath + "search.routes");
const serviceCategory = require(routesPath + "website-service-category.routes");
const system = require(routesPath + "systems.routes");
const sysTIME = require(routesPath + "systime.routes");
const systemLifecycle = require(routesPath + "system-lifecycle.routes");
const techCatalogImport = require(routesPath + "tech-catalog-import.routes");
const techCatalog = require(routesPath + "tech-catalog.routes");
const websites = require(routesPath + "websites.routes");
const techAttributeDefinitions = require(routesPath + "tech-attribute-definitions.routes");
const dataDictionary = require(routesPath + "data-dictionary.routes");
const cloudAdoptionRate = require(routesPath + "cloud-adoption-rate.routes");
const trm = require(routesPath + "trm.routes");

const router = express.Router();
let limiter = rateLimit({
  windowMs: 1 * 60 * 1000, // 1 minute
  max: 15000, // 15000 requests
});
router.use(limiter);

/**
 * Cache-Control middleware for read-only GET endpoints.
 * Dashboard summary and slow aggregate endpoints: 5 min (300s).
 * All other GET API responses: 60s stale-while-revalidate.
 * Mutations (POST/PUT/DELETE) are never cached.
 */
router.use((req, res, next) => {
  if (req.method === 'GET') {
    const noCachePaths = [
      '/it_standards',
      '/system_lifecycle',
    ];
    const isNoCache = noCachePaths.some(p => req.path.startsWith(p));
    if (isNoCache) {
      res.set('Cache-Control', 'no-store');
      next();
      return;
    }

    const longCachePaths = [
      '/dashboard_summary',
      '/cloud_adoption_rate',
      '/data_dictionary',
      '/attribute_definitions',
    ];
    const isLongCache = longCachePaths.some(p => req.path.startsWith(p));
    if (isLongCache) {
      res.set('Cache-Control', 'public, max-age=300, stale-while-revalidate=60');
    } else {
      res.set('Cache-Control', 'public, max-age=60, stale-while-revalidate=30');
    }
  } else {
    res.set('Cache-Control', 'no-store');
  }
  next();
});

router.use("/capabilities", cap);
router.use("/chat", chat);
router.use("/dashboard_summary", dashboard);
router.use("/data_flow", dataFlow);
router.use("/fisma", fisma);
router.use("/googleAuth", googleAuth);
router.use("/ldap", ldapAPI);
router.use("/it_standards", its);
router.use("/investments", investment);
router.use("/organizations", org);
router.use("/pocs", poc);
router.use("/records", records);
router.use("/search", search);
router.use("/website_service_category", serviceCategory);
router.use("/systems", system);
router.use("/system_time", sysTIME);
router.use("/system_lifecycle", systemLifecycle);
router.use("/tech_catalog_import", techCatalogImport);
router.use("/tech_catalog", techCatalog);
router.use("/websites", websites);
router.use("/attribute_definitions", techAttributeDefinitions);
router.use("/data_dictionary", dataDictionary);
router.use("/cloud_adoption_rate", cloudAdoptionRate);
router.use("/trm", trm);

module.exports = router;
