import {Injectable, EventEmitter} from '@angular/core';
import {formatDate, Location} from '@angular/common';
import {Subscription} from 'rxjs/internal/Subscription';
import {Router} from '@angular/router';

import {Globals} from '@common/globals';

import { HttpClient } from '@angular/common/http';
import { set } from 'd3';
import { BehaviorSubject } from 'rxjs';
import { DataDictionary } from '@api/models/data-dictionary.model';

// Declare jQuery symbol
declare var $: any;

@Injectable({
  providedIn: 'root'
})
export class SharedService {
  public static readonly COOKIE_EXPIRE_HOURS = 12;

  // Sidebar Toggle Service
  toggleEmitter = new EventEmitter();
  toggleSub: Subscription;

  // Forms Emitter
  capabilityFormEmitter = new EventEmitter();
  capabilityFormSub: Subscription;

  itStandardsFormEmitter = new EventEmitter();
  itStandardsFormSub: Subscription;

  recordFormEmitter = new EventEmitter();
  recordFormSub: Subscription;

  systemFormEmitter = new EventEmitter();
  systemFormSub: Subscription;

  websiteFormEmitter = new EventEmitter();
  websiteFormSub: Subscription;

  public sidebarVisible: BehaviorSubject<boolean> = new BehaviorSubject(false);

  constructor(
    private globals: Globals,
    private location: Location,
    private router: Router,
    private http: HttpClient
    ) {
  }

  public openSidebar() {
    this.sidebarVisible.next(true);
  }

  public closeSidebar() {
    this.sidebarVisible.next(false);
  }

  // File Name Formatting
  public fileNameFmt(name: string): string {
    // Append current date time to filename
    var currentDate = formatDate(Date.now(), 'MMM_dd_yyyy-HH_mm', 'en-US');
    return name + '-' + currentDate;
  };

  // Format Internal URLs (without hash)
  public internalURLFmt(url: string): string {
    return this.location.prepareExternalUrl(url).replace('#', '');
  };

  // Find value of Item in Array by Key (ID by default, else value of specified field)
  findInArray(array: any[], arrayKey: string, searchItem: any, field: string = null) {
    var result: any = array.find(element => element[arrayKey] === searchItem);

    if (result) {
      if (field) return result[field];
      else return result.ID;
    }
    ;
  };

  // Have to render POC info separately as anchor links dont work with ngFor
  renderPOCInfoList(pocString: string) {
    let POCs = this.splitPOCInfo(pocString)
    let html = ''

    POCs.forEach(p => {
      html += `<li>
        <a href="https://mail.google.com/mail/?view=cm&fs=1&tf=1&to=${p.email}" target="_blank"
          rel="noopener">${p.name}</a>`;

      if (p.org) html += `, ${p.org}`;
      else html += ", No Org Provided";
      html += "</li>";
    });
    return html;
  }

  // Split POC info when multiple are given in a field
  splitPOCInfo(p) {
    var pocs = null;
    var pocObjs = [];

    if (p) {
      pocs = p.split(';');

      pocs = pocs.map((poc, tmpObj) => {
        let pieces = poc.split(', ');

        tmpObj = {
          name: pieces[0],
          email: pieces[1],
          org: pieces[2]
        }
        pocObjs.push(tmpObj);
      })
    }

    return pocObjs;
  }

  private cookiesVerified: boolean = false;

  // JWT Handling
  //// Set JWT on log in to be tracked when checking for authentication
  public setJWTonLogIn(): void {
    this.verifyCookies();
  }

  verifyCookies() : void {
    if (this.cookiesVerified) {
      return;
    }
    // Mark in-flight immediately so concurrent page-init calls don't each fire
    // a separate request while the first one is still pending.
    this.cookiesVerified = true;
    //console.log('requesting cookies...'); // debug
    this.http.get('/verify', {
      headers: {
        'Content-Type': 'application/json'
      },
    })
    .subscribe(response => {
      //console.log('verifying cookies response: ', response); // debug
      const cookies : any = response;
      try {
        if (cookies.GSAGEARAPIT && cookies.GSAGEARManUN) {
          //console.log('GEAR Manager cookie found in response', cookies); // debug
          // Set JWT in globals
          this.globals.jwtToken = cookies.GSAGEARAPIT;
          this.globals.authUser = cookies.GSAGEARManUN;
          this.globals.apiToken = cookies.GSAGEARAPIT;
          // Show logged in banner
          $('#loggedIn').toast('show');
        } else {
          //console.log('GEAR Manager cookie NOT found in response: ', cookies); // debug
          this.globals.jwtToken = '';
          this.globals.authUser = '';
          this.globals.apiToken = '';
        }
      } catch (error) {
        console.error('An error occurred while /verify response: ', error);
        //console.log('Error Response: ', cookies); // debug
      }
    }
    , error => {
      // Reset so a real retry can happen if the server was temporarily unavailable
      this.cookiesVerified = false;
      console.error('An error occurred while verifying cookies', error);
    });
  }

  //// Check if user is authenticated to GEAR Manager
  public get loggedIn(): boolean {
    if (this.globals.jwtToken === "" || this.globals.jwtToken === null ||
        this.globals.apiToken === "" || this.globals.apiToken === null || 
        this.globals.authUser === "" || this.globals.authUser === null) {
      return false;
    }

    if (this.globals.jwtToken/* === localStorage.getItem('jwt')*/ &&
        this.globals.authUser/* === localStorage.getItem('user')*/ &&
        this.globals.apiToken/* === localStorage.getItem('apiToken')*/) {
      return true;
    }

    return false;
  };

  //// Get Authenticated Username
  public get authUser(): string {
    return this.globals.authUser;
  };

  //// Set Redirect Path to come back to page after GEAR Manager login
  public setRedirectPath(): void {
    localStorage.setItem('redirectPath', this.router.url);
    this.router.navigate(['/gear_manager']);
  };

  //// Remove JWT and show log out banner when logging out of GEAR Manager
  public logoutManager() {
    // remove cookies
    this.http.post('/logout', {
      headers: {
        'Content-Type': 'application/json'
      },
    })
    .subscribe(response => {
      const cookies : any = response;
      if (cookies.GSAGEARAPIT || cookies.GSAGEARManUN) {
        console.error('Logout failed to complete');
      } else {
        //console.log('Logout SUCESS:', cookies); // debug
        // remove globals
        this.globals.jwtToken = '';
        this.globals.authUser = '';
        this.globals.apiToken = '';
        // show logged out banner
        $('#loggedOut').toast('show');
      }
    }, error => {
      console.error('An error occurred while logging out Gear Manager', error); 
    });
  };


  // Table Data Formatters
  //// Fiscal Year Breakdown
  public FYFormatter(value, row, index, field) {
    var appTime = row.AppTime;
    var re = new RegExp(field + ", ([BDEIMT123]{1,3});?");
    var match = re.exec(appTime);
    var finalVal = undefined;

    if (match != null) {  // Did it match?
      finalVal = match[1];
    }
    return finalVal;
  };

  //// Systems
  public systemFormatter(value, row, index, field) {
    var finalVal = value;

    if (value == '' || value == undefined) {
      finalVal = "N/A"
    }
    ;

    return finalVal;
  };

  //// Related Artifacts
  public relArtifactsFormatter(value, row, index, field) {
    var artifacts = value;
    var artLinks = [];

    if (artifacts) {
      var arts = artifacts.split(';');

      arts = arts.map((artifact, tmpObj) => {
        let pieces = artifact.split(',');
        let linkStr = `<a target="_blank" rel="noopener" href="${pieces[1]}">${pieces[0]}</a>`

        artLinks.push(linkStr);
      })
    }

    return artLinks.join('<br>');
  };

  //// File Link
  public linksFormatter(value, row, index, field) {
    if (value) return `<a target="_blank" rel="noopener" href="${value}">Link</a>`;
  };

  public linkFormatter(value) {
    if (value) return `<a target="_blank" rel="noopener" href="${value}">${value}</a>`;
  }

  //// Date
  public dateFormatter(value, row, index, field) {
    const date = new Date(value);
    if (value) return date.toLocaleDateString();
    else return '-';
  };


  //// Non ISO Dates
  public utcDateFormatter(value) {
    if(value) {
      let d = new Date(value);
      let day = d.getUTCDate();
      let month = d.getUTCMonth() + 1; // month range is 0-11
      let year = d.getUTCFullYear();

      return `${month}/${day}/${year}`;
    }
  }

  //// Email
  public emailFormatter(value, row, index, field) {
    return `<a href="https://mail.google.com/mail/?view=cm&fs=1&to=${value}" target="_blank" rel="noopener">${value}</a>`
  };

  //// POC Name
  public pocStringNameFormatter(value, row, index, field) {
    let names = [];
    let pocs = value.split(':')[1];  // Retrieve POC after colon
    pocs = pocs.split('; ');  // Retrieve POC after colon
    for (let i = 0; i < pocs.length; i++) {
      let singleName = pocs[i].split(', ')[0];
      if (singleName != '') names.push(singleName);  // Add only if there is a name
    }

    if (names.length === 0) return null;
    else return names.join(', ');
  };

  //// None Provided
  public noneProvidedFormatter(value, row, index, field) {
    if (!value) return 'None Provided';
    else return value;
  };

  //// Description formattter
  public formatDescription(value: any, row: any) {
    if (!value) return '';
    const cleaned = String(value).replace(/[\r\n]+/g, ' ');
    return '<span class="description-wrap">' + cleaned + '</span>';
  };
  public formatDescriptionShorter(value: any, row: any) {
    if (!value) return '';
    const cleaned = String(value).replace(/[\r\n]+/g, ' ');
    return '<span class="description-wrap-short">' + cleaned + '</span>';
  };
  public formatDescriptionLite(value: any, row: any) {
    if (!value) return '-';
    const cleaned = String(value).replace(/[\r\n]+/g, ' ');
    return '<span class="description-wrap-lite">' + cleaned + '</span>';
  };

  //// Status Formatter
  private static readonly STATUS_TOOLTIPS: Record<string, string> = {
    'Approved': 'IT Standards status — software that has been reviewed and authorized for use at the Agency by IT Security.',
    'Approved with conditions': 'IT Standards status — software authorized for use under specific conditions defined by IT Security.',
    'Denied': 'IT Standards status — software that has been reviewed and is not authorized for use at the Agency.',
    'Retired': 'IT Standards status — software that was previously approved but is no longer authorized for use.',
    'Pilot': 'IT Standards status — software currently under evaluation for potential Agency-wide approval.',
    'Not yet submitted': 'IT Standards status — software that has not yet been submitted for an IT Security review.',
    'Active': 'FISMA status — a system actively monitored and reported on in the Agency\'s FISMA inventory.',
    'Inactive': 'FISMA status — a system no longer actively monitored or maintained in the Agency\'s FISMA inventory.',
    'production': 'Website status — the site is live and accessible to end users in the production environment.',
    'staging': 'Website status — the site is in a pre-production staging environment and not yet publicly released.',
  };

  public formatStatus(value: any, row: any) {
    if(!value) return '-';
    const tooltip = SharedService.STATUS_TOOLTIPS[value] ?? '';
    const titleAttr = tooltip ? ` title="${tooltip}"` : '';
    if(value === 'Approved' || value === 'Active' || value === 'production') return `<span class="table-status-badge-green"${titleAttr}>${value}</span>`;
    else if(value === 'Pilot' || value === 'Not yet submitted' || value === 'staging' || value === 'Approved with conditions') return `<span class="table-status-badge-yellow"${titleAttr}>${value}</span>`;
    else return `<span class="table-status-badge-red"${titleAttr}>${value}</span>`;
  }

  //// Deployment Type Formatter
  public formatDeploymentType(value: any, row: any) {
    if (!value) return '-';
    const getIcon = (type: string) => {
      if (type === 'Desktop') return 'fas fa-desktop';
      if (type === 'Mobile') return 'fas fa-mobile-alt';
      if (type === 'Server') return 'fas fa-server';
      return 'fas fa-keyboard';
    };
    return String(value).split(', ')
      .map(t => t.trim())
      .filter(t => t)
      .map(t => `<span><i class="${getIcon(t)}"></i> ${t}</span>`)
      .join('<br>');
  }

    //// Approved Versions Formatter
    public formatApprovedVersions(value: any, row: any) {
      if(!value) return '-';
      else return value;
    }

  //// TRM Category Formatter
  // Expects '|'-separated entries of "Domain > Area > Name" (see get_it-standards_recent.sql)
  public formatTrmCategories(value: any, row: any) {
    if (!value) return '-';
    const escapeHtml = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
    const maxChips = 2;

    const paths = String(value).split('|').filter(e => e.trim()).map(entry =>
      // Areas repeat their name at the Area and Name levels, so collapse duplicates
      entry.split(' > ').map(p => p.trim()).filter((p, i, arr) => p && p !== arr[i - 1])
    );
    // Drop parent Domains/Areas when a more specific TRM beneath them is also assigned
    const entries = paths
      .filter(p => !paths.some(other => other.length > p.length && p.every((part, i) => other[i] === part)))
      .map(p => ({ label: p[p.length - 1], path: p.join(' › ') }));
    if (!entries.length) return '-';

    const chips = entries.slice(0, maxChips)
      .map(e => `<span class="trm-category-chip" title="${escapeHtml(e.path)}">${escapeHtml(e.label)}</span>`);

    const hidden = entries.slice(maxChips);
    if (hidden.length) {
      const hiddenTitle = escapeHtml(hidden.map(e => e.path).join('\n'));
      chips.push(`<span class="trm-category-chip trm-category-chip-more" title="${hiddenTitle}">+${hidden.length} more</span>`);
    }

    return `<span class="trm-category-chips">${chips.join('')}</span>`;
  }

  //// OS & App Bundle formatter
  public csvFormatter(value: any, row: any) {
    if(value) {
      let output = '';

      const separatedValues = value.split(', ');
      for(let i = 0; i < separatedValues.length; i++) {
        output += `<p>${separatedValues[i]}</p>`;
      }

      return output;
    }
    return '-';
  }

  // Set Forms Default
  public setCapabilityForm() {
    this.capabilityFormEmitter.emit();
  };

  public setITStandardsForm() {
    this.itStandardsFormEmitter.emit();
  };

  public setRecordForm() {
    this.recordFormEmitter.emit();
  };

  public setSystemForm() {
    this.systemFormEmitter.emit();
  };

  public setWebsiteForm() {
    this.websiteFormEmitter.emit();
  };

  // Only include the core URL path and no parameters
  public coreURL(url) {
    var re = new RegExp(/^\/\w*(?=\/\d*|$)/);
    var match = re.exec(url);
    return match[0];
  };

  // Change URL back without ID
  public removeIDfromURL() {
    var truncatedURL = this.coreURL(this.router.url);
    this.location.replaceState(truncatedURL);
  };

  //Change URL to include ID when clicking on a table item
  public addIDtoURL(row, IDname) {
    var normalizedURL = this.coreURL(this.router.url);
    this.location.replaceState(`${normalizedURL}/${row[IDname]}`);
  };

  // Cookie helpers delegate to CookieService
  public enableStickyHeader(tableComponentId: string, closestScrollableClass: string = '.content-body') {
    $('#'+tableComponentId).floatThead({
      responsiveContainer: function($table) {
        return $table.closest(closestScrollableClass);
      },
      top: 67 // top navbar offset
    });
  }

  public disableStickyHeader(tableComponentId: string) {
    $('#'+tableComponentId).floatThead('destroy');
  }

  public getTooltip (attrDefinitions: DataDictionary[], name: string): string {
    const def = attrDefinitions.find(def => def.Term === name);
    if(def){
      return this.buildTooltip(def);
    }
    return '';
  }

  // Builds the helper text displayed in tooltips. When a data source is
  // available a bold "Data source:" label (in light gray) is shown followed by
  // the value, then a blank line, then a bold "Definition:" label followed by
  // the term definition. The labels are bold/light-gray while the values use
  // the default tooltip text color. The returned string contains HTML, so it
  // must be rendered with a tooltip that allows HTML (e.g. pTooltip with
  // [escape]="false").
  private buildTooltip (def: DataDictionary): string {
    const definition = this.escapeHtml(def.TermDefinition || '');
    const definitionLine = `<strong class="tooltip-label">Definition:</strong> ${definition}`;
    if (def.DataSource) {
      const dataSource = this.escapeHtml(def.DataSource);
      return `<strong class="tooltip-label">Data source:</strong> ${dataSource}<br><br>${definitionLine}`;
    }
    return definitionLine;
  }

  private escapeHtml (value: string): string {
    return value
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }
}