import { describe, expect, it } from 'vitest';
import { SseParser, toStreamEvent } from './sse-parser';

describe('SseParser', () => {
  it('parses complete frames and ignores ping comments', () => {
    const p = new SseParser();
    const f = p.push(': ping\n\nevent: delta\ndata: {"text":"hi"}\n\nevent: done\ndata: {}\n\n');
    expect(f).toEqual([{ event: 'delta', data: '{"text":"hi"}' }, { event: 'done', data: '{}' }]);
  });

  it('reassembles a frame split across chunks, even mid-line', () => {
    const p = new SseParser();
    expect(p.push('event: del')).toEqual([]);
    expect(p.push('ta\ndata: {"te')).toEqual([]);
    expect(p.push('xt":"a"}\n')).toEqual([]);
    expect(p.push('\nevent: delta\ndata: {"text":"b"}\n\n')).toEqual([
      { event: 'delta', data: '{"text":"a"}' },
      { event: 'delta', data: '{"text":"b"}' },
    ]);
  });

  it('handles CRLF, including a \\r\\n split between chunks', () => {
    const p = new SseParser();
    expect(p.push('event: start\r\ndata: {"a":1}\r')).toEqual([]);
    expect(p.push('\n\r\n')).toEqual([{ event: 'start', data: '{"a":1}' }]);
  });

  it('joins multi-line data and defaults the event name', () => {
    const p = new SseParser();
    expect(p.push('data: a\ndata: b\n\n')).toEqual([{ event: 'message', data: 'a\nb' }]);
  });

  it('flush returns a trailing frame that has no blank line', () => {
    const p = new SseParser();
    p.push('event: done\ndata: {"x":1}');
    expect(p.flush()).toEqual([{ event: 'done', data: '{"x":1}' }]);
    expect(p.flush()).toEqual([]);
  });
});

describe('toStreamEvent', () => {
  it('maps the contract events', () => {
    expect(toStreamEvent({ event: 'start', data: '{"conversationId":"c","userMessageId":"u","assistantMessageId":"a"}' })).toEqual({
      type: 'start', conversationId: 'c', userMessageId: 'u', assistantMessageId: 'a',
    });
    expect(toStreamEvent({ event: 'tool', data: '{"callId":"1","name":"sales","label":"x","status":"denied"}' })).toMatchObject({ type: 'tool', status: 'denied', callId: '1' });
    expect(toStreamEvent({ event: 'delta', data: '{"text":"مرحبا"}' })).toEqual({ type: 'delta', text: 'مرحبا' });
    expect(toStreamEvent({ event: 'done', data: '{"assistantMessageId":"a","status":"complete","stopReason":"end_turn","usage":{"inputTokens":3}}' })).toMatchObject({
      type: 'done', usage: { inputTokens: 3, outputTokens: 0 },
    });
    expect(toStreamEvent({ event: 'error', data: '{"code":"X","title":"t","detail":"d"}' })).toEqual({ type: 'error', code: 'X', title: 't', detail: 'd' });
  });

  it('skips unknown events and bad JSON', () => {
    expect(toStreamEvent({ event: 'weird', data: '{}' })).toBeNull();
    expect(toStreamEvent({ event: 'delta', data: 'not json' })).toBeNull();
  });
});
