const express = require('express');
const trmCtrl = require('../controllers/trm.controller');

const router = express.Router();

router.route('/')
  .get(trmCtrl.findAll);

router.route('/get/:id')
  .get(trmCtrl.findOne);

router.route('/get/relatedITStandards/:id')
  .get(trmCtrl.relatedITStandards);

router.route('/it_bricks')
  .get(trmCtrl.itBricks);

router.route('/it_bricks/relatedITStandards/:id')
  .get(trmCtrl.itBricksRelatedITStandards);

module.exports = router;