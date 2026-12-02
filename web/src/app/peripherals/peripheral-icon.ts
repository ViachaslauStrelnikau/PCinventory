import { Component, computed, input } from '@angular/core';

const icons = new Map([
  ['монитор', 'monitor'],
  ['принтер', 'printer'],
  ['сканер', 'scanner'],
  ['мфу', 'mfp'],
  ['роутер', 'router'],
  ['коммутатор', 'switch'],
  ['точка доступа', 'access-point'],
  ['ибп', 'ups'],
]);

@Component({
  selector: 'span[appPeripheralIcon]',
  template: '<span class="glyph"></span>',
  styleUrl: './peripheral-icon.css',
  host: { 'aria-hidden': 'true', '[attr.data-peripheral-icon]': 'icon()' },
})
export class PeripheralIcon {
  readonly type = input.required<string>({ alias: 'appPeripheralIcon' });
  readonly icon = computed(() => icons.get(this.type().trim().toLowerCase().replace(/\s+/g, ' ')) ?? 'other');
}
