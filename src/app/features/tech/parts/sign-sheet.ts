import { ChangeDetectionStrategy, Component, input, output, signal, viewChild } from '@angular/core';
import { SignaturePad } from '../../../shared/ui/signature-pad';
import { TPipe } from '../../../shared/pipes/t.pipe';

export interface Signed { name: string; png: string }

/** The customer's signature (spec 15 R12 through spec 17): the signer's name and the shared `<app-signature-pad>` (no Material), in a bottom sheet. */
@Component({
  selector: 'app-tech-sign',
  imports: [SignaturePad, TPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="t-scrim" (click)="cancel.emit()"></div>
    <div class="t-sheet" role="dialog" aria-modal="true" [attr.aria-label]="'tech.sign.title' | t">
      <h2>{{ 'tech.sign.title' | t }}</h2>
      <label class="t-field" [class.bad]="error() === 'name'">{{ 'tech.sign.name' | t }}
        <input type="text" autocomplete="name" [value]="name()" (input)="name.set($any($event.target).value); error.set('')" />
      </label>
      <app-signature-pad [height]="200" [hint]="'tech.sign.hint' | t" [label]="'tech.sign.title' | t" (changed)="error.set('')" />
      @if (error()) { <p class="t-error">{{ (error() === 'name' ? 'tech.sign.nameInvalid' : 'tech.sign.empty') | t }}</p> }
      <div class="t-actions">
        <button type="button" class="t-btn" (click)="pad().clear()">{{ 'tech.sign.clear' | t }}</button>
        <button type="button" class="t-btn primary" (click)="save()">{{ 'tech.sign.save' | t }}</button>
      </div>
    </div>`,
  styles: `h2 { margin-bottom: 12px; } app-signature-pad { margin-bottom: 12px; }`,
})
export class SignSheet {
  readonly defaultName = input('');
  readonly signed = output<Signed>();
  readonly cancel = output<void>();
  protected readonly name = signal('');
  protected readonly error = signal<'' | 'name' | 'empty'>('');
  protected readonly pad = viewChild.required(SignaturePad);

  ngOnInit(): void { this.name.set(this.defaultName()); }

  protected save(): void {
    const n = this.name().trim();
    if (n.length < 2 || n.length > 80) { this.error.set('name'); return; }
    if (this.pad().empty()) { this.error.set('empty'); return; }
    this.signed.emit({ name: n, png: this.pad().toDataUrl() });
  }
}
