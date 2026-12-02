import { readFile } from 'node:fs/promises';
import { initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { getFirestore, Timestamp } from 'firebase-admin/firestore';
import { inventoryNumberOwners } from '../../shared/inventory-numbers.mjs';
import { locationFields, locationId, locationParents } from '../../shared/location-directory.mjs';

for (const variable of ['FIRESTORE_EMULATOR_HOST', 'FIREBASE_AUTH_EMULATOR_HOST']) {
  if (!/^127\.0\.0\.1:[0-9]+$/.test(process.env[variable] ?? '')) {
    throw new Error(variable + ' must point to a local emulator.');
  }
}
initializeApp({ projectId: 'demo-pcinventory' });
const db = getFirestore();
const auth = getAuth();
const uid = 'demo-inventory-number-admin';
const email = 'inventory-demo@example.test';
const password = 'DemoInventory2026!';
try {
  await auth.getUser(uid);
} catch (error) {
  if (error.code !== 'auth/user-not-found') throw error;
  await auth.createUser({ uid, email, password, emailVerified: true });
}

const readFixture = async name => JSON.parse(await readFile(new URL('../../contracts/fixtures/' + name + '.json', import.meta.url), 'utf8'));
const card = await readFixture('manual-computer');
const report = await readFixture('pending-report');
const stamp = Timestamp.now();
const id = suffix => '60000000-0000-4000-8000-0000000000' + suffix;
const building = 'Демо-корпус';
const location = { building, floor: '2', room: '010' };
const activeId = 'manual-' + id('01');
const retiredId = 'manual-' + id('02');
const baseCard = { ...card, ...location, assignmentUpdatedAt: stamp, assignmentUpdatedBy: uid };
const records = [
  ['computers/' + activeId, { ...baseCard, deviceId: activeId, hostname: 'DEMO-NUMBER-PC', inventoryNumber: 'ДЕМО-0100' }],
  ['computers/' + retiredId, { ...baseCard, deviceId: retiredId, hostname: 'DEMO-ARCHIVE-PC',
    inventoryNumber: 'ДЕМО-0200', status: 'RETIRED' }],
  ['peripherals/' + id('03'), { name: 'ДЕМО-принтер с номером', type: 'Принтер', manufacturer: '', model: '',
    inventoryNumber: 'ДЕМО-0300', placement: { kind: 'STANDALONE', location, hostname: '', networkMode: 'UNKNOWN', ipv4: '' } }],
  ['peripherals/' + id('04'), { name: 'ДЕМО-монитор с номером', type: 'Монитор', manufacturer: '', model: '',
    inventoryNumber: 'ДЕМО-0400', placement: { kind: 'CONNECTED', computerId: activeId } }],
];
for (const [suffix, hostname, number, peripheralNumber] of [
  ['10', 'DEMO-CONFLICT-PC', ' демо-0100 ', ''],
  ['11', 'DEMO-CONFLICT-PERIPHERAL', '', 'ДЕМО-0300'],
  ['12', 'DEMO-REUSE-NUMBER', 'ДЕМО-0200', ''],
  ['14', 'DEMO-DUPLICATE-IN-REPORT', 'ДЕМО-0600', 'ДЕМО-0600'],
  ['15', 'DEMO-EXPLICIT-PERIPHERAL', '', 'ДЕМО-0300'],
  ['16', 'DEMO-REVIEW-CHECK', '', 'ДЕМО-0300'],
]) {
  const { inventoryNumber: _, ...assignment } = report.assignment;
  records.push(['inventoryReports/' + id(suffix), {
    ...report, reportId: id(suffix), deviceId: 'smbios-' + id(String(Number(suffix) + 10)),
    hardware: { ...report.hardware, hostname }, assignment: { ...assignment, ...location, ...(number ? { inventoryNumber: number } : {}) },
    submittedAt: stamp,
    ...(peripheralNumber ? { peripheralScan: { status: 'COMPLETE', devices: [{
      name: number ? 'Принтер с номером ПК' : 'Принтер из отчёта',
      type: 'Принтер', manufacturer: '', model: '', inventoryNumber: peripheralNumber,
      localId: 'pnp:inventory-number-demo',
    }, ...(['15', '16'].includes(suffix) ? [{
      name: 'Монитор из отчёта', type: 'Монитор', manufacturer: '', model: '', inventoryNumber: 'ДЕМО-0400',
      localId: 'pnp:inventory-review-demo-monitor',
    }] : [])] } } : {}),
  }]);
}
for (const place of locationParents(location)) records.push(['locations/' + await locationId(place), locationFields(place)]);
records.push(['users/' + uid, { email, role: 'ADMIN', enabled: true }]);
await db.runTransaction(async tx => {
  const rows = await tx.getAll(...records.map(([path]) => db.doc(path)));
  rows.forEach((row, index) => {
    if (!row.exists) tx.create(row.ref, records[index][1]);
  });
});

const settings = db.doc('settings/inventoryNumbers');
await db.runTransaction(async tx => {
  const [computers, peripherals, reservations] = await Promise.all(['computers', 'peripherals', 'inventoryNumbers']
    .map(name => tx.get(db.collection(name))));
  const owners = inventoryNumberOwners([computers, peripherals].flatMap((snapshot, index) => snapshot.docs.map(row => ({
    kind: index === 0 ? 'computers' : 'peripherals', id: row.id, number: row.get('inventoryNumber') ?? '',
  }))));
  for (const [key, matches] of owners) {
    if (matches.length > 1) throw new Error('Duplicate ' + key + ': ' + matches.map(owner => owner.kind + '/' + owner.id).join(', '));
  }
  for (const row of reservations.docs) {
    const owner = owners.get(row.id)?.[0];
    if (!owner || row.get('owner.kind') !== owner.kind || row.get('owner.id') !== owner.id) {
      throw new Error('Invalid reservation ' + row.id);
    }
    owners.delete(row.id);
  }
  for (const [key, [owner]] of owners) tx.create(db.doc('inventoryNumbers/' + key), { owner });
  tx.set(settings, { ready: true });
});
console.log('Inventory-number demo is ready for ' + email);
