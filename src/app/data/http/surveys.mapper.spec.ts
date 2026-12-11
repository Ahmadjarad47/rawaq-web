import { SurveyDraft, blankDraft, blankOpening } from '../../domain/surveys/survey';
import { SurveyDto, surveyBody, surveyFromDto, surveyRowFromDto } from './surveys.mapper';
import { problemOpenings } from './surveys.errors';
import { ApiError } from './api-client';

const dto: SurveyDto = {
  id: 's1', no: 'SRV-2026-00001', contactName: 'أحمد', phone: '+965 9955 1234', address: 'قطعة 3', visitDate: '2026-12-14', status: 'draft', openingsCount: 1, doorCount: 2, quotes: [{ id: 'q1', no: 'Q-0003' }], version: 7,
  openings: [{ id: 'o1', clientId: null, position: 1, label: 'غرفة', width: 90, height: 210, wallDepth: null, direction: 'left-in', productId: null, qty: 2, outOfRange: true }],
};

describe('surveys mapper', () => {
  it('maps the detail and prefers the ETag over the body version', () => {
    const s = surveyFromDto(dto, '9');
    expect(s.version).toBe('9');
    expect(surveyFromDto(dto).version).toBe('7');
    expect(s.openings[0]).toMatchObject({ id: 'o1', clientId: 'o1', outOfRange: true, accessoryCodes: null, color: null });
    expect(s.quotes).toEqual([{ id: 'q1', no: 'Q-0003' }]);
  });

  it('maps a list row with the version as text', () => {
    expect(surveyRowFromDto({ ...dto, teamName: null }).version).toBe('7');
  });

  it('the request leaves the default accessories out and trims blanks to null', () => {
    const d: SurveyDraft = { ...blankDraft('2026-12-14'), contactName: ' أحمد ', phone: '', address: ' قطعة ', openings: [{ ...blankOpening(), label: ' غرفة ', accessoryCodes: null }, { ...blankOpening(), label: 'ب', accessoryCodes: [] }] };
    const body = surveyBody(d) as { contactName: string; phone: string | null; address: string; openings: Record<string, unknown>[] };
    expect(body).toMatchObject({ contactName: 'أحمد', phone: null, address: 'قطعة' });
    expect('accessoryCodes' in body.openings[0]).toBe(false);
    expect(body.openings[1]['accessoryCodes']).toEqual([]);
    expect(body.openings[0]['label']).toBe('غرفة');
  });

  it('reads the opening positions of a 422 problem', () => {
    expect(problemOpenings(new ApiError(422, 'Survey.SizeOutOfRange', '', '', { openings: [2, 5] }))).toEqual([2, 5]);
    expect(problemOpenings(new ApiError(409, 'x', '', '', {}))).toEqual([]);
  });
});
