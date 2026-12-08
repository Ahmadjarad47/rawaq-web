import { describe, expect, it } from 'vitest';
import { renderMarkdown } from './markdown';

describe('renderMarkdown', () => {
  it('escapes all HTML before anything else', () => {
    const h = renderMarkdown('<script>alert(1)</script> <img src=x onerror=alert(1)> **b**');
    expect(h).not.toContain('<script');
    expect(h).not.toContain('<img');
    expect(h).toContain('&lt;script&gt;');
    expect(h).toContain('<strong>b</strong>');
  });

  it('does not let a markdown link or quote break out', () => {
    const h = renderMarkdown('[x](javascript:alert(1)) "q" \'s\'');
    expect(h).not.toContain('<a');
    expect(h).toContain('&quot;q&quot;');
  });

  it('renders paragraphs, bold and inline code', () => {
    expect(renderMarkdown('one\ntwo\n\n**x** and `y*z*`')).toBe('<p>one<br>two</p><p><strong>x</strong> and <code>y*z*</code></p>');
  });

  it('renders bullet and numbered lists', () => {
    expect(renderMarkdown('- a\n- **b**\n\n1. x\n2. y')).toBe('<ul><li>a</li><li><strong>b</strong></li></ul><ol><li>x</li><li>y</li></ol>');
  });

  it('renders pipe tables with dir=auto cells and pads short rows', () => {
    const h = renderMarkdown('| الاسم | المبلغ |\n|---|---:|\n| أحمد | 1,200 |\n| سارة |');
    expect(h).toContain('<th dir="auto">الاسم</th>');
    expect(h).toContain('<td dir="auto">1,200</td>');
    expect(h).toContain('<td dir="auto"></td>');
    expect(h.match(/<tr>/g)).toHaveLength(3);
  });

  it('renders fenced code verbatim (escaped) and tolerates an unclosed fence', () => {
    expect(renderMarkdown('```\na <b> **c**\n```')).toBe('<pre><code>a &lt;b&gt; **c**</code></pre>');
    expect(renderMarkdown('```\nx')).toBe('<pre><code>x</code></pre>');
  });

  it('turns headings into bold paragraphs and returns empty for empty input', () => {
    expect(renderMarkdown('## Title')).toBe('<p><strong>Title</strong></p>');
    expect(renderMarkdown('')).toBe('');
  });
});
