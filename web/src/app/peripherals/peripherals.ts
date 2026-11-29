import { Component, computed, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import type { InventoryLocation } from '../../../../shared/location-directory.mjs';
import { networkModes, peripheralTypes, validPeripheralIpv4,
  type Peripheral, type PeripheralFields } from '../core/contracts/peripheral';
import type { AdapterMode } from '../core/contracts/inventory-types';
import { InventoryData, messageFor } from '../core/inventory-data';
import { collator } from '../registry/registry-state';

const empty = {
  name: '', type: '', manufacturer: '', model: '', inventoryNumber: '',
  kind: 'STANDALONE' as 'STANDALONE' | 'CONNECTED', computerId: '',
  building: '', floor: '', room: '', hostname: '', networkMode: 'UNKNOWN' as AdapterMode, ipv4: '',
};

@Component({ imports: [FormsModule, RouterLink], templateUrl: './peripherals.html' })
export class Peripherals {
  readonly data = inject(InventoryData);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private readonly params = toSignal(this.route.queryParamMap);
  readonly items = signal<Peripheral[]>([]);
  readonly loading = signal(false);
  readonly busy = signal(false);
  readonly error = signal('');
  readonly notice = signal('');
  readonly text = signal('');
  readonly editing = signal(false);
  readonly selectedId = computed(() => this.params()?.get('device') ?? null);
  readonly selected = computed(() => this.items().find(row => row.id === this.selectedId()) ?? null);
  readonly types = peripheralTypes;
  readonly networkModes = networkModes;
  readonly networkOptions = Object.entries(networkModes);
  readonly validIpv4 = validPeripheralIpv4;
  readonly computers = computed(() => [...this.data.cards()].sort((a, b) => collator.compare(a.hostname, b.hostname)));
  readonly rows = computed(() => {
    const text = this.text().trim().toLowerCase();
    return this.items().filter(row => [
      row.name, row.type, row.model, row.manufacturer, row.inventoryNumber, this.placementText(row),
      row.placement.kind === 'STANDALONE' ? row.placement.ipv4 + ' ' + row.placement.hostname : '',
    ].some(value => value.toLowerCase().includes(text)));
  });
  draft = { ...empty };
  private previous: Peripheral | null = null;

  constructor() {
    if (!this.data.cardsLoaded()) void this.data.refreshCards();
    void this.refresh();
    const params = this.route.snapshot.queryParamMap;
    const fromComputer = params.get('computer');
    if (this.data.admin() && (fromComputer || params.get('create') === 'standalone')) {
      this.edit(null, fromComputer ?? '');
    }
  }

  computerName(id: string): string {
    return this.data.cards().find(card => card.deviceId === id)?.hostname ?? 'ПК недоступен';
  }

  placementText(row: Peripheral): string {
    const placement = row.placement;
    if (placement.kind === 'CONNECTED') return this.computerName(placement.computerId);
    const { building, floor, room } = placement.location;
    return [building, 'этаж ' + floor, room && 'каб. ' + room].filter(Boolean).join(' · ');
  }

  locationOptions(level: keyof InventoryLocation): string[] {
    return [...new Set(this.data.locations().filter(location => level === 'building'
      || (location.building === this.draft.building && (level === 'floor' || location.floor === this.draft.floor)))
      .map(location => location[level]).filter(Boolean))].sort(collator.compare);
  }

  changeLocation(level: keyof InventoryLocation, value: string): void {
    this.draft[level] = value;
    if (level === 'building') this.draft.floor = '';
    if (level !== 'room') this.draft.room = '';
  }

  ready(): boolean {
    const { name, type, kind, computerId, building, floor, room, ipv4 } = this.draft;
    return !!name.trim() && !!type.trim() && (kind === 'CONNECTED' ? !!computerId
      : !this.data.cardsLoading() && !!building && this.locationOptions('floor').includes(floor)
        && (!room || this.locationOptions('room').includes(room)) && validPeripheralIpv4(ipv4.trim()));
  }

  edit(row: Peripheral | null, computerId = ''): void {
    this.previous = row;
    this.draft = { ...empty };
    if (row) {
      const { name, type, manufacturer, model, inventoryNumber, placement } = row;
      Object.assign(this.draft, { name, type, manufacturer, model, inventoryNumber, kind: placement.kind });
      if (placement.kind === 'CONNECTED') this.draft.computerId = placement.computerId;
      else Object.assign(this.draft, placement.location, {
        hostname: placement.hostname, networkMode: placement.networkMode, ipv4: placement.ipv4,
      });
    } else if (computerId) {
      this.draft.kind = 'CONNECTED';
      this.draft.computerId = computerId;
    }
    this.error.set('');
    this.notice.set('');
    this.editing.set(true);
  }

  cancelEdit(): void {
    this.editing.set(false);
    if (this.params()?.get('create') === 'standalone') void this.router.navigate(['/computers']);
  }

  async refresh(): Promise<void> {
    if (this.loading()) return;
    this.loading.set(true);
    this.error.set('');
    try {
      const items = await this.data.loadPeripherals();
      this.items.set(items.sort((a, b) => collator.compare(a.name, b.name)));
    } catch (error) {
      this.items.set([]);
      this.error.set(messageFor(error));
    } finally {
      this.loading.set(false);
    }
  }

  async save(): Promise<void> {
    if (!this.ready() || this.loading() || this.busy()) return;
    const { name, type, manufacturer, model, inventoryNumber, kind, computerId, building, floor, room,
      hostname, networkMode, ipv4 } = this.draft;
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
      this.items.update(items => [...items.filter(row => row.id !== id), { ...fields, id }]
        .sort((a, b) => collator.compare(a.name, b.name)));
      await this.router.navigate([], { relativeTo: this.route, queryParams: { device: id }, replaceUrl: true });
      this.editing.set(false);
      this.notice.set('Карточка сохранена.');
    } catch (error) {
      this.error.set(messageFor(error));
    } finally {
      this.busy.set(false);
    }
  }
}
