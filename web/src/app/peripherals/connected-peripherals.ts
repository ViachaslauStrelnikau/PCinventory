import { Component, effect, inject, input, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import type { Peripheral } from '../core/contracts/peripheral';
import { InventoryData, messageFor } from '../core/inventory-data';
import { collator } from '../registry/registry-state';

@Component({
  selector: 'app-connected-peripherals',
  imports: [RouterLink],
  template: `
    <section class="panel section" aria-label="Подключённая периферия">
      <div class="inline-heading">
        <h2>Подключённая периферия</h2>
        @if (data.admin()) {
          <a class="button" routerLink="/peripherals" [queryParams]="{computer: computerId()}">Добавить устройство</a>
        }
      </div>
      @if (loading()) { <p class="is-spinning muted" role="status">Загрузка периферии…</p> }
      @else if (error()) { <p class="notice error" role="alert">{{ error() }}</p> }
      @else {
        <ul class="connected-peripherals">
          @for (item of items(); track item.id) {
            <li><a class="record-link" routerLink="/peripherals" [queryParams]="{device: item.id}">{{ item.name }}</a>
              <span class="muted">{{ item.type }}{{ item.model ? ' · ' + item.model : '' }}</span></li>
          } @empty { <li class="muted">Подключённые устройства пока не учтены.</li> }
        </ul>
      }
    </section>
  `,
})
export class ConnectedPeripherals {
  readonly data = inject(InventoryData);
  readonly computerId = input.required<string>();
  readonly items = signal<Peripheral[]>([]);
  readonly loading = signal(false);
  readonly error = signal('');

  constructor() {
    effect(onCleanup => {
      const id = this.computerId();
      let current = true;
      onCleanup(() => { current = false; });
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
}
