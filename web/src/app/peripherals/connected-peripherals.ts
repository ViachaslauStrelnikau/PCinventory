import { Component, effect, inject, input, output, signal } from '@angular/core';
import type { Peripheral } from '../core/contracts/peripheral';
import { InventoryData, messageFor } from '../core/inventory-data';
import { collator } from '../registry/registry-state';
import { PeripheralCard } from './peripheral-card';

@Component({
  selector: 'app-connected-peripherals',
  imports: [PeripheralCard],
  template: `
    <section class="panel section" aria-label="Подключённая периферия">
      <div class="inline-heading">
        <h2>Подключённая периферия</h2>
        @if (data.admin()) {
          <button type="button" (click)="open(null)" [disabled]="adding()">
            <span class="tree-icon tree-icon-peripheral" aria-hidden="true"></span>Добавить устройство
          </button>
        }
      </div>
      @if (notice()) { <p class="notice success" role="status">{{ notice() }}</p> }
      @if (loading()) { <p class="is-spinning muted" role="status">Загрузка периферии…</p> }
      @else if (error()) { <p class="notice error" role="alert">{{ error() }}</p> }
      @else {
        <ul class="connected-peripherals">
          @for (item of items(); track item.id) {
            <li><button type="button" class="record-link peripheral-list-button" [attr.aria-pressed]="selection()[0]?.id === item.id"
              (click)="open(item)">{{ item.name }}</button>
              <span class="muted">{{ item.type }}{{ item.model ? ' · ' + item.model : '' }}</span></li>
          } @empty { <li class="muted">Подключённые устройства пока не учтены.</li> }
        </ul>
      }
    </section>
    @if (adding()) {
      <app-peripheral-card [device]="null" [computerId]="computerId()" [loading]="loading()"
        (saved)="save($event)" (closed)="close()" />
    } @else {
      @for (device of selection(); track device.id) {
        <app-peripheral-card [device]="device" (saved)="save($event)" (closed)="close()" />
      }
    }
  `,
})
export class ConnectedPeripherals {
  readonly data = inject(InventoryData);
  readonly computerId = input.required<string>();
  readonly changed = output<void>();
  readonly items = signal<Peripheral[]>([]);
  readonly selection = signal<Peripheral[]>([]);
  readonly adding = signal(false);
  readonly notice = signal('');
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

  open(device: Peripheral | null): void {
    this.adding.set(!device);
    this.selection.set(device ? [device] : []);
    this.notice.set('');
  }

  close(): void {
    this.adding.set(false);
    this.selection.set([]);
    this.notice.set('');
  }

  save(device: Peripheral): void {
    const here = device.placement.kind === 'CONNECTED' && device.placement.computerId === this.computerId();
    this.items.update(items => {
      const next = items.filter(item => item.id !== device.id);
      if (here) next.push(device);
      return next.sort((a, b) => collator.compare(a.name, b.name));
    });
    this.adding.set(false);
    this.selection.set(here ? [device] : []);
    this.notice.set('Карточка устройства сохранена.');
    this.changed.emit();
  }
}
