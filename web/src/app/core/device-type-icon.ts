import { Component, input } from '@angular/core';
import type { DeviceType } from './contracts/inventory-types';

@Component({
  selector: 'span[appDeviceTypeIcon]',
  templateUrl: './device-type-icon.html',
  styleUrl: './device-type-icon.css',
  host: { 'aria-hidden': 'true', '[attr.data-device-type]': 'type() ?? "UNKNOWN"' },
})
export class DeviceTypeIcon {
  readonly type = input.required<DeviceType | undefined>({ alias: 'appDeviceTypeIcon' });
}
