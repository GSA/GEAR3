import { Component, OnInit } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { DataDictionary } from '@api/models/data-dictionary.model';
import { FISMA } from '@api/models/fisma.model';
import { System } from '@api/models/systems.model';
import { RelatedSystemsCols } from '@common/table-columns/related-systems';
import { Column } from '@common/table-classes';
import { ApiService } from '@services/apis/api.service';
import { SharedService } from '@services/shared/shared.service';
import { TableService } from '@services/tables/table.service';
import { PreviousRouteService } from '@services/previous-route/previous-route.service';
import { forkJoin } from 'rxjs';

@Component({
    selector: 'fisma-details',
    templateUrl: './fisma-details.component.html',
    styleUrls: ['./fisma-details.component.scss'],
    standalone: false
})
export class FismaDetailsComponent implements OnInit {

  public fismaId: number = null;
  public detailsData: FISMA;
  public isDataReady: boolean = false;
  public showAllFields: boolean = false;
  public isOverviewTabActive: boolean = true;
  public isPocTabActive: boolean = false;
  public isSubsystemsTabActive: boolean = false;

  public fismaSubsystemsData: System[] = [];
  public relatedSystemsCols: Column[] = RelatedSystemsCols;

  public attrDefinitions = <DataDictionary[]>[];
  public systemsAttrDefinitions = <DataDictionary[]>[];

  constructor(
    private route: ActivatedRoute,
    private router: Router,
    private apiService: ApiService,
    private sharedService: SharedService,
    private tableService: TableService,
    private previousRouteService: PreviousRouteService
  ) {
  }

  public ngOnInit(): void {
    this.route.paramMap.subscribe(params => {
      this.isDataReady = false;
      this.isOverviewTabActive = true;
      this.isPocTabActive = false;
      this.isSubsystemsTabActive = false;
      this.fismaSubsystemsData = [];

      this.fismaId = +params.get('fismaID');

      forkJoin([
        this.apiService.getOneFISMASys(this.fismaId),
        this.apiService.getSysSubsystems(this.fismaId),
        this.apiService.getDataDictionaryByReportName('FISMA Systems Inventory'),
        this.apiService.getDataDictionaryByReportName('Business Systems')
      ]).subscribe({
        next: ([fismaDetails, subsystems, dataDictionaryFISMA, dataDictionaryBS]) => {
          this.detailsData = (fismaDetails as any[])[0];
          this.previousRouteService.setCurrentPageTitle((fismaDetails as any[])[0].Name);
          this.fismaSubsystemsData = subsystems as System[];
          this.attrDefinitions = dataDictionaryFISMA as DataDictionary[];
          this.systemsAttrDefinitions = dataDictionaryBS as DataDictionary[];
        },
        error: (err) => console.log('Failed to load page data', err),
        complete: () => this.isDataReady = true
      });
    });
  }

  public getTooltip (name: string): string {
    return this.sharedService.getTooltip(this.attrDefinitions, name);
  }

  public getSystemsTooltip (name: string): string {
    return this.sharedService.getTooltip(this.systemsAttrDefinitions, name);
  }

  public getStatusClass(status: string): string {
    if (status === 'Active') {
      return 'status-green';
    } else if (status === 'Inactive') {
      return 'status-red';
    } else {
      return 'status-yellow';
    }
  }

  public isFieldPopulated(field: any) {
    return (field && field !== '' && field !== 'N/A' && field !== null && field !== 'null') || this.showAllFields;
  }

  public toggleShowAllFields(): void {
    this.showAllFields = !this.showAllFields;
  }

  public getShowAllFieldsButtonText(): string {
    if(this.showAllFields) {
      return 'Hide Empty Fields';
    } else {
      return 'Show All Fields';
    }
  }

  public onTabClick(tabName: string, event: Event): void {
    event.preventDefault();
    switch (tabName) {
      case 'overview':
        this.isOverviewTabActive = true;
        this.isPocTabActive = false;
        this.isSubsystemsTabActive = false;
        break;
      case 'poc':
        this.isOverviewTabActive = false;
        this.isPocTabActive = true;
        this.isSubsystemsTabActive = false;
        break;
      case 'subsystems':
        this.isOverviewTabActive = false;
        this.isPocTabActive = false;
        this.isSubsystemsTabActive = true;
        break;
      default:
        break;
    }
  }

  public showSubsystemsTab(): boolean {
    return this.fismaSubsystemsData?.length > 0;
  }

  public onSubsystemRowClick(data: System): void {
    this.router.navigate(['/FISMA', data.ID], {
      queryParams: { fromPrevious: this.detailsData.Name }
    });
  }

  public pocFormatter(value: string): string {
    if (!value || value === '') {
      return 'None Provided';
    }

    // remove beginning field type from poc info
    let pocsCleanedUp = value.split(':');
    // split poc groupings into array
    let pocs: string[] = pocsCleanedUp[1] ? pocsCleanedUp[1].split(';') : [];
    // the final string that gets displayed
    let finalDisplayStr = '';

    // if there's no pocs display a default
    if(pocs.length === 0 || pocs[0] === "") {
      return 'None Provided';
    }

    // iterate over all poc groupings
    pocs.map(p => {
      if(p !== " ") {
        // split the poc group into specific contact types
        let contactTypes = p.split(',');
        let name = contactTypes[0];
        let email = contactTypes[1];
        let phone = contactTypes[2];

        // temp display string
        let displayStr = '';

        if(name) {
          displayStr += `${name}<br/>`;
        }

        if(email) {
          displayStr += `<a href="https://mail.google.com/mail/?view=cm&fs=1&to=${email}"
          target="_blank" rel="noopener">${email}</a><br/>`;
        }

        if(phone) {
          displayStr += `${phone.substring(0, 4)}-${phone.substring(4, 7)}-${phone.substring(7, 11)}<br/>`;
        }

        // append the temp display string to the final display string
        finalDisplayStr += `${displayStr}<br/>`;
      }
    });

    return finalDisplayStr;
  }
}