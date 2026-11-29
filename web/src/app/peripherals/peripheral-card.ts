import { Component, computed, inject, input, output, signal, type OnInit } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import type { InventoryLocation } from '../../../../shared/location-directory.mjs';
import type { AdapterMode } from '../core/contracts/inventory-types';
import { networkModes, peripheralTypes, validPeripheralIpv4,
  type Peripheral, type PeripheralFields } from '../core/contracts/peripheral';
import { InventoryData, messageFor } from '../core/inventory-data';
import { collator } from '../registry/registry-state';

const emptyDraft = {
  name: '', type: '', manufacturer: '', model: '', inventoryNumber: '',
  kind: 'STANDALONE' as PeripheralFields['placement']['kind'], computerId: '',
  building: '', floor: '', room: '', hostname: '', networkMode: 'UNKNOWN' as AdapterMode, ipv4: '',
};

export function standalonePlacementText(location: InventoryLocation): string {
  const { building, floor, room } = location;
  return [building, 'этаж ' + floor, room && 'каб. ' + room].filter(Boolean).join(' · ');
}

@Component({
  selector: 'app-peripheral-card',
  imports: [FormsModule, RouterLink],
  templateUrl: './peripheral-card.html',
  styles: ':host { display: block; min-width: 0; }',
})
export class PeripheralCard implements OnInit {
  readonly data = inject(InventoryData);
  readonly device = input.required<Peripheral | null>();
  readonly computerId = input('');
  readonly loading = input(false);
  readonly closeLabel = input('Закрыть карточку');
  readonly saved = output<Peripheral>();
  readonly closed = output<void>();
  readonly draft = signal<typeof emptyDraft | null>(null);
  readonly busy = signal(false);
  readonly error = signal('');
  readonly types = peripheralTypes;
  readonly networkModes = networkModes;
  readonly networkOptions = Object.entries(networkModes);
  readonly validIpv4 = validPeripheralIpv4;
  readonly standalonePlacementText = standalonePlacementText;
  readonly computers = computed(() => [...this.data.cards()].sort((a, b) => collator.compare(a.hostname, b.hostname)));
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
    const { name, type, kind, computerId, building, floor, room, ipv4 } = draft;
    return !this.data.cardsLoading() && !!name.trim() && !!type.trim()
      && (kind === 'CONNECTED' ? this.computers().some(computer => computer.deviceId === computerId)
        : !!building && this.locationOptions('floor', draft).includes(floor)
          && (!room || this.locationOptions('room', draft).includes(room)) && validPeripheralIpv4(ipv4.trim()));
  }

  edit(): void {
    if (!this.data.admin()) return;
    const row = this.device();
    const draft = { ...emptyDraft };
    this.previous = row;
    if (row) {
      const { name, type, manufacturer, model, inventoryNumber, placement } = row;
      Object.assign(draft, { name, type, manufacturer, model, inventoryNumber, kind: placement.kind });
      if (placement.kind === 'CONNECTED') draft.computerId = placement.computerId;
      else Object.assign(draft, placement.location, {
        hostname: placement.hostname, networkMode: placement.networkMode, ipv4: placement.ipv4,
      });
    } else if (this.computerId()) {
      draft.kind = 'CONNECTED';
      draft.computerId = this.computerId();
    }
    this.error.set('');
    this.draft.set(draft);
  }

  cancelEdit(): void {
    this.error.set('');
    this.draft.set(null);
    if (!this.device()) this.closed.emit();
  }

  async save(draft: typeof emptyDraft): Promise<void> {
    if (!this.data.admin() || !this.ready(draft) || this.loading() || this.busy()) return;
    const { name, type, manufacturer, model, inventoryNumber, kind, computerId, building, floor, room,
      hostname, networkMode, ipv4 } = draft;
    const fields: PeripheralFields = {
      name: name.trim(), type: type.trim(), manufacturer: manufacturer.trim(), model: model.trim(),
      inventoryNumber: inventoryNumber.trim(),
      placement: kind === 'CONNECTED' ? { kind, computerId }
        : { kind, location: { building, floor, room }, hostname: hostname.trim(), networkMode, ipv4: ipv4.trim() },
    };
    this.busy.set(true);
    this.error.set('');
    try {
      const id = await this.data.savePeripheral(fields, this.previous);
      this.draft.set(null);
      this.saved.emit({ ...fields, id });
    } catch (error) {
      this.error.set(messageFor(error));
    } finally {
      this.busy.set(false);
    }
  }
}
