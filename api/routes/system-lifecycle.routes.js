const express = require('express');
const lifecycleController = require('../controllers/system-lifecycle.controller');

const router = express.Router();

router.route('/system/:systemId/year/:fiscalYear')
  .get(lifecycleController.getForSystemYear)
  .put(lifecycleController.saveForSystemYear);

module.exports = router;
