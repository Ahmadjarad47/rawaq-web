import { describe, expect, it } from 'vitest';
import { teamMembers, teamErrors } from '../../domain/delivery/delivery';
import { calendarFromDto, holidayFromDto } from './calendar.api';
import { teamFromDto, teamToBody } from './operations.mapper';

describe('part 16 mapping', () => {
  it('maps the calendar: job statuses to the SPA spelling, visits keep the ticket status, holidays and load', () => {
    const d = calendarFromDto({
      from: '2026-12-13', to: '2026-12-19', today: '2026-12-13', visitsVisible: true,
      days: [{ date: '2026-12-15', weekend: false, workDay: false, holiday: { id: 'h', name: 'عطلة', nameEn: null } }],
      teams: [{ id: 't', name: 'فريق', nameEn: 'Team', kind: 'delivery', active: true, capacity: 3, members: ['أ'], jobsDone: 4, onTime: 3, onTimePct: 75 }, { id: 't2', name: 'فريق 2', kind: 'installation', active: true, capacity: 2, members: [] }],
      entries: [
        { type: 'job', id: 'j', teamId: 't', date: '2026-12-15', window: 'am', kind: 'delivery', status: 'on-the-way', orderId: 'o', orderNo: 'ORD-1', customerName: 'c', address: 'a', doors: 2, version: 7 },
        { type: 'visit', id: 'v', teamId: 't', date: '2026-12-16', window: 'pm', kind: 'service', status: 'scheduled', orderId: 'o', orderNo: 'ORD-1', customerName: 'c', address: 'a', version: 9, ticketNo: 'SRV-1', inWarranty: false },
      ],
      load: [{ teamId: 't', date: '2026-12-15', count: 1, capacity: 3, over: false }],
    });
    expect(d.entries[0].status).toBe('on_the_way');
    expect(d.entries[0].version).toBe('7');
    expect(d.entries[1]).toMatchObject({ status: 'scheduled', ticketNo: 'SRV-1', inWarranty: false });
    expect(d.days[0].holiday).toEqual({ id: 'h', name: 'عطلة' });
    expect(d.teams[0]).toMatchObject({ nameEn: 'Team', capacity: 3 });
    // spec 16 R18: the part 24 on-time share of the lane; an older answer without it means none
    expect(d.teams[0]).toMatchObject({ jobsDone: 4, onTime: 3, onTimePct: 75 });
    expect(d.teams[1]).toMatchObject({ jobsDone: 0, onTime: 0, onTimePct: null });
    expect(holidayFromDto({ id: 'h', date: '2027-02-25', name: 'الوطني', version: 3 }, '"4"').version).toBe('"4"');
  });
  it('a team keeps its capacity and user links both ways; plain names still go as names', () => {
    const t = teamFromDto({
      id: 't', name: 'فريق', kind: 'installation', members: ['بدر', 'سالم'], active: true, version: 2, capacity: 5,
      memberDetails: [{ position: 2, name: 'سالم' }, { position: 1, name: 'بدر', userId: 'u1', userName: 'بدر الشمري' }],
    });
    expect(t.capacity).toBe(5);
    expect(teamMembers(t)).toEqual([{ name: 'بدر', userId: 'u1', userName: 'بدر الشمري' }, { name: 'سالم' }]);
    expect(teamToBody(t)).toEqual({ name: 'فريق', nameEn: null, kind: 'installation', capacity: 5, members: [{ name: 'بدر', userId: 'u1' }, { name: 'سالم', userId: null }], active: true });
    expect(teamToBody({ id: 'x', name: 'ف', kind: 'delivery', members: [' أ ', ''] })).toEqual({ name: 'ف', nameEn: null, kind: 'delivery', members: ['أ'], active: true });
  });
  it('checks a team before saving: a name, a member, the capacity and each user once', () => {
    expect(teamErrors({ name: ' ', capacity: 0 }, [{ name: '' }])).toEqual(['name', 'members', 'capacity']);
    expect(teamErrors({ name: 'ف', capacity: 4 }, [{ name: 'أ', userId: 'u' }, { name: 'ب', userId: 'u' }])).toEqual(['duplicateUser']);
    expect(teamErrors({ name: 'ف' }, [{ name: 'أ' }])).toEqual([]);
  });
});
