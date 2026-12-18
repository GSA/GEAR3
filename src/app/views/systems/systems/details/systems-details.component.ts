import { Component, OnInit } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { System } from '@api/models/systems.model';
import { TIME } from '@api/models/systime.model';
import { Column } from '@common/table-classes';
import { SystemTimeColumns } from '@common/table-columns/system-time';
import { RelatedCapabilitiesColumns } from '@common/table-columns/related-capabilities';
import { ApiService } from '@services/apis/api.service';
import { SharedService } from '@services/shared/shared.service';
import { TableService } from '@services/tables/table.service';
import { PreviousRouteService } from '@services/previous-route/previous-route.service';
import { RelatedTechnologiesColumns } from '@common/table-columns/related-technologies';
import { RecordsColumns } from '@common/table-columns/records';
import { WebsitesColumns } from '@common/table-columns/websites';
import { RelatedSystemsCols } from '@common/table-columns/related-systems';
import { Capability } from '@api/models/capabilities.model';
import { ITStandards } from '@api/models/it-standards.model';
import { Record } from '@api/models/records.model';
import { Website } from '@api/models/websites.model';
import { DataDictionary } from '@api/models/data-dictionary.model';
import { forkJoin } from 'rxjs';

@Component({
    selector: 'systems-details',
    templateUrl: './systems-details.component.html',
    styleUrls: ['./systems-details.component.scss'],
    standalone: false
})
export class SystemsDetailsComponent implements OnInit {

  STATUS_STATES = {
    active: 'Active',
    inactive: 'Inactive'
  };

  public systemId: number = null;
  public detailsData: System;
  public isDataReady: boolean = false;
  public showIssoBanner: boolean = true;
  public systemTimeData: TIME[] = [];
  public sysCapabilitiesData: Capability[] = [];
  public sysTechnologiesData: ITStandards[] = [];
  public sysRecordsData: Record[] = [];
  public sysWebsitesData: Website[] = [];
  public sysSubsystemsData: System[] = [];

  public isOverviewTabActive: boolean = true;
  public isBusinessTabActive: boolean = false;
  public isTechnicalTabActive: boolean = false;
  public isRecordsTabActive: boolean = false;
  public isWebsitesTabActive: boolean = false;
  public isSubsystemsTabActive: boolean = false;

  public systemTimeCols: Column[] = SystemTimeColumns;
  public relatedCapabilitiesCols: Column[] = RelatedCapabilitiesColumns;
  public relatedTechnologyCols: Column[] = RelatedTechnologiesColumns;
  public recordsCols: Column[] = RecordsColumns;
  public websiteCols: Column[] = WebsitesColumns;
  public relatedSystemsCols: Column[] = RelatedSystemsCols;

  public attrDefinitions = <DataDictionary[]>[];
  public capabilitiesAttrDefinitions = <DataDictionary[]>[];
  public timeAttrDefinitions = <DataDictionary[]>[];
  public technologyAttrDefinitions = <DataDictionary[]>[];
  public recordsAttrDefinitions = <DataDictionary[]>[];
  public websitesAttrDefinitions = <DataDictionary[]>[];

  public splitPOCs: any = {};
  public issoEmail: string = '';

  constructor(
    private route: ActivatedRoute,
    private router: Router,
    private apiService: ApiService,
    private sharedService: SharedService,
    public tableService: TableService,
    private previousRouteService: PreviousRouteService
  ) {
  }

  public ngOnInit(): void {
    this.route.paramMap.subscribe(params => {
      this.resetDetailsState();
      this.systemId = +params.get('sysID');

      forkJoin([
        this.apiService.getDataDictionaryByReportName('Business Systems'),
        this.apiService.getOneSys(this.systemId),
        this.apiService.getSysTIME(this.systemId),
        this.apiService.getSysCapabilities(this.systemId),
        this.apiService.getSysITStandards(this.systemId),
        this.apiService.getSysRecords(this.systemId),
        this.apiService.getSysWebsites(this.systemId),
        this.apiService.getSysSubsystems(this.systemId),
        this.apiService.getRecords(),
        this.apiService.getWebsites(),
        this.apiService.getDataDictionaryByReportName('Business Capabilities'),
        this.apiService.getDataDictionaryByReportName('TIME Report'),
        this.apiService.getDataDictionaryByReportName('IT Standards List'),
        this.apiService.getDataDictionaryByReportName('Records Management'),
        this.apiService.getDataDictionaryByReportName('GSA Websites'),
        this.apiService.getDataDictionaryByReportName('TRM')
      ]).subscribe({
        next: ([
          dataDictionaryBS,
          systemDetails,
          systemTIME,
          systemCapabilities,
          systemITStandards,
          systemRecords,
          systemWebsites,
          systemSubsystems,
          records,
          websites,
          dataDictionaryCapabilities,
          dataDictionaryTime,
          dataDictionaryTechnology,
          dataDictionaryRecords,
          dataDictionaryWebsites,
          dataDictionaryTrm
        ]) => {
          this.attrDefinitions = dataDictionaryBS;
          this.capabilitiesAttrDefinitions = dataDictionaryCapabilities;
          this.timeAttrDefinitions = dataDictionaryTime;
          this.technologyAttrDefinitions = dataDictionaryTechnology;
          this.recordsAttrDefinitions = dataDictionaryRecords;
          this.websitesAttrDefinitions = dataDictionaryWebsites;
          this.relatedTechnologyCols = this.buildRelatedTechnologyCols(dataDictionaryTechnology, dataDictionaryTrm);
          this.detailsData = systemDetails;
          this.previousRouteService.setCurrentPageTitle(systemDetails.Name);
          this.systemTimeData = systemTIME;
          this.sysCapabilitiesData = systemCapabilities;
          this.sysTechnologiesData = systemITStandards;

          const recordIds = new Set(systemRecords.map(({ obj_records_Id }) => obj_records_Id));
          this.sysRecordsData = records.filter(({ Rec_ID }) => recordIds.has(Rec_ID));

          const websiteIds = new Set(systemWebsites.map(({ obj_websites_Id }) => obj_websites_Id));
          this.sysWebsitesData = websites.filter(({ website_id }) => websiteIds.has(parseInt(website_id)));

          this.sysSubsystemsData = systemSubsystems;

          this.splitPOCs = this.splitPOCInfo(this.detailsData.POC);
          this.issoEmail = this.getFirstIssoEmail(this.detailsData.ISSO);
        },
        error: (err) => console.log('Failed to load page data', err),
        complete: () => this.isDataReady = true
      });




      // this.apiService.getDataDictionaryByReportName('Business Systems').subscribe(defs => {
      //   this.attrDefinitions = defs;
      // });

      // this.apiService.getOneSys(this.systemId).subscribe(s => {
      //   this.detailsData = s;
      //   this.isDataReady = true;
      // });

      // this.apiService.getSysTIME(this.systemId).subscribe(sysTime => {
      //   this.systemTimeData = sysTime;
      // });

      // this.apiService.getSysCapabilities(this.systemId).subscribe(sysCaps => {
      //   this.sysCapabilitiesData = sysCaps
      // });

      // this.apiService.getSysITStandards(this.systemId).subscribe(sysTech => {
      //   this.sysTechnologiesData = sysTech;
      // });

      // this.apiService.getSysRecords(this.systemId).subscribe((mappings: any[]) => {
      //   this.apiService.getRecords().subscribe((records: any[]) => {
      //     const recordIds = new Set(mappings.map(({ obj_records_Id }) => obj_records_Id));
      //     this.sysRecordsData = records.filter(({ Rec_ID }) => recordIds.has(parseInt(Rec_ID)));
      //   });
      // });

      // this.apiService.getSysWebsites(this.systemId).subscribe((mappings: any[]) => {
      //   this.apiService.getWebsites().subscribe((websites: any[]) => {
      //     const websiteIds = new Set(mappings.map(({ obj_websites_Id }) => obj_websites_Id));
      //     this.sysWebsitesData = websites.filter(({ website_id }) => websiteIds.has(parseInt(website_id)));
      //   });
      // });

    });
  }

  private resetDetailsState(): void {
    this.isDataReady = false;

    this.isOverviewTabActive = true;
    this.isBusinessTabActive = false;
    this.isTechnicalTabActive = false;
    this.isRecordsTabActive = false;
    this.isWebsitesTabActive = false;
    this.isSubsystemsTabActive = false;

    this.systemTimeData = [];
    this.sysCapabilitiesData = [];
    this.sysTechnologiesData = [];
    this.sysRecordsData = [];
    this.sysWebsitesData = [];
    this.sysSubsystemsData = [];
  }

  public getStatusClass(status: string): string {
    if(status === this.STATUS_STATES.active) {
      return 'status-green';
    } else if(status === this.STATUS_STATES.inactive) {
      return 'status-red';
    } else {
      return 'status-yellow';
    }
  }

  public onTabClick(tabName: string, event: Event): void {
    event.preventDefault();
    switch (tabName) {
      case 'overview':
        this.isOverviewTabActive = true;
        this.isBusinessTabActive = false;
        this.isTechnicalTabActive = false;
        this.isRecordsTabActive = false;
        this.isWebsitesTabActive = false;
        this.isSubsystemsTabActive = false;
        break;
      case 'business':
        this.isOverviewTabActive = false;
        this.isBusinessTabActive = true;
        this.isTechnicalTabActive = false;
        this.isRecordsTabActive = false;
        this.isWebsitesTabActive = false;
        this.isSubsystemsTabActive = false;
        break;
      case 'technical':
        this.isOverviewTabActive = false;
        this.isBusinessTabActive = false;
        this.isTechnicalTabActive = true;
        this.isRecordsTabActive = false;
        this.isWebsitesTabActive = false;
        this.isSubsystemsTabActive = false;
        break;
      case 'records':
        this.isOverviewTabActive = false;
        this.isBusinessTabActive = false;
        this.isTechnicalTabActive = false;
        this.isRecordsTabActive = true;
        this.isWebsitesTabActive = false;
        this.isSubsystemsTabActive = false;
        break;
      case 'websites':
        this.isOverviewTabActive = false;
        this.isBusinessTabActive = false;
        this.isTechnicalTabActive = false;
        this.isRecordsTabActive = false;
        this.isWebsitesTabActive = true;
        this.isSubsystemsTabActive = false;
        break;
      case 'subsystems':
        this.isOverviewTabActive = false;
        this.isBusinessTabActive = false;
        this.isTechnicalTabActive = false;
        this.isRecordsTabActive = false;
        this.isWebsitesTabActive = false;
        this.isSubsystemsTabActive = true;
        break;
      default:
        break;
    }
  }

  public getRelatedArtifacts(): string {
    return this.tableService.renderRelArtifacts(this.detailsData.RelatedArtifacts);
  }

  public getPOCList(): any[] {
    return this.tableService.renderPOCInfoTable(this.detailsData.POC);
  }

  public getTimeQuestionnaireButtonText(): string {
    const currentMonth = new Date().getMonth() + 1;
    let fyYear = '';
    if(currentMonth >= 10) {
      fyYear = (new Date().getFullYear() + 1).toString().slice(-2);
    } else {
      fyYear = (new Date().getFullYear()).toString().slice(-2);
    }
    return `Complete your system's TIME lifecycle questionnaire for FY${fyYear}`;
  }

  public onTimeButtonClick(): void {
    this.router.navigate(['/systems_lifecycle', this.detailsData.ID], {
      queryParams: { fromPrevious: this.detailsData.Name }
    });
  }

  public getTooltip (name: string): string {
    return this.sharedService.getTooltip(this.attrDefinitions, name);
  }

  // The Related Technology table headers don't match the data dictionary Terms
  // for the 'IT Standards List' report, so set an explicit titleTooltip on each
  // column using the correct Term (matching the IT Standards report). The
  // "Software Category" column's definition lives in the 'TRM' report under the
  // "Technology Category Report" term.
  private buildRelatedTechnologyCols(techDefs: DataDictionary[], trmDefs: DataDictionary[]): Column[] {
    const termByField: { [field: string]: string } = {
      Name: 'IT Standard Name',
      Description: 'Description',
      Fedramp: 'FedRAMP',
      OpenSource: 'Open Source',
      RITM: 'Requested Item (RITM)'
    };
    return RelatedTechnologiesColumns.map(col => {
      if (col.field === 'Category') {
        return { ...col, titleTooltip: this.sharedService.getTooltip(trmDefs, 'Technology Category Report') };
      }
      const term = termByField[col.field];
      if (term) {
        return { ...col, titleTooltip: this.sharedService.getTooltip(techDefs, term) };
      }
      return { ...col };
    });
  }

    public editSystem(): void {
    this.router.navigate(['systems_manager', this.detailsData.ID]);
  }

  public isLoggedIn(): boolean {
    return this.sharedService.loggedIn;
  }

  private splitPOCInfo(p) {
    let poc = null;
    let poc1 = null;
    let pocs = [];

    if (p) {
      poc1 = p.split('*');
      poc1 = poc1.map((poctype, tmpObj) => {
        poctype = poctype.split(':');
        poc = poctype[1].split('; ');
        for (var i = 0; i < poc.length; i++) {
          var pieces = poc[i].split(',');
          tmpObj = null;
          if (pieces[0] !== ''){
            tmpObj = {
              type: poctype[0],
              name: pieces[0]?.trim(),
              email: pieces[1]?.trim(),
              phone: pieces[2]?.trim(),
              orgCode: pieces[3]?.trim(),
              orgName: pieces[4]?.trim()
            };
            pocs.push(tmpObj);
      }
          
        }
      });
    }
    return pocs;
  }

  private getFirstIssoEmail(issoData: string): string {
    if (!issoData) {
      return '';
    }
    const pocs = this.splitPOCInfo(issoData);
    return pocs.length > 0 ? pocs[0].email : '';
  }

  public onCapRowClick(data: Capability): void {
    this.router.navigate(['/capabilities', data.ID], {
      queryParams: { fromPrevious: this.detailsData.Name }
    });
  }

  public onTimeRowClick(data: TIME): void {
    this.router.navigate(['/systems_TIME', data.Id], {
      queryParams: { fromPrevious: this.detailsData.Name }
    });
  }

  public onRelatedTechRowClick(data: ITStandards): void {
    this.router.navigate(['/it_standards', data.ID], {
      queryParams: { fromPrevious: this.detailsData.Name }
    });
  }

  public onRelatedRecordsRowClick(data: Record): void {
    this.router.navigate(['/records_mgmt', data.Rec_ID], {
      queryParams: { fromPrevious: this.detailsData.Name }
    });
  }

  public onRelatedWebsitesRowClick(data: Website): void {
    this.router.navigate(['/websites', data.website_id], {
      queryParams: { fromPrevious: this.detailsData.Name }
    });
  }

  public onRelatedSubsystemsRowClick(data: System): void {
    this.router.navigate(['/systems', data.ID], {
      queryParams: { fromPrevious: this.detailsData.Name }
    });
  }

  public showSubsystemsTab(): boolean {
    return this.detailsData?.SystemLevel?.trim()?.toLowerCase() === 'system'
      && this.sysSubsystemsData?.length > 0;
  }
}