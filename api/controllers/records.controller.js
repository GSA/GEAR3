const ctrl = require('./base.controller'),
  fs = require('fs'),
  path = require('path'),

  queryPath = '../queries/',
  SHEET_ID = '1eSoyn7-2EZMqbohzTMNDcFmNBbkl-CzXtpwNXHNHD1A', // FOR PRODUCTION
  RANGE = 'Master Junction with Business Systems!A2:B';

// @see https://docs.google.com/spreadsheets/d/1eSoyn7-2EZMqbohzTMNDcFmNBbkl-CzXtpwNXHNHD1A
  

// Create and Save a new Record
// This can be called in the browser using the following URL: http://localhost:3000/api/records
exports.findAll = (req, res) => {

  //ctrl.googleMain(res, 'all', SHEET_ID, RANGE);

  // Get all records from database and return them to the client (res)
  var query = fs.readFileSync(path.join(__dirname, queryPath, 'GET/get_records.sql')).toString() +
    ` ORDER BY Record_Item_Title;`;

  // Return the results of the query
  res = ctrl.sendQuery(query, 'records', res);
};


// Create and Save a new Record (from Google Sheet) - NOT USED
// This can be called in the browser using the following URL: http://localhost:3000/api/records with a given ID (e.g. 1)
// An example of the request url is: http://localhost:3000/api/records/1
exports.findOne = (req, res) => {
  //ctrl.googleMain(res, 'single', SHEET_ID, RANGE, req.params.id);

  var query = fs.readFileSync(path.join(__dirname, queryPath, 'GET/get_records.sql')).toString() +
    ` WHERE Records_Id = ? ORDER BY Record_Item_Title;`;

  res = ctrl.sendQuery(query, 'individual record', res, null, [req.params.id]);
};


// Get all systems related to a record ID and return them to the client (res)
exports.findSystems = (req, res) => {

  // Generate query to get all systems related to a record ID and return them to the client (res)
  // The join is necessary to get the system ID from the mapping table.
  // With ?includeChildren=true, parent schedules (GSA_Number ending in '/', e.g. '121.1/')
  // also roll up the systems mapped to their child schedules (e.g. '121.1/010').
  var recordFilter = req.query.includeChildren === 'true'
    ? `records_mapping.obj_records_Id IN (
        SELECT child_rec.Records_Id
        FROM gear_schema.obj_records AS parent_rec
        JOIN gear_schema.obj_records AS child_rec
        ON child_rec.Records_Id = parent_rec.Records_Id
        OR (parent_rec.GSA_Number LIKE '%/' AND child_rec.GSA_Number LIKE CONCAT(parent_rec.GSA_Number, '%'))
        WHERE parent_rec.Records_Id = ?
      )`
    : `records_mapping.obj_records_Id = ?`;

  var query = fs.readFileSync(path.join(__dirname, queryPath, 'GET/get_systems.sql')).toString() +
    ` LEFT JOIN gear_schema.zk_systems_subsystems_records AS records_mapping ON systems.\`ex:GEAR_ID\` = records_mapping.obj_systems_subsystems_Id
    WHERE ${recordFilter} GROUP BY systems.\`ex:GEAR_ID\`;`;

  // Get all systems related to a record ID and return them to the client (res)
  res = ctrl.sendQuery(query, 'related systems for record', res, null, [req.params.id]);
};

exports.updateSystems = (req, res) => {
  ctrl.getApiToken (req, res)
  .then((response) => {
    console.log('*** API Security Testing - getApiToken response: ', response); //DEBUGGING

    if (response === 1) {
      console.log('*** API Security Testing - API Auth Validation: PASSED'); //DEBUGGING
    var data = req.body;

    // Create string to update record-system relationship
    var systemString = '';
    var params = [];
    if (data.relatedSystems) {
      // Delete any references first
      systemString += `DELETE FROM zk_systems_subsystems_records WHERE obj_records_Id = ?; `;
      params.push(req.params.id);

      // Insert new IDs
      data.relatedSystems.forEach(systemID => {
        systemString += `INSERT INTO zk_systems_subsystems_records (obj_records_Id, obj_systems_subsystems_Id) VALUES (?, ?); `;
        params.push(req.params.id, systemID);
      });
    };

    var query = `${systemString}`;

    //res = ctrl.sendQuery(query, 'updating systems for record', res, null, params);

  } else {
    console.log('*** API Security Testing - API Auth Validation: FAILED'); //DEBUGGING

    res.status(502).json({
      message: "No authorization token present. Not allowed to update systems-business capabilities mapping."
      });
    }
  });
};

// This function is called by the api to update all the records using a Google Sheet
exports.refreshAllSystems = async (req, res) => {
  try {
    const response = await ctrl.getApiToken(req, res);
    console.log('*** API Security Testing - getApiToken response: ', response); //DEBUGGING
    if (response === 1) {
      console.log('*** API Security Testing - API Auth Validation: PASSED'); //DEBUGGING

      console.log("refreshAllSystems")
      // 'refresh' is used to set the callback_method = "refresh"
      await ctrl.googleMain(res, 'refresh', SHEET_ID, RANGE, req.headers.requester);
    } else {
      console.log('*** API Security Testing - API Auth Validation: FAILED'); //DEBUGGING
      res.status(502).json({
        message: "No authorization token present."
      });
    }
  } catch (error) {
    msgLog('*** API Security Testing - API Auth Validation: FAILED', null); //DEBUGGING
    msgLog(error.stack, null); //DEBUGGING
    res.status(502).json({
      message: "No authorization token present."
    });
  }
};

// this function is called by the api to log an event to the database
exports.logEvent = (req, res) => {
  //console.log("logEvent")
  var data = req.body;

  res = ctrl.sendLogQuery(data.message, data.user, data.message, res);
};
