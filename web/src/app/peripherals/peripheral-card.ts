import { Component, computed, inject, input, output, signal, type OnInit } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import type { InventoryLocation } from '../../../../shared/location-directory.mjs';
import type { AdapterMode } from '../core/contracts/inventory-types';
import { isMonitor, monitorFields, monitorText, networkModes, validMonitorSpecs, validPeripheralIpv4,
  type MonitorSpecs, type Peripheral, type PeripheralFields } from '../core/contracts/peripheral';
import { MonitorFields } from './monitor-fields';
import { PeripheralIcon } from './peripheral-icon';
import { PeripheralTypePicker } from './peripheral-type-picker';
import { InventoryData, messageFor } from '../core/inventory-data';
import { InventoryNumberConflict } from '../core/inventory-number-store';
import { InventoryNumberWarning } from '../core/inventory-number-warning';
import { collator } from '../registry/registry-state';

const emptyDraft = {
  name: '', type: '', manufacturer: '', model: '', inventoryNumber: '',
  building: '', floor: '', room: '', hostname: '', networkMode: 'UNKNOWN' as AdapterMode, ipv4: '',
  monitor: undefined as MonitorSpecs | undefined,
};

export function standalonePlacementText(location: InventoryLocation): string {
  const { building, floor, room } = location;
  return [building, 'этаж ' + floor, room && 'каб. ' + room].filter(Boolean).join(' · ');
}

@Component({
  selector: 'app-peripheral-card',
  imports: [FormsModule, RouterLink, MonitorFields, PeripheralIcon, PeripheralTypePicker, InventoryNumberWarning],
  templateUrl: './peripheral-card.html',
  styles: ':host { display: block; min-width: 0; }',
})
export class PeripheralCard implements OnInit {
  readonly data = inject(InventoryData);
  readonly device = input.required<Peripheral | null>();
  readonly loading = input(false);
  readonly closeLabel = input('Закрыть карточку');
  readonly saved = output<Peripheral>();
  readonly deleted = output<string>();
  readonly closed = output<void>();
  readonly draft = signal<typeof emptyDraft | null>(null);
  readonly busy = signal(false);
  readonly error = signal('');
  readonly numberConflict = signal<InventoryNumberConflict | null>(null);
  readonly confirming = signal(false);
  readonly canChange = computed(() => this.data.admin() && this.device()?.placement.kind !== 'CONNECTED');
  readonly networkModes = networkModes;
  readonly networkOptions = Object.entries(networkModes);
  readonly validIpv4 = validPeripheralIpv4;
  readonly isMonitor = isMonitor;
  readonly monitorText = monitorText;
  readonly standalonePlacementText = standalonePlacementText;
  private previous: Peripheral | null = null;

  ngOnInit(): void {
    if (!this.data.cardsLoaded() && !this.data.cardsLoading()) void this.data.refreshCards();
    if (!this.device() && this.data.admin()) this.edit();
  }

  computerName(id: string): string {
    return this.data.cards().find(card => card.deviceId === id)?.hostname ?? 'ПК недоступен';
  }

  locationOptions(level: keyof InventoryLocation, draft: typeof emptyDraft): string[] {
    return [...new Set(this.data.locations().filter(location => level === 'building'
      || (location.building === draft.building && (level === 'floor' || location.floor === draft.floor)))
      .map(location => location[level]).filter(Boolean))].sort(collator.compare);
  }

  changeLocation(draft: typeof emptyDraft, level: 'building' | 'floor', value: string): void {
    draft[level] = value;
    if (level === 'building') draft.floor = '';
    draft.room = '';
  }

  ready(draft: typeof emptyDraft): boolean {
    const { name, type, building, floor, room, ipv4 } = draft;
    return !this.data.cardsLoading() && !!name.trim() && !!type.trim()
      && (!isMonitor(type) || validMonitorSpecs(draft.monitor))
      && !!building && this.locationOptions('floor', draft).includes(floor)
      && (!room || this.locationOptions('room', draft).includes(room)) && validPeripheralIpv4(ipv4.trim());
  }

  edit(): void {
    if (!this.canChange()) return;
    const row = this.device();
    const draft = { ...emptyDraft };
    this.previous = row;
    if (row) {
      const { name, type, manufacturer, model, inventoryNumber, placement } = row;
      Object.assign(draft, { name, type, manufacturer, model, inventoryNumber, monitor: row.monitor });
      if (placement.kind === 'STANDALONE') Object.assign(draft, placement.location, {
        hostname: placement.hostname, networkMode: placement.networkMode, ipv4: placement.ipv4,
      });
    }
    this.error.set('');
    this.draft.set(draft);
  }

  cancelEdit(): void {
    this.error.set('');
    this.numberConflict.set(null);
    this.draft.set(null);
    if (!this.device()) this.closed.emit();
  }

  async save(draft: typeof emptyDraft): Promise<void> {
    if (!this.canChange() || !this.ready(draft) || this.loading() || this.busy()) return;
    const { name, type, manufacturer, model, inventoryNumber, building, floor, room,
      hostname, networkMode, ipv4 } = draft;
    const fields: PeripheralFields = {
      name: name.trim(), type: type.trim(), manufacturer: manufacturer.trim(), model: model.trim(),
      inventoryNumber: inventoryNumber.trim(),
      ...monitorFields(type, draft.monitor),
      placement: { kind: 'STANDALONE', location: { building, floor, room },
        hostname: hostname.trim(), networkMode, ipv4: ipv4.trim() },
    };
    this.busy.set(true);
    this.error.set('');
    this.numberConflict.set(null);
    try {
      const id = await this.data.savePeripheral(fields, this.previous);
      this.draft.set(null);
      this.saved.emit({ ...fields, id });
    } catch (error) {
      if (error instanceof InventoryNumberConflict) this.numberConflict.set(error);
      else this.error.set(messageFor(error));
    } finally {
      this.busy.set(false);
    }
  }

  async remove(device: Peripheral): Promise<void> {
    if (!this.canChange() || !this.confirming() || this.loading() || this.busy()) return;
    this.busy.set(true);
    this.error.set('');
    try {
      await this.data.deletePeripheral(device);
      this.deleted.emit(device.id);
    } catch (error) {
      this.error.set(messageFor(error));
    } finally {
      this.busy.set(false);
    }
  }
}
