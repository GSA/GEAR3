import { Component, OnInit } from '@angular/core';
import { ActivatedRoute, Params, Router } from '@angular/router';
import { ITBrick, ITBricksBlueprint, ITBricksCategory, ITBricksStatus } from '@api/models/it-bricks.model';
import { ApiService } from '@services/apis/api.service';

type BricksFilter = 'all' | 'preferred' | 'nocontain';

@Component({
    selector: 'it-bricks-dynamic',
    templateUrl: './it-bricks-dynamic.component.html',
    styleUrls: ['./it-bricks-dynamic.component.scss'],
    standalone: false
})
export class ItBricksDynamicComponent implements OnInit {

  public blueprints: ITBricksBlueprint[] = [];
  public statuses: ITBricksStatus[] = [];
  public selectedBlueprint: ITBricksBlueprint | null = null;
  public filter: BricksFilter = 'all';
  public isDataReady: boolean = false;

  private requestedBlueprintId: number | null = null;

  constructor(
    private apiService: ApiService,
    private route: ActivatedRoute,
    private router: Router
  ) { }

  public ngOnInit(): void {
    this.route.queryParams.subscribe((params: Params) => {
      const bp = parseInt(params['bp'], 10);
      this.requestedBlueprintId = isNaN(bp) ? null : bp;
      const f = params['filter'];
      this.filter = f === 'preferred' || f === 'nocontain' ? f : 'all';
      this.selectBlueprintFromUrl();
    });

    this.apiService.getITBricks().subscribe(data => {
      this.blueprints = data.blueprints || [];
      this.statuses = data.statuses || [];
      this.selectBlueprintFromUrl();
      this.isDataReady = true;
    });
  }

  public selectBlueprint(bp: ITBricksBlueprint): void {
    this.updateQueryParams({ bp: bp.id });
  }

  public setFilter(f: BricksFilter): void {
    this.updateQueryParams({ filter: f === 'all' ? null : f });
  }

  public statusClass(status: string): string {
    return 's-' + (status || 'unrated').toLowerCase().replace(/[^a-z]+/g, '-');
  }

  public visibleBricks(category: ITBricksCategory): ITBrick[] {
    return category.bricks.filter(b => {
      if (this.filter === 'preferred') return b.status === 'Preferred';
      if (this.filter === 'nocontain') return b.status !== 'In-Containment' && b.status !== 'Retired';
      return true;
    });
  }

  public brickTooltip(brick: ITBrick): string {
    const lines = brick.standards.map(s => `• ${s.name}${s.status === 'Pilot' ? ' (Pilot)' : ''}`);
    return `${brick.name} — ${brick.status}\n${lines.join('\n')}`;
  }

  public openCategory(category: ITBricksCategory, brick?: ITBrick): void {
    const queryParams: Params = {};
    if (brick) queryParams['brick'] = brick.name;
    this.router.navigate(['/it_bricks_dynamic', category.id], { queryParams });
  }

  private selectBlueprintFromUrl(): void {
    if (!this.blueprints.length) return;
    this.selectedBlueprint = this.blueprints.find(b => b.id === this.requestedBlueprintId) || this.blueprints[0];
  }

  private updateQueryParams(params: Params): void {
    this.router.navigate([], { relativeTo: this.route, queryParams: params, queryParamsHandling: 'merge', replaceUrl: true });
  }
}
