import assert from 'node:assert/strict';
import test from 'node:test';
import cases from '../../contracts/fixtures/cases.json' with { type: 'json' };
import pending from '../../contracts/fixtures/pending-report.json' with { type: 'json' };
import partial from '../../contracts/fixtures/partial-report.json' with { type: 'json' };
import accepted from '../../contracts/fixtures/accepted-report.json' with { type: 'json' };
import computer from '../../contracts/fixtures/computer.json' with { type: 'json' };
import manualComputer from '../../contracts/fixtures/manual-computer.json' with { type: 'json' };
import corrected from '../../contracts/fixtures/corrected-report.json' with { type: 'json' };
import { readComputer, readReport } from '../src/app/core/contracts/inventory-contract.ts';
import { ADD_PERIPHERAL, EXCLUDE_PERIPHERAL, missingPeripherals, peripheralReviewChanges, peripheralReviewError,
  peripheralReviewResults, peripheralReviewRows, unresolvedPeripheral } from '../src/app/core/peripheral-review.ts';

const printer = { name: 'Printer', type: 'Принтер', manufacturer: 'Vendor', model: 'P100', inventoryNumber: '', localId: 'usb:111' };

test('requires a decision for each peripheral and records cleared numbers and exclusions', () => {
  const scan = { status: 'COMPLETE', devices: [
    { ...printer, inventoryNumber: '00042' },
    { ...printer, name: 'Excluded printer', localId: 'usb:222', inventoryNumber: '00042' },
  ] };
  const choices = new Map([[0, ADD_PERIPHERAL]]);
  const numbers = new Map([[0, '']]);
  assert.equal(unresolvedPeripheral(scan, choices), 'Excluded printer');
  assert.throws(() => peripheralReviewResults(scan, [], choices, numbers), /Выберите действие/);
  choices.set(1, EXCLUDE_PERIPHERAL);
  assert.equal(unresolvedPeripheral(scan, choices), undefined);
  const log = peripheralReviewResults(scan, [], choices, numbers);
  assert.deepEqual(log, [{ action: 'ADDED', inventoryNumber: '' }, { action: 'EXCLUDED', inventoryNumber: null }]);
  assert.deepEqual(peripheralReviewChanges(scan, [], choices, pending.reportId, pending.deviceId, numbers)
    .map(device => device.inventoryNumber), ['']);
  const processed = { ...accepted, peripheralScan: scan, peripheralReview: log };
  assert.deepEqual(readReport(processed).peripheralReview, log);
  assert.throws(() => readReport({ ...processed, peripheralReview: log.slice(1) }), /each row/);
  assert.throws(() => readReport({ ...pending, peripheralScan: scan, peripheralReview: log }), /JSON Schema/);
});

test('monitor specifications are optional and acceptance fills missing values without replacing manual values', () => {
  const monitor = { ...printer, name: 'Monitor', type: 'Монитор',
    monitor: { diagonalInches: 23.8, widthPx: 1920, heightPx: 1080 } };
  const scan = device => ({ status: 'COMPLETE', devices: [device] });
  const read = device => readReport({ ...pending, peripheralScan: scan(device) }).peripheralScan.devices[0];
  assert.deepEqual(read(monitor), monitor);
  const { monitor: specs, localId, ...fields } = monitor;
  assert.equal(read({ ...fields, localId }).monitor, undefined);
  assert.throws(() => read({ ...monitor, monitor: { ...specs, heightPx: null } }), /JSON Schema/);
  assert.throws(() => read({ ...monitor, type: 'Принтер' }), /JSON Schema/);

  const card = { ...fields, id: 'existing', placement: { kind: 'CONNECTED', computerId: pending.deviceId },
    monitor: { diagonalInches: 24, widthPx: null, heightPx: null } };
  const changes = decisions => peripheralReviewChanges(scan(monitor), [card], decisions, pending.reportId, pending.deviceId);
  assert.deepEqual(changes(new Map([[0, ADD_PERIPHERAL]]))[0].monitor, specs);
  assert.deepEqual(changes(new Map([[0, card.id]]))[0].monitor, { ...specs, diagonalInches: 24 });
  const detected = { ...card, observation: { status: 'DETECTED', localId, reportId: pending.reportId } };
  const empty = { status: 'COMPLETE', devices: [] };
  assert.deepEqual(missingPeripherals(empty, [detected], new Map()), []);
  assert.deepEqual(missingPeripherals({ ...empty, monitorDetection: true }, [detected], new Map()), [detected]);
});

test('reads a complete empty scan, a partial scan and a legacy report independently', () => {
  const partialScan = { status: 'PARTIAL', devices: [printer, { ...printer, localId: null }] };
  assert.equal(readReport(pending).peripheralScan, undefined);
  assert.deepEqual(readReport({ ...pending, peripheralScan: { status: 'COMPLETE', devices: [] } }).peripheralScan.devices, []);
  assert.deepEqual(readReport({ ...pending, peripheralScan: partialScan }).peripheralScan, partialScan);
  assert.throws(() => readReport({ ...pending, peripheralScan: { ...partialScan, devices: [printer, printer] } }),
    /duplicate peripheral localId/);
  assert.throws(() => readReport({ ...pending, peripheralScan: { ...partialScan, devices: [{ ...printer, type: '   ' }] } }),
    /JSON Schema/);
  assert.throws(() => readReport({ ...pending,
    peripheralScan: { ...partialScan, devices: Array.from({ length: 13 }, () => ({ ...printer, localId: null })) } }),
    /JSON Schema/);
});

test('review preserves manual fields, blocks ambiguous duplicate mappings and marks confidently missing devices', () => {
  const { localId, ...fields } = printer;
  const deviceId = pending.deviceId;
  const placement = { kind: 'CONNECTED', computerId: deviceId };
  const reportId = pending.reportId;
  const cards = [
    { ...fields, id: 'first', inventoryNumber: '00042', placement,
      observation: { reportId, localId, status: 'DETECTED' } },
    { ...fields, id: 'second', name: 'Missing scanner', placement,
      observation: { reportId, localId: 'usb:222', status: 'DETECTED' } },
    { ...fields, id: 'manual', name: 'Manual printer', placement },
  ];
  const scan = { status: 'COMPLETE', devices: [printer, { ...printer, localId: null }, { ...printer, localId: 'usb:333' }] };
  assert.deepEqual(peripheralReviewRows(scan, cards)[0].exact.map(device => device.id), ['first']);
  assert.match(peripheralReviewError(scan, cards, new Map([[0, ADD_PERIPHERAL]])), /Проверьте/);
  assert.match(peripheralReviewError(scan, cards, new Map([[1, 'manual'], [2, 'manual']])), /нескольких/);
  assert.deepEqual(missingPeripherals({ ...scan, status: 'PARTIAL' }, cards, new Map()), []);
  assert.deepEqual(missingPeripherals(scan, cards, new Map()).map(device => device.id), ['second']);
  const changes = peripheralReviewChanges(scan, cards, new Map([[0, 'first'], [2, ADD_PERIPHERAL]]), reportId, deviceId);
  assert.equal(changes[0].observation.status, 'NOT_DETECTED');
  assert.equal(changes[1].inventoryNumber, '00042');
  assert.equal(changes[2].placement.computerId, deviceId);
  const returned = { ...cards[0], observation: { ...cards[0].observation, status: 'NOT_DETECTED' } };
  assert.equal(peripheralReviewChanges(scan, [returned], new Map([[0, returned.id]]), reportId, deviceId)
    .at(0).observation.status, 'DETECTED');
  const ambiguous = [...cards, { ...cards[0], id: 'duplicate' }];
  assert.equal(peripheralReviewRows(scan, ambiguous)[0].exact.length, 2);
  assert.deepEqual(missingPeripherals({ status: 'COMPLETE', devices: [{ ...printer, localId: null }] }, cards, new Map())
    .map(device => device.id), ['second']);
});

const sources = { pending, partial, accepted, computer, 'manual-computer': manualComputer, corrected };
for (const fixture of cases) {
  test(fixture.name, () => {
    const document = structuredClone(sources[fixture.source]);
    for (const change of fixture.changes) {
      const path = change.path.slice(1).split('/');
      const last = path.pop();
      const parent = path.reduce((object, part) => object[part], document);
      if (Object.hasOwn(change, 'value')) {
        parent[last] = change.value;
      } else {
        delete parent[last];
      }
    }
    const read = fixture.source.endsWith('computer') ? readComputer : readReport;
    if (fixture.expected === null) {
      assert.deepEqual(read(document), document);
    } else {
      assert.throws(() => read(document), { message: 'Invalid inventory data: ' + fixture.expected });
    }
  });
}

test('reads different module sizes and retains leading zeros', () => {
  const report = readReport(pending);
  assert.equal(report.assignment.inventoryNumber, '000123');
  assert.equal(report.assignment.room, '010');
  assert.equal(report.hardware.ramSlots[1].capacityBytes, 8 * 1024 ** 3);
  assert.equal(report.hardware.ramSlots[3].capacityBytes, 16 * 1024 ** 3);
  assert.equal(report.hardware.ramSlots[3].speedMtps, null);
});

test('rejects a structurally valid report over 64 KiB', () => {
  const document = structuredClone(pending);
  const label = '\u{1F5A5}'.repeat(256);
  const disk = { ...document.hardware.disks[0], model: label, interface: label };
  document.hardware.disks = Array.from({ length: 64 }, () => ({ ...disk }));
  document.hardware.storageTotalBytes = 64 * disk.capacityBytes;
  assert.throws(() => readReport(document), { message: 'Invalid inventory data: report exceeds 64 KiB' });
});
