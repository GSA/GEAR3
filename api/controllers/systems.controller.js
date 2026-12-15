const ctrl = require('./base.controller');

const fs = require('fs');
const path = require('path');

const queryPath = '../queries/';

exports.findAll = (req, res) => {
  var query = fs.readFileSync(path.join(__dirname, queryPath, 'GET/get_systems.sql')).toString() +
    " GROUP BY systems.\`ex:System_Name\`;";

  res = ctrl.sendQuery(query, 'Systems and subsystems', res);
};

exports.findOne = (req, res) => {
  let id = req.params.id.trim();
  if(/^\d+$/.test(id)) {
    var query = fs.readFileSync(path.join(__dirname, queryPath, 'GET/get_systems.sql')).toString() +
    ` WHERE systems.\`ex:GEAR_ID\` = ? GROUP BY systems.\`ex:GEAR_ID\`;`;

    res = ctrl.sendQuery(query, 'individual System/Subsystem', res, null, [id]);
  } else {
    res.status(404).json({
      message: "ID not found",
    });
  }
};

exports.findSubsystems = (req, res) => {
  let id = req.params.id.trim();
  if(/^[0-9]+$/.test(id)) {
    var query = fs.readFileSync(path.join(__dirname, queryPath, 'GET/get_systems.sql')).toString() +
      ` WHERE systems.\`ex:Parent_Name\` =
          (SELECT parent_system.\`ex:System_Name\`
           FROM obj_fisma_archer AS parent_system
           WHERE parent_system.\`ex:GEAR_ID\` = ?)
        AND LOWER(systems.\`ex:SystemLevel\`) = 'subsystem';`;

    res = ctrl.sendQuery(query, 'Subsystems', res, null, [id]);
  } else {
    res.status(404).json({
      message: 'ID not found',
    });
  }
};

exports.findCapabilities = (req, res) => {
  let id = req.params.id.trim();
  if(/^\d+$/.test(id)) {
    var query = fs.readFileSync(path.join(__dirname, queryPath, 'GET/get_capabilities.sql')).toString() +
    ` LEFT JOIN zk_systems_subsystems_capabilities AS cap_mapping    ON cap.capability_Id = cap_mapping.obj_capability_Id
      LEFT JOIN obj_fisma_archer                   AS systems        ON cap_mapping.obj_systems_subsystems_Id = systems.\`ex:GEAR_ID\`
      WHERE systems.\`ex:GEAR_ID\` = ?;`;

      res = ctrl.sendQuery(query, 'related capabilities for system', res, null, [id]);
  } else {
    res.status(404).json({
      message: "ID not found",
    });
  }
};

exports.updateCaps = (req, res) => {
  ctrl.getApiToken (req, res)
  .then((response) => {
    console.log('*** API Security Testing - getApiToken response: ', response); //DEBUGGING

    if (response === 1) {
      console.log('*** API Security Testing - API Auth Validation: PASSED'); //DEBUGGING

      var data = req.body;

      // Create string to update system-business capability relationship
      var capString = '';
      var params = [];
      if (data.relatedCaps) {
        // Delete any references first
        capString += `DELETE FROM zk_systems_subsystems_capabilities WHERE obj_systems_subsystems_Id = ?; `;
        params.push(req.params.id);

        // Insert new IDs
        data.relatedCaps.forEach(capID => {
          capString += `INSERT INTO zk_systems_subsystems_capabilities (obj_capability_Id, obj_systems_subsystems_Id) VALUES (?, ?); `;
          params.push(capID, req.params.id);
        });
      };

      var query = `${capString}`;
      
      res = ctrl.sendQuery(query, 'updating capabilities for system', res, null, params);

    } else {
      console.log('*** API Security Testing - API Auth Validation: FAILED'); //DEBUGGING

      res.status(502).json({
        message: "No authorization token present. Not allowed to update systems-business capabilities mapping."
        });
    }
  });
};


exports.findInvestments = (req, res) => {
  var query = fs.readFileSync(path.join(__dirname, queryPath, 'GET/get_investments.sql')).toString() +
    ` LEFT JOIN zk_systems_subsystems_investments AS invest_mapping   ON invest.Investment_Id = invest_mapping.obj_investment_Id
      LEFT JOIN obj_fisma_archer                  AS systems          ON invest_mapping.obj_systems_subsystems_Id = systems.\`ex:GEAR_ID\`
      WHERE systems.\`ex:GEAR_ID\` = ?;`;

  res = ctrl.sendQuery(query, 'related investments for system', res, null, [req.params.id]);
};

exports.updateInvest = (req, res) => {
  ctrl.getApiToken (req, res)
  .then((response) => {
    console.log('*** API Security Testing - getApiToken response: ', response); //DEBUGGING

    if (response === 1) {
      console.log('*** API Security Testing - API Auth Validation: PASSED'); //DEBUGGING

    var data = req.body;

    // Create string to update system-investments relationship
    var investString = '';
    var params = [];
    if (data.relatedInvest) {
      // Delete any references first
      investString += `DELETE FROM zk_systems_subsystems_investments WHERE obj_systems_subsystems_Id = ?; `;
      params.push(req.params.id);

      // Insert new IDs
      data.relatedInvest.forEach(investID => {
        investString += `INSERT INTO zk_systems_subsystems_investments (obj_systems_subsystems_Id, obj_investment_Id) VALUES (?, ?); `;
        params.push(req.params.id, investID);
      });
    };

    var query = `${investString}`;
    
    res = ctrl.sendQuery(query, 'updating investments for system', res, null, params);

  } else {
    console.log('*** API Security Testing - API Auth Validation: FAILED'); //DEBUGGING

    res.status(502).json({
      message: "No authorization token present. Not allowed to update systems-investments mapping."
      });
    }
  });
};


exports.findRecords = (req, res) => {
  let id = req.params.id.trim();
  if(/^\d+$/.test(id)) {
    var query = `SELECT * FROM gear_schema.zk_systems_subsystems_records   AS records_mapping
      LEFT JOIN obj_fisma_archer                                      AS systems       ON records_mapping.obj_systems_subsystems_Id = systems.\`ex:GEAR_ID\`
      WHERE systems.\`ex:GEAR_ID\` = ?
      GROUP BY records_mapping.obj_records_Id;`;

    res = ctrl.sendQuery(query, 'related records for system', res, null, [id]);
  } else {
    res.status(404).json({
      message: "ID not found",
    });
  }
};

exports.findWebsites = (req, res) => {
  let id = req.params.id.trim();
  if(/^\d+$/.test(id)) {
    var query = `SELECT *
                 FROM gear_schema.zk_systems_subsystems_websites AS websites_mapping
                 LEFT JOIN obj_fisma_archer AS systems
                 ON websites_mapping.obj_systems_subsystems_Id = systems.\`ex:GEAR_ID\`
                 WHERE systems.\`ex:GEAR_ID\` = ?
                 GROUP BY websites_mapping.obj_websites_Id;`;

    res = ctrl.sendQuery(query, 'related websites for system', res, null, [id]);
  } else {
    res.status(404).json({
      message: "ID not found",
    });
  }
};


exports.findTechnologies = (req, res) => {
  let id = req.params.id.trim();
  if(/^\d+$/.test(id)) {
    var query = fs.readFileSync(path.join(__dirname, queryPath, 'GET/get_it-standards.sql')).toString() +
    ` LEFT JOIN gear_schema.zk_systems_subsystems_technology_xml   AS tech_mapping  ON tech.Id = tech_mapping.\`ex:obj_technology_Id\`
      LEFT JOIN gear_schema.obj_fisma_archer                   AS systems       ON tech_mapping.\`ex:obj_systems_subsystems_Id\` = systems.\`ex:GEAR_ID\`
      WHERE obj_standard_type.Keyname LIKE '%Software%'
        AND systems.\`ex:GEAR_ID\` = ?
    GROUP BY tech.Id
    ORDER BY tech.Keyname;`;

    res = ctrl.sendQuery(query, 'related technologies for system', res, null, [id]);
  } else {
    res.status(404).json({
      message: "ID not found",
    });
  }
};

exports.updateTech = (req, res) => {
  ctrl.getApiToken (req, res)
  .then((response) => {
    console.log('*** API Security Testing - getApiToken response: ', response); //DEBUGGING

    if (response === 1) {
      console.log('*** API Security Testing - API Auth Validation: PASSED'); //DEBUGGING

      var data = req.body;

      // Create string to update system-IT Standards relationship
      var techString = '';
      var params = [];
      if (data.relatedTech) {
        // Delete any references first
        techString += `DELETE FROM zk_systems_subsystems_technology_xml WHERE \`ex:obj_systems_subsystems_Id\` = ?; `;
        params.push(req.params.id);

        // Insert new IDs
        data.relatedTech.forEach(techID => {
          techString += `INSERT INTO zk_systems_subsystems_technology_xml (\`ex:obj_systems_subsystems_Id\`, \`ex:obj_technology_Id\`) VALUES (?, ?); `;
          params.push(req.params.id, techID);
        });
      };

      var query = `${techString}`;
      
      res = ctrl.sendQuery(query, 'updating IT Standards for system', res, null, params);

    } else {
      console.log('*** API Security Testing - API Auth Validation: FAILED'); //DEBUGGING

      res.status(502).json({
        message: "No authorization token present. Not allowed to update systems-business capabilities mapping."
        });
    }
  });
};

exports.findTIME = (req, res) => {
  let id = req.params.id.trim();
  if(/^\d+$/.test(id)) {
    var query = fs.readFileSync(path.join(__dirname, queryPath, 'GET/get_sysTIME.sql')).toString() +
    ` AND \`System Id\` = ?;`;

    res = ctrl.sendQuery(query, 'related TIME designations for system', res, null, [id]);
  } else {
    res.status(404).json({
      message: "ID not found",
    });
  }
};

exports.getFilterTotals = (req, res) => {  
  var query = fs.readFileSync(path.join(__dirname, queryPath, `GET/get_systems_filter_totals.sql`)).toString();

  res = ctrl.sendQuery(query, `Systems & Subsystems filter totals`, res);
};

exports.getDecommissionedSystemTotals = (req, res) => {
  var query = fs.readFileSync(path.join(__dirname, queryPath, `GET/get_systems_decommissioned_totals.sql`)).toString();

  res = ctrl.sendQuery(query, `Systems decommissioned totals`, res);
};

exports.getITStandardsMapping = (req, res) => {
  var query = fs.readFileSync(path.join(__dirname, queryPath, 'GET/get_systems_it-standards_mapping.sql')).toString();
  res = ctrl.sendQuery(query, 'Business systems to IT standards mapping', res);
};

exports.getCapabilitiesMapping = (req, res) => {
  var query = fs.readFileSync(path.join(__dirname, queryPath, 'GET/get_systems_capabilities_mapping.sql')).toString();
  res = ctrl.sendQuery(query, 'Business systems to capabilities mapping', res);
};