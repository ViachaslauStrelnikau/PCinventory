import { Component, effect, inject, input, signal } from '@angular/core';
import { monitorText, type Peripheral } from '../core/contracts/peripheral';
import { InventoryData, messageFor } from '../core/inventory-data';
import { collator } from '../registry/registry-state';
import { PeripheralCard } from './peripheral-card';
import { PeripheralIcon } from './peripheral-icon';

@Component({
  selector: 'app-connected-peripherals',
  imports: [PeripheralCard, PeripheralIcon],
  template: `
    <section class="panel section" aria-label="Подключённая периферия">
      <h2>Подключённая периферия</h2>
      @if (loading()) { <p class="is-spinning muted" role="status">Загрузка периферии…</p> }
      @else if (error()) { <p class="notice error" role="alert">{{ error() }}</p> }
      @else {
        <ul class="connected-peripherals">
          @for (item of items(); track item.id) {
            <li><button type="button" class="record-link peripheral-list-button" [attr.aria-pressed]="selection()[0]?.id === item.id"
              (click)="selection.set([item])"><span class="peripheral-label"><span [appPeripheralIcon]="item.type"></span>{{ item.name }}</span></button>
              <span class="muted">{{ item.type }}{{ item.model ? ' · ' + item.model : '' }}</span>
              @if (monitorText(item.monitor); as specs) { <span class="muted">{{ specs }}</span> }
              @if (item.observation?.status === 'NOT_DETECTED') { <span class="badge pending">Не обнаружено</span> }
            </li>
          } @empty { <li class="muted">Подключённые устройства пока не учтены.</li> }
        </ul>
      }
    </section>
    @for (device of selection(); track device.id) {
      <app-peripheral-card [device]="device" (closed)="close()" />
    }
  `,
})
export class ConnectedPeripherals {
  readonly data = inject(InventoryData);
  readonly monitorText = monitorText;
  readonly computerId = input.required<string>();
  readonly items = signal<Peripheral[]>([]);
  readonly selection = signal<Peripheral[]>([]);
  readonly loading = signal(false);
  readonly error = signal('');

  constructor() {
    effect(onCleanup => {
      const id = this.computerId();
      let current = true;
      onCleanup(() => { current = false; });
      this.close();
      this.loading.set(true);
      this.error.set('');
      void this.data.loadPeripherals(id).then(items => {
        if (current) this.items.set(items.sort((a, b) => collator.compare(a.name, b.name)));
      }).catch(error => {
        if (current) this.error.set(messageFor(error));
      }).finally(() => {
        if (current) this.loading.set(false);
      });
    });
  }

  close(): void {
    this.selection.set([]);
  }
}
