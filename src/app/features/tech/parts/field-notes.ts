import { ChangeDetectionStrategy, Component, computed, inject, input, output, signal } from '@angular/core';
import { I18n } from '../../../core/i18n/i18n.service';
import { FieldNote, NOTE_MAX, noteValid } from '../../../domain/tech/tech';
import { TPipe } from '../../../shared/pipes/t.pipe';

/** The field notes of a job or a visit (spec 17 R7): newest first, the ones still queued marked, and a box to add one. */
@Component({
  selector: 'app-tech-notes',
  imports: [TPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="t-sec"><h2>{{ 'tech.notes.title' | t }}</h2></div>
    @if (canAdd()) {
      <div class="t-card">
        <label class="t-field" [class.bad]="invalid()">
          <textarea [placeholder]="'tech.notes.placeholder' | t" [attr.maxlength]="max" [value]="text()" (input)="text.set($any($event.target).value); invalid.set(false)"></textarea>
        </label>
        @if (invalid()) { <p class="t-error">{{ 'tech.notes.invalid' | t }}</p> }
        <button type="button" class="t-btn block" [disabled]="!text().trim()" (click)="send()">{{ 'tech.notes.add' | t }}</button>
      </div>
    }
    @for (n of notes(); track n.id) {
      <div class="t-card note">
        <div class="t-row between t-muted">
          <span>{{ n.mine ? ('tech.notes.mine' | t) : n.authorName }}</span>
          <span>{{ when(n.createdAt) }} @if (pending().has(n.id)) { · {{ 'tech.pending' | t }} }</span>
        </div>
        <p>{{ n.text }}</p>
      </div>
    } @empty { <p class="t-empty">{{ 'tech.notes.none' | t }}</p> }`,
  styles: `.note p { margin: 6px 0 0; white-space: pre-wrap; }`,
})
export class FieldNotes {
  private readonly i18n = inject(I18n);
  readonly notes = input<FieldNote[]>([]);
  readonly canAdd = input(false);
  /** ids of the notes still in the queue */
  readonly pendingIds = input<string[]>([]);
  readonly add = output<string>();
  protected readonly text = signal('');
  protected readonly invalid = signal(false);
  protected readonly max = NOTE_MAX;
  protected readonly pending = computed(() => new Set(this.pendingIds()));

  protected send(): void {
    if (!noteValid(this.text())) { this.invalid.set(true); return; }
    this.add.emit(this.text().trim());
    this.text.set('');
  }
  protected when(iso: string): string { return this.i18n.date(iso, { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' }); }
}
