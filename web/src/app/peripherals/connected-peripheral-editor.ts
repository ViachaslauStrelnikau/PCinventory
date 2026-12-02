import { Component, computed, inject, input, output, signal } from '@angular/core';
import { isMonitor, type MonitorSpecs, type Peripheral } from '../core/contracts/peripheral';
import { InventoryData } from '../core/inventory-data';
import { collator } from '../registry/registry-state';
import { MonitorFields } from './monitor-fields';
import { PeripheralIcon } from './peripheral-icon';
import { PeripheralTypePicker } from './peripheral-type-picker';

type Field = 'name' | 'type' | 'manufacturer' | 'model' | 'inventoryNumber';

@Component({
  selector: 'app-connected-peripheral-editor',
  imports: [MonitorFields, PeripheralIcon, PeripheralTypePicker],
  templateUrl: './connected-peripheral-editor.html',
})
export class ConnectedPeripheralEditor {
  readonly data = inject(InventoryData);
  readonly computerId = input.required<string>();
  readonly devices = input.required<Peripheral[]>();
  readonly previous = input.required<readonly Peripheral[]>();
  readonly devicesChange = output<Peripheral[]>();
  readonly confirming = signal<string | null>(null);
  readonly isMonitor = isMonitor;
  readonly fields: readonly { key: Field; label: string; max: number; required?: boolean }[] = [
    { key: 'name', label: 'Имя', max: 255, required: true },
    { key: 'type', label: 'Тип', max: 120, required: true },
    { key: 'manufacturer', label: 'Производитель', max: 256 },
    { key: 'model', label: 'Модель', max: 256 },
    { key: 'inventoryNumber', label: 'Инвентарный номер', max: 256 },
  ];
  readonly removed = signal<Peripheral[]>([]);
  readonly existingIds = computed(() => new Set(this.previous().map(device => device.id)));
  readonly computers = computed(() => this.data.cards().slice()
    .sort((left, right) => collator.compare(left.hostname, right.hostname)));

  constructor() {
    if (!this.data.cardsLoaded() && !this.data.cardsLoading()) void this.data.refreshCards();
  }

  add(): void {
    this.devicesChange.emit([...this.devices(), {
      id: crypto.randomUUID(), name: '', type: '', manufacturer: '', model: '', inventoryNumber: '',
      placement: { kind: 'CONNECTED', computerId: this.computerId() },
    }]);
  }

  update(id: string, key: Field, value: string): void {
    this.devicesChange.emit(this.devices().map(device => device.id === id ? { ...device, [key]: value } : device));
  }

  updateMonitor(id: string, monitor: MonitorSpecs): void {
    this.devicesChange.emit(this.devices().map(device => device.id === id ? { ...device, monitor } : device));
  }

  move(id: string, computerId: string): void {
    if (!this.existingIds().has(id) || !this.computers().some(card => card.deviceId === computerId)) return;
    this.devicesChange.emit(this.devices().map(device => device.id === id
      ? { ...device, placement: { kind: 'CONNECTED', computerId } } : device));
  }

  remove(id: string): void {
    const device = this.devices().find(item => item.id === id);
    if (device && this.existingIds().has(id)) this.removed.update(items => [...items, device]);
    this.devicesChange.emit(this.devices().filter(device => device.id !== id));
    this.confirming.set(null);
  }

  restore(device: Peripheral): void {
    this.removed.update(items => items.filter(item => item.id !== device.id));
    this.devicesChange.emit([...this.devices(), device]);
  }
}
