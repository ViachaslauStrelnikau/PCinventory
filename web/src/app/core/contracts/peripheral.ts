import type { InventoryLocation } from '../../../../../shared/location-directory.mjs';
import type { AdapterMode } from './inventory-types';

export const peripheralTypes = ['Принтер', 'Сканер', 'МФУ', 'Роутер', 'Коммутатор', 'Точка доступа', 'ИБП'];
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
  placement: PeripheralPlacement;
}

export interface Peripheral extends PeripheralFields {
  id: string;
  observation?: { reportId: string; localId: string | null; status: 'DETECTED' | 'NOT_DETECTED' };
}

export type PeripheralObservation = Omit<PeripheralFields, 'placement'> & { localId: string | null };
export interface PeripheralScan {
  status: 'COMPLETE' | 'PARTIAL';
  devices: PeripheralObservation[];
}

const ipv4 = /^(?:(?:25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)\.){3}(?:25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)$/;
export function validPeripheralIpv4(value: string): boolean {
  return value === '' || ipv4.test(value);
}
