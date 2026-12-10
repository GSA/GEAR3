const express = require('express');
const itsCtrl = require('../controllers/it-standards.controller');

const router = express.Router();

router.route('/')
  .get(itsCtrl.findAll);

router.route('/get/lite')
  .get(itsCtrl.getStandardsLite);

router.route('/all')
  .get(itsCtrl.findAllNoFilter);

router.route('/get/:id')
  .get(itsCtrl.findOne);

router.route('/get/:id/systems/')
  .get(itsCtrl.findSystems);

router.route('/latest')
  .get(itsCtrl.findLatest);

router.route('/recent')
  .get(itsCtrl.updatedWithinWeek);

router.route('/update/:id')
  .put(itsCtrl.update);

router.route('/create')
  .post(itsCtrl.create);

router.route('/create_advanced/:id')
  .post(itsCtrl.createAdvanced);

router.route('/508_compliance')
  .get(itsCtrl.find508Compliance);

router.route('/categories')
  .get(itsCtrl.findCategories);

router.route('/deployment_types')
  .get(itsCtrl.findDeployTypes);

router.route('/statuses')
  .get(itsCtrl.findStatuses);

router.route('/critical_reviews')
  .get(itsCtrl.findCriticalReviews);

router.route('/c_scrm_reviews')
  .get(itsCtrl.findCSCRMReviews);

router.route('/types')
  .get(itsCtrl.findTypes);

router.route('/attestation_status_types')
  .get(itsCtrl.findAttestationStatusTypes);

router.route('/operating_systems')
  .get(itsCtrl.getAllOperatingSystems);

router.route('/app_bundles/:id')
  .get(itsCtrl.getAppBundles);

router.route('/recent/:records')
  .get(itsCtrl.getRecent);

router.route('/expiring_quarter')
  .get(itsCtrl.getExpiringQuarter);

router.route('/expiring_week')
  .get(itsCtrl.getExpiringWeek);

router.route('/past_due')
  .get(itsCtrl.getPastDue);

router.route('/filter_totals')
  .get(itsCtrl.getFilterTotals);
  
router.route('/filter_totals/:filters')
  .get(itsCtrl.getFilterTotals);

router.route('/retired_standard_totals')
  .get(itsCtrl.getRetiredTotals);

router.route('/get/related_trms/:id')
  .get(itsCtrl.getRelatedTRMS);

router.route('/trm_mapping')
  .get(itsCtrl.getTRMMapping);

module.exports = router;
