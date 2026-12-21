const ctrl = require('./base.controller');
const { brickName, buildBricksTree, sortStatuses } = require('../util/it-bricks');

const fs = require('fs');
const path = require('path');

const queryPath = '../queries/';

exports.findAll = (req, res) => {
  var query = fs.readFileSync(path.join(__dirname, queryPath, 'GET/get_TRM.sql')).toString() +
  ` ORDER BY Technology_Category_Id ASC;`;
  res = ctrl.sendQuery(query, 'TRM', res);
};

exports.findOne = (req, res) => {
  var query = fs.readFileSync(path.join(__dirname, queryPath, 'GET/get_TRM.sql')).toString() + 
  ` WHERE Technology_Category_Id = ?;`;
  res = ctrl.sendQuery(query, 'TRM', res, null, [req.params.id]);
};

exports.relatedITStandards = (req, res) => {
  var query = fs.readFileSync(path.join(__dirname, queryPath, 'GET/get_TRM_related_it_standards.sql')).toString() + 
  ` WHERE ttrm.obj_TRM_Id = ?
  GROUP BY tech.Id;`;
  res = ctrl.sendQuery(query, 'TRM', res, null, [req.params.id]);
};

exports.itBricks = (req, res) => {
  const query = `SELECT Id, Keyname, Description FROM obj_technology_bricks_status;` +
    fs.readFileSync(path.join(__dirname, queryPath, 'GET/get_it-bricks.sql')).toString() + ';';
  res = ctrl.sendQuery(query, 'IT Bricks', res, ([statuses, rows]) => ({
    statuses: sortStatuses(statuses),
    blueprints: buildBricksTree(rows),
  }));
};

// Approved/Pilot IT standards for one TRM category, each tagged with its Bricks status (if any) and brick label.
exports.itBricksRelatedITStandards = (req, res) => {
  const query = fs.readFileSync(path.join(__dirname, queryPath, 'GET/get_TRM_related_it_standards.sql')).toString() +
    ` WHERE ttrm.obj_TRM_Id = ? AND obj_technology_status.Keyname IN ('Approved', 'Pilot')
    GROUP BY tech.Id;
    SELECT ttrm.obj_technology_Id AS ID, bstat.Keyname AS BricksStatus, bstat.Id AS BricksStatusId
    FROM zk_technology_TRM AS ttrm
    INNER JOIN obj_technology_bricks_status AS bstat ON ttrm.obj_technology_bricks_status_Id = bstat.Id
    WHERE ttrm.obj_TRM_Id = ?;`;
  res = ctrl.sendQuery(query, 'IT Bricks related IT Standards', res, ([standards, statuses]) => {
    const statusById = new Map(statuses.map(s => [s.ID, s]));
    return standards.map(s => {
      const st = statusById.get(s.ID);
      return {
        ...s,
        BrickName: brickName({ ManufacturerName: s.ManufacturerName, SoftwareProductName: s.SoftwareProductName, Keyname: s.OldName }),
        BricksStatus: st ? st.BricksStatus : null,
        BricksStatusId: st ? st.BricksStatusId : null,
      };
    });
  }, [req.params.id, req.params.id]);
};