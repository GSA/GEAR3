import * as d3 from 'd3';

import { Component, ElementRef, OnInit, OnDestroy, AfterViewInit, ViewChild } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';

import { getStickyTop, markTreeDetailPanelMoved, positionTreeDetailPanel, resetTreeDetailPanel, trackTreeDetailPanel } from '@common/tree-detail-panel';
import { applyTreeViewState, getReturningTreeViewState, restoreTreeScroll, saveTreeViewState } from '@common/tree-view-state';
import { ApiService } from '@services/apis/api.service';
import { ModalsService } from '@services/modals/modals.service';
import { PreviousRouteService } from '@services/previous-route/previous-route.service';
import { SharedService } from '@services/shared/shared.service';
import { TableService } from '@services/tables/table.service';
import { Title } from '@angular/platform-browser';

interface OrgTree {
  identity: number;
  name: string;
  DisplayName: string;
  children: Array<any>;
}

@Component({
    selector: 'organizations-chart',
    templateUrl: './organizations-chart.component.html',
    styleUrls: ['./organizations-chart.component.scss'],
    standalone: false
})
export class OrganizationsChartComponent implements OnInit, AfterViewInit, OnDestroy {
  @ViewChild('orgChart') public graphContainer: ElementRef;
  private orgs: any[] = [];
  private root: any = {};
  private rootOrgId: string = 'A'; // Office of the Administrator
  private orgTree: any = {};
  public highlightColor: string = '#ff4136';

  private treemap: any;
  private stopPanelTracking?: () => void;
  private vis: any;
  private dragging = false;
  private initialMouseX = 0;
  private initialMouseY = 0;
  private initialElementX = 0;
  private initialElementY = 0;

  // Save selected node id
  private selectedOrg: any;

  public searchKey: string;
  private finalSearchPath;
  private pendingSearchKey: string | null = null;

  public defExpanded: boolean = false;

  private getSearchTermFromHistory(): string | null {
    const prevUrl = this.previousRouteService.getPreviousEntry()?.url ?? null;
    if (!prevUrl) return null;
    const path = prevUrl.split('?')[0];
    if (!path.startsWith('/organizations/')) return null;
    const qs = prevUrl.split('?')[1] ?? '';
    return new URLSearchParams(qs).get('tableSearchTerm');
  }

  constructor(
    private apiService: ApiService,
    private modalService: ModalsService,
    private previousRouteService: PreviousRouteService,
    private route: ActivatedRoute,
    private sharedService: SharedService,
    private tableService: TableService,
    private titleService: Title,
    private router: Router
  ) {}

  private viewInitialized: boolean = false;
  private dataPending: boolean = false;

  ngOnInit(): void {
    // Restore search term when returning via breadcrumb or browser back navigation
    this.route.queryParams.subscribe((params) => {
      const term = params['tableSearchTerm'] || this.getSearchTermFromHistory();
      if (term) {
        this.searchKey = term;
        this.pendingSearchKey = term;
      }
    });

    // Method to open details modal when referenced directly via URL
    this.route.params.subscribe((params) => {
      var detailOrgID = params['orgID'];
      if (detailOrgID) {
        this.apiService.getOneOrg(detailOrgID).subscribe((data: any) => {
          this.tableService.orgsTableClick(data[0]);
        });
      }
    });
  }

  ngAfterViewInit(): void {
    this.viewInitialized = true;
    d3.select('#orgDetailheader').on('mousedown', (event) => this.dragStart(event as MouseEvent));
    d3.select(document).on('mousemove.orgChart', (event) => this.drag(event as MouseEvent));
    d3.select(document).on('mouseup.orgChart', () => this.dragEnd());
    this.getOrgData();
    this.stopPanelTracking = trackTreeDetailPanel('orgDetail', 'orgSearchField', 'orgChart');
  }

  ngOnDestroy(): void {
    this.stopPanelTracking?.();
    d3.select(document).on('mousemove.orgChart', null);
    d3.select(document).on('mouseup.orgChart', null);
    if (this.graphContainer?.nativeElement) {
      d3.select(this.graphContainer.nativeElement).selectAll('svg').remove();
    }
  }

  private dragStart(event: MouseEvent): void {
    if ((event.target as HTMLElement).closest('#orgDetailLink, #orgDetailClose')) return;

    this.dragging = true;
    this.initialMouseX = event.clientX;
    this.initialMouseY = event.clientY;

    const detail = d3.select('#orgDetail');
    const bounds = (detail.node() as HTMLElement).getBoundingClientRect();
    this.initialElementX = bounds.left;
    this.initialElementY = bounds.top;
    detail.classed('grabbing', true);
  }

  private drag(event: MouseEvent): void {
    if (!this.dragging) return;

    const detail = d3.select('#orgDetail');
    const bounds = (detail.node() as HTMLElement).getBoundingClientRect();
    const maxX = Math.max(0, window.innerWidth - bounds.width);
    const minY = getStickyTop();
    const maxY = Math.max(minY, window.innerHeight - bounds.height);
    const left = Math.min(maxX, Math.max(0, this.initialElementX + event.clientX - this.initialMouseX));
    const top = Math.min(maxY, Math.max(minY, this.initialElementY + event.clientY - this.initialMouseY));

    markTreeDetailPanelMoved(detail.node() as HTMLElement);
    detail
      .style('right', 'auto')
      .style('left', `${left}px`)
      .style('top', `${top}px`);
  }

  private dragEnd(): void {
    this.dragging = false;
    d3.select('#orgDetail').classed('grabbing', false);
  }

  private navigateToOrgDetails(orgId: number): void {
    this.apiService.getOneOrg(String(orgId)).subscribe((data: any) => {
      const qp: Record<string, any> = { fromPrevious: 'GSA Organizations Chart', originRoute: '/org_chart' };
      if (this.searchKey) { qp['tableSearchTerm'] = this.searchKey; }
      saveTreeViewState('org_chart', this.root, this.searchKey, document.getElementById('orgChart'));
      this.router.navigate(['organizations', data.ID], { queryParams: qp });
    });
  }

  // Create Org Chart
  private getOrgData() {
    this.apiService.getOrganizations().subscribe((data: any[]) => {
      // console.log("Orgs: ", data);  // Debug
      this.orgs = data;

      // Set Root Node
      this.orgs.forEach((org) => {
          if (org.ID == this.rootOrgId) {
          this.orgTree = {
            identity: org.ID,
            name: org.Name,
            displayName: org.DisplayName,
            children: [],
          };
        }
      });
      
      // Set First-Level Children
      this.orgs.forEach((org) => {
        if (org.Parent_ID == this.orgTree.identity) {
          this.orgTree.children.push({
            identity: org.ID,
            name: org.Name,
            displayName: org.DisplayName,
            children: [],
          });
        }
      });

      // Set Second-Level Children
      this.orgTree.children.forEach((firstLevelOrg) => {
        this.orgs.forEach((org) => {
          if (org.Parent_ID == firstLevelOrg.identity) {
            firstLevelOrg.children.push({
              identity: org.ID,
              name: org.Name,
              displayName: org.DisplayName,
              children: [],
            });
          }
        });
      });

      // Set Third-Level Children
      this.orgTree.children.forEach((firstLevelOrg) => {
        firstLevelOrg.children.forEach((secondLevelOrg) => {
          this.orgs.forEach((org) => {
            if (org.Parent_ID == secondLevelOrg.identity) {
              secondLevelOrg.children.push({
                identity: org.ID,
                name: org.Name,
                displayName: org.DisplayName,
                children: [],
              });
            }
          });
        });
      });

      // Set Fourth-Level Children
      this.orgTree.children.forEach((firstLevelOrg) => {
        firstLevelOrg.children.forEach((secondLevelOrg) => {
          secondLevelOrg.children.forEach((thirdLevelOrg) => {
            this.orgs.forEach((org) => {
              if (org.Parent_ID == thirdLevelOrg.identity) {
                thirdLevelOrg.children.push({
                  identity: org.ID,
                  name: org.Name,
                  displayName: org.DisplayName,
                  children: [],
                });
              }
            });
          });
        });
      });

      // Set Fifth-Level Children
      this.orgTree.children.forEach((firstLevelOrg) => {
        firstLevelOrg.children.forEach((secondLevelOrg) => {
          secondLevelOrg.children.forEach((thirdLevelOrg) => {
            thirdLevelOrg.children.forEach((fourthLevelOrg) => {
              this.orgs.forEach((org) => {
                if (org.Parent_ID == fourthLevelOrg.identity) {
                  fourthLevelOrg.children.push({
                    identity: org.ID,
                    name: org.Name,
                    displayName: org.DisplayName,
                    children: [],
                  });
                }
              });
            });
          });
        });
      });

      // console.log("OrgTree: ", this.orgTree);  // Debug
      // Create graph after retrieving data and computing tree
      this.createChart();

      // Coming back from a detail page: reopen exactly the branches the user had open.
      const savedView = getReturningTreeViewState('org_chart', this.previousRouteService, '/org_chart', '/organizations/');
      if (savedView) {
        this.pendingSearchKey = null;
        this.searchKey = savedView.searchKey;
        const selected = applyTreeViewState(this.root, savedView);
        this.finalSearchPath = selected.length ? selected : undefined;
        this.update(null, this.root);
        restoreTreeScroll(savedView, document.getElementById('orgChart'));
      }

      // Restore pending search if user navigated back with a search term
      if (this.pendingSearchKey) {
        this.searchKey = this.pendingSearchKey;
        this.pendingSearchKey = null;
        this.search({ key: 'Enter' });
      }
    });
  } // End of getOrgData

  // Example taken from https://bl.ocks.org/d3noob/1a96af738c89b88723eb63456beb6510
  private createChart() {
    var margin: any = { top: 20, bottom: 20, left: 150, right: 150 };
    var i: number = 0;

    // Set margins
    const element = this.graphContainer.nativeElement;

    // Clear any existing SVG before re-drawing (fixes blank chart on route navigation)
    d3.select(element).selectAll('svg').remove();
    var width = 3250 - element.offsetWidth - margin.left - margin.right;
    var height = 1200 - element.offsetHeight - margin.top - margin.bottom;

    // Set tree mapping object
    this.treemap = d3.tree().size([height, width]);

    // Set SVG container
    this.vis = d3
      .select(element)
      .append('svg')
      .attr('width', width + margin.right + margin.left)
      .attr('height', height + margin.top + margin.bottom)
      .append('g')
      .attr('transform', 'translate(' + margin.left + ',' + margin.top + ')');

    // Set root with hierarchy tree
    this.root = d3.hierarchy(this.orgTree, function (d) {
      return d.children;
    });
    this.root.x0 = height / 2;
    this.root.y0 = 0;
    this.root.descendants().forEach((d, i) => {
      d.id = i;
    }); // Set ids for each node

    // Sort Nodes
    this.root.sort(function (a, b) {
      return a.data.displayName
        .toLowerCase()
        .localeCompare(b.data.displayName.toLowerCase());
    });
    // console.log("Root: ", this.root);  // Debug

    // Only show first level children and render
    this.root.children.forEach(this.collapse);
    this.update(null, this.root);
  } // End of createGraph

  // Toggle children
  private toggle(d) {
    if (d.children) {
      d._children = d.children;
      d.children = null;
    } else {
      d.children = d._children;
      d._children = null;
    }
  }

  // Collapse the node and all it's children
  private collapse = (d) => {
    if (d.children) {
      d._children = d.children;
      d._children.forEach(this.collapse);
      d.children = null;
    }
  };

  private update = (event, source) => {
    // Transition timing in milliseconds
    var duration = event && event.altKey ? 5000 : 300;

    // Assigns the x and y position for the nodes
    var treeData = this.treemap(this.root);

    // Compute the new tree layout.
    var nodes = treeData.descendants().reverse(),
      links = treeData.descendants().slice(1);

    // Normalize for fixed-depth.
    //// Change static number to expand or contract graph
    nodes.forEach(function (d) {
      d.y = d.depth * 280;
    });

    // ****************** Nodes section ***************************

    // Update the nodes
    var node = this.vis.selectAll('g.node').data(nodes, function (d) {
      return d.id;
    });

    // Enter any new nodes at the parent's previous position.
    var nodeEnter = node
      .enter()
      .append('g')
      .attr('class', 'node')
      .attr('transform', function () {
        return 'translate(' + source.y0 + ',' + source.x0 + ')';
      })

      // Toggle children on click and re-render
      .on(
        'click',
        function (event, d) {
          // console.log("Clicked Node: ", d);  // Debug
          this.toggle(d);
          this.update(event, d);
        }.bind(this)
      );

    // Add Circle for the nodes
    nodeEnter
      .append('circle')
      .attr('class', 'node')
      .attr('r', 1e-6)
      .style('fill', function (d) {
        return d._children ? 'lightsteelblue' : '#fff';
      })
      .style(
        'stroke',
        function (d) {
          if (d.selected) {
            return this.highlightColor;
          } else {
            return 'steelblue';
          }
        }.bind(this)
      )
      .style('stroke-width', '2.5px');

    // Add labels for the nodes
    nodeEnter
      .append('text')
      // Adjust x coordinate when at end of tree
      .attr('x', function (d) {
        return d.children || d._children ? -15 : 15;
      })

      // Move labels above circle
      .attr('dy', '0.35em')

      // Anchor text at middle with children and at start without
      .attr('text-anchor', function (d) {
        return d.children || d._children ? 'end' : 'start';
      })

      // Display node name for text
      .text(function (d) {
        return d.data.displayName;
      })
      .attr('font-size', '0.75rem')
      .attr(
        'fill',
        function (d) {
          if (d.selected) {
            return this.highlightColor;
          } else {
            return 'black';
          }
        }.bind(this)
      )
      .attr('role', 'link')
      .attr('tabindex', 0)
      .attr('cursor', 'pointer')
      .style('text-decoration', 'underline')
      .on('click', (event, d) => {
        event.stopPropagation();
        this.navigateToOrgDetails(d.data.identity);
      })
      .on('keydown', (event, d) => {
        if (event.key === 'Enter') {
          event.preventDefault();
          event.stopPropagation();
          this.navigateToOrgDetails(d.data.identity);
        }
      })

      // Create white surrounding on text for easier reading over lines
      .clone(true)
      .lower()
      .attr('stroke-linejoin', 'round')
      .attr('stroke-width', 3)
      .attr('stroke', 'white')
      .attr('pointer-events', 'none')
      .attr('aria-hidden', 'true');

    // UPDATE
    var nodeUpdate = nodeEnter.merge(node);

    // Transition to the proper position for the node
    nodeUpdate
      .transition()
      .duration(duration)
      .attr('transform', function (d) {
        return 'translate(' + d.y + ',' + d.x + ')';
      });

    // Update the node attributes and style
    nodeUpdate
      .select('circle.node')
      .attr('r', 6)
      .style('fill', function (d) {
        if (d._children) {
          return 'lightsteelblue';
        } else {
          return '#fff';
        }
      })
      .style(
        'stroke',
        function (d) {
          if (d.selected) {
            return this.highlightColor;
          } else {
            return 'steelblue';
          }
        }.bind(this)
      )
      .attr('cursor', 'pointer')

      // Show detail card on hoverover
      .on(
        'mouseenter',
        function (d) {
          d3.select('#orgDetail')
            .style('visibility', 'visible') // Show detail card
            .style('opacity', '1');

          // d3.select('#orgName').text(d.data.name); // Set Name
          d3.select('#orgName').text(d.currentTarget.__data__.data.name); // Set Name
          positionTreeDetailPanel(
            document.getElementById('orgDetail'),
            document.getElementById('orgSearchField')?.closest('.input-group'),
            document.getElementById('orgChart'),
            (d.currentTarget as Element).closest('g.node')
          );

          // d3.select("#orgChart")
          //   .style("transform", "translateY(13%)");   // Keeping this here in case the detail pane gets larger and needs to move

          // console.log("Hovered Node: ", d);  // Debug
          this.selectedOrg = d; // Save selected node for links

          // Detail Pane Controls
          var orgDetail = d3.select('#orgDetailLink');

          // When detail link is clicked
          orgDetail.on(
            'click',
            function () {
              this.navigateToOrgDetails(this.selectedOrg.srcElement.__data__.data.identity);
            }.bind(this)
          );
        }.bind(this)
      );

    // Remove any exiting nodes
    var nodeExit = node
      .exit()
      .transition()
      .duration(duration)
      .attr('transform', function (d) {
        return 'translate(' + source.y + ',' + source.x + ')';
      })
      .remove();

    // On exit reduce the node circles size to 0
    nodeExit.select('circle').attr('r', 1e-6);

    // On exit reduce the opacity of text labels
    nodeExit.select('text').style('fill-opacity', 1e-6);

    // ****************** links section ***************************

    // Update the links...
    var link = this.vis.selectAll('path.link').data(links, function (d) {
      return d.id;
    });

    // Enter any new links at the parent's previous position.
    var linkEnter = link
      .enter()
      .insert('path', 'g')
      .attr('class', 'link')
      .attr('d', function (d) {
        var o = { x: source.x0, y: source.y0 };
        return diagonal(o, o);
      })
      .attr('fill', 'none')
      .attr(
        'stroke',
        function (d) {
          if (d.selected) {
            return this.highlightColor;
          } else {
            return '#ccc';
          }
        }.bind(this)
      )
      .attr('stroke-width', '3px');

    // UPDATE
    var linkUpdate = linkEnter.merge(link);

    // Transition back to the parent element position
    linkUpdate
      .transition()
      .duration(duration)
      .attr('d', function (d) {
        return diagonal(d, d.parent);
      })
      .attr(
        'stroke',
        function (d) {
          if (d.selected) {
            return this.highlightColor;
          } else {
            return '#ccc';
          }
        }.bind(this)
      );

    // Remove any exiting links
    var linkExit = link
      .exit()
      .transition()
      .duration(duration)
      .attr('d', function (d) {
        var o = { x: source.x, y: source.y };
        return diagonal(o, o);
      })
      .remove();

    // Store the old positions for transition.
    nodes.forEach(function (d) {
      d.x0 = d.x;
      d.y0 = d.y;
    });

    // Creates a curved (diagonal) path from parent to the child nodes
    function diagonal(s, d) {
      var path = `M ${s.y} ${s.x}
                  C ${(s.y + d.y) / 2} ${s.x},
                    ${(s.y + d.y) / 2} ${d.x},
                    ${d.y} ${d.x}`;

      return path;
    }

    // When close window is clicked
    var orgClose = d3.select('#orgDetailClose');
    orgClose.on('click', function (d) {
      d3.select('#orgDetail')
        .style('visibility', 'hidden')
        .style('opacity', '0');
      resetTreeDetailPanel(document.getElementById('orgDetail'));
      d3.select('#orgChart').style('transform', null);
    });
  }; // End of update

  public search = (event) => {
    // Clear and reset tree between searches
    this.clearSearch();

    // Search when enter is pressed
    if (event.key === 'Enter') {
      // console.log("Searching: ", this.searchKey); // Debug

      var term = this.searchKey.toUpperCase();

      // Reset variables
      var paths = [];

      // Search through all children
      this.root.children.forEach(searchChildren, term);

      // If 'paths' is empty, nothing was found
      if (paths.length != 0) {
        this.finalSearchPath = openPaths(paths);

        // console.log("Final Search Paths: ", this.finalSearchPath);  // Debug
        this.update(null, this.root);
      } else {
        alert(this.searchKey + ' not found!');
      }

      function searchChildren(d) {
        d.selected = false;
        var patt = new RegExp('\\b' + this, 'i');

        paths.push(d); // We assume this path is the right one

        if (
          d.data.name.match(patt) != null ||
          d.data.displayName.match(patt) != null
        ) {
          // Avoid duplication
          if (!paths.includes(d)) {
            paths.push(d);
          }

          d.selected = true;
        } else {
          paths.pop(); // Drop path if it's not correct
        }

        if (d.children) d.children.forEach(searchChildren, this);
        else if (d._children) d._children.forEach(searchChildren, this);
      }

      function openPaths(paths) {
        for (var index = 0; index < paths.length; index++) {
          paths[index].selected = true;

          //if children are hidden: open them, otherwise: don't do anything
          if (paths[index]._children) {
            paths[index].children = paths[index]._children;
            paths[index]._children = null;
          }

          // Include parent if not already in the path
          if (
            paths[index].parent.data.displayName != 'Administrator (A)' &&
            !paths.includes(paths[index].parent)
          ) {
            paths.push(paths[index].parent);
          }
        }

        return paths;
      }
    }
  }; // End of search

  public clearSearch() {
    // Unselect all that were in the final search path if there was one
    if (this.finalSearchPath) {
      for (var index = 0; index < this.finalSearchPath.length; index++) {
        this.finalSearchPath[index].selected = false;
      }
      this.finalSearchPath = undefined;
    }

    // Only show first level children and render
    this.root.children.forEach(this.collapse);
    this.update(null, this.root);
  }

  public onViewAll(): void {
    this.defExpanded = !this.defExpanded;
  }
}
