import type { InventoryLocation } from '../../../../../shared/location-directory.mjs';
import type { AdapterMode } from './inventory-types';

export const peripheralTypes = ['Монитор', 'Принтер', 'Сканер', 'МФУ', 'Роутер', 'Коммутатор', 'Точка доступа', 'ИБП'];
export const networkModes: Record<AdapterMode, string> = { UNKNOWN: 'Не определён', DHCP: 'DHCP', STATIC: 'Статический' };

export type PeripheralPlacement =
  | { kind: 'CONNECTED'; computerId: string }
  | { kind: 'STANDALONE'; location: InventoryLocation; hostname: string; networkMode: AdapterMode; ipv4: string };

export interface PeripheralFields {
  name: string;
  type: string;
  manufacturer: string;
  model: string;
  inventoryNumber: string;
  monitor?: MonitorSpecs;
  placement: PeripheralPlacement;
}

export interface MonitorSpecs {
  diagonalInches: number | null;
  widthPx: number | null;
  heightPx: number | null;
}

export const isMonitor = (type: string): boolean => type.trim().toLowerCase() === 'монитор';

export function validMonitorSpecs(value?: MonitorSpecs): boolean {
  if (!value) return true;
  const { diagonalInches, widthPx, heightPx } = value;
  const pixels = (size: number | null) => size !== null && Number.isInteger(size) && size >= 1 && size <= 32768;
  return (diagonalInches === null || Number.isFinite(diagonalInches) && diagonalInches >= 0.1 && diagonalInches <= 1000)
    && (widthPx === null && heightPx === null || pixels(widthPx) && pixels(heightPx));
}

export function monitorFields(type: string, monitor?: MonitorSpecs): { monitor?: MonitorSpecs } {
  return isMonitor(type) && monitor && (monitor.diagonalInches !== null || monitor.widthPx !== null) ? { monitor } : {};
}

export function monitorText(specs?: MonitorSpecs): string {
  return specs ? [
    specs.diagonalInches === null ? '' : specs.diagonalInches.toLocaleString('ru-RU', { maximumFractionDigits: 2 }) + '″',
    specs.widthPx !== null && specs.heightPx !== null ? `${specs.widthPx} × ${specs.heightPx}` : '',
  ].filter(Boolean).join(' · ') : '';
}

export interface Peripheral extends PeripheralFields {
  id: string;
  observation?: { reportId: string; localId: string | null; status: 'DETECTED' | 'NOT_DETECTED' };
}

export type PeripheralObservation = Omit<PeripheralFields, 'placement'> & { localId: string | null };
export interface PeripheralScan {
  status: 'COMPLETE' | 'PARTIAL';
  monitorDetection?: boolean;
  devices: PeripheralObservation[];
}

export type PeripheralReviewResult =
  | { action: 'ADDED' | 'MATCHED'; inventoryNumber: string }
  | { action: 'EXCLUDED'; inventoryNumber: null };

const ipv4 = /^(?:(?:25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)\.){3}(?:25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)$/;
export function validPeripheralIpv4(value: string): boolean {
  return value === '' || ipv4.test(value);
}
