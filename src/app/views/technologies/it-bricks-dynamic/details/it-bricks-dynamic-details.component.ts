import { Component, OnInit } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { DataDictionary } from '@api/models/data-dictionary.model';
import { ITStandards } from '@api/models/it-standards.model';
import { TRM } from '@api/models/trm.model';
import { Column } from '@common/table-classes';
import { ApiService } from '@services/apis/api.service';
import { SharedService } from '@services/shared/shared.service';
import { PreviousRouteService } from '@services/previous-route/previous-route.service';
import { forkJoin } from 'rxjs';

type BricksStandard = ITStandards & { BrickName: string; BricksStatus: string | null; BricksStatusId: number | null };

interface BrickSummary {
  name: string;
  status: string;
  count: number;
}

@Component({
    selector: 'it-bricks-dynamic-details',
    templateUrl: './it-bricks-dynamic-details.component.html',
    styleUrls: ['./it-bricks-dynamic-details.component.scss'],
    standalone: false
})
export class ItBricksDynamicDetailsComponent implements OnInit {

  public trmId: number = null;
  public detailsData: TRM;
  public isDataReady: boolean = false;
  public standards: BricksStandard[] = [];
  public filteredStandards: BricksStandard[] = [];
  public showTable: boolean = true;
  public bricks: BrickSummary[] = [];
  public selectedBrick: string | null = null;
  public tableCols: Column[] = [];
  public attrDefinitions: DataDictionary[] = [];

  constructor(
    private route: ActivatedRoute,
    private router: Router,
    private apiService: ApiService,
    private sharedService: SharedService,
    private previousRouteService: PreviousRouteService
  ) { }

  public ngOnInit(): void {
    this.apiService.getDataDictionaryByReportName('TRM').subscribe(d => this.attrDefinitions = d);

    this.apiService.getDataDictionaryByReportName('IT Standards List').subscribe(defs => {
      const tip = (name: string) => this.sharedService.getTooltip(defs, name);
      this.tableCols = [
        { field: 'Name', header: 'IT Standard Name', isSortable: true, showColumn: true, titleTooltip: tip('IT Standard Name') },
        { field: 'BrickName', header: 'Brick', isSortable: true, showColumn: true },
        { field: 'BricksStatus', header: 'IT Bricks Status', isSortable: true, showColumn: true, formatter: (v: string) => this.formatBricksStatus(v) },
        { field: 'Status', header: 'Status', isSortable: true, showColumn: true, formatter: this.sharedService.formatStatus, titleTooltip: tip('Status') },
        { field: 'ApprovedVersions', header: 'Approved Versions', isSortable: false, showColumn: true, titleTooltip: tip('Approved Versions') },
        { field: 'DeploymentType', header: 'Deployment Type', isSortable: true, showColumn: true, formatter: this.sharedService.formatDeploymentType, titleTooltip: tip('Deployment Type') },
        { field: 'ApprovalExpirationDate', header: 'Approval Expires', isSortable: true, showColumn: true, formatter: this.sharedService.dateFormatter, titleTooltip: tip('Approval Expiration Date') },
        { field: 'Description', header: 'Description', isSortable: true, showColumn: false, formatter: this.sharedService.formatDescriptionLite, titleTooltip: tip('Description') },
        { field: 'ManufacturerName', header: 'Manufacturer', isSortable: true, showColumn: false, titleTooltip: tip('Manufacturer Name') },
        { field: 'SoftwareProductName', header: 'Product', isSortable: true, showColumn: false, titleTooltip: tip('Software Product Name') },
        { field: 'ID', header: 'Id', isSortable: true, showColumn: false, titleTooltip: tip('ID') },
      ];
    });

    this.route.queryParamMap.subscribe(q => {
      this.selectedBrick = q.get('brick');
      this.applyBrickFilter();
    });

    this.route.paramMap.subscribe(params => {
      this.trmId = +params.get('techCatID');
      this.isDataReady = false;
      forkJoin([
        this.apiService.getSingleTRM(this.trmId),
        this.apiService.getITBricksRelatedITStandards(this.trmId),
      ]).subscribe(([trm, standards]) => {
        this.detailsData = trm;
        this.standards = standards as BricksStandard[];
        this.bricks = this.summarizeBricks(this.standards);
        this.applyBrickFilter();
        if (trm) this.previousRouteService.setCurrentPageTitle(trm.Name);
        this.isDataReady = true;
      });
    });
  }

  public selectBrick(name: string | null): void {
    this.router.navigate([], { relativeTo: this.route, queryParams: { brick: name }, queryParamsHandling: 'merge', replaceUrl: true });
  }

  public statusClass(status: string): string {
    return 's-' + (status || 'unrated').toLowerCase().replace(/[^a-z]+/g, '-');
  }

  public getTooltip(name: string): string {
    return this.sharedService.getTooltip(this.attrDefinitions, name);
  }

  public onRowClick(e: any): void {
    this.router.navigate(['/it_standards', e.ID], { queryParams: { fromPrevious: this.detailsData?.Name } });
  }

  private applyBrickFilter(): void {
    this.filteredStandards = this.selectedBrick
      ? this.standards.filter(s => s.BrickName === this.selectedBrick && s.BricksStatus)
      : this.standards;
    this.showTable = false;
    setTimeout(() => this.showTable = true);
  }

  private formatBricksStatus(value: string): string {
    if (!value) return '-';
    return `<span class="bricks-status-badge ${this.statusClass(value)}">${value === 'Preferred' ? '★ ' : ''}${value}</span>`;
  }

  private summarizeBricks(standards: BricksStandard[]): BrickSummary[] {
    const map = new Map<string, BrickSummary>();
    for (const s of standards) {
      if (!s.BricksStatus) continue;
      const key = s.BrickName + '|' + s.BricksStatus;
      const b = map.get(key) || { name: s.BrickName, status: s.BricksStatus, count: 0 };
      b.count++;
      map.set(key, b);
    }
    return [...map.values()].sort((a, b) => a.name.localeCompare(b.name));
  }
}
