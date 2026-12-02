import { Component, computed, model, signal } from '@angular/core';
import { peripheralTypes } from '../core/contracts/peripheral';
import { PeripheralIcon } from './peripheral-icon';

let nextId = 0;

@Component({
  selector: 'app-peripheral-type-picker',
  imports: [PeripheralIcon],
  templateUrl: './peripheral-type-picker.html',
  styleUrl: './peripheral-type-picker.css',
})
export class PeripheralTypePicker {
  readonly value = model.required<string>();
  readonly id = 'peripheral-type-' + ++nextId;
  readonly listId = this.id + '-options';
  readonly opened = signal(false);
  readonly filter = signal('');
  readonly active = signal(-1);
  readonly options = computed(() => peripheralTypes.filter(type => type.toLowerCase().includes(this.filter())));
  readonly visible = computed(() => this.opened() && this.options().length > 0);

  open(): void {
    if (this.opened()) return;
    this.filter.set('');
    this.active.set(-1);
    this.opened.set(true);
  }

  close(): void {
    this.opened.set(false);
    this.active.set(-1);
  }

  toggle(input: HTMLInputElement): void {
    const wasVisible = this.visible();
    this.close();
    if (!wasVisible) {
      input.focus();
      this.open();
    }
  }

  type(text: string): void {
    this.value.set(text);
    this.filter.set(text.trim().toLowerCase());
    this.active.set(-1);
    this.opened.set(true);
  }

  choose(type: string): void {
    this.value.set(type);
    this.close();
  }

  keydown(event: KeyboardEvent): void {
    if (event.isComposing) return;
    if (event.key === 'Escape' && this.visible()) {
      event.preventDefault();
      this.close();
    } else if (event.key === 'Enter' && this.visible() && this.active() >= 0) {
      event.preventDefault();
      this.choose(this.options()[this.active()]);
    } else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      if (!this.visible()) {
        this.close();
        this.open();
      }
      const last = this.options().length - 1;
      const index = this.active();
      this.active.set(event.key === 'ArrowDown' ? Math.min(index + 1, last) : index < 0 ? last : Math.max(0, index - 1));
    }
  }
}
