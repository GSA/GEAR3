import { PreviousRouteService } from '@services/previous-route/previous-route.service';

const STORAGE_PREFIX = 'gear3_tree_view_state_';
// Matches the tree's expand/collapse transition so the page is full height before scrolling.
const TREE_TRANSITION_MS = 350;

interface TreeViewState {
  expanded: string[];
  selected: string[];
  searchKey: string;
  // [scrollLeft, scrollTop] for the graph element and each ancestor up to the document.
  scrollChain: Array<[number, number]>;
}

function forEachNode(node: any, visit: (node: any) => void): void {
  visit(node);
  (node.children || node._children || []).forEach((child: any) => forEachNode(child, visit));
}

function getScrollChain(graph: Element): Element[] {
  const chain: Element[] = [];
  for (let el: Element | null = graph; el; el = el.parentElement) chain.push(el);
  if (document.scrollingElement && !chain.includes(document.scrollingElement)) {
    chain.push(document.scrollingElement);
  }
  return chain;
}

// Remembers which branches are open, the search highlight, and scroll positions before
// leaving a tree model for a detail page.
export function saveTreeViewState(treeKey: string, root: any, searchKey: string | undefined, graph: Element): void {
  const state: TreeViewState = { expanded: [], selected: [], searchKey: searchKey || '', scrollChain: [] };
  forEachNode(root, (node) => {
    const id = String(node.data.identity);
    if (node.children && node !== root) state.expanded.push(id);
    if (node.selected) state.selected.push(id);
  });
  state.scrollChain = getScrollChain(graph).map((el) => [el.scrollLeft, el.scrollTop]);

  try {
    sessionStorage.setItem(STORAGE_PREFIX + treeKey, JSON.stringify(state));
  } catch {}
}

// Returns the saved state only when the user is coming straight back from one of this tree's
// detail pages (browser Back or breadcrumb), so visiting the model from the menu starts fresh.
export function getReturningTreeViewState(
  treeKey: string,
  previousRouteService: PreviousRouteService,
  modelPath: string,
  detailPathPrefix: string
): TreeViewState | null {
  const lastOtherPage = previousRouteService.getMostRecentEntryExcluding(modelPath);
  if (!lastOtherPage?.url.split('?')[0].startsWith(detailPathPrefix)) return null;

  try {
    const stored = sessionStorage.getItem(STORAGE_PREFIX + treeKey);
    return stored ? JSON.parse(stored) : null;
  } catch {
    return null;
  }
}

// Re-opens saved branches on a freshly collapsed tree and re-applies the search highlight.
// Returns the highlighted nodes so the caller can treat them as the active search path.
export function applyTreeViewState(root: any, state: TreeViewState): any[] {
  const expanded = new Set(state.expanded);
  const selected = new Set(state.selected);
  const selectedNodes: any[] = [];

  forEachNode(root, (node) => {
    const id = String(node.data.identity);
    if (expanded.has(id) && node._children) {
      node.children = node._children;
      node._children = null;
    }
    if (selected.has(id)) {
      node.selected = true;
      selectedNodes.push(node);
    }
  });

  return selectedNodes;
}

export function restoreTreeScroll(state: TreeViewState, graph: Element): void {
  window.setTimeout(() => {
    getScrollChain(graph).forEach((el, index) => {
      const saved = state.scrollChain[index];
      if (!saved) return;
      el.scrollLeft = saved[0];
      el.scrollTop = saved[1];
    });
  }, TREE_TRANSITION_MS);
}
