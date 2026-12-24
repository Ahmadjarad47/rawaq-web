import { TestBed } from '@angular/core/testing';
import { MAT_DIALOG_DATA, MatDialogRef } from '@angular/material/dialog';
import { describe, expect, it, vi } from 'vitest';
import { StageMessagePreview } from '../../../domain/tracking/tracking';
import { StageMessageDialog } from './stage-message-dialog';

const preview: StageMessagePreview = {
  stage: 1, status: 'ready', sendByDefault: true, channel: 'email', toEmail: 'sara@example.com', subject: 'Production started', body: 'text', html: '<p>hello</p>', holdMinutes: 5,
};

describe('StageMessageDialog', () => {
  const close = vi.fn();
  const make = async (p: Partial<StageMessagePreview>) => {
    close.mockReset();
    TestBed.configureTestingModule({ providers: [{ provide: MAT_DIALOG_DATA, useValue: { stageName: 'X', preview: { ...preview, ...p } } }, { provide: MatDialogRef, useValue: { close, id: 'd', _containerInstance: {} } }] });
    const f = TestBed.createComponent(StageMessageDialog);
    await f.whenStable();
    return { f, el: f.nativeElement as HTMLElement, confirm: () => (f.nativeElement as HTMLElement).querySelectorAll<HTMLButtonElement>('mat-dialog-actions button')[1].click() };
  };

  it('shows the e-mail in a frame that can run nothing, and tells the customer by default', async () => {
    const { el, confirm } = await make({});
    const frame = el.querySelector('iframe')!;
    expect(frame.getAttribute('sandbox')).toBe('allow-same-origin');
    expect(frame.srcdoc).toContain('hello');
    expect(el.textContent).toContain('sara@example.com');
    confirm();
    expect(close).toHaveBeenCalledWith(true);
  });

  it('switched off, the order moves without telling the customer', async () => {
    const { f, el, confirm } = await make({});
    el.querySelector<HTMLButtonElement>('mat-slide-toggle button')!.click();
    await f.whenStable();
    confirm();
    expect(close).toHaveBeenCalledWith(false);
  });

  it('starts off when the stage is off in the settings; a WhatsApp message shows its text', async () => {
    const { el, confirm } = await make({ sendByDefault: false, channel: 'manual', html: null, body: 'wa text' });
    expect(el.querySelector('iframe')).toBeNull();
    expect(el.textContent).toContain('wa text');
    confirm();
    expect(close).toHaveBeenCalledWith(false);
  });
});
