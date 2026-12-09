import { describe, expect, it } from 'vitest';
import { renderCategory } from '@orlarey/blocks';

/** The error messages of a block, or [] when it rendered. */
function errors(body: string): string[] {
  const html = renderCategory(body);
  if (!html.includes('category-error')) return [];
  const unescape = (t: string) =>
    t.replaceAll('&quot;', '"').replaceAll('&#39;', "'").replaceAll('&lt;', '<').replaceAll('&gt;', '>').replaceAll('&amp;', '&');
  return [...html.matchAll(/<li>([^<]*)<\/li>/g)].map((m) => unescape(m[1]!));
}

/** The edges and labels of a rendered block. */
function svg(body: string, info = ''): { html: string; lines: string[]; loops: string[]; labels: string[] } {
  const html = renderCategory(body, info);
  return {
    html,
    lines: [...html.matchAll(/<line [^>]*>/g)].map((m) => m[0]),
    loops: [...html.matchAll(/<path d="[^"]*"[^>]*cd-edge-loop[^>]*>/g)].map((m) => m[0]),
    labels: [...html.matchAll(/class="cd-edge-label"[^>]*>([^<]*)</g)].map((m) => m[1]!),
  };
}

describe('category: identifiers', () => {
  it('takes combining marks and primes, as the guide promises', () => {
    expect(errors('f̃ : A -> B\nf′ : B -> C\ng\' : A -> C\nx̄ : C -> D\ng\' = f′ . f̃')).toEqual([]);
    expect(svg('f̃ : A -> B').labels).toEqual(['f̃']);
  });

  it('names the character a name cannot hold', () => {
    const [msg, ...rest] = errors('π* : A -> B');
    expect(msg).toMatch(/character "\*" \(U\+002A\) is not allowed in a name/);
    // …and nothing else: an empty diagram is a consequence, not a fault.
    expect(rest).toEqual([]);
  });

  it('names it in an objects list and in a path too', () => {
    expect(errors('objects: A, B⊕\nf : A -> B')[0]).toMatch(/"B⊕".*character "⊕" \(U\+2295\)/);
    expect(errors('f : A -> B\ng : B -> C\nh : A -> C\nh = g . f§')[0]).toMatch(/character "§"/);
  });

  it('still reports an empty diagram when nothing else is wrong', () => {
    expect(errors('direction: LR')).toEqual(['empty diagram — declare at least one morphism (`f : A -> B`)']);
  });
});

describe('category: endomorphisms', () => {
  it('draws an endomorphism as a loop on its object, with its label', () => {
    const d = svg('s : A -> A\nf : A -> B');
    expect(d.loops).toHaveLength(1);
    expect(d.lines).toHaveLength(1);
    expect(d.labels.sort()).toEqual(['f', 's']);
  });

  it('turns a second loop of the same object to another side', () => {
    const d = svg('s : A -> A\nt : A -> A\nf : A -> B');
    expect(d.loops).toHaveLength(2);
    expect(d.loops[0]).not.toEqual(d.loops[1]);
  });

  it('draws an object with nothing but a loop', () => {
    expect(svg('s : A -> A').loops).toHaveLength(1);
  });
});

describe('category: parallel arrows', () => {
  const ends = (line: string) => line.match(/x1="([-\d.]+)" y1="([-\d.]+)" x2="([-\d.]+)" y2="([-\d.]+)"/)!.slice(1).map(Number);

  it('keeps two arrows of the same direction apart', () => {
    const [a, b] = svg('m : A -> B\ng : A -> B').lines.map(ends);
    expect(a![1]).not.toEqual(b![1]);
  });

  it('keeps an arrow and its return apart — they were drawn on one line', () => {
    const [a, b] = svg('ι : S -> V\nφ : V -> S').lines.map(ends);
    // Horizontal layout: the two arrows must sit at different heights.
    expect(Math.abs(a![1]! - b![1]!)).toBeGreaterThanOrEqual(10);
  });
});

describe('category: an equation through an endomorphism', () => {
  it('does not make a parallel arrow a shortcut drawn on top of the other', () => {
    // Reported: g . id = g turned g into a "shortcut" (a composition of two
    // steps), drawn straight over m — one line, two labels on top of each other.
    const block = 'm  : A -> B (mono)\ne  : B -> C (epi)\ni  : C -> D (iso)\ng  : A -> B\nid : A -> A\n\ng . id = g';
    const d = svg(block);
    expect(d.loops).toHaveLength(1);
    const ab = d.lines.filter((l) => !/cd-edge-shortcut/.test(l));
    expect(ab.length).toBe(d.lines.length); // no shortcut at all
    const ys = new Set(d.lines.map((l) => l.match(/y1="([-\d.]+)"/)![1]));
    expect(ys.size).toBeGreaterThanOrEqual(2); // m and g at different heights
  });

  it('keeps a real shortcut apart from a parallel arrow too', () => {
    // h = g . f is a shortcut A -> C; k is another A -> C arrow.
    const d = svg('f : A -> B\ng : B -> C\nh : A -> C\nk : A -> C\nh = g . f');
    const diag = d.lines.filter((l) => {
      const [x1, y1, x2, y2] = l.match(/x1="([-\d.]+)" y1="([-\d.]+)" x2="([-\d.]+)" y2="([-\d.]+)"/)!.slice(1).map(Number);
      return x1 !== x2 && y1 !== y2;
    });
    expect(diag).toHaveLength(2);
    expect(diag[0]).not.toEqual(diag[1]);
  });
});

describe('category: size', () => {
  it('is sized in em, so its text is the size of the body text', () => {
    expect(svg('f : A -> B').html).toMatch(/<svg[^>]* width="[\d.]+em" height="[\d.]+em"/);
  });

  it('honours scale= in the info string', () => {
    const w = (h: string) => Number.parseFloat(h.match(/<svg[^>]* width="([\d.]+)em"/)![1]!);
    const base = w(svg('f : A -> B').html);
    expect(w(svg('f : A -> B', 'category "T" scale=1.5').html)).toBeCloseTo(base * 1.5, 1);
    // Out of bounds: clamped.
    expect(w(svg('f : A -> B', 'category scale=40').html)).toBeCloseTo(base * 3, 1);
  });
});

describe('category: LaTeX labels', () => {
  it('reads $…$ after a declaration as the label, the name staying for equations', () => {
    expect(errors('pt : A -> B $\\tilde{\\pi}$\ng : B -> C\nh : A -> C\nh = g . pt')).toEqual([]);
    const html = renderCategory('pt : A -> B $\\tilde{\\pi}$');
    expect(html).toMatch(/<g class="cd-math cd-edge-label" data-math="\\tilde\{\\pi\}"/);
    expect(html).not.toMatch(/>pt</); // the name is not drawn
  });

  it('keeps the modifier, after the name, before the label', () => {
    // (mono) is drawn by the arrow (a tail); (iso) is written after the label.
    const mono = renderCategory('m : A -> B (mono) $\\iota$');
    expect(mono).toMatch(/data-math="\\iota"/);
    expect(mono).toMatch(/marker-start="url\(#cd-tail\)"/);
    expect(renderCategory('i : A -> B (iso) $\\varphi$')).toMatch(/data-math="\\varphi\\;\\cong"/);
  });

  it('labels an induced arrow too', () => {
    const html = renderCategory('f : A -> C\ng : B -> C\nu : A -> B $\\exists!\\,u$ by (f)');
    expect(html).toMatch(/data-math="\\exists!\\,u"/);
  });

  it('labels an object with `object Name $latex$`', () => {
    const html = renderCategory('object Vn $\\mathbb{V}_n$\nf : Vn -> B');
    expect(html).toMatch(/<g class="cd-math cd-obj" data-math="\\mathbb\{V\}_n" data-em="1"/);
    expect(html).not.toMatch(/>Vn</);
  });

  it('reports a label for an object no arrow has, and a malformed one', () => {
    expect(errors('object C $\\mathbb{C}$\nf : A -> B')[0]).toMatch(/label for unknown object "C"/);
    expect(errors('object A mathbb\nf : A -> B')[0]).toMatch(/object label: expected "object A \$latex\$"/);
    expect(errors('object A $x$\nobject A $y$\nf : A -> B')[0]).toMatch(/duplicate label for object "A"/);
  });

  it('does not blame a character of the LaTeX on the name', () => {
    // `*` is fine inside a label; the name itself is still checked.
    expect(errors('ps : A -> B $\\pi^{*}$')).toEqual([]);
    expect(errors('π* : A -> B $\\pi^{*}$')[0]).toMatch(/character "\*"/);
  });
});

describe('category: glyph widths', () => {
  const firstLine = (html: string) => html.match(/<line [^>]*>/)![0];
  const x1 = (html: string) => Number(firstLine(html).match(/x1="([-\d.]+)"/)![1]);

  it('starts an arrow further from a wide mathematical letter than from a Latin one', () => {
    // 𝒩 (script, ~1 em) is wider than A (~0.7 em): the arrow leaving 𝒩𝒩
    // starts further right than the one leaving AA.
    expect(x1(renderCategory('f : 𝒩𝒩 -> B'))).toBeGreaterThan(x1(renderCategory('f : AA -> B')) + 3);
  });
});

describe('category: arrow shapes (S4)', () => {
  const line = (html: string) => html.match(/<line [^>]*>/)![0];

  it('draws a mono with a tail and an epi with a double head, not as label marks', () => {
    const mono = renderCategory('m : A -> B (mono)');
    expect(line(mono)).toMatch(/marker-start="url\(#cd-tail\)" marker-end="url\(#cd-arrow\)"/);
    expect(mono).toMatch(/class="cd-edge-label"[^>]*>m</);
    const epi = renderCategory('e : A -> B (epi)');
    expect(line(epi)).not.toMatch(/marker-start/);
    expect(line(epi)).toMatch(/marker-end="url\(#cd-arrow-epi\)"/);
    expect(epi).toMatch(/class="cd-edge-label"[^>]*>e</);
    expect(epi).not.toMatch(/[↣↠]/);
  });

  it('combines both, and writes ≅ next to the label of an iso', () => {
    expect(line(renderCategory('k : A -> B (mono, epi)'))).toMatch(/marker-start="url\(#cd-tail\)" marker-end="url\(#cd-arrow-epi\)"/);
    expect(renderCategory('i : A -> B (iso)')).toMatch(/class="cd-edge-label"[^>]*>i ≅</);
  });

  it('defines the markers it uses', () => {
    const html = renderCategory('m : A -> B (mono)\ne : B -> C (epi)');
    for (const id of ['cd-arrow', 'cd-arrow-epi', 'cd-tail']) expect(html).toContain(`<marker id="${id}"`);
  });
});

describe('category: notes on equations (S3)', () => {
  const note = (html: string) => {
    const m = html.match(/<g class="cd-math cd-cell" data-math="([^"]*)" data-em="[\d.]+" data-x="([-\d.]+)" data-y="([-\d.]+)" data-dx="([-\d.]+)" data-dy="([-\d.]+)"/);
    return m ? { tex: m[1], x: +m[2]!, y: +m[3]!, dx: +m[4]!, dy: +m[5]! } : null;
  };
  const objAt = (html: string, name: string) => {
    const m = html.match(new RegExp(`<text x="([-\\d.]+)" y="([-\\d.]+)"[^>]*class="cd-obj"[^>]*>${name}<`));
    return { x: +m![1]!, y: +m![2]! };
  };

  it('reads a $…$ after an equation as its note; the check is still that of =', () => {
    expect(errors('f : A -> B\ng : B -> D\nh : A -> C\nk : C -> D\ng . f = k . h $\\equiv_{\\mathrm{AC}}$')).toEqual([]);
    expect(errors('f : A -> B\ng : A -> C\nf = g $\\equiv$')[0]).toMatch(/equation endpoints differ/);
  });

  it('puts the note in the middle of the cell the two paths enclose', () => {
    const html = renderCategory('f : A -> B\ng : B -> D\nh : A -> C\nk : C -> D\ng . f = k . h $\\equiv_{\\mathrm{AC}}$');
    const n = note(html)!;
    expect(n.tex).toBe('\\equiv_{\\mathrm{AC}}');
    const [a, d] = [objAt(html, 'A'), objAt(html, 'D')];
    expect(n.x).toBeCloseTo((a.x + d.x) / 2, 0);
    expect(n.y).toBeCloseTo((a.y + d.y) / 2, 0);
    expect([n.dx, n.dy]).toEqual([0, 0]);
  });

  it('takes a note on a shortcut declaration too', () => {
    expect(note(renderCategory('f : A -> B\ng : B -> C\nh : A -> C = g . f $\\cong$'))?.tex).toBe('\\cong');
  });

  it('puts the note of a path through a loop by the loop\'s object, not on the arrows', () => {
    const html = renderCategory('m : A -> B\ng : A -> B\nid : A -> A\ng . id = g $\\star$');
    const n = note(html)!;
    const a = objAt(html, 'A');
    expect(Math.hypot(n.x - a.x, n.y - a.y)).toBeLessThan(20);
    expect(n.dy).toBeGreaterThan(0); // below the object
  });

  it('draws nothing without a note', () => {
    expect(renderCategory('f : A -> B\ng : B -> C\nh : A -> C\nh = g . f')).not.toContain('cd-cell');
  });
});
