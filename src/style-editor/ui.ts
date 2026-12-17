/*********************************** ui.ts *************************************
 *
 * Purpose: The style editor's INTERFACE on the Style page (style.html): the
 *   five facets (Couleur, Polices, Pages, Appareil, Blocs), each a panel of
 *   rules on the left and an instrument in the middle, and the schematic page
 *   (the « Schéma » view of the preview). STYLE-EDITOR-SPEC, phase 3: the
 *   former prototype's script, as a module over model.ts.
 * How: One mutable state `S` (model.ts), edited by the panels and the
 *   instruments; every change ends in renderArtefact(), which also fires the
 *   `markpage-style-change` event the rendered preview listens to. Texts go
 *   through src/i18n/style-strings.ts; fonts come from markpage's catalogue
 *   and loader (font-loader.ts), never from elsewhere.
 *
 *******************************************************************************/

import '@fontsource/roboto-condensed/400.css';
import '@fontsource/roboto-condensed/500.css';
import '@fontsource/roboto-condensed/400-italic.css';
import '@fontsource/roboto-condensed/500-italic.css';
import '@fontsource/roboto-mono/400.css';
import '@fontsource/roboto-mono/500.css';
import '@fontsource/roboto-mono/400-italic.css';
import '../assets/fonts/et-book/et-book.css';
import { fontFamilyStack, getFontCatalog, loadGoogleFont } from '../font-loader';
import { ts, type StyleStringKey } from '../i18n/style-strings';
import {
  ALIGNS, AP_PALETTE, APPAREIL_PRESETS, BLOC_KEYS, CAPS, FORMATS, GRAY, HARMONIES, LADDER, MATH_SETS,
  NAMED_RATIOS, PAIRINGS, ROSTER, RULES, SAT, VAL, WEIGHTS,
  canon1_9 as canonOf, clone, colOf as colOfS, compileStyle as compileOf, cranKey, cranToHex as cranToHexS,
  defaultState, hsvToHex, hueA as hueAOf, hueB as hueBOf, hueFor as hueForS, isLight, pageMm as pageMmOf,
  ptOf as ptOfS, rosterEntry, sizePt as sizePtOf, slug,
  type BlockBox, type CapsMode, type Cran, type EditorSource, type EditorState, type Facet, type Geometry,
  type Material, type Role,
} from './model';

/** What the Style page's other modules use. */
export interface EditorApi {
  S: EditorState;
  compileStyle(): Record<string, unknown>;
  applySourceState(st: Partial<EditorState>): void;
  canon1_9(): Geometry;
  slug(name: string): string;
  renderArtefact(): void;
  /** Re-render every text after a change of language. */
  relabel(): void;
}

/** An archetype of « Nouveau depuis… »: its key names it (`arch.<key>`). */
export interface GalleryEntry {
  key: string;
  source: EditorSource;
}

// ---- DOM helpers -------------------------------------------------------------
const $ = <T extends HTMLElement = HTMLElement>(id: string): T => document.getElementById(id) as T;
const inputOf = (e: Event): HTMLInputElement => e.target as HTMLInputElement;
const esc = (s: string): string =>
  s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
const SVGNS = 'http://www.w3.org/2000/svg';
const svgel = (t: string, a: Record<string, string | number>): SVGElement => {
  const e = document.createElementNS(SVGNS, t);
  for (const k in a) e.setAttribute(k, String(a[k]));
  return e;
};
const clamp = (v: number, lo: number, hi: number): number => Math.min(Math.max(v, lo), hi);

export function startEditor(gallery: GalleryEntry[]): EditorApi {
  const S: EditorState = defaultState();

  // ---- the state's derived values (bound to S) --------------------------------
  const pageMm = (): { w: number; h: number } => pageMmOf(S);
  const canon1_9 = (): Geometry => canonOf(S);
  const colOf = (k: string): string => colOfS(S, k);
  const cranToHex = (c: Cran): string => cranToHexS(S, c);
  const hueFor = (f: 'A' | 'B'): number => hueForS(S, f);
  const sizePt = (step: number): number => sizePtOf(S, step);
  const ptOf = (k: string): number => ptOfS(S, k);
  const label = (k: string): string => ts(`el.${k}` as StyleStringKey);

  // ---- fonts: markpage's catalogue and loader only ------------------------------
  const famOf = (role: Role): string => (role === 'code' ? S.fam.code : role === 'head' ? S.fam.head : S.fam.body);
  // Single quotes: the stack goes into style="…" attributes of the drawings.
  const famCss = (role: Role): string => fontFamilyStack(famOf(role)).replaceAll('"', "'");
  const ff = (k: string): string => famCss(rosterEntry(k).role);
  const loadFonts = (): void => {
    for (const f of [S.fam.head, S.fam.body, S.fam.code]) void loadGoogleFont(f).catch(() => undefined);
  };
  const catalog = (kinds: string[], current: string): string[] => {
    const names = getFontCatalog()
      .filter((f) => kinds.includes(f.family))
      .map((f) => f.name);
    return names.includes(current) ? names : [current, ...names];
  };

  // ---- per-element detail CSS (alignment / rule / capitals) -------------------
  const capsCss = (m: CapsMode | undefined): string =>
    m === 'small' ? 'font-variant:small-caps;' : m === 'all' ? 'text-transform:uppercase;' : '';
  function dstyle(k: string): string {
    let s = '';
    const c = rosterEntry(k).ctrls ?? [];
    if (c.includes('align') && S.align[k]) s += `text-align:${S.align[k]};`;
    if (c.includes('rule')) {
      if (S.rule[k] === 'below') s += 'border-bottom:1.5px solid currentColor;padding-bottom:.1em;';
      else if (S.rule[k] === 'above') s += 'border-top:1.5px solid currentColor;padding-top:.1em;';
    }
    if (c.includes('caps')) s += capsCss(S.smallcaps[k]);
    if (c.includes('caps') && S.tracking && S.smallcaps[k] !== 'none') s += `letter-spacing:${S.tracking}em;`;
    return s;
  }
  const blocCss = (b: BlockBox): string => {
    const border = !b.bd.on
      ? ''
      : b.bd.sides === 'left'
        ? `border-left:${b.bd.width}px solid ${b.bd.color};`
        : `border:${b.bd.width}px solid ${b.bd.color};`;
    return `${b.bgOn ? `background:${b.bg};` : ''}padding:${b.pad}em;border-radius:${b.radius}px;${border}`;
  };
  const PT_TO_MM = 0.3528;
  const PX_TO_MM = 25.4 / 96;

  // ---- running materials --------------------------------------------------------
  const matLabel = (m: Material): string => {
    if (m !== 'text') return ts(`mat.${m}` as StyleStringKey);
    const t = S.customText.trim();
    return t ? ts('mat.quoted', { t: S.customText.length > 14 ? S.customText.slice(0, 13) + '…' : S.customText }) : ts('mat.text');
  };
  const ROMAN: [number, string][] = [[1000, 'm'], [900, 'cm'], [500, 'd'], [400, 'cd'], [100, 'c'], [90, 'xc'], [50, 'l'], [40, 'xl'], [10, 'x'], [9, 'ix'], [5, 'v'], [4, 'iv'], [1, 'i']];
  const toRoman = (n: number): string => {
    let s = '';
    for (const [v, g] of ROMAN) {
      while (n >= v) {
        s += g;
        n -= v;
      }
    }
    return s;
  };
  function matText(id: Material, folio: number): string {
    switch (id) {
      case 'folio': return String(folio);
      case 'folioRoman': return toRoman(folio);
      case 'doctitle': return ts('mat.sample.doctitle');
      case 'chapter': return ts('mat.sample.chapter');
      case 'section': return '§ 2';
      case 'author': return ts('mat.sample.author');
      case 'date': return '2026';
      case 'text': return S.customText || '';
      default: return '';
    }
  }
  const headingNumber = (level: number): string =>
    !S.numbering.on || level > S.numbering.depth ? '' : Array(level).fill('1').join('.');
  const chapterNumber = (): string =>
    !S.numbering.on ? '' : S.numbering.chapter.format === 'chapter' ? ts('art.chapter-number', { n: 1 }) : '1';

  // ===================== THE SCHEMATIC PAGE (« Schéma ») ========================
  function contentPage(pg: { w: number; h: number }, g: Geometry, pxmm: number, verso: boolean): HTMLElement {
    const page = document.createElement('div');
    page.className = 'apage';
    page.style.width = pg.w * pxmm + 'px';
    page.style.height = pg.h * pxmm + 'px';
    page.style.background = colOf('page');
    page.style.position = 'relative';
    page.style.overflow = 'hidden';
    const tl = verso ? g.textOuter : g.textInner;
    const tr = verso ? g.textInner : g.textOuter;
    const runL = verso ? g.runOuter : g.runInner;
    const runR = verso ? g.runInner : g.runOuter;
    const fs = (k: string): string => (ptOf(k) * PT_TO_MM * pxmm).toFixed(2) + 'px';
    const CS = (k: string, extra = ''): string => `font-family:${ff(k)};font-size:${fs(k)};color:${colOf(k)};${extra}`;
    const inlineCode = (t: string): string => `<code style="${CS('code')}">${t}</code>`;
    const math = (t: string): string => `<span style="${CS('math')}">${t}</span>`;
    const bodyP = (html: string): string =>
      `<p style="${CS('body', `text-align:${S.justify ? 'justify' : 'left'};line-height:${S.lh};margin:.3em 0`)}">${html}</p>`;
    const hnum = (lvl: number): string => {
      const t = headingNumber(lvl);
      return t ? `${t}&nbsp;` : '';
    };
    const folio = verso ? 12 : 13;
    const parity = verso ? 'verso' : 'recto';
    const runBand = (band: 'header' | 'footer'): string => {
      const z = S.running[band][parity];
      if (!z.inner.length && !z.center.length && !z.outer.length) return '';
      const lz = verso ? 'outer' : 'inner';
      const rz = verso ? 'inner' : 'outer';
      const seq = (list: Material[], align: string): string => {
        const items = verso ? [...list].reverse() : list;
        return `<span style="flex:1;text-align:${align}">${items.map((m) => esc(matText(m, folio))).join(' · ')}</span>`;
      };
      const vpos = band === 'header' ? `top:${g.headerTop * pxmm}px` : `bottom:${g.footerBottom * pxmm}px`;
      return (
        `<div style="${CS('running-content', `position:absolute;left:${runL * pxmm}px;right:${runR * pxmm}px;${vpos};display:flex;justify-content:space-between;align-items:baseline;letter-spacing:.03em;${dstyle('running-content')}`)}">` +
        seq(z[lz], 'left') + seq(z.center, 'center') + seq(z[rz], 'right') + `</div>`
      );
    };
    const quote = S.blocks.quote!;
    const body =
      `<div style="${CS('title', `font-weight:${S.wHead};line-height:1.1;${dstyle('title')}`)}">${ts('art.doctitle')}</div>` +
      `<div style="${CS('subtitle', `font-style:italic;margin:.15em 0;${dstyle('subtitle')}`)}">${ts('art.subtitle')}</div>` +
      `<div style="${CS('metadata', `margin:.15em 0 1.1em;${dstyle('metadata')}`)}">${ts('art.metadata')}</div>` +
      `<div style="${CS('h1', `font-weight:${S.wHead};margin:.5em 0 .25em;${dstyle('h1')}`)}">${hnum(1)}${ts('art.h1')}</div>` +
      bodyP(ts('art.p1', { code: inlineCode('fold(tree, algebra)'), mu: math('µ'), sigma: math('σ²') })) +
      `<div style="${CS('math', 'text-align:center;font-style:italic;margin:.5em 0')}">µ = ¹⁄ₙ ∑ᵢ xᵢ &nbsp;&nbsp;,&nbsp;&nbsp; σ² = ¹⁄ₙ ∑ᵢ (xᵢ − µ)²</div>` +
      `<div style="${CS('h2', `font-weight:${S.wHead};margin:.5em 0 .25em;${dstyle('h2')}`)}">${hnum(2)}${ts('art.h2')}</div>` +
      bodyP(ts('art.p2', { code: inlineCode('base · ratio^cran') })) +
      `<pre style="${CS('code', `${blocCss(S.blocks['code-block']!)};margin:.4em 0;white-space:pre;overflow:hidden`)}">fold f z (Leaf x)   = f x z\nfold f z (Node l r) = fold f (fold f z r) l</pre>` +
      `<div style="${CS('body', `${blocCss(quote)};font-style:italic;margin:.4em 0`)}">${ts('bl.sample.quote')}</div>` +
      `<p style="${CS('caption', 'font-style:italic;margin:.5em 0 0')}">${ts('art.caption')}</p>` +
      `<p style="${CS('note', 'margin:.3em 0 0')}">${ts('art.note')}</p>`;
    page.innerHTML =
      runBand('header') +
      `<div style="position:absolute;left:${tl * pxmm}px;right:${tr * pxmm}px;top:${g.textTop * pxmm}px;bottom:${g.textBottom * pxmm}px;overflow:hidden">${body}</div>` +
      runBand('footer');
    return page;
  }
  function coverPage(pg: { w: number; h: number }, pxmm: number): HTMLElement {
    const page = document.createElement('div');
    page.className = 'apage';
    page.style.cssText = `width:${pg.w * pxmm}px;height:${pg.h * pxmm}px;background:${colOf('cover')};display:flex;flex-direction:column;justify-content:center;text-align:${S.coverAlign};padding:0 ${S.geo.textOuter * pxmm}px`;
    const ink = isLight(colOf('cover')) ? '#1a1f2b' : '#ffffff';
    const fs = (k: string): string => (sizePt(S.steps[k]!) * S.coverScale * PT_TO_MM * pxmm).toFixed(2) + 'px';
    page.innerHTML =
      `<div style="font-family:${famCss('head')};font-size:${fs('title')};font-weight:${S.wHead};color:${ink};line-height:1.1;${capsCss(S.smallcaps.title)}">${ts('art.doctitle')}</div>` +
      `<div style="font-family:${famCss('head')};font-size:${fs('subtitle')};font-style:italic;color:${ink};opacity:.85;margin-top:.5em">${ts('art.cover-subtitle')}</div>` +
      `<div style="font-family:${famCss('body')};font-size:${fs('metadata')};color:${ink};opacity:.8;margin-top:2.6em">${ts('art.cover-metadata')}</div>`;
    return page;
  }
  function chapterPage(pg: { w: number; h: number }, g: Geometry, pxmm: number): HTMLElement {
    const page = document.createElement('div');
    page.className = 'apage';
    page.style.width = pg.w * pxmm + 'px';
    page.style.height = pg.h * pxmm + 'px';
    page.style.background = colOf('page');
    page.style.padding = `${g.textTop * pxmm}px ${g.textOuter * pxmm}px ${g.textBottom * pxmm}px ${g.textInner * pxmm}px`;
    const fs = (k: string): string => (ptOf(k) * PT_TO_MM * pxmm).toFixed(2) + 'px';
    const drop = Math.max(0, (g.titleY || g.textTop) - g.textTop) * pxmm;
    const hn = chapterNumber();
    const bigNumber = hn
      ? `<div style="font-family:${ff('h1')};font-weight:${S.wHead};font-size:${(sizePt(S.steps['chapter-number']!) * PT_TO_MM * pxmm).toFixed(2)}px;line-height:1;color:${colOf('h1')};margin-bottom:.15em">${hn}</div>`
      : '';
    const para = (html: string, margin: string): string =>
      `<p style="font-family:${ff('body')};font-size:${fs('body')};color:${colOf('body')};text-align:${S.justify ? 'justify' : 'left'};line-height:${S.lh};margin:${margin}">${html}</p>`;
    page.innerHTML =
      `<div style="height:${drop}px"></div>` +
      bigNumber +
      `<div style="font-family:${ff('h1')};font-size:${fs('h1')};font-weight:${S.wHead};color:${colOf('h1')};line-height:1.1;${dstyle('h1')}">${ts('art.chapter-title')}</div>` +
      para(
        ts('art.chapter-p1', {
          code: `<code style="font-family:${ff('code')};font-size:${fs('code')};color:${colOf('code')}">fold(tree, algebra)</code>`,
          sum: `<span style="font-size:${fs('math')};color:${colOf('math')}">∑ᵢ xᵢ</span>`,
        }),
        '1em 0 .3em',
      ) +
      para(ts('art.chapter-p2'), '.3em 0');
    return page;
  }
  function renderArtefact(): void {
    // Every change of the state ends here: tell the rendered preview.
    globalThis.dispatchEvent(new Event('markpage-style-change'));
    loadFonts();
    const area = $('parea');
    if (!area || area.offsetParent === null) return; // the Schéma view is hidden
    const pg = pageMm();
    const g = S.geo;
    const n = S.view === 'spread' ? 2 : 1;
    const gap = n > 1 ? 8 : 0;
    const availW = area.clientWidth - 40;
    const availH = area.clientHeight - 40;
    let pxmm = Math.min((availW - gap) / (n * pg.w), availH / pg.h);
    if (!(pxmm > 0)) pxmm = 1.6;
    const pages: HTMLElement[] = [];
    if (S.view === 'cover') pages.push(coverPage(pg, pxmm));
    else if (S.view === 'chapter') pages.push(chapterPage(pg, g, pxmm));
    else if (S.view === 'spread') pages.push(contentPage(pg, g, pxmm, true), contentPage(pg, g, pxmm, false));
    else pages.push(contentPage(pg, g, pxmm, false));
    area.replaceChildren(...pages);
  }

  // ===================== INSTRUMENTS ===========================================
  // -- Couleur: the two-family map --
  const cellCran = new WeakMap<Element, Cran>();
  function renderCarte(): void {
    const el = $('instrument');
    el.className = '';
    el.innerHTML = '';
    const carte = document.createElement('div');
    carte.className = 'carte';
    const byKey = new Map<string, HTMLElement>();
    const mk = (cran: Cran): HTMLElement => {
      const d = document.createElement('div');
      d.className = 'cell';
      d.style.background = cranToHex(cran);
      cellCran.set(d, cran);
      byKey.set(cranKey(cran), d);
      return d;
    };
    const neutral = document.createElement('div');
    neutral.className = 'neutral';
    for (let g = 0; g < GRAY.length; g++) neutral.appendChild(mk({ kind: 'neutral', g }));
    const grids = document.createElement('div');
    grids.className = 'grids';
    for (const fam of ['A', 'B'] as const) {
      const blk = document.createElement('div');
      const lab = document.createElement('div');
      lab.className = 'glabel';
      const dot = document.createElement('span');
      dot.className = 'dot';
      dot.style.background = hsvToHex(hueFor(fam), SAT[4]!, VAL[3]!);
      lab.append(dot, document.createTextNode(ts('col.family', { f: fam, deg: Math.round(hueFor(fam)) })));
      const grid = document.createElement('div');
      grid.className = 'grid';
      for (let v = 0; v < 6; v++) for (let s = 0; s < 6; s++) grid.appendChild(mk({ kind: 'tint', family: fam, s, v }));
      blk.append(lab, grid);
      grids.appendChild(blk);
    }
    carte.append(neutral, grids);
    el.appendChild(carte);
    const cap = document.createElement('p');
    cap.className = 'carte-cap';
    cap.textContent = ts('col.cap');
    el.appendChild(cap);
    for (const r of ROSTER) {
      if (r.noColor) continue;
      const key = r.key;
      const cell = byKey.get(cranKey(S.crans[key]!));
      if (!cell) continue;
      let stack = cell.querySelector('.stack');
      if (!stack) {
        stack = document.createElement('div');
        stack.className = 'stack';
        cell.appendChild(stack);
      }
      const chip = document.createElement('div');
      chip.className = 'mp-chip';
      chip.textContent = label(key);
      const hex = colOf(key);
      chip.style.background = hex;
      chip.style.color = isLight(hex) ? '#1a1f2b' : '#fff';
      chip.style.borderColor = isLight(hex) ? 'rgba(0,0,0,.22)' : 'rgba(255,255,255,.35)';
      attachDrag(chip, key);
      stack.appendChild(chip);
      cell.classList.toggle('multi', stack.children.length > 1);
    }
  }
  function attachDrag(chip: HTMLElement, key: string): void {
    chip.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      const ghost = chip.cloneNode(true) as HTMLElement;
      ghost.classList.add('ghost');
      document.body.appendChild(ghost);
      const move = (ev: PointerEvent): void => {
        ghost.style.left = ev.clientX + 'px';
        ghost.style.top = ev.clientY + 'px';
      };
      move(e);
      const up = (ev: PointerEvent): void => {
        globalThis.removeEventListener('pointermove', move);
        globalThis.removeEventListener('pointerup', up);
        ghost.remove();
        const cell = document.elementFromPoint(ev.clientX, ev.clientY)?.closest('.cell');
        const cran = cell ? cellCran.get(cell) : undefined;
        if (cran) {
          S.crans[key] = clone(cran);
          renderInstrument();
          renderArtefact();
        }
      };
      globalThis.addEventListener('pointermove', move);
      globalThis.addEventListener('pointerup', up);
    });
  }

  // -- Polices: the type scale (ladder) --
  const repaintTypo = (): void => {
    renderLadder();
    renderArtefact();
  };
  function mini(txt: string, title: string, onclick: () => void, on?: boolean): HTMLButtonElement {
    const b = document.createElement('button');
    b.className = 'lmini' + (on ? ' on' : '');
    b.textContent = txt;
    b.title = title;
    b.onclick = onclick;
    return b;
  }
  const ALIGN_KEY: Record<string, StyleStringKey> = { left: 'ty.align.left', center: 'ty.align.center', right: 'ty.align.right' };
  const RULE_LBL: Record<string, string> = { none: '·', below: '▁', above: '▔' };
  const CAPS_LBL: Record<string, string> = { none: 'Aᴀ', small: 'Aᴀ', all: 'AA' };
  function specimen(key: string): string {
    if (key === 'chapter-number') return S.numbering.chapter.format === 'chapter' ? ts('spec.chapter') : '1';
    return ts(`spec.${key}` as StyleStringKey);
  }
  function renderLadder(): void {
    const el = $('instrument');
    el.className = '';
    const lad = document.createElement('div');
    lad.id = 'ladder';
    lad.style.maxWidth = '560px';
    el.replaceChildren(lad);
    for (const key of LADDER) {
      const r = rosterEntry(key);
      const step = S.steps[key]!;
      const pt = sizePt(step);
      const head = r.role === 'head';
      const c = r.ctrls ?? [];
      const row = document.createElement('div');
      row.className = 'rung';
      row.dataset.key = key;
      const tag = document.createElement('div');
      tag.className = 'ltag';
      tag.textContent = label(key);
      const spec = document.createElement('div');
      spec.className = 'lspec' + (r.multi ? ' multi' : '');
      spec.innerHTML = specimen(key);
      spec.style.fontFamily = famCss(r.role);
      spec.style.fontSize = pt + 'pt';
      spec.style.lineHeight = String(r.role === 'body' ? S.lh : 1.15);
      spec.style.fontWeight = String(head ? S.wHead : r.role === 'body' ? S.wBody : 400);
      spec.querySelectorAll<HTMLElement>('code').forEach((x) => {
        x.style.fontFamily = famCss('code');
        x.style.fontSize = S.codeScale + 'em';
      });
      spec.querySelectorAll<HTMLElement>('.mi').forEach((x) => {
        x.style.fontSize = S.mscale + 'em';
      });
      if (c.includes('align')) spec.style.textAlign = S.align[key] ?? 'left';
      if (c.includes('rule')) {
        const rl = S.rule[key];
        if (rl === 'below') {
          spec.style.borderBottom = '1.5px solid currentColor';
          spec.style.paddingBottom = '.12em';
        } else if (rl === 'above') {
          spec.style.borderTop = '1.5px solid currentColor';
          spec.style.paddingTop = '.12em';
        }
      }
      if (c.includes('caps')) {
        const m = S.smallcaps[key];
        if (m === 'small') spec.style.fontVariant = 'small-caps';
        else if (m === 'all') spec.style.textTransform = 'uppercase';
        if (S.tracking && m !== 'none') spec.style.letterSpacing = S.tracking + 'em';
      }
      if (key === 'body') spec.style.textAlign = S.justify ? 'justify' : 'left';
      const meta = document.createElement('div');
      meta.className = 'lmeta';
      const over = step !== r.step;
      meta.innerHTML = `<b>${pt.toFixed(1)}pt</b> · ${over ? '<b>' : ''}${step}${over ? '</b>' : ''}`;
      if (c.length) {
        const ctl = document.createElement('div');
        ctl.className = 'lctl';
        if (c.includes('align')) {
          ctl.appendChild(mini(ts(ALIGN_KEY[S.align[key] ?? 'left']!), ts('ty.align'), () => {
            const i = ALIGNS.indexOf(S.align[key] ?? 'left');
            S.align[key] = ALIGNS[(i + 1) % ALIGNS.length]!;
            repaintTypo();
          }));
        }
        if (c.includes('rule')) {
          ctl.appendChild(mini(RULE_LBL[S.rule[key] ?? 'none']!, ts('ty.rule'), () => {
            const i = RULES.indexOf(S.rule[key] ?? 'none');
            S.rule[key] = RULES[(i + 1) % 3]!;
            repaintTypo();
          }, S.rule[key] !== 'none'));
        }
        if (c.includes('caps')) {
          const m = S.smallcaps[key] ?? 'none';
          ctl.appendChild(mini(CAPS_LBL[m]!, ts(`ty.caps.${m}` as StyleStringKey), () => {
            const i = CAPS.indexOf(S.smallcaps[key] ?? 'none');
            S.smallcaps[key] = CAPS[(i + 1) % 3]!;
            repaintTypo();
          }, m !== 'none'));
        }
        ctl.addEventListener('pointerdown', (e) => e.stopPropagation());
        row.append(tag, spec, ctl, meta);
      } else row.append(tag, spec, meta);
      attachRungDrag(row, key);
      lad.appendChild(row);
    }
  }
  function attachRungDrag(row: HTMLElement, key: string): void {
    row.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      row.classList.add('drag');
      const y0 = e.clientY;
      const s0 = S.steps[key]!;
      // The chapter numeral may need to be much larger than a heading.
      const hi = key === 'chapter-number' ? 18 : 9;
      const move = (ev: PointerEvent): void => {
        const d = (y0 - ev.clientY) / 46;
        S.steps[key] = Math.max(-2, Math.min(hi, Math.round((s0 + d) * 2) / 2));
        repaintTypo();
      };
      const up = (): void => {
        row.classList.remove('drag');
        globalThis.removeEventListener('pointermove', move);
        globalThis.removeEventListener('pointerup', up);
      };
      globalThis.addEventListener('pointermove', move);
      globalThis.addEventListener('pointerup', up);
    });
  }

  // -- Pages: the geometry instrument --
  const pgTXT = '#2b3a55';
  const pgBND = '#d08a3b';
  const pgNOTE = '#3f9d78';
  const pgTTL = '#c0507a';
  const pgDIAG = '#b3a0d6';
  let PXMM = 1;
  let VERSO_X = 0;
  let RECTO_X = 0;
  let PAGE_W = 0;
  let PAGE_H = 0;
  let pgSvg: SVGElement = svgel('svg', {});
  const mx = (x: number, mm: number): number => x + mm * PXMM;
  const my = (yTop: number, mm: number): number => yTop + mm * PXMM;
  const mmTxt = (v: number): string => `${Math.round(v)} mm`;
  const yTopOf = (): number => Number(pgSvg.dataset.yTop);
  function showTip(x: number, y: number, t: string): void {
    const e = $('tip');
    e.textContent = t;
    e.style.display = 'block';
    e.style.left = x + 14 + 'px';
    e.style.top = y + 14 + 'px';
  }
  const hideTip = (): void => {
    $('tip').style.display = 'none';
  };
  function charWidthMm(pt: number): number {
    const c = document.createElement('canvas').getContext('2d');
    if (!c) return 0.5 * pt * PT_TO_MM;
    c.font = `${(pt * 96) / 72}px ${famCss('body')}`;
    const s = 'abcdefghijklmnopqrstuvwxyz';
    return (c.measureText(s).width / s.length) * PX_TO_MM;
  }
  const repaintPages = (): void => {
    renderPagesInstrument();
    renderArtefact();
  };
  function pgLayout(): number {
    const pg = pageMm();
    const PAD = 58;
    const availW = Math.max(380, ($('workbench').clientWidth || 620) - 56);
    const availH = 470;
    PXMM = Math.min((availW - PAD * 2) / (pg.w * 2), (availH - PAD * 2) / pg.h);
    PAGE_W = pg.w * PXMM;
    PAGE_H = pg.h * PXMM;
    const totalW = PAGE_W * 2;
    const svgW = availW;
    const svgH = PAGE_H + PAD * 2;
    VERSO_X = (svgW - totalW) / 2;
    RECTO_X = VERSO_X + PAGE_W;
    pgSvg.setAttribute('width', String(svgW));
    pgSvg.setAttribute('height', String(svgH));
    pgSvg.setAttribute('viewBox', `0 0 ${svgW} ${svgH}`);
    pgSvg.dataset.yTop = String(PAD);
    return PAD;
  }
  function drawPaper(pageX: number, yTop: number, text: string): void {
    pgSvg.appendChild(svgel('rect', { x: pageX, y: yTop, width: PAGE_W, height: PAGE_H, fill: '#fff', stroke: '#c3c9d4', 'stroke-width': 1 }));
    const t = svgel('text', { x: pageX + PAGE_W / 2, y: yTop + PAGE_H + 22, 'text-anchor': 'middle', 'font-size': 11, fill: '#5c6473', 'font-family': 'system-ui' });
    t.textContent = text;
    pgSvg.appendChild(t);
  }
  function drawDiagonals(yTop: number): void {
    const L = VERSO_X;
    const R = VERSO_X + 2 * PAGE_W;
    const M = VERSO_X + PAGE_W;
    const T = yTop;
    const B = yTop + PAGE_H;
    const d = (x1: number, y1: number, x2: number, y2: number): void => {
      pgSvg.appendChild(svgel('line', { x1, y1, x2, y2, stroke: pgDIAG, 'stroke-width': 1, 'stroke-dasharray': '5 4', opacity: 0.75 }));
    };
    d(L, T, R, B); d(R, T, L, B); d(L, T, M, B); d(M, T, L, B); d(M, T, R, B); d(R, T, M, B);
    pgSvg.appendChild(svgel('line', { x1: M, y1: T, x2: M, y2: B, stroke: '#c3c9d4', 'stroke-width': 1 }));
  }
  function hGuide(yMm: number, color: string, op = 0.85): void {
    const y = my(yTopOf(), yMm);
    pgSvg.appendChild(svgel('line', { x1: VERSO_X, y1: y, x2: VERSO_X + 2 * PAGE_W, y2: y, stroke: color, 'stroke-width': 1, opacity: op }));
  }
  function vGuide(pageX: number, xMm: number, color: string): void {
    const yTop = yTopOf();
    const x = mx(pageX, xMm);
    pgSvg.appendChild(svgel('line', { x1: x, y1: yTop, x2: x, y2: yTop + PAGE_H, stroke: color, 'stroke-width': 1, opacity: 0.85 }));
  }
  /** A pointer drag: `move` on each move, the tip hidden at the end. */
  function drag(target: Element, e: PointerEvent, move: (ev: PointerEvent) => void): void {
    e.preventDefault();
    try {
      target.setPointerCapture(e.pointerId);
    } catch {
      /* not capturable: the window listeners still follow */
    }
    const up = (): void => {
      hideTip();
      globalThis.removeEventListener('pointermove', move);
      globalThis.removeEventListener('pointerup', up);
    };
    globalThis.addEventListener('pointermove', move);
    globalThis.addEventListener('pointerup', up);
  }
  function makeBlockDraggable(rect: SVGElement): void {
    rect.classList.add('block');
    rect.addEventListener('pointerdown', (e) => {
      const pe = e as PointerEvent;
      const r = pgSvg.getBoundingClientRect();
      const yTop = yTopOf();
      const pg = pageMm();
      const g0 = { ...S.geo };
      const sx = (pe.clientX - r.left - RECTO_X) / PXMM;
      const sy = (pe.clientY - r.top - yTop) / PXMM;
      const W = pg.w - g0.textInner - g0.textOuter;
      const H = pg.h - g0.textTop - g0.textBottom;
      drag(rect, pe, (ev) => {
        const dx = (ev.clientX - r.left - RECTO_X) / PXMM - sx;
        const dy = (ev.clientY - r.top - yTop) / PXMM - sy;
        const inner = clamp(g0.textInner + dx, 0, pg.w - W);
        const top = clamp(g0.textTop + dy, 0, pg.h - H);
        S.geo.textInner = inner;
        S.geo.textOuter = pg.w - inner - W;
        S.geo.textTop = top;
        S.geo.textBottom = pg.h - top - H;
        repaintPages();
        showTip(ev.clientX, ev.clientY, ts('pg.tip.block', { inner: mmTxt(inner), top: mmTxt(top) }));
      });
    });
  }
  function drawOverlay(pageX: number, yTop: number, g: Geometry, verso: boolean): void {
    const pg = pageMm();
    const textL = verso ? g.textOuter : g.textInner;
    const textR = verso ? g.textInner : g.textOuter;
    const runL = verso ? g.runOuter : g.runInner;
    const runR = verso ? g.runInner : g.runOuter;
    const ty = my(yTop, g.textTop);
    const th = (pg.h - g.textTop - g.textBottom) * PXMM;
    const rect = svgel('rect', { x: mx(pageX, textL), y: ty, width: (pg.w - textL - textR) * PXMM, height: th, fill: 'rgba(43,58,85,.06)', stroke: 'none' });
    pgSvg.appendChild(rect);
    if (!verso) makeBlockDraggable(rect);
    if (S.pgLayers.notes && g.noteWidth > 0) {
      const outerEdge = pg.w - textR;
      const nA = verso ? textL - g.noteGap - g.noteWidth : outerEdge + g.noteGap;
      const nx = mx(pageX, nA);
      const nw = g.noteWidth * PXMM;
      pgSvg.appendChild(svgel('rect', { x: nx, y: ty, width: nw, height: th, fill: 'rgba(63,157,120,.15)', stroke: pgNOTE, 'stroke-width': 1.3 }));
      const n = 6;
      const step = th / (n + 1);
      for (let i = 1; i <= n; i++) {
        pgSvg.appendChild(svgel('line', { x1: nx + 4, x2: nx + nw - 4, y1: ty + i * step, y2: ty + i * step, stroke: pgNOTE, 'stroke-width': 0.8, opacity: 0.3 }));
      }
    }
    vGuide(pageX, textL, pgTXT);
    vGuide(pageX, pg.w - textR, pgTXT);
    if (S.pgLayers.bands) {
      vGuide(pageX, runL, pgBND);
      vGuide(pageX, pg.w - runR, pgBND);
      const bx = mx(pageX, runL);
      const bw = (pg.w - runL - runR) * PXMM;
      const band = (yMm: number): void => {
        pgSvg.appendChild(svgel('line', { x1: bx, x2: bx + bw, y1: my(yTop, yMm), y2: my(yTop, yMm), stroke: pgBND, 'stroke-width': 4, 'stroke-linecap': 'round' }));
      };
      if (g.headerTop < g.textTop) band(g.headerTop);
      if (g.footerBottom < g.textBottom) band(pg.h - g.footerBottom);
    }
  }
  function grip(cx: number, cy: number, color: string, orient: 'h' | 'v', set: (mm: number) => void, tip: () => string): void {
    const gg = svgel('g', { class: 'hit' });
    gg.appendChild(svgel('circle', { cx, cy, r: 11, fill: 'transparent' }));
    gg.appendChild(svgel('circle', { cx, cy, r: 5, fill: color, stroke: '#fff', 'stroke-width': 1.5 }));
    gg.addEventListener('pointerdown', (e) => {
      const r = pgSvg.getBoundingClientRect();
      const yTop = yTopOf();
      const pg = pageMm();
      drag(gg, e as PointerEvent, (ev) => {
        const mm = orient === 'h' ? (ev.clientY - r.top - yTop) / PXMM : (ev.clientX - r.left - RECTO_X) / PXMM;
        set(clamp(mm, 0, orient === 'h' ? pg.h : pg.w));
        repaintPages();
        showTip(ev.clientX, ev.clientY, tip());
      });
    });
    pgSvg.appendChild(gg);
  }
  function connector(x1: number, y1: number, x2: number, y2: number, color: string): void {
    pgSvg.appendChild(svgel('line', { x1, y1, x2, y2, stroke: color, 'stroke-width': 1, opacity: 0.45, 'stroke-dasharray': '2 2' }));
  }
  function gripH(get: () => number, set: (v: number) => void, color: string, dist: number, tip: () => string): void {
    const y = my(yTopOf(), get());
    const x = VERSO_X - dist;
    connector(x, y, VERSO_X, y, color);
    grip(x, y, color, 'h', set, tip);
  }
  function gripV(get: () => number, set: (v: number) => void, color: string, dist: number, tip: () => string): void {
    const yTop = yTopOf();
    const x = mx(RECTO_X, get());
    const y = yTop - dist;
    connector(x, y, x, yTop, color);
    grip(x, y, color, 'v', set, tip);
  }
  function cornerGrip(g: Geometry, xEdge: 'inner' | 'outer', yEdge: 'top' | 'bottom'): void {
    const yTop = yTopOf();
    const pg = pageMm();
    const MIN = 10;
    const xmm = xEdge === 'inner' ? g.textInner : pg.w - g.textOuter;
    const ymm = yEdge === 'top' ? g.textTop : pg.h - g.textBottom;
    const cx = mx(RECTO_X, xmm);
    const cy = my(yTop, ymm);
    const h = svgel('rect', { x: cx - 5.5, y: cy - 5.5, width: 11, height: 11, rx: 2, fill: pgTXT, stroke: '#fff', 'stroke-width': 1.5, class: 'hit' });
    h.style.cursor = (xEdge === 'inner') === (yEdge === 'top') ? 'nwse-resize' : 'nesw-resize';
    h.addEventListener('pointerdown', (e) => {
      const r = pgSvg.getBoundingClientRect();
      drag(h, e as PointerEvent, (ev) => {
        const px = clamp((ev.clientX - r.left - RECTO_X) / PXMM, 0, pg.w);
        const py = clamp((ev.clientY - r.top - yTop) / PXMM, 0, pg.h);
        if (xEdge === 'inner') g.textInner = clamp(px, 0, pg.w - g.textOuter - MIN);
        else g.textOuter = clamp(pg.w - px, 0, pg.w - g.textInner - MIN);
        if (yEdge === 'top') g.textTop = clamp(py, 0, pg.h - g.textBottom - MIN);
        else g.textBottom = clamp(pg.h - py, 0, pg.h - g.textTop - MIN);
        repaintPages();
        showTip(ev.clientX, ev.clientY, ts('pg.tip.corner', {
          x: ts(xEdge === 'inner' ? 'pg.tip.int' : 'pg.tip.ext'),
          xmm: mmTxt(xEdge === 'inner' ? g.textInner : g.textOuter),
          y: ts(yEdge === 'top' ? 'pg.tip.haut' : 'pg.tip.bas'),
          ymm: mmTxt(yEdge === 'top' ? g.textTop : g.textBottom),
        }));
      });
    });
    pgSvg.appendChild(h);
  }
  function renderPagesInstrument(): void {
    const host = $('instrument');
    host.className = '';
    pgSvg = svgel('svg', {});
    const yTop = pgLayout();
    const g = S.geo;
    const pg = pageMm();
    drawPaper(VERSO_X, yTop, ts('pg.verso'));
    drawPaper(RECTO_X, yTop, ts('pg.recto'));
    if (S.pgLayers.diag) drawDiagonals(yTop);
    drawOverlay(VERSO_X, yTop, g, true);
    drawOverlay(RECTO_X, yTop, g, false);
    hGuide(g.textTop, pgTXT);
    hGuide(pg.h - g.textBottom, pgTXT);
    if (S.pgLayers.bands) {
      hGuide(g.headerTop, pgBND, 0.35);
      hGuide(pg.h - g.footerBottom, pgBND, 0.35);
    }
    if (S.pgLayers.title) {
      hGuide(g.titleY, pgTTL);
      const yt = my(yTop, g.titleY);
      const tl = svgel('text', { x: VERSO_X + 6, y: yt - 4, 'font-size': 10, fill: pgTTL, 'font-family': 'system-ui' });
      tl.textContent = ts('pg.title-line');
      pgSvg.appendChild(tl);
    }
    const tip = (k: StyleStringKey, v: number): string => ts(k, { mm: mmTxt(v) });
    gripH(() => g.textTop, (v) => (g.textTop = v), pgTXT, 16, () => tip('pg.tip.top', g.textTop));
    gripH(() => pg.h - g.textBottom, (v) => (g.textBottom = pg.h - v), pgTXT, 16, () => tip('pg.tip.bottom', g.textBottom));
    gripV(() => g.textInner, (v) => (g.textInner = v), pgTXT, 16, () => tip('pg.tip.inner', g.textInner));
    gripV(() => pg.w - g.textOuter, (v) => (g.textOuter = pg.w - v), pgTXT, 16, () => tip('pg.tip.outer', g.textOuter));
    if (S.pgLayers.bands) {
      gripH(() => g.headerTop, (v) => (g.headerTop = v), pgBND, 34, () => tip('pg.tip.header', g.headerTop));
      gripH(() => pg.h - g.footerBottom, (v) => (g.footerBottom = pg.h - v), pgBND, 34, () => tip('pg.tip.footer', g.footerBottom));
      gripV(() => g.runInner, (v) => (g.runInner = v), pgBND, 34, () => tip('pg.tip.run-inner', g.runInner));
      gripV(() => pg.w - g.runOuter, (v) => (g.runOuter = pg.w - v), pgBND, 34, () => tip('pg.tip.run-outer', g.runOuter));
    }
    if (S.pgLayers.notes) {
      const oe = pg.w - g.textOuter;
      gripV(() => oe + g.noteGap, (v) => (g.noteGap = clamp(v - oe, 0, g.textOuter)), pgNOTE, 52, () => tip('pg.tip.gap', g.noteGap));
      gripV(() => oe + g.noteGap + g.noteWidth, (v) => (g.noteWidth = clamp(v - oe - g.noteGap, 0, g.textOuter)), pgNOTE, 52, () => tip('pg.tip.width', g.noteWidth));
    }
    if (S.pgLayers.title) {
      gripH(() => g.titleY, (v) => (g.titleY = clamp(v, g.textTop, pg.h - g.textBottom)), pgTTL, 16, () => tip('pg.tip.title', g.titleY - g.textTop));
    }
    cornerGrip(g, 'inner', 'top');
    cornerGrip(g, 'outer', 'top');
    cornerGrip(g, 'inner', 'bottom');
    cornerGrip(g, 'outer', 'bottom');
    host.replaceChildren(pgSvg);
    const cap = document.createElement('p');
    cap.className = 'carte-cap';
    const cw = charWidthMm(S.base);
    const textW = pg.w - g.textInner - g.textOuter;
    cap.innerHTML = ts('pg.cap', { w: textW.toFixed(0), h: (pg.h - g.textTop - g.textBottom).toFixed(0), cpl: Math.round(textW / cw) });
    host.appendChild(cap);
  }

  // -- Appareil: drop zones on a spread + a reserve of materials --
  function apSlot(band: 'header' | 'footer', parity: 'verso' | 'recto', phys: 'L' | 'C' | 'R'): string {
    const zone = phys === 'C' ? 'center' : parity === 'verso' ? (phys === 'L' ? 'outer' : 'inner') : phys === 'L' ? 'inner' : 'outer';
    const list = S.running[band][parity][zone];
    const tokens = list.map((m, i) => `<button class="aptoken" data-m="${m}" data-idx="${i}">${esc(matLabel(m))}</button>`).join('');
    return (
      `<div class="apslot${list.length ? '' : ' empty'}" data-band="${band}" data-parity="${parity}" data-zone="${zone}">` +
      `<span class="apz">${ts(`ap.zone.${zone}`)}</span>${tokens}</div>`
    );
  }
  function apPage(parity: 'verso' | 'recto'): string {
    const band = (b: 'header' | 'footer'): string =>
      `<div class="apband ${b}">${(['L', 'C', 'R'] as const).map((s) => apSlot(b, parity, s)).join('')}</div>`;
    return (
      `<div class="appage"><div class="aplbl">${ts(parity === 'verso' ? 'ap.verso' : 'ap.recto')}</div>` +
      band('header') + `<div class="apbody"></div>` + band('footer') + `</div>`
    );
  }
  function renderAppareilInstrument(): void {
    const el = $('instrument');
    el.className = 'apparatus';
    el.innerHTML =
      `<div class="apspread">${apPage('verso')}${apPage('recto')}</div>` +
      `<div class="apreserve" id="apreserve"><div class="aprlbl">${ts('ap.reserve')}</div><div class="aprtokens">` +
      AP_PALETTE.map((m) => `<button class="aptoken src" data-m="${m}">${esc(matLabel(m))}</button>`).join('') +
      `</div></div>` +
      `<div class="apcap">${ts('ap.cap')}</div>`;
    el.querySelectorAll<HTMLElement>('.aprtokens .aptoken').forEach((t) => attachApDrag(t, { m: t.dataset.m as Material, src: 'reserve' }));
    el.querySelectorAll<HTMLElement>('.apslot .aptoken').forEach((t) => {
      const sl = t.closest<HTMLElement>('.apslot')!;
      attachApDrag(t, {
        m: t.dataset.m as Material,
        src: 'zone',
        band: sl.dataset.band as 'header' | 'footer',
        parity: sl.dataset.parity as 'verso' | 'recto',
        zone: sl.dataset.zone as 'inner' | 'center' | 'outer',
        idx: Number(t.dataset.idx),
      });
    });
  }
  interface ApPayload {
    m: Material;
    src: 'reserve' | 'zone';
    band?: 'header' | 'footer';
    parity?: 'verso' | 'recto';
    zone?: 'inner' | 'center' | 'outer';
    idx?: number;
  }
  function attachApDrag(chip: HTMLElement, payload: ApPayload): void {
    chip.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      const ghost = chip.cloneNode(true) as HTMLElement;
      ghost.className = 'aptoken apghost';
      document.body.appendChild(ghost);
      let hot: Element | null = null;
      const setHot = (el: Element | null): void => {
        if (hot === el) return;
        hot?.classList.remove('drop');
        hot = el;
        hot?.classList.add('drop');
      };
      const move = (ev: PointerEvent): void => {
        ghost.style.left = ev.clientX + 'px';
        ghost.style.top = ev.clientY + 'px';
        const t = document.elementFromPoint(ev.clientX, ev.clientY);
        setHot(t ? t.closest('.apslot') : null);
      };
      move(e);
      const source = (): Material[] => S.running[payload.band!][payload.parity!][payload.zone!];
      const up = (ev: PointerEvent): void => {
        globalThis.removeEventListener('pointermove', move);
        globalThis.removeEventListener('pointerup', up);
        ghost.remove();
        setHot(null);
        const tgt = document.elementFromPoint(ev.clientX, ev.clientY);
        const slot = tgt ? tgt.closest<HTMLElement>('.apslot') : null;
        if (slot) {
          const band = slot.dataset.band as 'header' | 'footer';
          const parity = slot.dataset.parity as 'verso' | 'recto';
          const zone = slot.dataset.zone as 'inner' | 'center' | 'outer';
          const target = S.running[band][parity][zone];
          // the insertion index from the drop height, among the target's tokens
          const toks = [...slot.querySelectorAll('.aptoken')];
          let idx = toks.length;
          for (let i = 0; i < toks.length; i++) {
            const r = toks[i]!.getBoundingClientRect();
            if (ev.clientY < (r.top + r.bottom) / 2) {
              idx = i;
              break;
            }
          }
          if (payload.src === 'zone') {
            const same = payload.band === band && payload.parity === parity && payload.zone === zone;
            source().splice(payload.idx!, 1);
            if (same && payload.idx! < idx) idx--;
          }
          target.splice(idx, 0, payload.m);
          renderAppareilInstrument();
          renderArtefact();
        } else if (payload.src === 'zone') {
          source().splice(payload.idx!, 1); // dropped outside any zone: removed
          renderAppareilInstrument();
          renderArtefact();
        }
      };
      globalThis.addEventListener('pointermove', move);
      globalThis.addEventListener('pointerup', up);
    });
  }

  // -- Blocs: the three block boxes, and the links --
  function renderBlocsInstrument(): void {
    const el = $('instrument');
    el.className = '';
    const wrap = document.createElement('div');
    wrap.style.cssText = `display:flex;flex-direction:column;gap:16px;max-width:440px;font-family:${famCss('body')};font-size:12pt;line-height:1.4;color:#2b3a55`;
    const lbl = (k: string): string =>
      `<div style="font-size:.6rem;letter-spacing:.06em;text-transform:uppercase;color:${k === S.blocSel ? 'var(--accent)' : '#868d9b'};font-weight:${k === S.blocSel ? 700 : 400}">${ts(`bl.${k}` as StyleStringKey)}</div>`;
    const link = S.linkColor ?? colOf('h1');
    wrap.innerHTML =
      lbl('callout') + `<div style="${blocCss(S.blocks.callout!)}">${ts('bl.sample.callout')}</div>` +
      lbl('code-block') + `<pre style="${blocCss(S.blocks['code-block']!)};font-family:${famCss('code')};font-size:10pt;margin:0;white-space:pre;overflow:hidden">fold f z (Leaf x)   = f x z\nfold f z (Node l r) = fold f (fold f z r) l</pre>` +
      lbl('quote') + `<div style="${blocCss(S.blocks.quote!)};font-style:italic">${ts('bl.sample.quote')}</div>` +
      `<div style="font-size:.6rem;letter-spacing:.06em;text-transform:uppercase;color:#868d9b">${ts('bl.links')}</div>` +
      `<div>${ts('bl.sample.link').replace('<a>', `<a style="color:${link};text-decoration:underline">`)}</div>`;
    el.replaceChildren(wrap);
    const cap = document.createElement('p');
    cap.className = 'carte-cap';
    cap.textContent = ts('bl.cap');
    el.appendChild(cap);
  }

  function renderInstrument(): void {
    $('instr-title').textContent = ts(`instr.${S.facet}` as StyleStringKey);
    if (S.facet === 'couleur') renderCarte();
    else if (S.facet === 'polices') renderLadder();
    else if (S.facet === 'appareil') renderAppareilInstrument();
    else if (S.facet === 'blocs') renderBlocsInstrument();
    else renderPagesInstrument();
  }

  // ===================== PANELS (the rules, per facet) =========================
  const checked = (b: boolean): string => (b ? 'checked' : '');
  const selected = (b: boolean): string => (b ? 'selected' : '');
  const options = (items: [string | number, string][], value: string | number): string =>
    items.map(([v, l]) => `<option value="${esc(String(v))}" ${selected(String(v) === String(value))}>${esc(l)}</option>`).join('');

  function renderPanel(): void {
    const p = $('panel');
    if (S.facet === 'couleur') {
      p.innerHTML = colourPanel();
      wireColour();
    } else if (S.facet === 'polices') {
      p.innerHTML = typoPanel();
      wireTypo();
    } else if (S.facet === 'appareil') {
      p.innerHTML = appareilPanel();
      wireAppareil();
    } else if (S.facet === 'blocs') {
      p.innerHTML = blocsPanel();
      wireBlocs();
    } else {
      p.innerHTML = pagesPanel();
      wirePages();
    }
  }

  // -- Couleur --
  function colourPanel(): string {
    return `<h2>${ts('col.hue')}</h2>
    <div class="huewrap"><input type="range" class="hue" id="hue" min="0" max="359" step="1" value="${S.hue1}"/><span class="val" id="hueVal">${S.hue1}°</span></div>
    <h2>${ts('col.harmony')}</h2>
    <select id="harmony"></select>
    <div class="field">${ts('col.angle')} <input type="range" class="hue" id="angle" min="0" max="359" step="1" value="${S.angle}"/><span class="val" id="angleVal">+${S.angle}°</span></div>
    <div class="fam"><span class="sw" id="swA"></span> ${ts('col.family-a')} · <b id="hA"></b></div>
    <div class="fam"><span class="sw" id="swB"></span> ${ts('col.family-b')} · <b id="hB"></b> <span style="color:#868d9b">${ts('col.accent')}</span></div>
    <p class="sub" style="margin-top:.6rem">${ts('col.note')}</p>
    <div class="actions"><button id="reset">${ts('col.reset')}</button></div>`;
  }
  function wireColour(): void {
    const hueI = $<HTMLInputElement>('hue');
    hueI.addEventListener('input', () => {
      S.hue1 = +hueI.value;
      $('hueVal').textContent = `${hueI.value}°`;
      renderFamilies();
      renderInstrument();
      renderArtefact();
    });
    const h = $<HTMLSelectElement>('harmony');
    h.innerHTML = `<option value="">${ts('col.custom')}</option>` +
      HARMONIES.map((a) => `<option value="${a}">${ts(`col.h.${a}` as StyleStringKey)} (+${a}°)</option>`).join('');
    h.value = HARMONIES.includes(S.angle) ? String(S.angle) : '';
    const angleI = $<HTMLInputElement>('angle');
    const setAngle = (a: number): void => {
      S.angle = ((a % 360) + 360) % 360;
      angleI.value = String(S.angle);
      $('angleVal').textContent = `+${S.angle}°`;
      h.value = HARMONIES.includes(S.angle) ? String(S.angle) : '';
      renderFamilies();
      renderInstrument();
      renderArtefact();
    };
    h.addEventListener('change', () => {
      if (h.value) setAngle(+h.value);
    });
    angleI.addEventListener('input', () => setAngle(+angleI.value));
    $('reset').onclick = () => {
      // The default families: the default hue and angle, the default crans.
      const d = defaultState();
      S.hue1 = d.hue1;
      S.angle = d.angle;
      S.crans = d.crans;
      renderPanel();
      renderInstrument();
      renderArtefact();
    };
    renderFamilies();
  }
  function renderFamilies(): void {
    const a = hueAOf(S);
    const swA = document.getElementById('swA');
    if (!swA) return;
    swA.style.background = hsvToHex(a, SAT[4]!, VAL[3]!);
    $('swB').style.background = hsvToHex(hueBOf(S), SAT[4]!, VAL[3]!);
    $('hA').textContent = `${Math.round(a)}°`;
    $('hB').textContent = `${Math.round(hueBOf(S))}°`;
    const stops = [0, 45, 90, 135, 180, 225, 270, 315, 360]
      .map((d) => `hsl(${Math.round((a + d) % 360)},70%,50%) ${Math.round((d / 360) * 100)}%`)
      .join(',');
    $('angle').style.background = `linear-gradient(to right, ${stops})`;
  }

  // -- Polices --
  const ratioName = (r: number): StyleStringKey => `ratio.${r}` as StyleStringKey;
  function typoPanel(): string {
    const depth: [number, string][] = [1, 2, 3, 4].map((d) => [d, ts(`ty.depth.${d}` as StyleStringKey)]);
    return `
  <h2>${ts('ty.pairing')}</h2><div class="row" id="pairs"></div>
  <h2>${ts('ty.families')}</h2>
  <div class="field">${ts('ty.head')} <select id="fHead"></select></div>
  <div class="field">${ts('ty.body')} <select id="fBody"></select></div>
  <div class="field">${ts('ty.code')} <select id="fCode"></select></div>
  <div class="field">${ts('ty.math')} <select id="mset"></select></div>
  <h2>${ts('ty.scale')}</h2>
  <div class="field">${ts('ty.base')} <input type="range" id="base" min="8" max="16" step="0.5" value="${S.base}"><span class="val" id="baseV">${S.base} pt</span></div>
  <div class="field">${ts('ty.ratio')} <input type="range" id="ratio" min="1.05" max="1.7" step="0.005" value="${S.ratio}"><span class="val" id="ratioV">${S.ratio.toFixed(3)}</span></div>
  <div class="ratioName" id="ratioName"></div>
  <div class="row" id="magnets"></div>
  <h2>${ts('ty.numbering')}</h2>
  <label class="fam"><input type="checkbox" id="numOn" ${checked(S.numbering.on)}> ${ts('ty.num-on')}</label>
  <div class="field">${ts('ty.depth')} <select id="numDepth">${options(depth, S.numbering.depth)}</select></div>
  <p class="sub" style="margin:.2rem 0 .5rem">${ts('ty.num-note')}</p>
  <div class="field">${ts('ty.chap-format')} <select id="numChap">${options([['numeric', '1'], ['chapter', ts('spec.chapter')]], S.numbering.chapter.format)}</select></div>
  <p class="sub" style="margin:.2rem 0 .6rem">${ts('ty.chap-note')}</p>
  <h2>${ts('ty.spacing')}</h2>
  <div class="field">${ts('ty.lh')} <input type="range" id="lh" min="1" max="1.8" step="0.05" value="${S.lh}"><span class="val" id="lhV">${S.lh}</span></div>
  <div class="field">${ts('ty.w-head')} <select id="wHead"></select></div>
  <div class="field">${ts('ty.w-body')} <select id="wBody"></select></div>
  <label class="fam"><input type="checkbox" id="justify" ${checked(S.justify)}> ${ts('ty.justify')}</label>
  <div class="field">${ts('ty.tracking')} <input type="range" id="tracking" min="0" max="0.12" step="0.005" value="${S.tracking}"><span class="val" id="trackingV">${S.tracking.toFixed(2)} em</span></div>
  <h2>${ts('ty.code-math')}</h2>
  <div class="field">${ts('ty.code')} <input type="range" id="cscale" min="0.75" max="1.1" step="0.01" value="${S.codeScale}"><span class="val" id="cscaleV">×${S.codeScale.toFixed(2)}</span></div>
  <div class="field">${ts('ty.math')} <input type="range" id="mscale" min="0.8" max="1.2" step="0.01" value="${S.mscale}"><span class="val" id="mscaleV">×${S.mscale.toFixed(2)}</span></div>
  <h2>${ts('ty.cover')}</h2>
  <div class="field">${ts('ty.zoom')} <input type="range" id="coverScale" min="1" max="2.2" step="0.05" value="${S.coverScale}"><span class="val" id="coverScaleV">×${S.coverScale.toFixed(2)}</span></div>
  <div class="field">${ts('ty.cover-align')} <select id="coverAlign"></select></div>
  <div class="actions"><button id="resetScale">${ts('ty.reset')}</button></div>`;
  }
  function wireTypo(): void {
    const pairs = $('pairs');
    pairs.innerHTML = PAIRINGS.map((p) => `<button class="chip ${p.id === S.pairing ? 'on' : ''}" data-p="${p.id}">${ts(`pair.${p.id}` as StyleStringKey)}</button>`).join('');
    pairs.onclick = (e) => {
      const b = (e.target as HTMLElement).closest<HTMLElement>('[data-p]');
      const p = b ? PAIRINGS.find((x) => x.id === b.dataset.p) : undefined;
      if (!p) return;
      S.pairing = p.id;
      S.fam = { head: p.head, body: p.body, code: p.code };
      S.ratio = p.ratio;
      S.mset = p.math;
      renderPanel();
      repaintTypo();
    };
    const fill = (id: string, items: string[], value: string): void => {
      $(id).innerHTML = options(items.map((n) => [n, n]), value);
    };
    fill('fHead', catalog(['sans', 'serif'], S.fam.head), S.fam.head);
    fill('fBody', catalog(['sans', 'serif'], S.fam.body), S.fam.body);
    fill('fCode', catalog(['mono'], S.fam.code), S.fam.code);
    fill('mset', MATH_SETS, S.mset);
    $('fHead').onchange = (e) => { S.fam.head = inputOf(e).value; repaintTypo(); };
    $('fBody').onchange = (e) => { S.fam.body = inputOf(e).value; repaintTypo(); };
    $('fCode').onchange = (e) => { S.fam.code = inputOf(e).value; repaintTypo(); };
    $('mset').onchange = (e) => { S.mset = inputOf(e).value; repaintTypo(); };
    const baseI = $<HTMLInputElement>('base');
    baseI.oninput = () => { S.base = +baseI.value; $('baseV').textContent = `${baseI.value} pt`; repaintTypo(); };
    const ratioI = $<HTMLInputElement>('ratio');
    const updName = (): void => {
      const near = NAMED_RATIOS.find((r) => Math.abs(r - S.ratio) < 0.008);
      $('ratioName').textContent = near ? `≈ ${ts(ratioName(near))} (${near.toFixed(3)})` : '';
    };
    ratioI.oninput = () => {
      let v = +ratioI.value;
      const near = NAMED_RATIOS.find((r) => Math.abs(r - v) < 0.01);
      if (near) {
        v = near;
        ratioI.value = String(v);
      }
      S.ratio = v;
      $('ratioV').textContent = v.toFixed(3);
      updName();
      repaintTypo();
    };
    const mags = $('magnets');
    mags.innerHTML = NAMED_RATIOS.map((r) => `<button class="chip" data-r="${r}" title="${esc(ts(ratioName(r)))}">${r.toFixed(3)}</button>`).join('');
    mags.onclick = (e) => {
      const b = (e.target as HTMLElement).closest<HTMLElement>('[data-r]');
      if (!b) return;
      S.ratio = +b.dataset.r!;
      ratioI.value = String(S.ratio);
      $('ratioV').textContent = S.ratio.toFixed(3);
      updName();
      repaintTypo();
    };
    updName();
    const lhI = $<HTMLInputElement>('lh');
    lhI.oninput = () => { S.lh = +lhI.value; $('lhV').textContent = lhI.value; repaintTypo(); };
    const weights: [number, string][] = WEIGHTS.map((w) => [w, `${ts(`ty.w.${w}` as StyleStringKey)} (${w})`]);
    $('wHead').innerHTML = options(weights, S.wHead);
    $('wBody').innerHTML = options(weights, S.wBody);
    $('wHead').onchange = (e) => { S.wHead = +inputOf(e).value; repaintTypo(); };
    $('wBody').onchange = (e) => { S.wBody = +inputOf(e).value; repaintTypo(); };
    $('justify').onchange = (e) => { S.justify = inputOf(e).checked; repaintTypo(); };
    const trI = $<HTMLInputElement>('tracking');
    trI.oninput = () => { S.tracking = +trI.value; $('trackingV').textContent = `${(+trI.value).toFixed(2)} em`; repaintTypo(); };
    const csI = $<HTMLInputElement>('cscale');
    csI.oninput = () => { S.codeScale = +csI.value; $('cscaleV').textContent = `×${(+csI.value).toFixed(2)}`; repaintTypo(); };
    const msI = $<HTMLInputElement>('mscale');
    msI.oninput = () => { S.mscale = +msI.value; $('mscaleV').textContent = `×${(+msI.value).toFixed(2)}`; repaintTypo(); };
    const covI = $<HTMLInputElement>('coverScale');
    covI.oninput = () => { S.coverScale = +covI.value; $('coverScaleV').textContent = `×${(+covI.value).toFixed(2)}`; renderArtefact(); };
    $('coverAlign').innerHTML = options((['center', 'left', 'right'] as const).map((a) => [a, ts(`ty.cover.${a}`)]), S.coverAlign);
    $('coverAlign').onchange = (e) => { S.coverAlign = inputOf(e).value; renderArtefact(); };
    $('numOn').onchange = (e) => { S.numbering.on = inputOf(e).checked; renderArtefact(); };
    $('numDepth').onchange = (e) => { S.numbering.depth = +inputOf(e).value; renderArtefact(); };
    $('numChap').onchange = (e) => { S.numbering.chapter.format = inputOf(e).value as 'numeric' | 'chapter'; repaintTypo(); };
    $('resetScale').onclick = () => {
      for (const r of ROSTER) if (r.step !== undefined) S.steps[r.key] = r.step;
      repaintTypo();
    };
  }

  // -- Pages --
  function pagesPanel(): string {
    const chap: [string, string][] = (['none', 'next-page', 'next-recto'] as const).map((v) => [v, ts(`pg.chap.${v}`)]);
    const notes: [string, string][] = (['foot', 'side', 'end'] as const).map((v) => [v, ts(`pg.notes.${v}`)]);
    return `
  <h2>${ts('pg.format')}</h2><div class="row" id="formats"></div>
  <div class="row"><button class="chip" id="orient">${ts(S.landscape ? 'pg.landscape' : 'pg.portrait')}</button></div>
  <h2>${ts('pg.document')}</h2>
  <label class="fam"><input type="checkbox" id="pgDuplex" ${checked(S.duplex)}> ${ts('pg.duplex')}</label>
  <label class="fam"><input type="checkbox" id="pgCover" ${checked(S.hasCover)}> ${ts('pg.cover')}</label>
  <div class="field">${ts('pg.chapters')} <select id="pgChap">${options(chap, S.chapterBreak)}</select></div>
  <p class="sub" style="margin:.2rem 0 .5rem">${ts('pg.chap-note')}</p>
  <div class="field">${ts('pg.notes')} <select id="pgNotes">${options(notes, S.notesPos)}</select></div>
  <p class="sub" style="margin:.2rem 0 0">${ts('pg.notes-note')}</p>
  <h2>${ts('pg.layers')}</h2>
  <label class="fam"><input type="checkbox" id="lgDiag" ${checked(S.pgLayers.diag)}> ${ts('pg.l.diag')}</label>
  <label class="fam"><input type="checkbox" id="lgBands" ${checked(S.pgLayers.bands)}> ${ts('pg.l.bands')}</label>
  <label class="fam"><input type="checkbox" id="lgNotes" ${checked(S.pgLayers.notes)}> ${ts('pg.l.notes')}</label>
  <label class="fam"><input type="checkbox" id="lgTitle" ${checked(S.pgLayers.title)}> ${ts('pg.l.title')}</label>
  <p class="sub" style="margin-top:.8rem">${ts('pg.help')}</p>
  <div class="actions"><button id="resetCanon">${ts('pg.reset')}</button></div>`;
  }
  function wirePages(): void {
    const fr = $('formats');
    fr.innerHTML = Object.keys(FORMATS).map((k) => `<button class="chip ${k === S.pageFormat ? 'on' : ''}" data-f="${k}">${k}</button>`).join('');
    fr.onclick = (e) => {
      const b = (e.target as HTMLElement).closest<HTMLElement>('[data-f]');
      if (!b) return;
      S.pageFormat = b.dataset.f!;
      S.geo = canon1_9();
      renderPanel();
      repaintPages();
    };
    $('orient').onclick = () => {
      S.landscape = !S.landscape;
      S.geo = canon1_9();
      renderPanel();
      repaintPages();
    };
    const layers: Record<string, keyof EditorState['pgLayers']> = { lgDiag: 'diag', lgBands: 'bands', lgNotes: 'notes', lgTitle: 'title' };
    for (const id of Object.keys(layers)) {
      $(id).onchange = (e) => {
        S.pgLayers[layers[id]!] = inputOf(e).checked;
        renderPagesInstrument();
      };
    }
    // Recto-verso changes which canon applies (mirrored vs centred): re-bake it.
    $('pgDuplex').onchange = (e) => {
      S.duplex = inputOf(e).checked;
      S.geo = canon1_9();
      renderPanel();
      repaintPages();
    };
    $('pgCover').onchange = (e) => { S.hasCover = inputOf(e).checked; renderArtefact(); };
    $('pgChap').onchange = (e) => { S.chapterBreak = inputOf(e).value; renderArtefact(); };
    $('pgNotes').onchange = (e) => { S.notesPos = inputOf(e).value; renderArtefact(); };
    $('resetCanon').onclick = () => {
      S.geo = canon1_9();
      repaintPages();
    };
  }

  // -- Appareil --
  function appareilPanel(): string {
    return `
  <h2>${ts('ap.presets')}</h2>
  <p class="sub" style="margin:.2rem 0 .7rem">${ts('ap.presets-note')}</p>
  <div class="row" id="apPresets">${APPAREIL_PRESETS.map((p, i) => `<button class="chip" data-i="${i}">${ts(`ap.p.${p.id}` as StyleStringKey)}</button>`).join('')}</div>
  <h2>${ts('ap.free-text')}</h2>
  <div class="field"><input type="text" id="apCustom" value="${esc(S.customText)}" placeholder="${esc(ts('ap.free-placeholder'))}" style="flex:1;min-width:0"></div>
  <p class="sub" style="margin:.2rem 0 0">${ts('ap.free-note')}</p>`;
  }
  function wireAppareil(): void {
    $('apPresets').onclick = (e) => {
      const b = (e.target as HTMLElement).closest<HTMLElement>('[data-i]');
      if (!b) return;
      S.running = clone(APPAREIL_PRESETS[+b.dataset.i!]!.running);
      renderAppareilInstrument();
      renderArtefact();
    };
    $('apCustom').oninput = (e) => {
      S.customText = inputOf(e).value;
      renderAppareilInstrument();
      renderArtefact();
    };
  }

  // -- Blocs --
  function blocsPanel(): string {
    const B = S.blocks[S.blocSel]!;
    return `
  <h2>${ts('bl.element')}</h2>
  <div class="row" id="blocSel">${BLOC_KEYS.map((k) => `<button class="chip ${k === S.blocSel ? 'on' : ''}" data-k="${k}">${ts(`bl.${k}` as StyleStringKey)}</button>`).join('')}</div>
  <h2>${ts('bl.background')}</h2>
  <label class="fam"><input type="checkbox" id="bBgOn" ${checked(B.bgOn)}> ${ts('bl.bg-on')}</label>
  <div class="field">${ts('bl.color')} <input type="color" id="bBg" value="${B.bg}"></div>
  <h2>${ts('bl.frame')}</h2>
  <label class="fam"><input type="checkbox" id="bBdOn" ${checked(B.bd.on)}> ${ts('bl.border')}</label>
  <label class="fam"><input type="checkbox" id="bBdLeft" ${checked(B.bd.sides === 'left')}> ${ts('bl.left-only')}</label>
  <div class="field">${ts('bl.color')} <input type="color" id="bBdColor" value="${B.bd.color}"></div>
  <div class="field">${ts('bl.width')} <input type="range" id="bBdW" min="0" max="6" step="0.5" value="${B.bd.width}"><span class="val" id="bBdWV">${B.bd.width} px</span></div>
  <h2>${ts('bl.spacing')}</h2>
  <div class="field">${ts('bl.padding')} <input type="range" id="bPad" min="0" max="1.5" step="0.05" value="${B.pad}"><span class="val" id="bPadV">${B.pad.toFixed(2)} em</span></div>
  <div class="field">${ts('bl.radius')} <input type="range" id="bRad" min="0" max="16" step="1" value="${B.radius}"><span class="val" id="bRadV">${B.radius} px</span></div>
  <p class="sub" style="margin-top:.6rem">${ts('bl.note')}</p>
  <h2>${ts('bl.links')}</h2>
  <label class="fam"><input type="checkbox" id="lkOwn" ${checked(S.linkColor !== undefined)}> ${ts('bl.link-own')}</label>
  <div class="field">${ts('bl.color')} <input type="color" id="lkColor" value="${S.linkColor ?? colOf('h1')}"></div>`;
  }
  function wireBlocs(): void {
    $('blocSel').onclick = (e) => {
      const b = (e.target as HTMLElement).closest<HTMLElement>('[data-k]');
      if (!b) return;
      S.blocSel = b.dataset.k!;
      renderPanel();
      renderBlocsInstrument();
    };
    const B = (): BlockBox => S.blocks[S.blocSel]!;
    const up = (): void => {
      renderBlocsInstrument();
      renderArtefact();
    };
    $('bBgOn').onchange = (e) => { B().bgOn = inputOf(e).checked; up(); };
    $('bBg').oninput = (e) => {
      B().bg = inputOf(e).value;
      B().bgOn = true;
      $<HTMLInputElement>('bBgOn').checked = true;
      up();
    };
    $('bBdOn').onchange = (e) => { B().bd.on = inputOf(e).checked; up(); };
    $('bBdLeft').onchange = (e) => {
      if (inputOf(e).checked) B().bd.sides = 'left';
      else delete B().bd.sides;
      up();
    };
    $('bBdColor').oninput = (e) => {
      B().bd.color = inputOf(e).value;
      B().bd.on = true;
      $<HTMLInputElement>('bBdOn').checked = true;
      up();
    };
    $('bBdW').oninput = (e) => { B().bd.width = +inputOf(e).value; $('bBdWV').textContent = `${+inputOf(e).value} px`; up(); };
    $('bPad').oninput = (e) => { B().pad = +inputOf(e).value; $('bPadV').textContent = `${(+inputOf(e).value).toFixed(2)} em`; up(); };
    $('bRad').oninput = (e) => { B().radius = +inputOf(e).value; $('bRadV').textContent = `${+inputOf(e).value} px`; up(); };
    $('lkOwn').onchange = (e) => {
      if (inputOf(e).checked) S.linkColor = $<HTMLInputElement>('lkColor').value;
      else delete S.linkColor;
      up();
    };
    $('lkColor').oninput = (e) => {
      S.linkColor = inputOf(e).value;
      $<HTMLInputElement>('lkOwn').checked = true;
      up();
    };
  }

  // ===================== THE PAGE'S STATIC TEXTS ================================
  /** `data-t` (text), `data-t-title`, `data-t-placeholder`, `data-t-aria`. */
  function relabelStatic(): void {
    document.title = ts('page.title');
    for (const el of document.querySelectorAll<HTMLElement>('[data-t]')) el.textContent = ts(el.dataset.t as StyleStringKey);
    for (const el of document.querySelectorAll<HTMLElement>('[data-t-title]')) el.title = ts(el.dataset.tTitle as StyleStringKey);
    for (const el of document.querySelectorAll<HTMLElement>('[data-t-placeholder]')) {
      (el as HTMLInputElement).placeholder = ts(el.dataset.tPlaceholder as StyleStringKey);
    }
    for (const el of document.querySelectorAll<HTMLElement>('[data-t-aria]')) el.setAttribute('aria-label', ts(el.dataset.tAria as StyleStringKey));
  }

  // ===================== FACETS, VIEWS, DIVIDER ================================
  const syncTabs = (): void => {
    for (const x of document.querySelectorAll<HTMLElement>('#tabs button')) x.classList.toggle('on', x.dataset.facet === S.facet);
    for (const x of document.querySelectorAll<HTMLElement>('#vtabs button')) x.classList.toggle('on', x.dataset.v === S.view);
  };
  $('tabs').addEventListener('click', (e) => {
    const b = (e.target as HTMLElement).closest<HTMLElement>('button[data-facet]');
    if (!b) return;
    S.facet = b.dataset.facet as Facet;
    // Appareil is about the verso/recto pair: show the spread.
    if (S.facet === 'appareil') S.view = 'spread';
    syncTabs();
    renderPanel();
    renderInstrument();
    renderArtefact();
  });
  $('vtabs').addEventListener('click', (e) => {
    const b = (e.target as HTMLElement).closest<HTMLElement>('button[data-v]');
    if (!b) return;
    S.view = b.dataset.v!;
    syncTabs();
    renderArtefact();
  });
  let rz: ReturnType<typeof setTimeout> | undefined;
  globalThis.addEventListener('resize', () => {
    clearTimeout(rz);
    rz = setTimeout(() => {
      renderArtefact();
      if (S.facet === 'pages') renderPagesInstrument();
    }, 120);
  });
  // the draggable divider between the workbench and the preview
  {
    const pvr = $('pvr');
    const pv = $('preview');
    const shell = document.querySelector('.shell')!;
    pvr.addEventListener('pointerdown', (e) => {
      pvr.classList.add('drag');
      drag(pvr, e, (ev) => {
        const w = shell.getBoundingClientRect().right - ev.clientX;
        pv.style.width = Math.max(300, Math.min(860, w)) + 'px';
        renderArtefact();
      });
      globalThis.addEventListener('pointerup', () => pvr.classList.remove('drag'), { once: true });
    });
  }

  // ===================== FILES: the two formats ================================
  function download(name: string, obj: unknown): void {
    const blob = new Blob([JSON.stringify(obj, null, 2)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = name;
    a.click();
    URL.revokeObjectURL(a.href);
  }
  const compileStyle = (): Record<string, unknown> => compileOf(S);
  // compiled: flat, all resolved; imported into markpage (not re-editable)
  $('exportStyle').onclick = () => {
    const m = S.meta;
    const key = slug(m.name);
    download(`${key}.mpstyle.json`, {
      'markpage-style-file': 1, key, name: m.name,
      author: m.author || undefined, version: m.version || undefined, date: m.date || undefined,
      style: compileStyle(),
    });
  };
  // source: the generative state; reopened by the editor
  $('exportSource').onclick = () => {
    download(`${slug(S.meta.name)}.mpstyle-src.json`, { 'markpage-style-src': 1, meta: { ...S.meta }, state: S });
  };
  function syncMeta(): void {
    for (const k of ['name', 'author', 'version', 'date'] as const) {
      $<HTMLInputElement>('m' + k[0]!.toUpperCase() + k.slice(1)).value = S.meta[k] || '';
    }
  }
  for (const k of ['name', 'author', 'version', 'date'] as const) {
    $('m' + k[0]!.toUpperCase() + k.slice(1)).oninput = (e) => {
      S.meta[k] = inputOf(e).value;
    };
  }
  /** Load a state (a source, an archetype): every view follows. */
  function applySourceState(st: Partial<EditorState>): void {
    // A state from an older source lacks the newer keys: defaults fill them.
    Object.assign(S, { ...defaultState(), ...S, ...st });
    if (!('linkColor' in st)) delete S.linkColor;
    syncTabs();
    syncMeta();
    renderPanel();
    renderInstrument();
    renderArtefact();
  }
  $('openSource').onclick = () => $('srcFile').click();
  $('srcFile').onchange = (e) => {
    const input = inputOf(e);
    const f = input.files?.[0];
    input.value = '';
    if (!f) return;
    void f.text().then((text) => {
      try {
        const o = JSON.parse(text) as { 'markpage-style-src'?: unknown; state?: Partial<EditorState> } | null;
        if (!o || !o['markpage-style-src'] || !o.state) {
          globalThis.alert(ts('file.bad-source'));
          return;
        }
        applySourceState(o.state);
      } catch (err) {
        globalThis.alert(ts('file.unreadable', { error: (err as Error).message }));
      }
    });
  };
  // « Nouveau depuis… »: the built-in archetypes' sources
  const sel = $<HTMLSelectElement>('gallery');
  const fillGallery = (): void => {
    sel.innerHTML = `<option value="">${esc(ts('file.gallery'))}</option>` +
      gallery.map((g, i) => `<option value="${i}">${esc(ts(`arch.${g.key}` as StyleStringKey))}</option>`).join('');
  };
  sel.onchange = () => {
    if (sel.value === '') return;
    applySourceState(clone(gallery[+sel.value]!.source.state));
    sel.value = '';
  };

  function relabel(): void {
    relabelStatic();
    fillGallery();
    renderPanel();
    renderInstrument();
    renderArtefact();
  }

  relabelStatic();
  fillGallery();
  syncTabs();
  syncMeta();
  renderPanel();
  renderInstrument();
  renderArtefact();

  return { S, compileStyle, applySourceState, canon1_9, slug, renderArtefact, relabel };
}
