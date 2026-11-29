import { Component, input, output } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { validMonitorSpecs, type MonitorSpecs } from '../core/contracts/peripheral';

@Component({
  selector: 'app-monitor-fields',
  imports: [FormsModule],
  host: { class: 'form-grid wide' },
  template: `
    @for (field of fields; track field.key) {
      <label>{{ field.label }}
        <input type="number" [min]="field.min" [max]="field.max" [step]="field.step"
          [ngModel]="specs()?.[field.key] ?? null" [ngModelOptions]="{standalone: true}"
          (ngModelChange)="update(field.key, $event)">
      </label>
    }
    @if (!valid(specs())) {
      <p class="danger-text wide" role="alert">Проверьте диагональ и укажите обе стороны разрешения целыми числами.</p>
    }`,
})
export class MonitorFields {
  readonly specs = input<MonitorSpecs>();
  readonly specsChange = output<MonitorSpecs>();
  readonly valid = validMonitorSpecs;
  readonly fields = [
    { key: 'diagonalInches', label: 'Диагональ, дюймы', min: 0.1, max: 1000, step: 'any' },
    { key: 'widthPx', label: 'Ширина родного разрешения, px', min: 1, max: 32768, step: 1 },
    { key: 'heightPx', label: 'Высота родного разрешения, px', min: 1, max: 32768, step: 1 },
  ] as const;

  update(key: keyof MonitorSpecs, value: number | null): void {
    this.specsChange.emit({ diagonalInches: null, widthPx: null, heightPx: null, ...this.specs(), [key]: value });
  }
}
