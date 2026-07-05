import { describe, it, expect } from 'vitest'
import { renderDebriefMarkdown } from './markdown'

describe('renderDebriefMarkdown', () => {
  it('handles headings', () => {
    expect(renderDebriefMarkdown('# H1\n\n## H2\n\n### H3')).toBe(
      '<h1>H1</h1>\n<h2>H2</h2>\n<h3>H3</h3>',
    )
  })

  it('joins multiline paragraphs', () => {
    expect(renderDebriefMarkdown('one\ntwo\n\nthree')).toBe(
      '<p>one two</p>\n<p>three</p>',
    )
  })

  it('renders unordered list', () => {
    expect(renderDebriefMarkdown('- one\n- two')).toBe('<ul><li>one</li><li>two</li></ul>')
  })

  it('renders ordered list', () => {
    expect(renderDebriefMarkdown('1. first\n2. second')).toBe(
      '<ol><li>first</li><li>second</li></ol>',
    )
  })

  it('handles bold, italic, inline code', () => {
    const out = renderDebriefMarkdown('**bold** and *italic* and `code`')
    expect(out).toContain('<strong>bold</strong>')
    expect(out).toContain('<em>italic</em>')
    expect(out).toContain('<code>code</code>')
  })

  it('escapes HTML in input', () => {
    expect(renderDebriefMarkdown('<script>alert(1)</script>')).toContain('&lt;script&gt;')
  })

  it('renders the real anaphylaxis debrief without crashing', () => {
    const out = renderDebriefMarkdown(
      '# Anaphylaxis — debrief\n\n## Recognition\n\n- Sudden hypotension\n- Tachycardia\n\n## Management\n\n1. **Stop the trigger**\n2. **100% O2**'
    )
    expect(out).toContain('<h1>')
    expect(out).toContain('<ul>')
    expect(out).toContain('<ol>')
    expect(out).toContain('<strong>')
  })
})

describe('adversarial — XSS safety', () => {
  const noScriptTag = (out: string) => expect(out).not.toMatch(/<script/i)
  const noOnEvent = (out: string) => expect(out).not.toMatch(/<\w[^>]*\son\w+=/i)
  const noJavascriptHref = (out: string) => expect(out).not.toMatch(/href=["']javascript:/i)

  const assertSafe = (out: string) => {
    noScriptTag(out)
    noOnEvent(out)
    noJavascriptHref(out)
  }

  it('<script> tags are escaped, not stripped', () => {
    const out = renderDebriefMarkdown('<script>alert(1)</script>')
    expect(out).toContain('&lt;script&gt;')
    assertSafe(out)
  })

  it('event handler attributes in tags are escaped', () => {
    const out = renderDebriefMarkdown('<img src=x onerror=alert(1)>')
    assertSafe(out)
    expect(out).toContain('&lt;img')
    expect(out).toContain('onerror')
  })

  it('markdown link syntax renders as literal text — no anchor', () => {
    const out = renderDebriefMarkdown('[click](javascript:alert(1))')
    assertSafe(out)
    expect(out).not.toContain('<a')
    expect(out).toContain('[click](javascript:alert(1))')
  })

  it('script tag nested inside bold formatting is escaped', () => {
    const out = renderDebriefMarkdown('**bold <script>alert(1)</script>**')
    assertSafe(out)
    expect(out).toContain('<strong>')
    expect(out).toContain('&lt;script&gt;')
  })

  it('unbalanced ** does not break output', () => {
    const out = renderDebriefMarkdown('some **bold text')
    assertSafe(out)
    expect(out).toContain('some **bold text')
    expect(out).toContain('<p>')
    expect(out).toContain('</p>')
  })

  it('unbalanced backticks do not break output', () => {
    const out = renderDebriefMarkdown('some `code')
    assertSafe(out)
    expect(out).toContain('some `code')
    expect(out).toContain('<p>')
    expect(out).toContain('</p>')
  })

  it('heading containing iframe tags is escaped', () => {
    const out = renderDebriefMarkdown('# <iframe src="evil"></iframe>')
    assertSafe(out)
    expect(out).toContain('&lt;iframe')
    expect(out).toContain('&lt;/iframe&gt;')
    expect(out).toContain('<h1>')
  })

  it('list item containing iframe tags is escaped', () => {
    const out = renderDebriefMarkdown('- <iframe src="evil"></iframe>')
    assertSafe(out)
    expect(out).toContain('&lt;iframe')
    expect(out).toContain('<li>')
  })

  it('pre-entity-encoded input is not double-decoded', () => {
    const out = renderDebriefMarkdown('&lt;script&gt;alert(1)&lt;/script&gt;')
    assertSafe(out)
    expect(out).toContain('&amp;lt;script&amp;gt;')
    expect(out).not.toMatch(/<script>/)
  })

  it('numeric entity bypass attempts are not double-decoded', () => {
    const out = renderDebriefMarkdown('&#60;script&#62;')
    assertSafe(out)
    expect(out).toContain('&amp;#60;script&amp;#62;')
  })
})
