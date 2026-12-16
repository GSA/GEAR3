const PANEL_GAP_PX = 12;
const VIEWPORT_MARGIN_PX = 16;
// Matches the panel's CSS `right` offset so the default spot clears the "Give Feedback" tab.
const RIGHT_OFFSET_PX = 48;
// Fixed headers the panel must stay below when stuck to the top of the viewport.
const FIXED_HEADER_SELECTORS = 'app-banner, app-topbar';
// Left side nav; it expands over the page on hover, so the panel must stay to its right.
const SIDENAV_SELECTOR = '.sidebar-container';
// Fixed page widgets (e.g. the chatbot launcher) the panel should never sit on top of.
const FIXED_OVERLAY_SELECTORS = '.gear-chatbot';
const OVERLAY_WEIGHT = 1000;
// Covering the node the user is hovering is worse than covering any other node.
const HOVERED_NODE_WEIGHT = 5;
// Only move to a new spot when it hides noticeably fewer nodes, so the panel doesn't jump around.
const MOVE_THRESHOLD = 1;
// Matches the tree's expand/collapse transition so we measure nodes after they settle.
const TREE_TRANSITION_MS = 350;

type Corner = 'top-right' | 'top-left' | 'bottom-right' | 'bottom-left';
const CORNERS: Corner[] = ['top-right', 'top-left', 'bottom-right', 'bottom-left'];

interface Rect { left: number; top: number; right: number; bottom: number; }

export function getStickyTop(): number {
  const headerBottom = Array.from(document.querySelectorAll(FIXED_HEADER_SELECTORS))
    .map((el) => el.getBoundingClientRect().bottom)
    .reduce((max, bottom) => Math.max(max, bottom), 0);
  return headerBottom + PANEL_GAP_PX;
}

function overlaps(a: Rect, b: Rect): boolean {
  return a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;
}

function getCornerRect(corner: Corner, width: number, height: number, area: Rect): Rect {
  const left = corner.endsWith('right') ? area.right - width : area.left;
  const top = corner.startsWith('top') ? area.top : area.bottom - height;
  return { left, top, right: left + width, bottom: top + height };
}

// Places a tree detail panel in whichever corner of the visible tree area hides the fewest nodes
// (never on top of fixed widgets like the chatbot).
// The area starts just below the search bar (or the sticky header once the search bar scrolls away).
// Skipped once the user has dragged the panel.
export function positionTreeDetailPanel(
  panel: HTMLElement | null,
  anchor: Element | null,
  graph: Element | null,
  hoveredNode?: Element | null
): void {
  if (!panel || !anchor || panel.dataset.userPositioned === 'true') return;

  const width = panel.offsetWidth;
  const height = panel.offsetHeight;
  const anchorBounds = anchor.getBoundingClientRect();
  const stickyTop = getStickyTop();
  const graphBounds = graph?.getBoundingClientRect();

  const area: Rect = {
    left: Math.max(
      VIEWPORT_MARGIN_PX,
      graphBounds?.left ?? VIEWPORT_MARGIN_PX,
      (document.querySelector(SIDENAV_SELECTOR)?.getBoundingClientRect().right ?? 0) + PANEL_GAP_PX
    ),
    right: window.innerWidth - RIGHT_OFFSET_PX,
    top: Math.max(stickyTop, anchorBounds.bottom + PANEL_GAP_PX),
    bottom: window.innerHeight - VIEWPORT_MARGIN_PX,
  };
  // Keep the panel fully on screen if the visible area is shorter than the panel.
  area.top = Math.min(area.top, Math.max(stickyTop, area.bottom - height));

  const nodes = graph
    ? Array.from(graph.querySelectorAll('g.node')).map((node) => ({
        rect: node.getBoundingClientRect() as Rect,
        weight: node === hoveredNode ? HOVERED_NODE_WEIGHT : 1,
      }))
    : [];
  document.querySelectorAll(FIXED_OVERLAY_SELECTORS).forEach((overlay) => {
    nodes.push({ rect: overlay.getBoundingClientRect() as Rect, weight: OVERLAY_WEIGHT });
  });

  const score = (corner: Corner) => {
    const rect = getCornerRect(corner, width, height, area);
    return nodes.reduce((total, node) => total + (overlaps(rect, node.rect) ? node.weight : 0), 0);
  };

  const current = (panel.dataset.corner as Corner) || 'top-right';
  let best = current;
  let bestScore = score(current);
  for (const corner of CORNERS) {
    const cornerScore = score(corner);
    if (cornerScore <= bestScore - MOVE_THRESHOLD) {
      best = corner;
      bestScore = cornerScore;
    }
  }

  const rect = getCornerRect(best, width, height, area);
  panel.dataset.corner = best;
  panel.style.right = 'auto';
  panel.style.left = `${rect.left}px`;
  panel.style.top = `${rect.top}px`;
}

// Re-positions the panel on scroll, resize, and tree expand/collapse while it is visible.
// Returns a cleanup function.
export function trackTreeDetailPanel(panelId: string, anchorId: string, graphId: string): () => void {
  let frame = 0;
  let settleTimer = 0;
  const reposition = () => {
    if (frame) return;
    frame = requestAnimationFrame(() => {
      frame = 0;
      const panel = document.getElementById(panelId);
      if (!panel || panel.style.visibility !== 'visible') return;
      positionTreeDetailPanel(
        panel,
        document.getElementById(anchorId)?.closest('.input-group'),
        document.getElementById(graphId)
      );
    });
  };
  const repositionAfterTreeChange = () => {
    window.clearTimeout(settleTimer);
    settleTimer = window.setTimeout(reposition, TREE_TRANSITION_MS);
  };

  const graph = document.getElementById(graphId);
  // Capture phase so scrolling on <body> or any scroll container is picked up.
  document.addEventListener('scroll', reposition, true);
  window.addEventListener('resize', reposition);
  graph?.addEventListener('click', repositionAfterTreeChange);
  // Fires on every frame of the side nav's expand/collapse animation.
  const sidenav = document.querySelector(SIDENAV_SELECTOR);
  const sidenavObserver = sidenav ? new ResizeObserver(reposition) : null;
  if (sidenav) sidenavObserver?.observe(sidenav);

  return () => {
    document.removeEventListener('scroll', reposition, true);
    window.removeEventListener('resize', reposition);
    graph?.removeEventListener('click', repositionAfterTreeChange);
    sidenavObserver?.disconnect();
    if (frame) cancelAnimationFrame(frame);
    window.clearTimeout(settleTimer);
  };
}

export function markTreeDetailPanelMoved(panel: HTMLElement | null): void {
  if (panel) panel.dataset.userPositioned = 'true';
}

// Clears any dragged position so the next hover re-places the panel automatically.
export function resetTreeDetailPanel(panel: HTMLElement | null): void {
  if (!panel) return;
  delete panel.dataset.userPositioned;
  delete panel.dataset.corner;
  panel.style.left = '';
  panel.style.right = '';
  panel.style.top = '';
}
