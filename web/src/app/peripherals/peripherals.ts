import { Component, computed, inject, signal, viewChild } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import type { Peripheral } from '../core/contracts/peripheral';
import { InventoryData, messageFor } from '../core/inventory-data';
import { collator } from '../registry/registry-state';
import { PeripheralCard, standalonePlacementText } from './peripheral-card';
import { PeripheralIcon } from './peripheral-icon';

@Component({ imports: [FormsModule, RouterLink, PeripheralCard, PeripheralIcon], templateUrl: './peripherals.html' })
export class Peripherals {
  readonly data = inject(InventoryData);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private readonly params = toSignal(this.route.queryParamMap);
  readonly items = signal<Peripheral[]>([]);
  readonly loading = signal(false);
  readonly error = signal('');
  readonly notice = signal('');
  readonly text = signal('');
  readonly editingNew = signal(false);
  readonly card = viewChild(PeripheralCard);
  readonly selectedId = computed(() => this.params()?.get('device') ?? null);
  readonly selected = computed(() => this.items().find(row => row.id === this.selectedId()) ?? null);
  readonly openCards = computed(() => {
    const selected = this.selected();
    return this.editingNew() ? [null] : selected ? [selected] : [];
  });
  readonly rows = computed(() => {
    const text = this.text().trim().toLowerCase();
    return this.items().filter(row => [
      row.name, row.type, row.model, row.manufacturer, row.inventoryNumber, this.placementText(row),
      row.placement.kind === 'STANDALONE' ? row.placement.ipv4 + ' ' + row.placement.hostname : '',
    ].some(value => value.toLowerCase().includes(text)));
  });

  constructor() {
    if (!this.data.cardsLoaded()) void this.data.refreshCards();
    void this.refresh();
    const params = this.route.snapshot.queryParamMap;
    if (this.data.admin() && params.get('create') === 'standalone') this.openNew();
  }

  computerName(id: string): string {
    return this.data.cards().find(card => card.deviceId === id)?.hostname ?? 'ПК недоступен';
  }

  placementText(row: Peripheral): string {
    const placement = row.placement;
    if (placement.kind === 'CONNECTED') return this.computerName(placement.computerId);
    return standalonePlacementText(placement.location);
  }

  openNew(): void {
    this.notice.set('');
    this.editingNew.set(true);
  }

  selectDevice(): void {
    this.notice.set('');
    this.editingNew.set(false);
  }

  closeCard(): void {
    this.editingNew.set(false);
    this.notice.set('');
    void this.router.navigate(['/peripherals']);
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

  async saved(device: Peripheral): Promise<void> {
    this.items.update(items => [...items.filter(row => row.id !== device.id), device]
      .sort((a, b) => collator.compare(a.name, b.name)));
    await this.router.navigate([], { relativeTo: this.route, queryParams: { device: device.id }, replaceUrl: true });
    this.editingNew.set(false);
    this.notice.set('Карточка сохранена.');
  }

  async deleted(id: string): Promise<void> {
    await this.router.navigate(['/peripherals'], { replaceUrl: true });
    this.items.update(items => items.filter(row => row.id !== id));
    this.notice.set('Устройство удалено.');
  }
}
