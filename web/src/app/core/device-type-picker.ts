import { NgTemplateOutlet } from '@angular/common';
import { Component, input, model, signal } from '@angular/core';
import { deviceTypeLabels } from '../registry/registry-state';
import type { DeviceType } from './contracts/inventory-types';

let nextId = 0;

@Component({
  selector: 'app-device-type-picker',
  imports: [NgTemplateOutlet],
  templateUrl: './device-type-picker.html',
  styleUrl: './device-type-picker.css',
})
export class DeviceTypePicker {
  readonly value = model.required<DeviceType>();
  readonly disabled = input(false);
  readonly labels = deviceTypeLabels;
  readonly options = Object.keys(this.labels) as DeviceType[];
  readonly id = 'device-type-' + ++nextId;
  readonly opened = signal(false);
  readonly active = signal(0);

  open(): void {
    this.active.set(this.options.indexOf(this.value()));
    this.opened.set(true);
  }

  choose(type: DeviceType): void {
    this.value.set(type);
    this.opened.set(false);
  }

  keydown(event: KeyboardEvent): void {
    const last = this.options.length - 1;
    switch (event.key) {
      case 'ArrowDown':
      case 'ArrowUp':
        event.preventDefault();
        if (!this.opened()) this.open();
        else this.active.update(index => event.key === 'ArrowDown' ? Math.min(last, index + 1) : Math.max(0, index - 1));
        break;
      case 'Home':
      case 'End':
        if (!this.opened()) return;
        event.preventDefault();
        this.active.set(event.key === 'Home' ? 0 : last);
        break;
      case 'Enter':
      case ' ':
        if (!this.opened()) return;
        event.preventDefault();
        this.choose(this.options[this.active()]);
        break;
      case 'Escape':
        if (!this.opened()) return;
        event.preventDefault();
        event.stopPropagation();
        this.opened.set(false);
        break;
    }
  }
}
