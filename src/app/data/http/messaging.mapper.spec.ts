import { describe, expect, it } from 'vitest';
import {
  dailyTasksFromDto, digestFromDto, messageDetailFromDto, messageRowFromDto, notificationFromDto, sendResultFromDto, templateFromDto,
} from './messaging.mapper';

/** payloads exactly as the real API serialises them (kebab-case enums, uint versions, `null` for empty columns), copied from docs/http/18-messaging.http and the backend DTO records */
describe('messaging mapper (real API shapes)', () => {
  it('a notification keeps its two-language texts and turns a missing link / subject into null; a live frame `data` maps the same way', () => {
    const n = notificationFromDto({
      id: 'n1', kind: 'quote-followup', severity: 'warn', title: { ar: 'عروض بدها متابعة', en: 'Quotes to follow up' }, body: { ar: 'في 3 عروض', en: '3 quotes' },
      link: '/admin/quotes?followUp=due', createdAt: '2026-12-11T04:00:00+00:00', read: false,
    });
    expect(n).toEqual({
      id: 'n1', kind: 'quote-followup', severity: 'warn', title: { ar: 'عروض بدها متابعة', en: 'Quotes to follow up' }, body: { ar: 'في 3 عروض', en: '3 quotes' },
      link: '/admin/quotes?followUp=due', subjectType: null, subjectId: null, createdAt: '2026-12-11T04:00:00+00:00', read: false,
    });
    expect(notificationFromDto({ id: 'n2', kind: 'k', severity: 'info', title: undefined as never, body: undefined as never, createdAt: 'x', read: true }).title).toEqual({ ar: '', en: '' });
  });

  it('a message row: the numeric version becomes the ETag string, the list answers the WhatsApp link, a template-less row has a null code', () => {
    const r = messageRowFromDto({
      id: 'm1', templateCode: 'quote-reminder', customerId: null, toName: 'منى', toPhone: '+965 9977 1020', channel: 'manual', status: 'queued', lang: 'ar', preview: 'مرحبا منى، بنذكّرك…',
      subjectType: 'quote', subjectId: 'q1', queuedAt: '2026-12-11T05:00:00+00:00', queuedByName: 'Owner', sentAt: null, waLink: 'https://wa.me/96599771020?text=x', version: 7,
    });
    expect(r.version).toBe('7');
    expect(r.waLink).toBe('https://wa.me/96599771020?text=x');
    expect(r.subjectType).toBe('quote');
    expect(messageRowFromDto({ id: 'm2', toName: 'x', channel: 'email', status: 'sent', lang: 'en', preview: '', queuedAt: 'x', version: 1 }).templateCode).toBeNull();
  });

  it('the detail: every nullable column is null, the body-less version falls back to the ETag', () => {
    const d = messageDetailFromDto({
      id: 'm1', templateCode: 'general', toName: 'علي', toPhone: '9912 3456', channel: 'manual', status: 'sent', lang: 'ar', body: 'طلبك جاهز', attempts: 0, queuedAt: '2026-12-11T05:00:00+00:00',
      sentAt: '2026-12-11T05:05:00+00:00', sentByName: 'Owner',
    }, '9');
    expect(d.version).toBe('9');
    expect(d.toEmail).toBeNull();
    expect(d.lastError).toBeNull();
    expect(d.waLink).toBeNull();
    expect(d.sentByName).toBe('Owner');
    expect(messageDetailFromDto({ id: 'm', toName: 'x', channel: 'manual', status: 'queued', lang: 'ar', body: 'b', attempts: 0, queuedAt: 'x', version: 4 }, '99').version).toBe('4');
  });

  it('POST /messages: the 201 body carries the text and the version; the ETag fills in when the version is missing', () => {
    expect(sendResultFromDto({ id: 'm1', channel: 'manual', status: 'queued', waLink: 'https://wa.me/1', body: 'نص', version: 1 })).toEqual({
      id: 'm1', channel: 'manual', status: 'queued', waLink: 'https://wa.me/1', body: 'نص', version: '1',
    });
    expect(sendResultFromDto({ id: 'm2', channel: 'email', status: 'queued' }, '5')).toEqual({ id: 'm2', channel: 'email', status: 'queued', waLink: null, body: '', version: '5' });
  });

  it('a template: variables and optional columns default, the version is a string', () => {
    const t = templateFromDto({ code: 'quote-reminder', ownerPart: 22, name: { ar: 'تذكير', en: 'Reminder' }, bodyAr: 'أ', bodyEn: 'b', variables: ['customerName', 'quoteNo'], active: true, version: 2 });
    expect(t).toMatchObject({ code: 'quote-reminder', ownerPart: 22, emailSubjectAr: null, emailSubjectEn: null, whatsappTemplateName: null, variables: ['customerName', 'quoteNo'], version: '2' });
    expect(templateFromDto({ code: 'x', ownerPart: 18, name: { ar: '', en: '' }, bodyAr: '', bodyEn: '', active: false }, '3')).toMatchObject({ variables: [], version: '3' });
  });

  it('the daily tasks: the runs keep their day, status and attempt and every nullable field is null', () => {
    const d = dailyTasksFromDto({
      hour: 7, nextRunAt: '2026-12-12T04:00:00+00:00',
      tasks: [{ code: 'quote-followup', name: { ar: 'متابعة عروض الأسعار', en: 'Quote follow-up' }, lastRuns: [{ day: '2026-12-11', status: 'done', attempt: 1, startedAt: '2026-12-11T04:00:00+00:00', finishedAt: '2026-12-11T04:00:01+00:00', summary: 'بدها متابعة: 3', error: null }] }, { code: 'digest', name: { ar: 'ملخص', en: 'Digest' } }],
    });
    expect(d.hour).toBe(7);
    expect(d.tasks[0].lastRuns[0]).toEqual({ day: '2026-12-11', status: 'done', attempt: 1, startedAt: '2026-12-11T04:00:00+00:00', finishedAt: '2026-12-11T04:00:01+00:00', summary: 'بدها متابعة: 3', error: null });
    expect(d.tasks[1].lastRuns).toEqual([]);
    expect(dailyTasksFromDto({ hour: 0 })).toEqual({ hour: 0, nextRunAt: null, tasks: [] });
  });

  it('the digest: blocks in order with their lines and a null link when there is none', () => {
    const d = digestFromDto({
      day: '2026-12-11', severity: 'warn',
      blocks: [
        { code: 'quotes', order: 50, title: { ar: 'عروض الأسعار', en: 'Quotes' }, lines: [{ ar: 'عروض بدها متابعة: 3', en: 'Quotes to follow up: 3' }], link: '/admin/quotes?followUp=due', severity: 'warn' },
        { code: 'jobs', order: 40, title: { ar: 'شغل اليوم', en: 'Today' }, lines: [], severity: 'info' },
      ],
    });
    expect(d.blocks.map((b) => b.code)).toEqual(['quotes', 'jobs']);
    expect(d.blocks[0].link).toBe('/admin/quotes?followUp=due');
    expect(d.blocks[1].link).toBeNull();
    expect(digestFromDto({ day: 'x', severity: 'info' }).blocks).toEqual([]);
  });
});
