import { Component, DestroyRef, computed, inject, input, output, signal, type OnInit } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import type { ComputerDocument } from '../core/contracts/inventory-types';
import { isMonitor, monitorFields, validMonitorSpecs, type Peripheral } from '../core/contracts/peripheral';
import { InventoryData, editorEntry, messageFor, type Entry } from '../core/inventory-data';
import { RecordEditor, manualEntry } from '../core/record-editor';
import { RecordDetails } from '../core/record-details';
import { ConnectedPeripherals } from '../peripherals/connected-peripherals';
import { ConnectedPeripheralEditor } from '../peripherals/connected-peripheral-editor';
import { dateText, stateLabels } from './registry-state';
import { InventoryNumberConflict } from '../core/inventory-number-store';
import { InventoryNumberWarning } from '../core/inventory-number-warning';

@Component({ selector: 'app-computer-card', imports: [RouterLink, RecordEditor, RecordDetails, ConnectedPeripherals, ConnectedPeripheralEditor, InventoryNumberWarning], templateUrl: './card.html' })
export class Card implements OnInit {
  readonly data = inject(InventoryData);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private readonly destroyRef = inject(DestroyRef);
  private loadRequest = 0;
  readonly embeddedId = input<string>();
  readonly removed = output<void>();
  readonly peripheralChanged = output<void>();
  readonly card = signal<ComputerDocument | null>(null);
  readonly draft = signal<Entry | null>(null);
  readonly peripheralDraft = signal<Peripheral[] | null>(null);
  readonly peripheralEditError = signal('');
  previousPeripherals: Peripheral[] = [];
  readonly peripheralSaveDisabled = computed(() => {
    const devices = this.peripheralDraft();
    return !!this.id() && (!devices || devices.some(device => !device.name.trim() || !device.type.trim()
      || isMonitor(device.type) && !validMonitorSpecs(device.monitor)));
  });
  readonly entry = computed(() => this.card() ? editorEntry(this.card()!) : null);
  readonly id = signal<string | null>(null);
  readonly title = computed(() => !this.id() ? 'Новая карточка ПК' : this.card()?.hostname || 'Карточка компьютера');
  readonly loading = signal(false);
  readonly busy = signal(false);
  readonly error = signal('');
  readonly numberConflict = signal<InventoryNumberConflict | null>(null);
  readonly confirmingRelease = signal(false);
  readonly notice = signal('');
  readonly confirming = signal(false);
  readonly dateText = dateText;
  readonly stateLabels = stateLabels;

  ngOnInit(): void {
    const embedded = this.embeddedId();
    if (embedded) this.open(embedded);
    else this.route.paramMap.pipe(takeUntilDestroyed(this.destroyRef)).subscribe(params => this.open(params.get('id')));
  }

  private open(id: string | null): void {
    this.id.set(id);
    this.card.set(null);
    this.confirming.set(false);
    this.confirmingRelease.set(false);
    this.numberConflict.set(null);
    this.error.set('');
    this.notice.set('');
    this.draft.set(id ? null : manualEntry());
    if (id) void this.load();
    else this.loading.set(false);
  }

  async load(): Promise<void> {
    const id = this.id();
    if (!id) return;
    const request = ++this.loadRequest;
    this.error.set('');
    this.loading.set(true);
    try {
      const record = await this.data.loadCard(id);
      if (request === this.loadRequest && id === this.id()) this.card.set(record);
    } catch (error) {
      if (request === this.loadRequest && id === this.id()) this.error.set(messageFor(error));
    } finally {
      if (request === this.loadRequest && id === this.id()) this.loading.set(false);
    }
  }

  edit(): void {
    this.error.set('');
    this.notice.set('');
    this.draft.set(this.entry());
    void this.loadPeripheralDraft();
  }

  async loadPeripheralDraft(): Promise<void> {
    const draft = this.draft();
    const id = this.id();
    if (!id || !draft) return;
    this.peripheralDraft.set(null);
    this.peripheralEditError.set('');
    try {
      const items = await this.data.loadPeripherals(id);
      if (this.draft() !== draft) return;
      this.previousPeripherals = items;
      this.peripheralDraft.set(items);
    } catch (error) {
      if (this.draft() === draft) this.peripheralEditError.set(messageFor(error));
    }
  }

  cancel(): void {
    this.error.set('');
    this.numberConflict.set(null);
    this.draft.set(null);
    if (!this.id()) void this.router.navigateByUrl('/computers');
  }

  async save(entry: Entry): Promise<void> {
    if (this.peripheralSaveDisabled()) return;
    await this.perform(async () => {
      const card = this.card();
      if (card) {
        const peripherals = this.peripheralDraft()!.map(({ monitor, ...device }) => ({ ...device,
          name: device.name.trim(), type: device.type.trim(), manufacturer: device.manufacturer.trim(),
          model: device.model.trim(), inventoryNumber: device.inventoryNumber.trim(),
          ...monitorFields(device.type, monitor),
        }));
        await this.data.editCard(card, entry, this.previousPeripherals, peripherals);
        this.draft.set(null);
        await this.load();
        this.peripheralChanged.emit();
        this.notice.set('Карточка сохранена.');
      } else {
        const id = await this.data.createCard(entry);
        await this.router.navigate(['/computers', id], { replaceUrl: true });
      }
    });
  }

  async changeStatus(card: ComputerDocument): Promise<void> {
    const archived = card.status === 'RETIRED';
    await this.perform(async () => {
      await this.data.archive(card, archived ? 'ACTIVE' : 'RETIRED');
      await this.load();
      this.notice.set(archived ? 'Карточка восстановлена.' : 'Карточка перемещена в архив.');
    });
  }

  async purge(card: ComputerDocument): Promise<void> {
    await this.perform(async () => {
      await this.data.purge(card);
      if (this.embeddedId()) this.removed.emit();
      else await this.router.navigateByUrl('/computers');
    });
  }

  async releaseNumber(card: ComputerDocument): Promise<void> {
    await this.perform(async () => {
      await this.data.releaseArchivedInventoryNumber(card);
      this.confirmingRelease.set(false);
      await this.load();
      this.notice.set('Инвентарный номер освобождён.');
    });
  }

  private async perform(action: () => Promise<void>): Promise<void> {
    if (this.busy()) return;
    this.error.set('');
    this.numberConflict.set(null);
    this.notice.set('');
    this.busy.set(true);
    try {
      await action();
    } catch (error) {
      if (error instanceof InventoryNumberConflict) this.numberConflict.set(error);
      else this.error.set(messageFor(error));
    } finally {
      this.busy.set(false);
    }
  }
}
