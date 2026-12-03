import { Component, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import type { InventoryNumberConflict } from './inventory-number-store';

@Component({
  selector: 'app-inventory-number-warning',
  imports: [RouterLink],
  template: `
    @if (conflict(); as issue) {
      <div class="notice error" role="alert">
        <p>{{ issue.message }}</p>
        @if (issue.owner; as owner) {
          @if (owner.location || owner.retired) {
            <p>{{ owner.location }}{{ owner.retired ? (owner.location ? ' · В архиве' : 'В архиве') : '' }}</p>
          }
          <div class="actions">
            @if (owner.kind === 'computers') {
              <a class="button" [routerLink]="['/computers', owner.id]">Открыть карточку владельца номера</a>
            } @else {
              <a class="button" routerLink="/peripherals" [queryParams]="{device: owner.id}">Открыть карточку владельца номера</a>
            }
          </div>
        }
        <ng-content />
      </div>
    }
  `,
})
export class InventoryNumberWarning {
  readonly conflict = input.required<InventoryNumberConflict | null>();
}
