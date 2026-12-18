var dotenv = require('dotenv').config();  // .env Credentials

const compression = require('compression'),
  bodyParser = require('body-parser'),
  cors = require('cors'),
  express = require('express'),
  fs = require('fs'),

  http = require('http'),
  path = require('path'),

  dbCredentials = require("./api/db.js").dbCredentials,
  jsonwebtoken = require('jsonwebtoken'),
  mysql = require('mysql2'),
  passport = require('passport'),
  passportJWT = require("passport-jwt"),
  SAMLStrategy = require('@node-saml/passport-saml').Strategy,
  

  api = require('./api/index'),

  googleApiService = require('./api/util/google-api-service.js')
  port = process.env.PORT || 3000,

  ExtractJWT = passportJWT.ExtractJwt,
  JWTStrategy = passportJWT.Strategy;

  const pocJobHandler = require('./api/cron-jobs/poc-job-handler.js');
  const pocCsvJobHandler = require('./api/cron-jobs/poc-csv-handler.js');
  const cloudJobHandler = require('./api/cron-jobs/cloud-adoption-handler.js');
  const tpiJobHandler = require('./api/cron-jobs/tpi-job-handler.js');

  const CryptoJS = require("crypto-js")
  const lifecycleAuth = require('./api/util/lifecycle-auth.js');

// Proxy Settings for Google API to use
// process.env.HTTP_PROXY="http://patchproxyr13.gsa.gov:3128";
// process.env.http_proxy="http://patchproxyr13.gsa.gov:3128";
// process.env.https_proxy="http://patchproxyr13.gsa.gov:3128";
// process.env.HTTPS_PROXY="http://patchproxyr13.gsa.gov:3128";


/********************************************************************
PASSPORT BEGIN
 TODO: MOVE PASSPORT STUFF TO ITS OWN FILE
********************************************************************/
const samlConfig = {
  protocol: process.env.SAML_PROTOCOL,
  host: process.env.SAML_HOST,
  port: process.env.SAML_PORT,
  path: process.env.SAML_PATH,
  callbackUrl: process.env.SAML_CALLBACK,
  idpCert: process.env.SAML_CERT,
  entryPoint: process.env.SAML_ENTRY_POINT,
  issuer: process.env.SAML_ISSUER,
  acceptedClockSkewMs: -1,
  wantAuthnResponseSigned: false,
  audience: false,
};

// Receives SAML user data
passport.serializeUser(function (user, done) {
  done(null, user);
});
passport.deserializeUser(function (user, done) {
  done(null, user);
});

// PASSPORT SAML STRATEGY
passport.use(new SAMLStrategy(samlConfig, (secureAuthProfile, cb) => {
  return cb(null, secureAuthProfile);
}));

// PASSPORT JWT STRATEGY
passport.use(new JWTStrategy({
  jwtFromRequest: ExtractJWT.fromAuthHeaderAsBearerToken(),
  secretOrKey: process.env.SECRET
},
  function (jwtPayload, cb) {
    return cb(null, jwtPayload);
  }
));

const browserBuildPath = path.join(__dirname, 'public', 'browser');

const staticAssetOptions = {
  etag: true,
  lastModified: true,
  setHeaders: (res, servedPath) => {
    if (servedPath.endsWith('index.html')) {
      res.setHeader('Cache-Control', 'no-cache');
      return;
    }

    const normalizedPath = servedPath.replace(/\\/g, '/');
    const isFingerprintedAsset = /-(?:[A-Z0-9]{8,})\.(?:js|css)$/.test(normalizedPath);

    if (isFingerprintedAsset) {
      res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
    }
  }
};


/********************************************************************
LOAD EXPRESSJS MIDDLEWARE
********************************************************************/
const app = express()
  .use(compression())
  .use(cors())
  .use(bodyParser.json({ limit: '50mb' }))
  .use(bodyParser.urlencoded({ limit: '50mb', extended: false }))
  .use(passport.initialize())
  .use(express.static(browserBuildPath, staticAssetOptions))
  .enable('trust proxy');
app.set('trust proxy', 1); // Trust only the first proxy hop (load balancer/CDN)


/********************************************************************
API Platform
********************************************************************/
app.use('/api', api);


/********************************************************************
PASSPORT ROUTES
********************************************************************/

/********************************************************************
1. AUTH ENTRY POINT (STARTS WITH A SAML ASSERTION)
********************************************************************/
app.get('/beginAuth', passport.authenticate('saml'), (req, res) => {
  console.log('beginAuth');
  // TODO: is this saml-protected route still necessary? or can we
  // change the client src to use /admin (no-hash) instead? Perhaps
  // it's needed while running the React app in dev b/c its proxy.
  const html =
    `
<html>
<body>
  <script>
    localStorage.samlEntryPoint = '${process.env.SAML_ENTRY_POINT}';
  </script>
</body>
</html>
`
  res.send(html);
});
/********************************************************************
2. JWT ENTRY POINT & VERIFICATION (depends on SAML for user ID)
TODO: is this actually used by the admin app? or is it a dev tool?
********************************************************************/
app.get('/verify',
  (req, res, next) => {
    const headers = req.headers;
    // get ALL cookie from the request
    const pairs = String(headers.cookie).split(';');
    const cookies = {};
    // parse the cookies into an object
    for (let i = 0; i < pairs.length; i++) {
      const pair = pairs[i].split('=');
      cookies[(pair[0] + '').trim()] = unescape(pair.slice(1).join('='));
    }
    //console.log('cookies = ', cookies); // debug
    // get the GSAGEARManUN cookie value
    const userName = cookies.GSAGEARManUN;
    // get the GSAGEARAPIT cookie value
    const apiToken = cookies.GSAGEARAPIT;
    if (apiToken) {
      const query = 'select count(*) as cnt from gear_acl.logins where email = ? and jwt = ? and date_add(expireDate, interval 1 day) > now();';
      // query the database for the api token
      const db = mysql.createConnection(dbCredentials);
      db.connect();
      //console.log('query = ', query); // debug
      db.query(query, [userName, apiToken],
        (err, results, fields) => {
          if (err) {
            // send the error to the client
            res.status(500).json({ message: err });
          } else {
            if (results[0].cnt === 1) {
              // send the response with the cookies
              res.status(200).json(cookies);
            } else {
              //console.log('cnt = ', results[0].cnt); // debug
              // send the response with no cookies
              res.status(401).json({ message: 'invalid token' });
            }
          }
        }
      );
    } else {
      // send empty response
      res.status(200).json({ message: 'no credentials found' });
    }
  }
);

app.get('/checkGearManagerAccess',
  (req, res, next) => {
    const headers = req.headers;
    // get ALL cookie from the request
    const pairs = String(headers.cookie).split(';');
    const cookies = {};
    // parse the cookies into an object
    for (let i = 0; i < pairs.length; i++) {
      const pair = pairs[i].split('=');
      cookies[(pair[0] + '').trim()] = unescape(pair.slice(1).join('='));
    }
    
    // get the GSAGEARManUN cookie value
    const userName = cookies.GSAGEARManUN;
    // get the GSAGEARAPIT cookie value
    const apiToken = cookies.GSAGEARAPIT;
    
    if (!apiToken || !userName) {
      res.status(401).json({ 
        hasAccess: false, 
        message: 'No authentication credentials found',
        error: 'You do not have the appropriate role in GEAR to access GEAR Manager. If you have a business need to edit/add data to the IT Standards list, please request access to GEAR Manager.'
      });
      return;
    }
    
    const query = 'select count(*) as cnt from gear_acl.logins where email = ? and jwt = ? and date_add(expireDate, interval 1 day) > now();';
    const db = mysql.createConnection(dbCredentials);
    db.connect();
    
    db.query(query, [userName, apiToken],
      (err, results, fields) => {
        if (err) {
          res.status(500).json({ 
            hasAccess: false, 
            message: 'Database error',
            error: 'An error occurred while checking your access. Please try again.'
          });
        } else {
          if (results[0].cnt === 1) {
            res.status(200).json({ 
              hasAccess: true, 
              message: 'Access granted',
              user: userName
            });
          } else {
            res.status(401).json({ 
              hasAccess: false, 
              message: 'Invalid or expired token',
              error: 'You do not have the appropriate role in GEAR to access GEAR Manager. If you have a business need to edit/add data to the IT Standards list, please request access to GEAR Manager.'
            });
          }
        }
      }
    );
  }
);
app.post('/logout', (req, res) => {
  const headers = req.headers;
  // remove ALL cookies from the response
  const pairs = String(headers.cookie).split(';');
  const cookies = {};
  // parse the cookies into an object
  for (let i = 0; i < pairs.length; i++) {
    const pair = pairs[i].split('=');
    cookies[(pair[0] + '').trim()] = unescape(pair.slice(1).join('='));
  }
  // get the GSAGEARManUN cookie value
  const userName = cookies.GSAGEARManUN;
  // remove ALL cookies from the response
  for (let cookie in cookies) {
    res.clearCookie(cookie);
  }
  res.clearCookie(lifecycleAuth.LIFECYCLE_COOKIE);
  // log the logout to log.event
  const db = mysql.createConnection(dbCredentials);
  db.connect();
  db.query('insert into gear_log.event (Event, User, DTG) values (?, ?, now());', ['GEAR Manager - Logged Out', userName]);
  // send the response with no cookies
  res.status(200).json({ message: 'logged out' });
});
/********************************************************************
3. SAML IDENTITY PROVIDER (IdP) POST-BACK HANDLER (USES INLINE HTML)
********************************************************************/
// Session cookies expire at the next local midnight, matching the GEAR Manager session.
const getSessionCookieOptions = () => {
  const date = new Date();
  date.setTime(date.getTime() + (1 * 24 * 60 * 60 * 1000));
  date.setHours(0, 0, 0, 0);
  const cookieOptions = { httpOnly: true, maxAge: date.getTime() - Date.now() };
  if (process.env.SAML_HOST !== 'localhost') {
    cookieOptions.secure = true;
  }
  return cookieOptions;
};

const sendRedirectToApp = (res, message) => {
  const appRoute = (process.env.SAML_HOST === 'localhost') ? 'http://localhost:3000' : '/#';
  res.send(`
<html>
  <body>
    <em>${message}</em>
    <script>
      const path = localStorage.redirectPath || '';
      delete localStorage.redirectPath;
      localStorage.samlEntryPoint = '${process.env.SAML_ENTRY_POINT}';
      window.location.replace('${appRoute}' + path);
    </script>
  </body>
</html>
`);
};

app.post(samlConfig.path,
  passport.authenticate('saml'),
  (req, res) => {
    const samlProfile = req.user;
    const samlEmail = lifecycleAuth.getSamlEmail(samlProfile);
    const db = mysql.createConnection(dbCredentials);
    db.connect();
    db.query('CALL gear_acl.get_user_perms(?);', [samlProfile.nameID],
      async (err, results, fields) => {
        if (err) {
          // log error returned by get_user_perms() to log.event
          db.query('insert into gear_log.event (Event, User, DTG) values (?, ?, now());', ['GEAR Manager - Login Error', samlProfile.nameID]);
          
          // send the error to the client
          res.status(500);
          res.json({ error: err });
        }
        else {
          let html = ``;
          let userLookupStatus = ``;

          if (results[0].length === 0) {
            // Not a GEAR Manager user: system POCs (and lifecycle admins) still get a
            // questionnaire-only session with no GEAR Manager permissions.
            let canUseLifecycle = false;
            try {
              canUseLifecycle = await lifecycleAuth.canUseLifecycle(samlEmail);
            } catch (lifecycleError) {
              console.error('Failed to check lifecycle questionnaire access:', lifecycleError);
            }
            if (canUseLifecycle) {
              lifecycleAuth.setLifecycleCookie(res, samlEmail, getSessionCookieOptions());
              db.query('insert into gear_log.event (Event, User, DTG) values (?, ?, now());', ['Lifecycle Questionnaire - Successful Login', samlEmail]);
              sendRedirectToApp(res, 'Redirecting to the lifecycle questionnaire...');
              return;
            }


            // log user not found to log.event
            db.query('insert into gear_log.event (Event, User, DTG) values (?, ?, now());', ['GEAR Manager - Unable to Verify User', samlProfile.nameID]);
            
            // Create a more user-friendly error page that redirects back to GEAR Manager
            html = `
<html>
<head>
  <title>Access Denied - GEAR Manager</title>
  <style>
    body { font-family: Arial, sans-serif; margin: 40px; background-color: #f8f9fa; }
    .container { max-width: 600px; margin: 0 auto; background: white; padding: 30px; border-radius: 8px; box-shadow: 0 2px 4px rgba(0,0,0,0.1); }
    .error-header { color: #dc3545; font-size: 24px; margin-bottom: 20px; }
    .error-message { color: #856404; background-color: #fff3cd; padding: 15px; border-radius: 5px; margin: 20px 0; }
    .btn { display: inline-block; padding: 10px 20px; text-decoration: none; border-radius: 5px; margin: 10px 5px; }
    .btn-primary { background-color: #17a2b8; color: white; }
    .btn-secondary { background-color: #6c757d; color: white; }
    .btn:hover { opacity: 0.9; }
  </style>
</head>
<body>
  <div class="container">
    <div class="error-header">
      <i class="fas fa-exclamation-triangle"></i> Access Denied
    </div>
    <div class="error-message">
      <strong>User: ${samlProfile.nameID}</strong><br><br>
      You do not have the appropriate role in GEAR to access GEAR Manager. If you have a business need to edit/add data to the IT Standards list, please request access to GEAR Manager.
    </div>
    <div style="text-align: center;">
      <a href="https://docs.google.com/forms/d/e/1FAIpQLSdmvOEESbKRJ5z4GnOw9hMqWIAI8m5H8I0-tB4zU3mc3aeYPA/viewform?usp=sf_link" class="btn btn-primary" target="_blank">
        Request Access to GEAR Manager
      </a>
      <a href="/#/gear_manager" class="btn btn-secondary">
        Return to GEAR Manager
      </a>
    </div>
  </div>
</body>
</html>`;
            res.status(401);
            res.send(html);
            return false;
          }

          // TODO: (1) DECIDE IF PAYLOAD IS TOO LARGE. (2) IF SO, ADD LOGIC TO QUERY PERMS AS NEEDED
          const jwt = {
            sub: samlProfile.nameID,
            un: results[0][0].Username,
            exp: Math.floor(Date.now() / 1000) + 60 * 60,
            scopes: results[0][0].PERMS,
            auditID: results[0][0].AuditID,
          };

          // sign and create the JWT token for GEAR Manager
          const token = jsonwebtoken.sign(jwt, process.env.SECRET);

          // create the key used to encrypt the API security token
          const key = process.env.SECRET + jwt.exp.toString();

          // encrypt and create the API security token
          const apiToken = CryptoJS.AES.encrypt(`${jwt.auditID}`, key);

          // set the JWT in the database
          db.query('CALL gear_acl.setJwt (?, ?);', [jwt.auditID, `${apiToken}`],
          (err) => {
            if (err) {
              console.log(err);
            }
          });

          // set the redirect path to the admin app root 
          let adminRoute = (process.env.SAML_HOST === 'localhost') ? 'http://localhost:3000' : '/#';

          // create the HTML to redirect to GEAR Manager
          html =
            `
<html>
  <body>
    <em>Redirecting to GEAR Manager...</em>
    <script>
      const path = localStorage.redirectPath || '';
      delete localStorage.redirectPath;
      localStorage.samlEntryPoint = '${process.env.SAML_ENTRY_POINT}';
      window.location.replace('${adminRoute}' + path);
    </script>
  </body>
</html>
`
          
          // Log GEAR Manager login
          db.query('insert into gear_log.event (Event, User, DTG) values (?, ?, now());', ['GEAR Manager - Successful Login', samlProfile.nameID]);

          // set the cookie expiration date
          let date = new Date();
          // set the cookie expiration date to 1 day after today
          date.setTime(date.getTime() + (1 * 24 * 60 * 60 * 1000)); // days * hours * minutes * seconds * milliseconds
          // set the cookie expiration date to 00:00:00
          date.setHours(0, 0, 0, 0);
          // get milliseconds from now to midnight
          let msToMidnight = date.getTime() - Date.now();

          // set the cookie options
          let cookieOptions = { httpOnly : true, maxAge : msToMidnight };

          // set the cookie in the browser
          if (process.env.SAML_HOST !== 'localhost') {
            cookieOptions.secure = true;
          }

          // divide the token into 2 cookies to avoid cookie size limit
          let token1 = token.substring(0, 2000);
          let token2 = token.substring(2000, token.length);

          // set the cookie in the browser
          res.cookie('GSAGEARManTK1', `"${token1}"`, cookieOptions); 
          res.cookie('GSAGEARManTK2', `"${token2}"`, cookieOptions);
          res.cookie('GSAGEARAPIT', `${apiToken}`, cookieOptions); 
          res.cookie('GSAGEARManUN', `${results[0][0].AuditID}`, cookieOptions); 
          res.cookie('samlEntryPoint', `${process.env.SAML_ENTRY_POINT}`, cookieOptions);
          if (samlEmail) {
            lifecycleAuth.setLifecycleCookie(res, samlEmail, cookieOptions);
          }
          
          // send the response
          res.send(html);
        }
      }
    );
  }
);

/*******************************************************************/
//  DONE WITH PASSPORT
/*******************************************************************/

/********************************************************************
REDIRECT ROOT TO GEAR "read only" (aka "angular") app
********************************************************************/
app.get('*', function (req, res) {
  res.setHeader('Cache-Control', 'no-cache');
  res.sendFile(path.join(browserBuildPath, 'index.html'));
});

/********************************************************************
START SERVER
********************************************************************/
const server = http.createServer(app);

server.listen(port, function () {
  console.log('Express server listening on port ' + server.address().port);
})
server.on('error', onError);
server.on('listening', onListening);

/*
 * Internal loopback listener for the AI tool layer.
 *
 * Under IIS/iisnode the main server listens on a named pipe, not a TCP port,
 * so mcp/gear-tools.js has no address it can fetch GEAR's own /api endpoints
 * from. Pointing it at the public hostname does not work either: GSA's
 * certificates are issued by an internal CA that Node does not trust, so TLS
 * verification fails. This opens a second listener for the SAME Express app on
 * a loopback-only TCP port and advertises it via GEAR_INTERNAL_API_PORT.
 *
 * Bound to 127.0.0.1, so it is not reachable off the box. Skipped entirely
 * when the main listener is already TCP (local development) or when
 * GEAR_API_BASE is set explicitly.
*/
if (typeof port === 'string' && !process.env.GEAR_API_BASE) {
  const internalServer = http.createServer(app);
  internalServer.listen(0, '127.0.0.1', () => {
    const internalPort = internalServer.address().port;
    process.env.GEAR_INTERNAL_API_PORT = String(internalPort);
    console.log(
      'Internal API loopback listening on 127.0.0.1:' + internalPort +
      ' (for AI tool layer; main listener is pipe ' + port + ')'
    );
  });
  internalServer.on('error', (err) => {
    // Non-fatal: the site keeps serving, but AI tools will not reach the API.
    console.error(
      'Internal API loopback failed to start (%s). GEAR Assistant tools will be ' +
      'unable to reach the GEAR API; set GEAR_API_BASE to a loopback URL instead.',
      err.message
    );
  });
}

/*
 * Event listener for HTTP server "error" event.
*/
function onError(error) {
  if (error.syscall !== 'listen') {
    throw error;
  }

  var bind = typeof port === 'string'
    ? 'Pipe ' + port
    : 'Port ' + port;

  // handle specific listen errors with friendly messages
  switch (error.code) {
    case 'EACCES':
      console.error(bind + ' requires elevated privileges');
      process.exit(1);
      break;
    case 'EADDRINUSE':
      console.error(bind + ' is already in use');
      process.exit(1);
      break;
    default:
      throw error;
  }
}

/*
 * Event listener for HTTP server "listening" event.
*/
function onListening() {
  var addr = server.address();
  var bind = typeof addr === 'string'
    ? 'pipe ' + addr
    : 'port ' + addr.port;
  console.log('Listening on ' + bind);
}

/*
 * Function to get FISMA info from ServiceNow API
 * everyday at 20:00 Eastern Time
*/
const cron = require('node-cron');
const fetch = require("node-fetch");
let base64 = require('base-64');
let cronCtrl = require("./api/controllers/cron.controller.js")

/* 
cron.schedule('0 20 * * *', () => {
  getData(fismaOptions.url);
});

const fismaOptions = {
  url: 'https://gsatest.servicenowservices.com/api/now/table/u_fisma_poc?sysparm_query=u_gear_idISNOTEMPTY&sysparm_fields=u_gear_id%2C%20u_responsible_sso%2C%20u_name%2C%20u_fed_or_con%2C%20u_fips199_impact_level%2C%20u_atoiato_date%2C%20u_ato_type%2C%20u_renewal_date%2C%20u_complete_assement_for_current_fy%2C%20u_pii%2C%20u_cloud_hosted%2C%20u_clound_server_provider%2C%20u_type_of_service%2C%20u_fisma_system_identifier%2C%20u_inactive_date%2C%20u_active%2C%20u_description%2C%20u_issm.name%2C%20u_issm.email%2C%20u_issm.phone%2C%20u_isso.name%2C%20u_isso.email%2C%20u_isso.phone%2C%20u_isso_2.name%2C%20u_isso_2.email%2C%20u_isso_2.phone%2C%20u_isso_3.name%2C%20u_isso_3.email%2C%20u_isso_3.phone%2C%20u_isso_4.name%2C%20u_isso_4.email%2C%20u_isso_4.phone%2C%20u_system_owner%20u_system_owner.email%2C%20u_system_owner.phone%2C%20u_contracting_officer_1%2C%20u_contracting_officer_1.email%2C%20u_contracting_officer_1.phone%2C%20u_contracting_officer_2%2C%20u_contracting_officer_2.email%2C%20u_contracting_officer_2.phone%2C%20u_contracting_officer_representative_1.name%2C%20u_contracting_officer_representative_1.email%2C%20u_contracting_officer_representative_1.phone%2C%20u_contracting_officer_representative_2.name%2C%20u_contracting_officer_representative_2.email%2C%20u_contracting_officer_representative_2.phone%2C%20u_primary_artifact_name%2C%20u_primary_artifact_url%2C%20u_goverment_wide_shared_service%2C%20u_systemlevel%2C%20u_fisma_reportable%2C%20u_authorizing_official.name%2C%20u_authorizing_official.email%2C%20u_authorizing_official.phone',
  auth: {
    username: process.env.FISMA_UN,
    password: process.env.FISMA_PW
  }
};

const getData = async url => {
  try {
    const response = await fetch(url, {
      method: 'GET',
      headers: {
        "Content-Type": "application/json",
        "Accept": "application/json",
        "Authorization": `Basic ${base64.encode(`${fismaOptions.auth.username}:${fismaOptions.auth.password}`)}`
      }
    })
    var json = await response.json();
    putData(json.result);

  } catch (error) {
    console.log(error);
    return;
  }
};

const putData = async data => {
  try {
    const response = await fetch('http://localhost:3000/api/fisma/update', {
      method: 'PUT',
      headers: {
        "Content-Type": "application/json"
      },
      body: JSON.stringify(data)
    })
    var json = await response.json();
  } catch (error) {
    console.log(error);
  };
}; */

// -------------------------------------------------------------------------------------------------
// Function to create POC csv file every Wednesday at 4:00 AM ET and place the file into scripts/pocs
if (process.env.POC_CSV_CRON) {
  cron.schedule(process.env.POC_CSV_CRON, async () => {
    await pocCsvJobHandler.runPocCsvJob();
  });
} else {
  console.warn('POC_CSV_CRON env variable not set — skipping cron job.');
}
// -------------------------------------------------------------------------------------------------

// -------------------------------------------------------------------------------------------------
// Function to load POC data every Wednesday at 5:00 AM ET from the csv file in scripts/pocs
const { consoleTestResultHandler } = require('tslint/lib/test.js');
if (process.env.POC_CRON) {
  cron.schedule(process.env.POC_CRON, async () => { //PRODUCTION
    await pocJobHandler.runPocJob();
  });
} else {
  console.warn('POC_CRON env variable not set — skipping cron job.');
}

// -------------------------------------------------------------------------------------------------
// Function to Insert calculated cloud adoption rate based on obj_fisma_archer data every day at 10:20 PM ET
if (process.env.CLOUD_ADOPTION_CRON) {
  cron.schedule(process.env.CLOUD_ADOPTION_CRON, async () => { //PRODUCTION
    await cloudJobHandler.runCloudAdoptionJob();
  });
} else {
  console.warn('CLOUD_ADOPTION_CRON env variable not set — skipping cron job.');
}

// -------------------------------------------------------------------------------------------------
// CRON JOB: Google Sheets API - Update All Related Records (runs every weekday at 11:00 PM)
if (process.env.RECORDS_CRON) {
  cron.schedule(process.env.RECORDS_CRON, async () => { 
    await googleApiService.saveToken().catch(console.error);
    await cronCtrl.runUpdateAllRelatedRecordsJob();
  });
} else {
  console.warn('RECORDS_CRON env variable not set — skipping cron job.');
}

// CRON JOB: FISMA data -> Google Sheets
if (process.env.FISMA_SHEET_CRON) {
  cron.schedule(process.env.FISMA_SHEET_CRON, async () => {
    await cronCtrl.runFismaSheetJob();
  });
} else {
  console.warn('FISMA_SHEET_CRON env variable not set — skipping cron job.');
}
/* 
// -------------------------------------------------------------------------------------------------
// CRON JOB: Tech Catalog Daily Import
// (runs DAILY at 12:01 AM)
cron.schedule(process.env.TECH_CATALOG_CRON1, () => { 
  cronCtrl.runTechCatalogImportJob();
});

// (runs SUNDAY AFTERNOON at 2:01 PM)
cron.schedule(process.env.TECH_CATALOG_CRON2, () => { 
  cronCtrl.runTechCatalogImportJob();
});
// -------------------------------------------------------------------------------------------------
*/
// CRON JOB: Touchpoints API - Update Websites (runs every day at 11:05 PM)
if (process.env.TOUCHPOINTS_CRON) {
  cron.schedule(process.env.TOUCHPOINTS_CRON, async () => { 
    await tpiJobHandler.runTouchpointImportJob();
  });
} else {
  console.warn('TOUCHPOINTS_CRON env variable not set — skipping cron job.');
}

// -------------------------------------------------------------------------------------------------
// CRON JOBS: GEAR Assistant semantic search index (see mcp/embedding-pipeline.js)
//
// Two schedules with different jobs:
//   EMBEDDING_DELTA_CRON    — every few minutes. Hashes searchable text and
//     re-embeds only changed records, so edits made during the day (e.g. an IT
//     standard's approval status) are searchable within minutes.
//   EMBEDDING_REBUILD_CRON  — nightly, after the data loaders above finish.
//     Re-embeds everything into a staging table and swaps it in, reconciling
//     anything the delta sweep could not detect.
//
// Both are no-ops unless GEAR_SEMANTIC_SEARCH=true.
if (process.env.GEAR_SEMANTIC_SEARCH === 'true') {
  const embeddingPipeline = require('./mcp/embedding-pipeline.js');

  if (process.env.EMBEDDING_DELTA_CRON) {
    cron.schedule(process.env.EMBEDDING_DELTA_CRON, async () => {
      await embeddingPipeline.runDeltaRefresh();
    });
  } else {
    console.warn('EMBEDDING_DELTA_CRON env variable not set — skipping cron job.');
  }

  if (process.env.EMBEDDING_REBUILD_CRON) {
    cron.schedule(process.env.EMBEDDING_REBUILD_CRON, async () => {
      await embeddingPipeline.runFullRebuild();
    });
  } else {
    console.warn('EMBEDDING_REBUILD_CRON env variable not set — skipping cron job.');
  }
} else {
  console.warn('GEAR_SEMANTIC_SEARCH is not "true" — semantic search disabled, embedding cron jobs skipped.');
}