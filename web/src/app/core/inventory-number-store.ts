import { doc, serverTimestamp } from 'firebase/firestore/lite';
import type { Firestore, Transaction } from 'firebase/firestore/lite';
import { inventoryNumberKey, type InventoryNumberOwner } from '../../../../shared/inventory-numbers.mjs';

type NumberChange = InventoryNumberOwner & { name: string; before?: string; after?: string; validateOnly?: true };
type DisplayOwner = InventoryNumberOwner & { name: string; location: string; retired: boolean };
type Reservation = { owner: InventoryNumberOwner | null };

export class InventoryNumbersNotReady extends Error {
  constructor() { super('Реестр инвентарных номеров ещё не подготовлен.'); }
}

export class InventoryNumberConflict extends Error {
  constructor(readonly number: string, readonly target: string, readonly owner: DisplayOwner | null,
      readonly duplicate: string = '') {
    super(owner
      ? 'Номер «' + number.trim() + '» для «' + target + '» уже присвоен «' + owner.name + '».'
      : 'Номер «' + number.trim() + '» указан одновременно у «' + target + '» и «' + duplicate + '».');
  }
}

function sameOwner(left: InventoryNumberOwner | null, right: InventoryNumberOwner): boolean {
  return left?.kind === right.kind && left.id === right.id;
}

async function displayOwner(transaction: Transaction, db: Firestore, owner: InventoryNumberOwner): Promise<DisplayOwner> {
  const data = (await transaction.get(doc(db, owner.kind, owner.id))).data();
  const placement = data?.['placement'];
  const location = owner.kind === 'computers' ? data
    : placement?.kind === 'STANDALONE' ? placement.location
      : placement?.computerId ? (await transaction.get(doc(db, 'computers', placement.computerId))).data() : null;
  return { ...owner, name: data?.[owner.kind === 'computers' ? 'hostname' : 'name'] ?? owner.id,
    location: [location?.['building'], location?.['floor'] && 'этаж ' + location['floor'],
      location?.['room'] && 'каб. ' + location['room']].filter(Boolean).join(' · '),
    retired: data?.['status'] === 'RETIRED' };
}

// Read and validate before the caller queues any other writes.
export async function planInventoryNumbers(transaction: Transaction, db: Firestore, changes: readonly NumberChange[], uid: string) {
  const claimed = new Map<string, NumberChange>();
  const released = new Map<string, NumberChange>();
  for (const change of changes) {
    const before = inventoryNumberKey(change.before ?? '');
    const after = inventoryNumberKey(change.after ?? '');
    if (after) {
      const other = claimed.get(after);
      if (other) throw new InventoryNumberConflict(change.after!, change.name, null, other.name);
      claimed.set(after, change);
    }
    if (before && before !== after) released.set(before, change);
  }
  const keys = new Set([...released.keys(), ...[...claimed].filter(([key, change]) =>
    key !== inventoryNumberKey(change.before ?? '')).map(([key]) => key)]);
  if (!keys.size) return () => {};
  const state = await transaction.get(doc(db, 'settings', 'inventoryNumbers'));
  if (state.get('ready') !== true) throw new InventoryNumbersNotReady();
  const reservations = await Promise.all([...keys].map(async key => {
    const ref = doc(db, 'inventoryNumbers', key);
    const current = (await transaction.get(ref)).data() as Reservation | undefined;
    return { ref, owner: current?.owner ?? null, next: claimed.get(key), previous: released.get(key) };
  }));
  for (const { owner, next } of reservations) {
    if (owner && next && !sameOwner(owner, next)) {
      throw new InventoryNumberConflict(next.after!, next.name, await displayOwner(transaction, db, owner));
    }
  }
  return () => {
    for (const { ref, owner, next, previous } of reservations) {
      if (previous && sameOwner(owner, previous)) {
        transaction.set(doc(db, 'inventoryNumberReleases', crypto.randomUUID()), {
          key: ref.id, number: previous.before!, owner, name: previous.name, releasedBy: uid, releasedAt: serverTimestamp(),
        });
      }
      if (next && !next.validateOnly) transaction.set(ref, { owner: { kind: next.kind, id: next.id } });
      else if (previous && sameOwner(owner, previous)) transaction.delete(ref);
    }
  };
}
