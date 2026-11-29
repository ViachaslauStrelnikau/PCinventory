import { Component, computed, input, output, signal } from '@angular/core';
import { peripheralTypes, type Peripheral } from '../core/contracts/peripheral';

type Field = 'name' | 'type' | 'manufacturer' | 'model' | 'inventoryNumber';

@Component({
  selector: 'app-connected-peripheral-editor',
  templateUrl: './connected-peripheral-editor.html',
})
export class ConnectedPeripheralEditor {
  readonly computerId = input.required<string>();
  readonly devices = input.required<Peripheral[]>();
  readonly previous = input.required<readonly Peripheral[]>();
  readonly devicesChange = output<Peripheral[]>();
  readonly confirming = signal<string | null>(null);
  readonly types = peripheralTypes;
  readonly fields: readonly { key: Field; label: string; max: number; required?: boolean }[] = [
    { key: 'name', label: 'Имя', max: 255, required: true },
    { key: 'type', label: 'Тип', max: 120, required: true },
    { key: 'manufacturer', label: 'Производитель', max: 256 },
    { key: 'model', label: 'Модель', max: 256 },
    { key: 'inventoryNumber', label: 'Инвентарный номер', max: 256 },
  ];
  readonly removed = signal<Peripheral[]>([]);
  readonly existingIds = computed(() => new Set(this.previous().map(device => device.id)));

  add(): void {
    this.devicesChange.emit([...this.devices(), {
      id: crypto.randomUUID(), name: '', type: '', manufacturer: '', model: '', inventoryNumber: '',
      placement: { kind: 'CONNECTED', computerId: this.computerId() },
    }]);
  }

  update(id: string, key: Field, value: string): void {
    this.devicesChange.emit(this.devices().map(device => device.id === id ? { ...device, [key]: value } : device));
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
