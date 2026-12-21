/**
 * IT Bricks helpers: turn flat zk_technology_TRM rows (one per IT standard with a Bricks status)
 * into the Blueprint (TRM Domain) > Wall (TRM Area) > Category > Brick tree used by the dynamic view.
 * A brick rolls up every version record of the same Manufacturer + Product that shares a Bricks status.
 */

const STATUS_DISPLAY_ORDER = ['Preferred', 'Standard', 'Specialized', 'Emerging', 'In-Containment', 'Retired'];

function clean(value) {
  if (value === null || value === undefined) return '';
  const s = String(value).trim();
  return s.toLowerCase() === 'null' ? '' : s;
}

/** Manufacturer + Product label; the manufacturer is not repeated when the product already starts with it. */
function brickName(row) {
  const mfr = clean(row.ManufacturerName);
  const product = clean(row.SoftwareProductName);
  if (!product) return mfr || clean(row.Keyname) || clean(row.ITStandardName);
  if (!mfr || product.toLowerCase().startsWith(mfr.toLowerCase())) return product;
  return `${mfr} ${product}`;
}

function statusRank(name) {
  const i = STATUS_DISPLAY_ORDER.indexOf(name);
  return i === -1 ? STATUS_DISPLAY_ORDER.length : i;
}

function sortStatuses(statuses) {
  return [...statuses].sort((a, b) => statusRank(a.Keyname) - statusRank(b.Keyname) || a.Id - b.Id);
}

function buildBricksTree(rows) {
  const blueprints = new Map();
  for (const r of rows) {
    if (!blueprints.has(r.BlueprintId)) {
      blueprints.set(r.BlueprintId, { id: r.BlueprintId, name: r.Blueprint, description: r.BlueprintDescription, walls: new Map() });
    }
    const bp = blueprints.get(r.BlueprintId);
    if (!bp.walls.has(r.WallId)) {
      bp.walls.set(r.WallId, { id: r.WallId, name: r.Wall, description: r.WallDescription, categories: new Map() });
    }
    const wall = bp.walls.get(r.WallId);
    if (!wall.categories.has(r.CategoryId)) {
      wall.categories.set(r.CategoryId, { id: r.CategoryId, name: r.Category, bricks: new Map() });
    }
    const cat = wall.categories.get(r.CategoryId);
    const name = brickName(r);
    const key = `${name.toLowerCase()}|${r.BricksStatusId}`;
    if (!cat.bricks.has(key)) {
      cat.bricks.set(key, { name, statusId: r.BricksStatusId, status: r.BricksStatus, standards: [] });
    }
    const brick = cat.bricks.get(key);
    if (!brick.standards.some(s => s.id === r.ITStandardId)) {
      brick.standards.push({ id: r.ITStandardId, name: r.ITStandardName, status: r.ITStandardStatus });
    }
  }

  const byName = (a, b) => a.name.localeCompare(b.name);
  return [...blueprints.values()].map(bp => {
    const walls = [...bp.walls.values()].map(w => {
      const categories = [...w.categories.values()].map(c => ({
        id: c.id,
        name: c.name,
        bricks: [...c.bricks.values()]
          .map(b => ({ ...b, standards: b.standards.sort(byName) }))
          .sort((a, b) => statusRank(a.status) - statusRank(b.status) || byName(a, b)),
      })).sort(byName);
      return {
        id: w.id, name: w.name, description: w.description, categories,
        brickCount: categories.reduce((n, c) => n + c.bricks.length, 0),
      };
    }).sort(byName);
    return {
      id: bp.id, name: bp.name, description: bp.description, walls,
      brickCount: walls.reduce((n, w) => n + w.brickCount, 0),
    };
  });
}

module.exports = { brickName, buildBricksTree, sortStatuses };
