import type { Peripheral, PeripheralObservation, PeripheralScan } from './contracts/peripheral';

export const ADD_PERIPHERAL = 'add';
export type PeripheralDecisions = ReadonlyMap<number, string>;

function signature(device: Peripheral | PeripheralObservation): string {
  return JSON.stringify([device.type, device.name, device.manufacturer, device.model]
    .map(value => value.trim().toLowerCase().replace(/\s+/g, ' ')));
}

export function peripheralReviewRows(scan: PeripheralScan, cards: readonly Peripheral[]) {
  return scan.devices.map((device, index) => {
    const exact = device.localId ? cards.filter(card => card.observation?.localId === device.localId) : [];
    const similar = cards.filter(card => signature(card) === signature(device)
      && (!card.observation?.localId || !device.localId));
    return { index, device, exact, similar, canAdd: exact.length === 0 };
  });
}

export function peripheralReviewError(scan: PeripheralScan, cards: readonly Peripheral[], decisions: PeripheralDecisions): string {
  const rows = peripheralReviewRows(scan, cards);
  const applied = new Set<string>();
  for (const [index, choice] of decisions) {
    const row = rows[index];
    if (!row || (choice === ADD_PERIPHERAL && !row.canAdd)) return 'Проверьте выбор для периферии.';
    if (choice === ADD_PERIPHERAL) continue;
    const target = cards.find(card => card.id === choice);
    if (!target || (row.exact.length > 0 && !row.exact.includes(target))) return 'Проверьте привязку периферии.';
    if (applied.has(choice)) return 'Одна карточка устройства выбрана для нескольких строк отчёта.';
    if (rows.some(other => other.index !== index && other.exact.includes(target))) {
      return 'Карточка уже соответствует другой строке по идентификатору.';
    }
    applied.add(choice);
  }
  return '';
}

export function missingPeripherals(scan: PeripheralScan, cards: readonly Peripheral[], decisions: PeripheralDecisions): Peripheral[] {
  if (scan.status !== 'COMPLETE') return [];
  const rows = peripheralReviewRows(scan, cards);
  const alreadySelected = new Set(decisions.values());
  return cards.filter(card => card.observation?.status === 'DETECTED' && card.observation.localId
    && (scan.monitorDetection === true || card.type.trim().toLowerCase() !== 'монитор')
    && !alreadySelected.has(card.id) && !rows.some(row => row.exact.includes(card) || row.similar.includes(card)));
}

export function peripheralReviewChanges(scan: PeripheralScan, cards: readonly Peripheral[], decisions: PeripheralDecisions,
    reportId: string, computerId: string, numbers?: ReadonlyMap<number, string>): Peripheral[] {
  const error = peripheralReviewError(scan, cards, decisions);
  if (error) throw new Error(error);
  const changes = missingPeripherals(scan, cards, decisions).map(card => ({
    ...card, observation: { ...card.observation!, reportId, status: 'NOT_DETECTED' as const },
  }));
  const detected = [...decisions].map(([index, choice]): Peripheral => {
    const { localId, ...fields } = scan.devices[index];
    const existing = cards.find(card => card.id === choice);
    const observation = { reportId, localId: localId ?? existing?.observation?.localId ?? null, status: 'DETECTED' as const };
    const monitor = existing && fields.monitor && existing.type.trim().toLowerCase() === fields.type.trim().toLowerCase() ? {
      diagonalInches: existing.monitor?.diagonalInches ?? fields.monitor.diagonalInches,
      widthPx: existing.monitor?.widthPx ?? fields.monitor.widthPx,
      heightPx: existing.monitor?.heightPx ?? fields.monitor.heightPx,
    } : existing?.monitor;
    return existing ? { ...existing, ...(monitor ? { monitor } : {}), observation }
      : { ...fields, inventoryNumber: numbers?.get(index)?.trim() ?? fields.inventoryNumber,
          id: crypto.randomUUID(), placement: { kind: 'CONNECTED', computerId }, observation };
  });
  return [...changes, ...detected];
}
