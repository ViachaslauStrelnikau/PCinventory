import { Component, computed, inject, signal } from '@angular/core';
import { NgTemplateOutlet } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import type { ComputerDocument, InventoryReport } from '../core/contracts/inventory-types';
import { DeviceTypeIcon } from '../core/device-type-icon';
import { InventoryData, editorEntry, effective, isStale, messageFor, optionalFields, optionalKeys,
  type Entry, type OptionalField, type PeripheralReviewSnapshot } from '../core/inventory-data';
import { ADD_PERIPHERAL, EXCLUDE_PERIPHERAL, missingPeripherals, peripheralReviewError, peripheralReviewNumber,
  peripheralReviewRows, unresolvedPeripheral } from '../core/peripheral-review';
import { monitorText } from '../core/contracts/peripheral';
import { RecordEditor } from '../core/record-editor';
import { entryRows, RecordDetails } from '../core/record-details';
import { dateText, deviceTypeText, missing } from '../registry/registry-state';
import { PeripheralIcon } from '../peripherals/peripheral-icon';
import { InventoryNumberConflict } from '../core/inventory-number-store';
import { InventoryNumberWarning } from '../core/inventory-number-warning';

const labels = { PENDING: 'Ожидает проверки', ACCEPTED: 'Принят', REJECTED: 'Отклонён' } as const;

@Component({
  imports: [FormsModule, RouterLink, NgTemplateOutlet, RecordEditor, RecordDetails, DeviceTypeIcon, PeripheralIcon, InventoryNumberWarning],
  templateUrl: './reports.html',
})
export class Reports {
  readonly data = inject(InventoryData);
  readonly text = signal('');
  readonly tab = signal<'pending' | 'processed'>('pending');
  readonly selectedId = signal('');
  readonly report = computed(() => this.data.reports().find(report => report.reportId === this.selectedId()) ?? null);
  readonly card = signal<ComputerDocument | null>(null);
  readonly proposed = computed(() => this.report() ? effective(this.report()!) : null);
  readonly draft = signal<Entry | null>(null);
  readonly loadingCard = signal(false);
  readonly cardError = signal('');
  readonly busy = signal(false);
  readonly reviewing = signal<'ACCEPTED' | 'REJECTED' | null>(null);
  readonly error = signal('');
  readonly notice = signal('');
  readonly rejectConfirmation = signal(false);
  readonly confirmedLocation = signal(false);
  readonly confirmedHost = signal(false);
  readonly choices = signal<ReadonlySet<OptionalField>>(new Set());
  readonly peripheralSnapshot = signal<PeripheralReviewSnapshot | null>(null);
  readonly peripheralChoices = signal<ReadonlyMap<number, string>>(new Map());
  readonly peripheralNumbers = signal<ReadonlyMap<number, string>>(new Map());
  readonly numberConflict = signal<InventoryNumberConflict | null>(null);
  readonly addPeripheral = ADD_PERIPHERAL;
  readonly excludePeripheral = EXCLUDE_PERIPHERAL;
  readonly pendingPeripheral = computed(() => {
    const scan = this.report()?.peripheralScan;
    return scan ? unresolvedPeripheral(scan, this.peripheralChoices()) : undefined;
  });
  readonly monitorText = monitorText;
  readonly peripheralRows = computed(() => {
    const scan = this.report()?.peripheralScan;
    return scan ? peripheralReviewRows(scan, this.peripheralSnapshot()?.cards ?? []) : [];
  });
  readonly missingPeripherals = computed(() => {
    const scan = this.report()?.peripheralScan;
    const snapshot = this.peripheralSnapshot();
    return scan && snapshot ? missingPeripherals(scan, snapshot.cards, this.peripheralChoices()) : [];
  });
  readonly peripheralError = computed(() => {
    const scan = this.report()?.peripheralScan;
    const snapshot = this.peripheralSnapshot();
    return scan && snapshot ? peripheralReviewError(scan, snapshot.cards, this.peripheralChoices()) : '';
  });
  readonly dateText = dateText;
  readonly deviceTypeText = deviceTypeText;
  readonly missing = missing;
  readonly labels = labels;
  readonly effective = effective;
  readonly reports = computed(() => {
    const query = this.text().trim().toLowerCase();
    return this.data.reports().filter(report => (report.status === 'PENDING') === (this.tab() === 'pending')
      && (!query || [effective(report).hardware.hostname, report.hardware.hostname, report.deviceId,
        effective(report).assignment.building, effective(report).assignment.room].some(value => value.toLowerCase().includes(query))));
  });
  readonly stale = computed(() => this.report() ? isStale(this.report()!, this.card()) : false);
  readonly moved = computed(() => {
    const old = this.card();
    const proposed = this.proposed()?.assignment;
    return !!old && !!proposed && ['building', 'floor', 'room'].some(key => old[key as 'building' | 'floor' | 'room'] !== proposed[key as 'building' | 'floor' | 'room']);
  });
  readonly renamed = computed(() => !!this.card() && this.card()!.hostname !== this.proposed()?.hardware.hostname);
  readonly comparison = computed(() => {
    const previous = this.card() ? new Map(entryRows(editorEntry(this.card()!)).map(row => [row.label, row.value])) : null;
    const next = this.proposed();
    return next ? entryRows(next).map(row => {
      const old = previous?.get(row.label) ?? missing;
      return { ...row, old, changed: row.value !== old };
    }) : [];
  });
  readonly suggestedOptions = computed(() => {
    const current = this.card();
    const assignment = this.proposed()?.assignment;
    return optionalKeys.flatMap(key => assignment?.[key] && current?.[key] !== assignment[key]
      ? [{ key, label: optionalFields[key], value: assignment[key] }] : []);
  });

  constructor() {
    if (!this.data.reportsLoading()) void this.data.refreshReports();
  }

  selectTab(tab: 'pending' | 'processed'): void {
    this.tab.set(tab);
    this.selectedId.set('');
    this.notice.set('');
    this.clearReview();
  }

  async select(report: InventoryReport): Promise<void> {
    this.selectedId.set(report.reportId);
    this.notice.set('');
    this.clearReview();
    await this.loadComparison(report);
  }

  async reload(): Promise<void> {
    this.clearReview();
    await this.data.refreshReports();
    const report = this.report();
    if (report) await this.loadComparison(report);
  }

  private clearReview(): void {
    this.comparisonRequest++;
    this.loadingCard.set(false);
    this.card.set(null);
    this.draft.set(null);
    this.error.set('');
    this.cardError.set('');
    this.rejectConfirmation.set(false);
    this.confirmedLocation.set(false);
    this.confirmedHost.set(false);
    this.choices.set(new Set());
    this.peripheralSnapshot.set(null);
    this.peripheralChoices.set(new Map());
    this.peripheralNumbers.set(new Map());
    this.numberConflict.set(null);
  }

  private async loadComparison(report: InventoryReport): Promise<void> {
    const request = ++this.comparisonRequest;
    this.loadingCard.set(true);
    try {
      const [card, peripheralSnapshot] = await Promise.all([
        this.data.loadCard(report.deviceId),
        report.status === 'PENDING' && report.peripheralScan ? this.data.loadPeripheralReview(report.deviceId) : null,
      ]);
      if (request !== this.comparisonRequest || this.selectedId() !== report.reportId) return;
      this.card.set(card);
      this.peripheralSnapshot.set(peripheralSnapshot);
    } catch (error) {
      if (request === this.comparisonRequest && this.selectedId() === report.reportId) this.cardError.set(messageFor(error));
    } finally {
      if (request === this.comparisonRequest) this.loadingCard.set(false);
    }
  }

  private comparisonRequest = 0;

  toggle(key: OptionalField, checked: boolean): void {
    const choices = new Set(this.choices());
    if (checked) choices.add(key);
    else choices.delete(key);
    this.choices.set(choices);
  }

  choosePeripheral(index: number, choice: string): void {
    const next = new Map(this.peripheralChoices());
    if (choice) next.set(index, choice);
    else next.delete(index);
    this.peripheralChoices.set(next);
    this.numberConflict.set(null);
  }

  numberFor(row: ReturnType<typeof peripheralReviewRows>[number]): string {
    const choice = this.peripheralChoices().get(row.index);
    return this.peripheralNumbers().get(row.index) ?? peripheralReviewNumber(row.device,
      this.peripheralSnapshot()?.cards.find(device => device.id === choice));
  }

  setPeripheralNumber(index: number, number: string): void {
    this.peripheralNumbers.update(current => new Map(current).set(index, number));
    this.numberConflict.set(null);
  }

  async save(report: InventoryReport, entry: Entry): Promise<void> {
    await this.perform(async () => {
      await this.data.saveCorrection(report, entry);
      this.draft.set(null);
      this.confirmedLocation.set(false);
      this.confirmedHost.set(false);
      this.choices.set(new Set());
      this.notice.set('Исправления сохранены. Проверьте отчёт перед принятием.');
    });
  }

  async review(report: InventoryReport, outcome: 'ACCEPTED' | 'REJECTED'): Promise<void> {
    if (outcome === 'ACCEPTED' && (this.loadingCard() || this.cardError() || this.stale()
      || this.moved() && !this.confirmedLocation() || this.renamed() && !this.confirmedHost()
      || !!report.peripheralScan && (!this.peripheralSnapshot() || !!this.peripheralError() || !!this.pendingPeripheral()))) return;
    await this.perform(async () => {
      const snapshot = this.peripheralSnapshot();
      await this.data.review(report, this.card(), this.choices(), outcome,
        snapshot ? { snapshot, decisions: this.peripheralChoices(), numbers: this.peripheralNumbers() } : undefined);
      const processed = this.report();
      if (outcome === 'ACCEPTED' && processed) await this.loadComparison(processed);
      this.tab.set('processed');
      this.rejectConfirmation.set(false);
      this.notice.set(outcome === 'ACCEPTED' ? 'Отчёт принят. Карточка обновлена.' : 'Отчёт отклонён.');
    }, outcome);
  }

  private async perform(action: () => Promise<void>, outcome: 'ACCEPTED' | 'REJECTED' | null = null): Promise<void> {
    if (this.busy()) return;
    this.error.set('');
    this.numberConflict.set(null);
    this.notice.set('');
    this.reviewing.set(outcome);
    this.busy.set(true);
    try {
      await action();
    } catch (error) {
      if (error instanceof InventoryNumberConflict) this.numberConflict.set(error);
      else this.error.set(messageFor(error));
    } finally {
      this.reviewing.set(null);
      this.busy.set(false);
    }
  }
}
