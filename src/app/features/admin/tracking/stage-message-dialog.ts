import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { MAT_DIALOG_DATA, MatDialogModule } from '@angular/material/dialog';
import { DomSanitizer } from '@angular/platform-browser';
import { I18n } from '../../../core/i18n/i18n.service';
import { StageMessagePreview } from '../../../domain/tracking/tracking';
import { MATERIAL_UI, TPipe } from '../../../shared/ui';
import { TRACKING_MESSAGES } from './tracking.i18n';

export interface StageMessageData { stageName: string; preview: StageMessagePreview }

/** Asked before an order moves forward: tell the customer or not, with the message as it will look. Closes with true (tell), false (move quietly) or undefined (do not move). */
@Component({
  selector: 'app-stage-message-dialog',
  imports: [TPipe, MatDialogModule, ...MATERIAL_UI],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: `
    .stack { display: grid; gap: 1rem; }
    p { margin: 0; line-height: 1.7; }
    .kv { margin: 0; }
    iframe { inline-size: 100%; block-size: min(52vh, 540px); border: 1px solid var(--line); border-radius: 10px; background: #F2EDE4; }
    .body { white-space: pre-wrap; padding: .9rem 1rem; border: 1px solid var(--line); border-radius: 10px; background: var(--bg); overflow-wrap: anywhere; }
    .off { opacity: .45; }
  `,
  template: `
    <h2 mat-dialog-title>{{ 'stgmsg.title' | t: { stage: data.stageName } }}</h2>
    <mat-dialog-content>
      <div class="stack">
        <mat-slide-toggle [checked]="send()" (change)="send.set($event.checked)">{{ 'stgmsg.send' | t }}</mat-slide-toggle>
        @if (send()) { <p class="muted">{{ (p.channel === 'email' ? 'stgmsg.hold' : 'stgmsg.manual') | t: { n: p.holdMinutes } }}</p> }
        <div class="stack" [class.off]="!send()">
          @if (p.channel === 'email') {
            <dl class="kv">
              <dt>{{ 'stgmsg.to' | t }}</dt><dd><span dir="ltr">{{ p.toEmail }}</span></dd>
              <dt>{{ 'stgmsg.subject' | t }}</dt><dd>{{ p.subject }}</dd>
            </dl>
          }
          @if (html) { <iframe sandbox="allow-same-origin" [title]="'stgmsg.preview' | t" [srcdoc]="html"></iframe> } @else { <p class="body">{{ p.body }}</p> }
        </div>
      </div>
    </mat-dialog-content>
    <mat-dialog-actions align="end">
      <button matButton="text" type="button" [mat-dialog-close]="undefined">{{ 'common.cancel' | t }}</button>
      <button matButton="filled" type="button" [mat-dialog-close]="send()" cdkFocusInitial>{{ label() | t }}</button>
    </mat-dialog-actions>`,
})
export class StageMessageDialog {
  protected readonly data = inject<StageMessageData>(MAT_DIALOG_DATA);
  protected readonly p = this.data.preview;
  protected readonly send = signal(this.p.sendByDefault);
  protected readonly label = computed(() => (this.send() ? 'stgmsg.confirmSend' : 'stgmsg.confirmQuiet'));
  /** our own server's HTML with every value escaped; the frame can run no script and open nothing (`allow-same-origin` only lets it load our logo) */
  protected readonly html = this.p.html ? inject(DomSanitizer).bypassSecurityTrustHtml(this.p.html) : null;
  constructor() { inject(I18n).add(TRACKING_MESSAGES); }
}
