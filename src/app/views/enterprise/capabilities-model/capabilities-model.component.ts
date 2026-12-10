import * as d3 from 'd3';

import { Component, ElementRef, OnInit, AfterViewInit, OnDestroy, ViewChild } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';

import { getStickyTop, markTreeDetailPanelMoved, positionTreeDetailPanel, resetTreeDetailPanel, trackTreeDetailPanel } from '@common/tree-detail-panel';
import { applyTreeViewState, getReturningTreeViewState, restoreTreeScroll, saveTreeViewState } from '@common/tree-view-state';
import { ApiService } from '@services/apis/api.service';
import { ModalsService } from '@services/modals/modals.service';
import { PreviousRouteService } from '@services/previous-route/previous-route.service';
import { SharedService } from '@services/shared/shared.service';
import { TableService } from '@services/tables/table.service';
import { Title } from '@angular/platform-browser';

// Declare jQuery symbol
declare var $: any;

interface CapTree {
  identity: number;
  name: string;
  description: string;
  referenceNum: string;
  children: Array<any>;
}

@Component({
    selector: 'capabilities-model',
    templateUrl: './capabilities-model.component.html',
    styleUrls: ['./capabilities-model.component.scss'],
    standalone: false
})
export class CapabilitiesModelComponent implements OnInit, AfterViewInit, OnDestroy {
  @ViewChild('busCapGraph') public graphContainer: ElementRef | undefined;
  private caps: any[] = [];
  private root: any = {};
  private rootCap: string = 'Manage GSA';
  private capTree: any = {};
  public highlightColor: string = '#ff4136';

  // Variables to store mouse position and dragging status
  private dragging = false;
  private initialMouseX = 0;
  private initialMouseY = 0;
  private initialElementX = 0;
  private initialElementY = 0;
  private positionX = 0;
  private positionY = 0;

  private treemap: any;
  private stopPanelTracking?: () => void;
  private vis: any;

  // Save selected node id
  private selectedCap: any;

  public searchKey: string = '';
  private finalSearchPath: any = null;
  private pendingSearchKey: string | null = null;

  private getSearchTermFromHistory(): string | null {
    const prevUrl = this.previousRouteService.getPreviousEntry()?.url ?? null;
    if (!prevUrl) return null;
    const path = prevUrl.split('?')[0];
    if (!path.startsWith('/capabilities/')) return null;
    const qs = prevUrl.split('?')[1] ?? '';
    return new URLSearchParams(qs).get('tableSearchTerm');
  }

  constructor(
    private apiService: ApiService,
    private modalService: ModalsService,
    private route: ActivatedRoute,
    private sharedService: SharedService,
    private tableService: TableService,
    private titleService: Title,
    private elementRef: ElementRef,
    private previousRouteService: PreviousRouteService,
    private router: Router
  ) {}

  ngOnInit(): void {
    // Enable popovers
    $(function () {
      $('[data-bs-toggle="popover"]').popover();
    });

    // Set JWT when logged into GEAR Manager when returning from secureAuth
    this.sharedService.setJWTonLogIn();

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
      var detailCapID = params['capID'];
      if (detailCapID) {
        this.apiService.getOneCap(detailCapID).subscribe((data: any) => {
          this.tableService.capsTableClick(data[0]);
        });
      }
    });
  }

  ngAfterViewInit(): void {
    // Select the capDetail element using D3.js
    const capDetail = d3.select(this.elementRef.nativeElement).select('#capDetail');

    // Attach mouse event listeners for dragging
    capDetail.select('.card-header').on('mousedown', (event) => this.dragStart(event));
    d3.select(document).on('mousemove.capModel', (event) => this.drag(event));
    d3.select(document).on('mouseup.capModel', (event) => this.dragEnd(event));

    this.getCapData();
    this.stopPanelTracking = trackTreeDetailPanel('capDetail', 'capSearchField', 'busCapGraph');
  }

  ngOnDestroy(): void {
    this.stopPanelTracking?.();
    d3.select(document).on('mousemove.capModel', null);
    d3.select(document).on('mouseup.capModel', null);
    if (this.graphContainer) {
      d3.select(this.graphContainer.nativeElement).selectAll('svg').remove();
    }
  }

  private navigateToCapabilityDetails(capabilityId: number): void {
    this.apiService.getOneCap(capabilityId).subscribe((data: any) => {
      const qp: Record<string, any> = { fromPrevious: 'GSA Capabilities Model', originRoute: '/capabilities_model' };
      if (this.searchKey) { qp['tableSearchTerm'] = this.searchKey; }
      saveTreeViewState('capabilities_model', this.root, this.searchKey, document.getElementById('busCapGraph'));
      this.router.navigate(['capabilities', data.ID], { queryParams: qp });
    });
  }

  // Create Capability Model Graph
  private getCapData() {
    this.apiService.getCapabilities().subscribe((data: any[]) => {
      // console.log("Capabilities: ", data);  // Debug
      this.caps = data;

      // Set Root Node
      this.caps.forEach((cap) => {
        if (cap.Name == this.rootCap) {
          this.capTree = {
            identity: cap.ID,
            name: cap.Name,
            description: cap.Description,
            referenceNum: cap.ReferenceNum,
            level: cap.Level,
            children: [],
          };
        }
      });

      // Set First-Level Children
      this.caps.forEach((cap) => {
        if (cap.Parent == this.capTree.name) {
          this.capTree.children.push({
            identity: cap.ID,
            name: cap.Name,
            description: cap.Description,
            referenceNum: cap.ReferenceNum,
            level: cap.Level,
            children: [],
          });
        }
      });

      // Set Second-Level Children
      this.capTree.children.forEach((firstLevelCap) => {
        this.caps.forEach((cap) => {
          if (cap.Parent == firstLevelCap.name) {
            firstLevelCap.children.push({
              identity: cap.ID,
              name: cap.Name,
              description: cap.Description,
              referenceNum: cap.ReferenceNum,
              level: cap.Level,
              children: [],
            });
          }
        });
      });

      // Set Third-Level Children
      this.capTree.children.forEach((firstLevelCap) => {
        firstLevelCap.children.forEach((secondLevelCap) => {
          this.caps.forEach((cap) => {
            if (cap.Parent == secondLevelCap.name) {
              secondLevelCap.children.push({
                identity: cap.ID,
                name: cap.Name,
                description: cap.Description,
                referenceNum: cap.ReferenceNum,
                level: cap.Level,
                children: [],
              });
            }
          });
        });
      });

      // Set Fourth-Level Children
      this.capTree.children.forEach((firstLevelCap) => {
        firstLevelCap.children.forEach((secondLevelCap) => {
          secondLevelCap.children.forEach((thirdLevelCap) => {
            this.caps.forEach((cap) => {
              if (cap.Parent == thirdLevelCap.name) {
                thirdLevelCap.children.push({
                  identity: cap.ID,
                  name: cap.Name,
                  description: cap.Description,
                  referenceNum: cap.ReferenceNum,
                  level: cap.Level,
                  children: [],
                });
              }
            });
          });
        });
      });

      // Set Fifth-Level Children
      this.capTree.children.forEach((firstLevelCap) => {
        firstLevelCap.children.forEach((secondLevelCap) => {
          secondLevelCap.children.forEach((thirdLevelCap) => {
            thirdLevelCap.children.forEach((fourthLevelCap) => {
              this.caps.forEach((cap) => {
                if (cap.Parent == fourthLevelCap.name) {
                  fourthLevelCap.children.push({
                    identity: cap.ID,
                    name: cap.Name,
                    description: cap.Description,
                    referenceNum: cap.ReferenceNum,
                    level: cap.Level,
                    children: [],
                  });
                }
              });
            });
          });
        });
      });

      // console.log("CapTree: ", this.capTree);  // Debug
      // Create graph after retrieving data and computing tree
      this.createGraph();

      // Coming back from a detail page: reopen exactly the branches the user had open.
      const savedView = getReturningTreeViewState('capabilities_model', this.previousRouteService, '/capabilities_model', '/capabilities/');
      if (savedView) {
        this.pendingSearchKey = null;
        this.searchKey = savedView.searchKey;
        const selected = applyTreeViewState(this.root, savedView);
        this.finalSearchPath = selected.length ? selected : undefined;
        this.update(null, this.root);
        restoreTreeScroll(savedView, document.getElementById('busCapGraph'));
      }

      // Restore pending search if user navigated back with a search term
      if (this.pendingSearchKey) {
        this.searchKey = this.pendingSearchKey;
        this.pendingSearchKey = null;
        this.search({ key: 'Enter' });
      }
    });
  } // End of getCapData

  // Example taken from https://bl.ocks.org/d3noob/1a96af738c89b88723eb63456beb6510
  private createGraph() {
    var margin: any = { top: 60, bottom: 20, left: 120, right: 120 };
    var i: number = 0;

    // Set margins
    const element = this.graphContainer.nativeElement;

    // Remove any previously rendered SVG to avoid duplicates on re-navigation
    d3.select(element).selectAll('svg').remove();

    var width = 3250 - margin.left - margin.right;
    var height = 1200 - margin.top - margin.bottom;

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
    this.root = d3.hierarchy(this.capTree, function (d) {
      return d.children;
    });
    this.root.x0 = height / 2;
    this.root.y0 = 0;
    this.root.descendants().forEach((d, i) => {
      d.id = i;
    }); // Set ids for each node

    // Sort Nodes
    this.root.sort(function (a, b) {
      return a.data.referenceNum.localeCompare(b.data.referenceNum);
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
        return d.data.name;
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
        this.navigateToCapabilityDetails(d.data.identity);
      })
      .on('keydown', (event, d) => {
        if (event.key === 'Enter') {
          event.preventDefault();
          event.stopPropagation();
          this.navigateToCapabilityDetails(d.data.identity);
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
          d3.select('#capDetail')
            .style('visibility', 'visible') // Show detail card
            .style('opacity', '1')

          d3.select('#capName').text(
            d.currentTarget.__data__.data.name + ' (' + d.currentTarget.__data__.data.referenceNum + ')'
          ); // Set Name
          d3.select('#capLevel').text(d.currentTarget.__data__.data.level); // Set Capability Level
          d3.select('#capDetailbody').text(d.currentTarget.__data__.data.description); // Set Body with description
          positionTreeDetailPanel(
            document.getElementById('capDetail'),
            document.getElementById('capSearchField')?.closest('.input-group'),
            document.getElementById('busCapGraph'),
            (d.currentTarget as Element).closest('g.node')
          );

          // d3.select("#busCapGraph")
          //   .style("transform", "translateY(13%)");   // Keeping this here in case the detail pane gets larger and needs to move

          // console.log("Hovered Node: ", d);  // Debug
          this.selectedCap = d.currentTarget.__data__.data; // Save selected node id for links

          function handleClick() {
            this.navigateToCapabilityDetails(this.selectedCap.identity);
          }

          // Detail Pane Controls
          var capDetail = d3.select('#capDetailLink');

          // When detail link is clicked
          capDetail.on(
            'click',
            handleClick.bind(this)
          );

          var capName = d3.select('#capName');

          // When cap link is clicked
          capName.on(
            'click',
            handleClick.bind(this)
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
    var capClose = d3.select('#capDetailClose');
    capClose.on('click', function (d) {
      d3.select('#capDetail')
        .style('visibility', 'hidden')
        .style('opacity', '0');
      resetTreeDetailPanel(document.getElementById('capDetail'));
      d3.select('#busCapGraph').style('transform', null);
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
        this.update(event, this.root);
      } else {
        alert(this.searchKey + ' not found!');
      }

      function searchChildren(d) {
        d.selected = false;
        var patt = new RegExp('\\b' + this, 'i');

        paths.push(d); // We assume this path is the right one

        if (d.data.name.match(patt) != null) {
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
            paths[index].parent.data.name != 'Manage GSA' &&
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

    // Method to handle mouse down event
    dragStart(event): void {
      if ((event.target as HTMLElement).closest('#capDetailLink, #capDetailClose')) return;

      this.dragging = true;
      this.initialMouseX = event.clientX;
      this.initialMouseY = event.clientY;

      const capDetail = d3.select(this.elementRef.nativeElement).select('#capDetail');
      const bbox = (capDetail.node() as HTMLElement).getBoundingClientRect();
      this.initialElementX = bbox.left;
      this.initialElementY = bbox.top;
      capDetail.classed('grabbing', true);
    }

    // Method to handle mouse move event
    drag(event): void {
      if (this.dragging) {
        const dx = event.clientX - this.initialMouseX;
        const dy = event.clientY - this.initialMouseY;
        const detail = d3.select(this.elementRef.nativeElement).select('#capDetail');
        const bounds = (detail.node() as HTMLElement).getBoundingClientRect();
        this.positionX = Math.min(Math.max(0, window.innerWidth - bounds.width), Math.max(0, this.initialElementX + dx));
        this.positionY = Math.min(Math.max(getStickyTop(), window.innerHeight - bounds.height), Math.max(getStickyTop(), this.initialElementY + dy));

        markTreeDetailPanelMoved(detail.node() as HTMLElement);
        detail
          .style('visibility', 'visible')
          .style('opacity', '1')
          .style('right', 'auto')
          .style('left', this.positionX + 'px')
          .style('top', this.positionY + 'px');
      }
    }

    // Method to handle mouse up event
    dragEnd(event): void {
      this.dragging = false;
      d3.select(this.elementRef.nativeElement).select('#capDetail').classed('grabbing', false);
    }

  }