const test = require('node:test');
const assert = require('node:assert');
const { brickName, buildBricksTree } = require('./it-bricks');

test('brickName uses manufacturer + product without repeating the manufacturer', () => {
  assert.strictEqual(brickName({ ManufacturerName: 'HashiCorp', SoftwareProductName: 'Terraform' }), 'HashiCorp Terraform');
  assert.strictEqual(brickName({ ManufacturerName: 'Docusign', SoftwareProductName: 'Docusign PKI' }), 'Docusign PKI');
  assert.strictEqual(brickName({ ManufacturerName: 'Elastic', SoftwareProductName: 'null' }), 'Elastic');
  assert.strictEqual(brickName({ ManufacturerName: null, SoftwareProductName: null, Keyname: 'IETF SSH-2' }), 'IETF SSH-2');
});

test('buildBricksTree rolls versions into one brick and keeps per-category statuses separate', () => {
  const base = { BlueprintId: 1, Blueprint: 'BP', WallId: 2, Wall: 'Wall', ManufacturerName: 'Cisco', SoftwareProductName: 'WebEx', ITStandardStatus: 'Approved' };
  const rows = [
    { ...base, CategoryId: 10, Category: 'VTC', ITStandardId: 1, ITStandardName: 'WebEx v45', BricksStatusId: 2, BricksStatus: 'Standard' },
    { ...base, CategoryId: 10, Category: 'VTC', ITStandardId: 2, ITStandardName: 'WebEx v46', BricksStatusId: 2, BricksStatus: 'Standard' },
    { ...base, CategoryId: 11, Category: 'VoIP', ITStandardId: 1, ITStandardName: 'WebEx v45', BricksStatusId: 1, BricksStatus: 'Preferred' },
  ];
  const [bp] = buildBricksTree(rows);
  const [voip, vtc] = bp.walls[0].categories;
  assert.strictEqual(bp.brickCount, 2);
  assert.deepStrictEqual(vtc.bricks.map(b => [b.name, b.status, b.standards.length]), [['Cisco WebEx', 'Standard', 2]]);
  assert.deepStrictEqual(voip.bricks.map(b => [b.name, b.status]), [['Cisco WebEx', 'Preferred']]);
});
