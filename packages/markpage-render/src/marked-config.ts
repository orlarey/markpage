/********************************* marked-config.ts *****************************
 *
 * Purpose: Side-effect-only module — registers our custom marked extensions
 *   (math, admonitions, footnotes, def-lists, fenced helpers) on the shared
 *   `marked` instance. Import once from main.ts before any parse / lexer call.
 * How: A single `marked.use({...})` call wires renderer overrides, hooks for
 *   footnote bookkeeping, and the block/inline extensions.
 *
 *******************************************************************************/

import { marked, type Tokens } from 'marked';
import { renderAlgorithmBlock } from './algorithm';
import { parseFenceInfo, resetCaptions, withCaption } from './captions';
import {
  parseChartInfo,
  renderAdtBlock,
  renderBda,
  renderCategory,
  renderChart,
  renderDiffBlock,
  renderTreeBlock,
} from '@orlarey/blocks';
import { parseMosaicInfo, renderMosaic } from './mosaic';
import { renderEbnfBlock } from './ebnf';
import { highlightCode, isKnownLanguage } from './highlight';
import { renderLetterhead } from './letterhead';
import { renderPageRunning } from './page-running';
import {
  anchorId,
  prescanLabels,
  resetRefs,
  resolveRef,
  stripLabels,
} from './refs';

interface MathBlockToken {
  type: 'mathBlock';
  raw: string;
  text: string;
}

interface MathInlineToken {
  type: 'mathInline';
  raw: string;
  text: string;
}

interface AdmonitionToken {
  type: 'admonition';
  raw: string;
  klass: string;
  customTitle: string | null;
  // key=value attributes + bare flags from the info-string (used by `style`;
  // a future `background` block shares the same parsing). Empty for plain
  // callouts, which carry a `[Title]` instead.
  attrs: Record<string, string>;
  tokens: Tokens.Generic[];
}

interface FootnoteRefToken {
  type: 'footnoteRef';
  raw: string;
  id: string;
  isFirst: boolean;
}

interface ImageAttrsToken {
  type: 'imageAttrs';
  raw: string;
  alt: string;
  href: string;
  /** Space-separated class names extracted from the `{.foo .bar}` suffix. */
  classes: string;
}

interface CitationRefToken {
  type: 'citationRef';
  raw: string;
  id: string;
  isFirst: boolean;
}

interface DefListItem {
  termTokens: Tokens.Generic[];
  defsTokens: Tokens.Generic[][];
}

interface DefListToken {
  type: 'defList';
  raw: string;
  items: DefListItem[];
}

declare module 'marked' {
  namespace Tokens {
    interface MathBlock {
      type: 'mathBlock';
      raw: string;
      text: string;
    }
    interface MathInline {
      type: 'mathInline';
      raw: string;
      text: string;
    }
  }
}

// Localised default titles for the admonition classes we recognise.
// Unknown classes get no default title (just the styling hook). Custom
// titles via `::: classname [Title]` always win.
const ADMONITION_LABELS: Record<string, string> = {
  note: 'Note',
  tip: 'Astuce',
  warning: 'Avertissement',
  caution: 'Attention',
  important: 'Important',
  theorem: 'Théorème',
  lemma: 'Lemme',
  proposition: 'Proposition',
  corollary: 'Corollaire',
  definition: 'Définition',
  proof: 'Démonstration',
  example: 'Exemple',
  remark: 'Remarque',
};

// Footnote registry. Resets at the start of every parse via the
// preprocess hook, which also PRE-SCANS the source for `[^id]:` defs
// (prescanFootnoteDefs). For a footnote in a plain paragraph, marked's
// block pass completes before the inline pass, so the def is known by
// the time the ref is tokenized. But blocks that inline-parse eagerly
// during block tokenisation — def-lists, citation bodies — resolve their
// refs BEFORE a later `[^id]:` line has been seen, so without the
// pre-scan those refs fell through to literal `[^id]` text. Pre-scanning
// makes every ref resolve regardless of order or nesting.
//
// `seen` tracks the ids in order of first reference — which is how
// they are numbered in the rendered list, regardless of where the
// definition appears in the source. This matches Pandoc's behaviour.
const footnoteDefs = new Map<string, string>();
const footnoteSeen: string[] = [];

/** Populate `footnoteDefs` from the raw source before any tokenisation, so a
 *  reference resolves even from inside an eagerly-inline-parsed block. The
 *  footnoteDef block tokenizer re-sets the same entries as it runs. Single-line
 *  defs (`[^id]: body`), matching the footnoteDef tokenizer's own grammar. */
function prescanFootnoteDefs(src: string): void {
  const re = /^\[\^([^\]\n]+)\]:[ \t]*(.+)$/gm;
  let m: RegExpExecArray | null;
  while ((m = re.exec(src)) !== null) {
    footnoteDefs.set(m[1] ?? '', (m[2] ?? '').trim());
  }
  // Number notes in the order their first CALL appears in the source. The
  // tokenizer cannot: a definition list (and a citation body) inline-parses
  // during block tokenisation, before the paragraphs around it, so a note
  // called from a <dd> took number 1 wherever it stood. Code is blanked
  // first (same length, so positions stay true): a literal `[^x]` there is
  // not a call.
  footnoteFirstCall.clear();
  const prose = src
    .replace(/^(```|~~~)[^\n]*\n[\s\S]*?^\1[ \t]*$/gm, (c) => ' '.repeat(c.length))
    .replace(/`[^`\n]*`/g, (c) => ' '.repeat(c.length));
  const call = /\[\^([^\]\n]+)\](?!:)/g;
  while ((m = call.exec(prose)) !== null) {
    const id = m[1] ?? '';
    if (!footnoteFirstCall.has(id)) footnoteFirstCall.set(id, m.index);
  }
}
/** Position of each note's first call in the source (prescanFootnoteDefs). */
const footnoteFirstCall = new Map<string, number>();
/** The notes actually called, in source order: their numbering. */
function footnoteOrder(): string[] {
  const at = (id: string) => footnoteFirstCall.get(id) ?? Number.MAX_SAFE_INTEGER;
  return [...footnoteSeen].sort((a, b) => at(a) - at(b));
}
// Pandoc-style citations. Same shape as footnotes (registry + order-of-
// first-appearance numbering) but a separate end-of-document section
// titled "References", and inline rendering as `[1]` square brackets
// rather than superscript `¹`.
const citationDefs = new Map<string, string>();
const citationSeen: string[] = [];
// Per-parse counter for `::: style` scoped-rule ids (reset in preprocess).
let styleBlockCounter = 0;
// Re-entrance guard. The postprocess hook calls `marked.parseInline()`
// to render each footnote / citation body as Markdown — but parseInline
// re-enters the preprocess/postprocess hooks, which would otherwise
// clear our registries mid-iteration. Setting this flag tells the hooks
// to no-op for the duration of the inner render.
let inEndnotesRender = false;

// Pandoc-style fenced div: `::: classname [Optional title]\n…body…\n:::`.
// Constraints to keep the syntax non-greedy and predictable:
//   - opening `:::` must be at the start of a line (LF, no leading WS)
//   - class name is a single identifier (letters / digits / hyphen /
//     underscore). The Pandoc curly-brace form `{.cls #id}` is not
//     supported in v1 — keep it simple
//   - after the class, the rest of the line is the "info" — either an
//     optional `[Title]` (callouts) or `key=value` attributes + bare flags
//     (the `style` block; a future `background` block too). Parsed by
//     parseAdmonitionInfo().
//   - the fence may be 3+ colons; the block closes at a line of the SAME
//     number of bare colons. Nesting uses MORE colons on the outer fence
//     (Pandoc style): `:::: outer` … `::: inner` … `:::` … `::::`. A shorter
//     inner close doesn't close a longer outer one.
//   - the body may be empty (the close right after the opening line) — used by
//     `::: background` as a reset.
const ADMONITION_OPEN_RE = /^(:{3,})[ \t]+([A-Za-z][\w+-]*)([^\n]*)\n/;

/**
 * Parse the part of a `::: class …` opening line that follows the class:
 * either a single `[Title]` (callouts) or a sequence of `key=value` pairs and
 * bare flags (e.g. `color=#fff size=28pt align=center italic`). Returns the
 * title (or null) and an attribute map (flags map to '').
 */
function parseAdmonitionInfo(rest: string): {
  title: string | null;
  attrs: Record<string, string>;
} {
  const s = rest.trim();
  if (s === '') return { title: null, attrs: {} };
  const titleMatch = /^\[([^\]]+)\]$/.exec(s);
  if (titleMatch) return { title: titleMatch[1] ?? null, attrs: {} };
  const attrs: Record<string, string> = {};
  const re = /([A-Za-z][\w-]*)(?:=("[^"]*"|\S+))?/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(s)) !== null) {
    attrs[m[1]] = m[2] === undefined ? '' : m[2].replace(/^"|"$/g, '');
  }
  return { title: null, attrs };
}

// `::: style` — local typographic overrides. An allowlist of validated
// typographic properties → inline CSS (STYLE-SPEC §2/§4): no arbitrary CSS,
// no free property names, values validated so nothing can break out of the
// `style="…"` attribute. Unknown / invalid attributes are silently dropped.
function cssFromStyleAttrs(attrs: Record<string, string>): string {
  const css: string[] = [];
  const color = attrs.color;
  if (color && /^(#[0-9a-fA-F]{3,8}|[a-zA-Z]+)$/.test(color)) css.push(`color:${color}`);
  const sizeMatch = attrs.size ? /^(\d+(?:\.\d+)?)(?:pt)?$/.exec(attrs.size) : null;
  if (sizeMatch) css.push(`font-size:${sizeMatch[1]}pt`);
  // Single-quote the family: the whole declaration lives inside a double-quoted
  // style="…" attribute, so a double quote here would close it.
  if (attrs.font && /^[\w ()-]+$/.test(attrs.font)) css.push(`font-family:'${attrs.font}'`);
  if (attrs.weight && /^[1-9]00$/.test(attrs.weight)) css.push(`font-weight:${attrs.weight}`);
  if ('italic' in attrs) css.push('font-style:italic');
  if ('underline' in attrs) css.push('text-decoration:underline');
  if (attrs.align && /^(left|center|right|justify)$/.test(attrs.align)) {
    css.push(`text-align:${attrs.align}`);
  }
  if (attrs['line-height'] && /^\d+(?:\.\d+)?$/.test(attrs['line-height'])) {
    css.push(`line-height:${attrs['line-height']}`);
  }
  return css.join(';');
}

// `::: background` — parse the placement attributes (BACKGROUND-SPEC §3) into a
// validated, JSON-serialisable record. All coordinates are clamped to [0,1].
interface BackgroundSpec {
  at: [number, number] | null;
  size: number | null;
  anchor: [number, number] | null;
  fill: string | null;
  first: boolean;
  margins: boolean;
}
function parseBackgroundAttrs(attrs: Record<string, string>): BackgroundSpec {
  const clamp01 = (n: number): number => Math.min(1, Math.max(0, n));
  const pair = (s: string | undefined): [number, number] | null => {
    const m = s ? /^(\d*\.?\d+),(\d*\.?\d+)$/.exec(s) : null;
    return m ? [clamp01(Number(m[1])), clamp01(Number(m[2]))] : null;
  };
  const sizeM = attrs.size ? /^(\d*\.?\d+)$/.exec(attrs.size) : null;
  const fill =
    attrs.fill && /^(#[0-9a-fA-F]{3,8}|[a-zA-Z]+)$/.test(attrs.fill) ? attrs.fill : null;
  return {
    at: pair(attrs.at),
    size: sizeM ? Math.max(0, Number(sizeM[1])) : null,
    anchor: pair(attrs.anchor),
    fill,
    first: 'first' in attrs,
    margins: 'margins' in attrs,
  };
}

// ---- `::: toc+` (augmented table of contents) -------------------------
// Build the TOC HTML from the block body: a (possibly nested) list whose
// nesting maps to heading depth. Each item is "title — intention"; only the
// title survives the render (intentions are draft-only — TOC-PLUS-SPEC §4).
// Each entry carries its raw title in `data-toc-title`; the actual href is
// wired later by linkTocPlus() (preview-paginated.ts), which resolves titles
// to real heading ids — so an unresolved entry becomes a visible hole
// (the "render as checksum" of TOC-PLUS-SPEC §5).
interface TocEntry {
  level: number;
  title: string;
}

function renderTocPlus(bodyTokens: Tokens.Generic[]): string {
  const list = bodyTokens.find((t) => t.type === 'list') as
    | Tokens.List
    | undefined;
  const entries: TocEntry[] = [];
  if (list) walkTocList(list, 1, entries);
  if (entries.length === 0) return '<nav class="toc-plus"></nav>\n';
  const items = entries
    .map((e) => {
      const t = escapeHtml(e.title);
      return `<li class="toc-entry toc-level-${e.level}"><a data-toc-title="${t}"><span class="toc-title">${t}</span><span class="toc-dots" aria-hidden="true"></span></a></li>`;
    })
    .join('');
  return `<nav class="toc-plus"><ul>${items}</ul></nav>\n`;
}

function walkTocList(list: Tokens.List, level: number, out: TocEntry[]): void {
  for (const item of list.items) {
    const lead = item.tokens.find(
      (t) => t.type === 'text' || t.type === 'paragraph',
    ) as { text?: string } | undefined;
    const title = cleanTocTitle(lead?.text ?? '');
    if (title !== '') out.push({ level, title });
    const sub = item.tokens.find((t) => t.type === 'list') as
      | Tokens.List
      | undefined;
    if (sub) walkTocList(sub, level + 1, out);
  }
}

// Title vs intention. The TOC-PLUS format is `**Title** — intention`, so when
// the entry LEADS with a bold span that span IS the whole title — it may itself
// contain a spaced em/en dash ("R — registres et pression"), which we must keep
// rather than truncate. Only when there is no leading bold do we fall back to
// "the part before the first spaced dash". Then strip emphasis / code markers
// and any `\label{}` so the rendered entry is clean text.
function cleanTocTitle(raw: string): string {
  const s = raw.trim();
  const bold = /^(?:\*\*|__)([\S\s]+?)(?:\*\*|__)(?:\s|$)/.exec(s);
  const head = bold ? bold[1] : (s.split(/\s+[—–]\s+/)[0] ?? s);
  return head
    .replace(/\\label\{[^}\n]*\}/g, '')
    .replace(/[*`_]/g, '')
    .trim();
}

// Only matches `$$` that's the very first thing on its line (no leading
// whitespace) and a closing `$$` that's also alone on its line.
// Trailing spaces/tabs on either delimiter line are tolerated — users
// often have them by accident and would never notice. The line-start
// anchor is what keeps us from swallowing `$$` mentions inside inline
// code spans or fenced code samples.
const MATH_BLOCK_RE =
  /^\$\$[ \t]*\n([\S\s]+?)\n[ \t]*\$\$[ \t]*(?=\n|$)/;
// The one-line form, `$$a \qquad b.$$` alone on its line: display math too,
// as in Pandoc and most Markdown renderers. It used to fall through to the
// inline rule, which took `$a \qquad b.$` and left a literal `$` on each side.
const MATH_BLOCK_LINE_RE = /^\$\$(?![ \t]*\n)(?!\$)((?:\\.|[^$\n])+?)\$\$[ \t]*(?=\n|$)/;

// Inline math: `$x$`. Pandoc-ish constraints to keep it from eating prose
// dollars (prices, etc.):
//   - opening `$` is not followed by whitespace
//   - closing `$` is not preceded by whitespace
//   - closing `$` is not followed by a digit (so "Cost $5 or $7" survives)
//   - content has no newline and no unescaped `$`
// `\\.` lets users write `\$` inside the formula if they really need a
// literal dollar sign.
const MATH_INLINE_RE = /^\$(?!\s)((?:\\.|[^$\n])+?)(?<!\s)\$(?!\d)/;
// `$$…$$` inside a line of text: display style, set in the line (a display
// cannot open in the middle of a paragraph) — never two literal dollars.
const MATH_INLINE_DISPLAY_RE = /^\$\$((?:\\.|[^$\n])+?)\$\$/;

/**
 * Purpose: Keep French high punctuation on the line of the word it follows.
 * How: The space typed before `:` `;` `!` `?` `»`, and after `«`, becomes a
 *   no-break space (U+00A0, the same width, still stretched by justification).
 *   An ordinary space there is a line-break opportunity: the colon that opens
 *   an enumeration ended up alone at the head of the next line (103 of them
 *   over the faust-migration notes). Applies to inline text only — code
 *   spans, math and raw HTML are other tokens — and to every language: a
 *   space before these signs is a French habit, and wherever else it occurs
 *   ("x : T") breaking before the sign is no better.
 */
export function bindHighPunctuation(text: string): string {
  // A text token may start with the space: the word before it is bold, a
  // code span or a link, another token.
  return text.replace(/[ \t]+(?=[:;!?»])/g, '\u00A0').replace(/«[ \t]+/g, '«\u00A0');
}


// Register all our custom extensions / hooks / renderer overrides in
// one `marked.use({...})` block — this is the side effect of importing
// this module.
marked.use({
  // Treat ```math fenced blocks as display math, equivalent to a $$…$$
  // block. GitHub renders ```math as LaTeX since 2023 — we follow that
  // convention. Emits the same `<div class="math-block">` placeholder
  // as the mathBlock extension below, so the rest of the pipeline
  // (renderMathBlocks → MathJax → SVG) handles them uniformly.
  // Other languages fall through to the default fenced-code renderer.
  renderer: {
    // Inline text: a space before high punctuation is a no-break space. In
    // the renderer, not walkTokens: extensions keep their inline tokens in
    // fields of their own (a definition list's termTokens / defsTokens),
    // which walkTokens does not visit.
    text(token) {
      if ('tokens' in token && token.tokens) return this.parser.parseInline(token.tokens);
      return bindHighPunctuation(token.text);
    },
    // Security policy: raw HTML in the markdown source is out of scope
    // (SPEC). marked passes inline / block HTML tokens through by
    // default — which would let any `<script>`, `<iframe>`, or
    // `<img onerror>` embedded in user content (typed, pasted, or
    // imported from `.html` / `.docx`) execute when the renderer
    // injects the parsed HTML via `innerHTML` (preview.ts:64 and the
    // paginate pipeline). Override both block (`html`) and inline
    // (`html` with `block: false`) tokens to emit the token's raw
    // text HTML-escaped, so `<script>alert(1)</script>` lands in the
    // preview as literal "<script>alert(1)</script>" instead of an
    // executable tag. This catches every entry path (editor typing,
    // paste, imported docs, future shared-link payloads) in one place.
    // Our own SVG / pseudo-element / fence outputs go through other
    // renderer overrides above — they are NEVER produced as `html`
    // tokens, so this override has zero impact on them.
    html(token) {
      const t = token as { text?: string; raw?: string };
      return escapeHtml(t.text ?? t.raw ?? '');
    },
    code(token) {
      const lang = (token.lang ?? '').trim();
      // The original fenced-block source. Stashed as data-source on
      // each emitted block so the help window can offer "insert this"
      // even on blocks whose output (table / SVG / math placeholder)
      // doesn't preserve the markdown form.
      const raw = token.raw ?? '';
      // For every captionable block we extract a `"…"` quoted caption
      // via parseFenceInfo, then wrap the rendered block in a `<figure>`
      // with an auto-numbered `<figcaption>` (Algorithme N / Figure N /
      // Tableau N / Listing N). Bare-words after the language tag stay
      // available as positional `args` (e.g. `chart bar`, `tree svg`).
      const info = parseFenceInfo(lang);
      // ```math — display math (GitHub-style alias for $$…$$). Emits the
      // same placeholder div that the mathBlock extension below uses;
      // MathJax replaces it with an SVG later. Optionally captioned
      // (`` ```math "Cauchy-Schwarz" \label{eq:cs} `` ` `) — the
      // figure wrapper lets the equation be referenced by `\ref{}`.
      if (lang === 'math' || lang.startsWith('math ')) {
        // Body may carry a `\label{eq:…}` (numbered equation, same as
        // `$$…$$`) and / or the fence info may carry a caption +
        // `\label{fig:…}` (figure wrapper). The two label kinds
        // coexist independently.
        const block = renderMathPlaceholder(token.text);
        return injectSource(
          withCaption('figure', info.caption, block, info.label),
          raw,
        );
      }
      if (lang === 'csv' || lang.startsWith('csv ')) {
        return injectSource(
          withCaption('table', info.caption, renderDataTable(token.text, ','), info.label),
          raw,
        );
      }
      if (lang === 'tsv' || lang.startsWith('tsv ')) {
        return injectSource(
          withCaption('table', info.caption, renderDataTable(token.text, '\t'), info.label),
          raw,
        );
      }
      // ```inference (Label) — premises / dashes / conclusion. The
      // info string after `inference` is the optional rule label.
      if (lang === 'inference' || lang.startsWith('inference ')) {
        const labelMatch = /^inference\s*(.*)$/.exec(lang);
        const label = labelMatch ? (labelMatch[1] ?? '').trim() : '';
        return injectSource(renderInference(token.text, label), raw);
      }
      // ```chart <type> "Caption" [y-min=… y-max=… y-ref=… y-scale=log] —
      // chart has its own quote-aware info parser (the generic one would
      // mistake a `y-ref` label for the caption). Caption is uniform with
      // the other figure-like blocks (Figure N: …).
      if (lang === 'chart' || lang.startsWith('chart ')) {
        const ci = parseChartInfo(lang);
        return injectSource(
          withCaption(
            'figure',
            ci.caption,
            renderChart(token.text, ci.type, ci.options),
            ci.label,
          ),
          raw,
        );
      }
      // ```mosaic "Caption" — image wall (justified gallery). The body is
      // one Markdown image per line; the rows are packed in an async pass
      // (mosaic measures intrinsic ratios). Captioned like the other figures.
      if (lang === 'mosaic' || lang.startsWith('mosaic ')) {
        const mi = parseMosaicInfo(lang);
        return injectSource(
          withCaption(
            'figure',
            mi.caption,
            renderMosaic(token.text, mi.options),
            mi.label,
          ),
          raw,
        );
      }
      // ```ebnf — W3C EBNF parsed into a railroad / syntax diagram
      // per production. Pure SVG output, embedded as-is.
      if (lang === 'ebnf' || lang.startsWith('ebnf ')) {
        return injectSource(
          withCaption('figure', info.caption, renderEbnfBlock(token.text), info.label),
          raw,
        );
      }
      // ```category — declarative commutative-diagram DSL (CD-SPEC).
      // Parsed + typechecked in @orlarey/blocks, then rendered as a
      // native SVG by default; when no acceptable grid layout is found
      // it falls back to a Mermaid `graph` that piggybacks on the
      // existing mermaid pipeline. Parse / typecheck errors render in
      // their own red error block, like math-error / mermaid-error.
      if (lang === 'category' || lang.startsWith('category ')) {
        const block = renderCategory(token.text, lang);
        return injectSource(
          withCaption('figure', info.caption, block, info.label),
          raw,
        );
      }
      // ```bda — Block-Diagram Algebra (à la Faust). One expression per
      // block, rendered as a left-to-right Faust-style circuit (boxes,
      // wires, fan-outs / fan-ins, recursion loop with the right-hand
      // block drawn mirrored). Parse / typecheck errors render in the
      // standard red error block.
      if (lang === 'bda' || lang.startsWith('bda ')) {
        return injectSource(
          withCaption('figure', info.caption, renderBda(token.text, lang), info.label),
          raw,
        );
      }
      // ```adt — algebraic-data-type definitions in BNF-ish form
      // (LHS ::= Ctor(args) | …), typeset with aligned `|` and
      // constructor highlighting. Distinct from ebnf because the
      // intent is type definition rather than grammar.
      if (lang === 'adt' || lang.startsWith('adt ')) {
        return injectSource(
          withCaption('listing', info.caption, renderAdtBlock(token.text), info.label),
          raw,
        );
      }
      // ```diff — unified-diff text with per-line green / red /
      // grey coloration for added / removed / context lines.
      if (lang === 'diff' || lang.startsWith('diff ')) {
        return injectSource(
          withCaption('listing', info.caption, renderDiffBlock(token.text), info.label),
          raw,
        );
      }
      // ```tree [svg] — indent-based outline rendered as either a
      // Unicode box-drawing tree (default — file structures, code
      // hierarchies) or a top-down SVG diagram (`svg` keyword —
      // syntax trees, parser derivations).
      if (lang === 'tree' || lang.startsWith('tree ')) {
        const mode = info.args.includes('svg') ? 'svg' : 'unicode';
        return injectSource(
          withCaption(
            'figure',
            info.caption,
            renderTreeBlock(token.text, mode),
            info.label,
          ),
          raw,
        );
      }
      // ```algorithm "Caption" — pseudocode with auto-numbered caption,
      // line numbers, and bolded keywords (for / while / if / return…).
      if (lang === 'algorithm' || lang.startsWith('algorithm ')) {
        return injectSource(
          withCaption('algorithm', info.caption, renderAlgorithmBlock(token.text), info.label),
          raw,
        );
      }
      // ```demo "Caption" — side-by-side teaching block. The body is
      // arbitrary Markdown; markpage emits TWO panes: the literal source
      // (syntax-highlighted as Markdown) on the left, and the same source
      // parsed as Markdown on the right. Lets a slide present a feature
      // alongside its visible syntax without writing the source twice.
      // Default zoom is `auto` (binary-search the largest zoom that fits
      // in slides mode; CSS default outside slides mode). A positional
      // arg overrides: ```demo 0.7 or ```demo zoom=0.7 for an explicit
      // numeric zoom.
      if (lang === 'demo' || lang.startsWith('demo ')) {
        return injectSource(
          withCaption('figure', info.caption, renderDemoBlock(token.text, info.args), info.label),
          raw,
        );
      }
      // ```sender / ```recipient — paired letterhead blocks for invoices,
      // devis, courriers, propositions commerciales. Each emits a
      // standalone `<div class="letterhead letterhead-{kind}">`; a
      // downstream DOM pass (`groupLetterheads`) wraps consecutive
      // siblings in a flex container so they sit side-by-side. The
      // info-string caption (`"Custom"`) overrides the default label
      // ("Émetteur" / "Destinataire").
      if (lang === 'sender' || lang.startsWith('sender ')) {
        return injectSource(
          renderLetterhead('sender', token.text, info.args),
          raw,
        );
      }
      if (lang === 'recipient' || lang.startsWith('recipient ')) {
        return injectSource(
          renderLetterhead('recipient', token.text, info.args),
          raw,
        );
      }
      // ```signature — right-aligned closing block for letters, typically
      // image + name + title at the end of the doc. Same body syntax as
      // sender / recipient (inline **bold**, *italic*, [text](url),
      // ![alt](url) rendered via the local formatter). CSS pushes the
      // block to the right column via margin-left: auto and protects it
      // from page splits with break-inside: avoid.
      if (lang === 'signature' || lang.startsWith('signature ')) {
        return injectSource(
          renderLetterhead('signature', token.text, info.args),
          raw,
        );
      }
      // ```header / ```footer — running content for the page margin
      // boxes (top / bottom band, 3 slots: left | center | right).
      // Substitutions: {page}, {pages}, {date}. The handler emits an
      // invisible <style> with @page rules; paged.js applies them at
      // layout time. Cascade order means the last fence in source wins
      // for any given band (Phase 1). See SPEC §26.
      if (lang === 'header' || lang.startsWith('header ')) {
        return injectSource(
          renderPageRunning('header', token.text, info.args),
          raw,
        );
      }
      if (lang === 'footer' || lang.startsWith('footer ')) {
        return injectSource(
          renderPageRunning('footer', token.text, info.args),
          raw,
        );
      }
      // Programming-language fences — highlight via highlight.js
      // (curated subset registered in src/highlight.ts). Unknown
      // languages fall through to marked's plain monospace block.
      // A `"caption"` may follow the language tag for a Listing N
      // caption (e.g. ```python "Helpers" `).
      const baseLang = lang.split(/\s+/)[0] ?? '';
      if (baseLang !== '' && isKnownLanguage(baseLang)) {
        return injectSource(
          withCaption(
            'listing',
            info.caption,
            highlightCode(token.text, baseLang),
            info.label,
          ),
          raw,
        );
      }
      return false;
    },
    // Heading renderer override: when the heading source contains
    // `\label{sec:foo}`, emit `<hN id="sec-foo">` so `\ref{sec:foo}`
    // can scroll/jump there. The label itself is hidden by the
    // labelMark inline extension. Everything else falls through to
    // marked's default heading rendering shape.
    heading(token) {
      const t = token as Tokens.Heading;
      // The labelMark inline extension renders `\label{}` as empty, but
      // the text token before it keeps its trailing space — trim so the
      // heading doesn't end with a dangling space before `</hN>`.
      const text = this.parser.parseInline(t.tokens).trimEnd();
      const labelKey =
        (/\\label\{([^}\n]+)\}/.exec(t.raw ?? '') ?? [, ''])[1] ?? '';
      const idAttr =
        labelKey !== '' ? ` id="${escapeHtml(anchorId('section', labelKey))}"` : '';
      return `<h${t.depth}${idAttr}>${text}</h${t.depth}>\n`;
    },
  },
  // Hooks for footnote + citation bookkeeping. preprocess wipes both
  // registries so a new parse doesn't inherit state from the previous
  // one (preview and print run separate parses on the same module).
  // postprocess appends the footnotes section then the references
  // section if anything was referenced.
  hooks: {
    preprocess(src) {
      if (inEndnotesRender) return src;
      footnoteDefs.clear();
      footnoteSeen.length = 0;
      citationDefs.clear();
      citationSeen.length = 0;
      styleBlockCounter = 0;
      resetCaptions();
      // Pre-scan the whole source so `\ref{}` can resolve forward refs
      // to labels that appear later in the doc. Populates the registry
      // before any rendering happens.
      resetRefs();
      prescanLabels(src);
      // Register footnote defs up front so refs inside def-lists / citation
      // bodies (which inline-parse during block tokenisation) still resolve.
      prescanFootnoteDefs(src);
      return src;
    },
    postprocess(html) {
      if (inEndnotesRender) return html;
      if (footnoteSeen.length === 0 && citationSeen.length === 0) return html;
      inEndnotesRender = true;
      try {
        let out = html;
        if (footnoteSeen.length > 0) {
          const items = footnoteOrder()
            .map((id) => {
              const content = footnoteDefs.get(id) ?? '';
              // Inline-parse the body so users can use **bold**,
              // $math$, links, etc. inside their footnotes.
              const inlineHtml = marked.parseInline(content) as string;
              const idEsc = escapeHtml(id);
              return `<li id="fn-${idEsc}">${inlineHtml} <a href="#fnref-${idEsc}" class="footnote-back" aria-label="Retour à l'appel de note">↩</a></li>`;
            })
            .join('');
          out += `\n<section class="footnotes" role="doc-endnotes"><hr><ol>${items}</ol></section>\n`;
        }
        if (citationSeen.length > 0) {
          const items = citationSeen
            .map((id) => {
              const content = citationDefs.get(id) ?? '';
              const inlineHtml = marked.parseInline(content) as string;
              const idEsc = escapeHtml(id);
              return `<li id="cite-${idEsc}">${inlineHtml} <a href="#citeref-${idEsc}" class="citation-back" aria-label="Retour à l'appel de citation">↩</a></li>`;
            })
            .join('');
          out += `\n<section class="references" role="doc-bibliography"><h2>References</h2><ol>${items}</ol></section>\n`;
        }
        return out;
      } finally {
        inEndnotesRender = false;
      }
    },
  },
  extensions: [
    {
      name: 'mathBlock',
      level: 'block',
      start(src: string) {
        // Position of `$$` at the start of input or right after a
        // newline, optionally followed by trailing spaces/tabs before
        // the line break. Ignores `$$` mid-line (inside code spans).
        if (/^\$\$[ \t]*\n/.test(src) || MATH_BLOCK_LINE_RE.test(src)) return 0;
        const m = /\n\$\$[ \t]*\n/.exec(src);
        // The one-line form, at the start of a later line.
        const lines = /\n(?=\$\$(?![ \t]*\n)(?!\$)(?:\\.|[^$\n])+?\$\$[ \t]*(?:\n|$))/.exec(src);
        const at = [m, lines].filter((x): x is RegExpExecArray => x !== null).map((x) => x.index + 1);
        return at.length === 0 ? undefined : Math.min(...at);
      },
      tokenizer(src: string) {
        const match = MATH_BLOCK_RE.exec(src) ?? MATH_BLOCK_LINE_RE.exec(src);
        if (!match) return undefined;
        const token: MathBlockToken = {
          type: 'mathBlock',
          raw: match[0],
          text: (match[1] ?? '').trim(),
        };
        return token as unknown as Tokens.Generic;
      },
      // Renderer emits a placeholder element. Body labels + tag
      // injection handled by the shared `renderMathPlaceholder` helper.
      renderer(token) {
        const t = token as unknown as MathBlockToken;
        return injectSource(renderMathPlaceholder(t.text), t.raw);
      },
    },
    {
      name: 'admonition',
      level: 'block',
      start(src: string) {
        if (/^:{3,}[ \t]+/.test(src)) return 0;
        const m = /\n:{3,}[ \t]+/.exec(src);
        return m === null ? undefined : m.index + 1;
      },
      tokenizer(src: string) {
        const open = ADMONITION_OPEN_RE.exec(src);
        if (!open) return undefined;
        const n = (open[1] ?? '').length; // fence length: close must match it
        const klass = (open[2] ?? '').toLowerCase();
        const info = parseAdmonitionInfo(open[3] ?? '');
        // Find the closing fence — a line of exactly `n` bare colons. Allow an
        // empty body (close right after the opening line).
        const rest = src.slice(open[0].length);
        const close = `:{${n}}[ \\t]*`;
        let inner = '';
        let rawLen = 0;
        const emptyMatch = new RegExp(`^${close}(?=\\n|$)`).exec(rest);
        if (emptyMatch) {
          rawLen = open[0].length + emptyMatch[0].length;
        } else {
          const bodyMatch = new RegExp(`^([\\s\\S]*?)\\n${close}(?=\\n|$)`).exec(rest);
          if (!bodyMatch) return undefined; // unterminated → not an admonition
          inner = bodyMatch[1] ?? '';
          rawLen = open[0].length + bodyMatch[0].length;
        }
        // Recurse into the body so nested Markdown (paragraphs, lists, math,
        // and nested `:::` blocks with fewer colons) is parsed normally.
        const tokens: Tokens.Generic[] = [];
        this.lexer.blockTokens(inner, tokens);
        const token: AdmonitionToken = {
          type: 'admonition',
          raw: src.slice(0, rawLen),
          klass,
          customTitle: info.title,
          attrs: info.attrs,
          tokens,
        };
        return token as unknown as Tokens.Generic;
      },
      renderer(token) {
        const t = token as unknown as AdmonitionToken;
        // `::: toc+` is an augmented table of contents: the body is a
        // (possibly nested) list of "title — intention" entries. We render
        // a plain TOC (titles only; intentions are a draft concern, dropped
        // here — TOC-PLUS-SPEC §4). hrefs are wired later by linkTocPlus()
        // in preview-paginated.ts, which matches titles to real headings.
        if (t.klass === 'toc+') {
          return injectSource(renderTocPlus(t.tokens), t.raw);
        }
        // `::: style` — local typographic overrides on its recursive markdown
        // body (STYLE-SPEC). Allowlist → validated inline CSS; the body
        // inherits via the cascade.
        if (t.klass === 'style') {
          const decls = cssFromStyleAttrs(t.attrs);
          const body = this.parser.parse(t.tokens);
          if (!decls) return injectSource(`<div class="mp-style">${body}</div>\n`, t.raw);
          // Scope the (validated) declarations to the block AND all its
          // descendants with !important, so an explicit local override wins over
          // element-level rules — e.g. a paragraph's justified text-align or a
          // heading's own size. Only the properties the author set are forced;
          // nested `::: style` (later in source order) overrides this one.
          const id = `mp-style-${(styleBlockCounter += 1)}`;
          const important = decls
            .split(';')
            .filter(Boolean)
            .map((d) => `${d} !important`)
            .join(';');
          const rule = `<style>.${id},.${id} *{${important}}</style>`;
          return injectSource(`<div class="mp-style ${id}">${rule}${body}</div>\n`, t.raw);
        }
        // `::: background` — a page backdrop minipage (BACKGROUND-SPEC). Emitted
        // as a hidden, zero-height sentinel that stays in the flow (so it lands
        // on a page); applyBackgrounds() then clones it into each page of its
        // run (cascade) after pagination.
        if (t.klass === 'background') {
          const spec = parseBackgroundAttrs(t.attrs);
          const body = this.parser.parse(t.tokens);
          // Inline height:0 so paged.js lays it out as a zero-height marker (no
          // flow box, no fragmentation) — applyBackgrounds reads it post-layout.
          return injectSource(
            `<div class="mp-bg" data-bg="${escapeHtml(JSON.stringify(spec))}"` +
              ` style="display:block;height:0;overflow:hidden" aria-hidden="true">${body}</div>\n`,
            t.raw,
          );
        }
        // `::: columns` is a layout container, not a callout: split the
        // body into columns at top-level `---` (`hr`) separators and lay
        // them out in a CSS grid (`.columns-block` rule in pagedCss).
        // N separator-delimited groups → N equal columns; no `---` → a
        // single column (harmless). Empty groups (a stray leading /
        // trailing `---`) are dropped so the count stays intuitive.
        if (t.klass === 'columns') {
          const groups: Tokens.Generic[][] = [];
          let current: Tokens.Generic[] = [];
          groups.push(current);
          for (const tok of t.tokens) {
            if (tok.type === 'hr') {
              current = [];
              groups.push(current);
            } else {
              current.push(tok);
            }
          }
          const filled = groups.filter((g) =>
            g.some((tk) => tk.type !== 'space'),
          );
          const cols = (filled.length ? filled : [[]])
            .map((toks) => `<div class="column">${this.parser.parse(toks)}</div>`)
            .join('');
          return injectSource(
            `<div class="columns-block" style="--columns-count:${Math.max(filled.length, 1)}">${cols}</div>\n`,
            t.raw,
          );
        }
        const klass = escapeHtml(t.klass);
        const defaultLabel = ADMONITION_LABELS[t.klass];
        let titleHtml = '';
        if (t.customTitle && defaultLabel) {
          // Known class with custom title: combine them — "Théorème — Pythagore".
          titleHtml = `<div class="admonition-title">${escapeHtml(defaultLabel)} — ${escapeHtml(t.customTitle)}</div>`;
        } else if (t.customTitle) {
          titleHtml = `<div class="admonition-title">${escapeHtml(t.customTitle)}</div>`;
        } else if (defaultLabel) {
          titleHtml = `<div class="admonition-title">${escapeHtml(defaultLabel)}</div>`;
        }
        const body = this.parser.parse(t.tokens);
        return injectSource(
          `<div class="admonition admonition-${klass}">${titleHtml}<div class="admonition-body">${body}</div></div>\n`,
          t.raw,
        );
      },
      childTokens: ['tokens'],
    },
    {
      name: 'footnoteDef',
      level: 'block',
      start(src: string) {
        if (/^\[\^[^\]\n]+\]:/.test(src)) return 0;
        const m = /\n\[\^[^\]\n]+\]:/.exec(src);
        return m === null ? undefined : m.index + 1;
      },
      tokenizer(src: string) {
        // Single-line definition for v1: `[^id]: content`. Pandoc also
        // allows multi-paragraph defs with 4-space-indented continuations;
        // we'll add that if a real document needs it.
        const match = /^\[\^([^\]\n]+)\]:[ \t]*(.+)/.exec(src);
        if (!match) return undefined;
        const id = match[1] ?? '';
        const content = (match[2] ?? '').trim();
        footnoteDefs.set(id, content);
        // Expose id + pre-parsed inline tokens on the token itself, so
        // non-HTML consumers (e.g. the LaTeX exporter) can inline the
        // body into `\footnote{…}` without re-parsing. The HTML
        // renderer keeps using the global `footnoteDefs` map.
        const tokens: Tokens.Generic[] = [];
        this.lexer.inlineTokens(content, tokens);
        return {
          type: 'footnoteDef',
          raw: match[0],
          id,
          tokens,
        };
      },
      // Defs don't render in place — they're collected and emitted at
      // the end of the document via the postprocess hook.
      renderer() {
        return '';
      },
    },
    {
      // Pandoc-style trailing class attribute on images:
      // `![alt](url){.classname}`. The §9.7.5 use case is the
      // `{.margin}` class that drops the image into the outer gutter
      // (rendered alongside sidenotes by the pagedCss rule). The
      // syntax also accepts multiple classes — `{.foo .bar}` — but
      // an `#id` slot is reserved for a later phase.
      // Must precede the default image tokenizer so this extension
      // wins on the matching pattern; marked tries custom inline
      // extensions before the built-in ones, which is what we want.
      name: 'imageAttrs',
      level: 'inline',
      start(src: string) {
        const m = /!\[/.exec(src);
        return m === null ? undefined : m.index;
      },
      tokenizer(src: string) {
        // ![alt](url){.cls1 .cls2 …}
        // alt may be empty (drag-dropped images); url stops at the
        // first ')'; class list is one-or-more `.name` separated by
        // whitespace.
        const match =
          /^!\[([^\]\n]*)\]\(([^)\n]+)\)\{(\.[A-Za-z][\w-]*(?:\s+\.[A-Za-z][\w-]*)*)\}/.exec(
            src,
          );
        if (!match) return undefined;
        const classes = (match[3] ?? '')
          .split(/\s+/)
          .map((c) => c.replace(/^\./, ''))
          .filter((c) => c !== '')
          .join(' ');
        const token: ImageAttrsToken = {
          type: 'imageAttrs',
          raw: match[0],
          alt: match[1] ?? '',
          href: match[2] ?? '',
          classes,
        };
        return token as unknown as Tokens.Generic;
      },
      renderer(token) {
        const t = token as unknown as ImageAttrsToken;
        return `<img alt="${escapeHtml(t.alt)}" src="${escapeHtml(t.href)}" class="${escapeHtml(t.classes)}">`;
      },
    },
    {
      name: 'footnoteRef',
      level: 'inline',
      start(src: string) {
        const m = /\[\^/.exec(src);
        return m === null ? undefined : m.index;
      },
      tokenizer(src: string) {
        const match = /^\[\^([^\]\n]+)\]/.exec(src);
        if (!match) return undefined;
        const id = match[1] ?? '';
        // Refs to undefined ids fall through to default Markdown
        // (rendered as literal `[^id]` text). Avoids surprising "blank"
        // numbers when a user typos an id.
        if (!footnoteDefs.has(id)) return undefined;
        const isFirst = !footnoteSeen.includes(id);
        if (isFirst) footnoteSeen.push(id);
        const token: FootnoteRefToken = {
          type: 'footnoteRef',
          raw: match[0],
          id,
          isFirst,
        };
        return token as unknown as Tokens.Generic;
      },
      renderer(token) {
        const t = token as unknown as FootnoteRefToken;
        const num = footnoteOrder().indexOf(t.id) + 1;
        const idEsc = escapeHtml(t.id);
        // Only the first reference carries the back-link target id —
        // a footnote referenced N times shouldn't generate N elements
        // with the same DOM id.
        const idAttr = t.isFirst ? ` id="fnref-${idEsc}"` : '';
        const sup = `<sup class="footnote-ref"><a href="#fn-${idEsc}"${idAttr}>${num}</a></sup>`;
        // §9.7 — emit the body INLINE as a <span class="sidenote">
        // adjacent to the FIRST occurrence of each footnote ref.
        // Subsequent occurrences only get the <sup> superscript (a
        // back-pointer to the same note); duplicating the sidenote
        // span would clash on the DOM id and double the visible
        // note in 'side' mode.
        // The pagedCss rule for `.sidenote` shows or hides this span
        // based on `notes.position`:
        //   - 'foot' / 'end' (default): the section.footnotes at the
        //     document tail is visible, the sidenote is `display: none`.
        //   - 'side': the section.footnotes is hidden, the sidenote
        //     is positioned absolute in the outer gutter at the
        //     anchor's line. Tufte-CSS approach.
        // Body is rendered with the inEndnotesRender guard so the
        // inner parseInline doesn't wipe our footnote/citation
        // registries via the preprocess hook.
        if (!t.isFirst) return sup;
        const body = footnoteDefs.get(t.id) ?? '';
        let inlineBody = '';
        // RESTORE, never reset: inside a ```demo block the inner parse already
        // runs with the flag up, and resetting it here let that inner parse's
        // postprocess append a second notes section — every note twice, with
        // duplicate ids, in the continuous view and in 'end' mode.
        const wasInEndnotes = inEndnotesRender;
        inEndnotesRender = true;
        try {
          inlineBody = marked.parseInline(body) as string;
        } finally {
          inEndnotesRender = wasInEndnotes;
        }
        // Prepend the note number as a small <sup class="sidenote-num">
        // — visible in 'side' mode (Tufte sidenote convention: number
        // appears both as the in-body anchor AND at the start of the
        // sidenote body), hidden in 'foot' mode (paged.js generates its
        // own ::footnote-marker for floated notes).
        const sidenote = `<span class="sidenote" id="sn-${idEsc}"><sup class="sidenote-num">${num}</sup>${inlineBody}</span>`;
        return sup + sidenote;
      },
    },
    {
      // Pandoc-lite citation definition: `[@key]: text`. Same shape
      // as footnoteDef but a different sigil — keys are restricted to
      // BibTeX-friendly chars `[A-Za-z0-9_:.-]` to keep the reference
      // syntax unambiguous in prose.
      name: 'citationDef',
      level: 'block',
      start(src: string) {
        if (/^\[@[\w:.-]+\]:/.test(src)) return 0;
        const m = /\n\[@[\w:.-]+\]:/.exec(src);
        return m === null ? undefined : m.index + 1;
      },
      tokenizer(src: string) {
        const match = /^\[@([\w:.-]+)\]:[ \t]*(.+)/.exec(src);
        if (!match) return undefined;
        const id = match[1] ?? '';
        const content = (match[2] ?? '').trim();
        citationDefs.set(id, content);
        const tokens: Tokens.Generic[] = [];
        this.lexer.inlineTokens(content, tokens);
        return {
          type: 'citationDef',
          raw: match[0],
          id,
          tokens,
        };
      },
      // Defs don't render in place — collected and emitted in the
      // References section via the postprocess hook.
      renderer() {
        return '';
      },
    },
    {
      // Pandoc-lite citation reference: `[@key]`. Renders as a `[N]`
      // square-bracketed link to the References entry. Numbering
      // follows order of first appearance, like footnotes.
      name: 'citationRef',
      level: 'inline',
      start(src: string) {
        const m = /\[@/.exec(src);
        return m === null ? undefined : m.index;
      },
      tokenizer(src: string) {
        const match = /^\[@([\w:.-]+)\]/.exec(src);
        if (!match) return undefined;
        const id = match[1] ?? '';
        // Undefined ids fall through to default Markdown so a typo
        // doesn't silently turn into a blank `[N]`.
        if (!citationDefs.has(id)) return undefined;
        const isFirst = !citationSeen.includes(id);
        if (isFirst) citationSeen.push(id);
        const token: CitationRefToken = {
          type: 'citationRef',
          raw: match[0],
          id,
          isFirst,
        };
        return token as unknown as Tokens.Generic;
      },
      renderer(token) {
        const t = token as unknown as CitationRefToken;
        const num = citationSeen.indexOf(t.id) + 1;
        const idEsc = escapeHtml(t.id);
        const idAttr = t.isFirst ? ` id="citeref-${idEsc}"` : '';
        return `<span class="citation-ref"><a href="#cite-${idEsc}"${idAttr}>[${num}]</a></span>`;
      },
    },
    {
      name: 'defList',
      level: 'block',
      // Cheap pre-check: a `:` at the start of a line, preceded by
      // anything that isn't itself a `:` line. The full validation
      // happens in the tokenizer below — here we just want to skip
      // ahead efficiently.
      start(src: string) {
        if (/^[^\n:][^\n]*\n:[ \t]+/.test(src)) return 0;
        const m = /\n[^\n:][^\n]*\n:[ \t]+/.exec(src);
        return m === null ? undefined : m.index + 1;
      },
      tokenizer(src: string) {
        const parsed = parseDefListBlock(src);
        if (!parsed) return undefined;
        const items: DefListItem[] = parsed.pairs.map((pair) => ({
          termTokens: this.lexer.inlineTokens(pair.term),
          defsTokens: pair.defs.map((d) => this.lexer.inlineTokens(d)),
        }));
        const token: DefListToken = {
          type: 'defList',
          raw: parsed.raw,
          items,
        };
        return token as unknown as Tokens.Generic;
      },
      renderer(token) {
        const t = token as unknown as DefListToken;
        const parts: string[] = ['<dl>'];
        for (const item of t.items) {
          parts.push(`<dt>${this.parser.parseInline(item.termTokens)}</dt>`);
          for (const defTokens of item.defsTokens) {
            parts.push(`<dd>${this.parser.parseInline(defTokens)}</dd>`);
          }
        }
        parts.push('</dl>\n');
        return parts.join('');
      },
    },
    {
      name: 'mathInline',
      level: 'inline',
      start(src: string) {
        const idx = src.indexOf('$');
        return idx === -1 ? undefined : idx;
      },
      tokenizer(src: string) {
        const display = MATH_INLINE_DISPLAY_RE.exec(src);
        const match = display ?? MATH_INLINE_RE.exec(src);
        if (!match) return undefined;
        const body = (match[1] ?? '').trim();
        if (body === '') return undefined;
        const text = display ? `\\displaystyle ${body}` : body;
        const token: MathInlineToken = {
          type: 'mathInline',
          raw: match[0],
          text,
        };
        return token as unknown as Tokens.Generic;
      },
      renderer(token) {
        const t = token as unknown as MathInlineToken;
        const escaped = escapeHtml(t.text);
        return `<span class="math-inline" data-math="${escaped}"></span>`;
      },
    },
    {
      // `\label{key}` — invisible label marker. The actual registration
      // happens in the preprocess hook's pre-scan (so forward refs
      // work); the inline extension just suppresses the visible text.
      name: 'labelMark',
      level: 'inline',
      start(src: string) {
        const m = /\\label\{/.exec(src);
        return m === null ? undefined : m.index;
      },
      tokenizer(src: string) {
        const match = /^\\label\{([^}\n]+)\}/.exec(src);
        if (!match) return undefined;
        return {
          type: 'labelMark',
          raw: match[0],
          key: match[1] ?? '',
        };
      },
      renderer() {
        return '';
      },
    },
    {
      // `\ref{key}` — cross-reference to a labeled target. Resolves
      // via the registry populated by the pre-scan; unknown keys
      // render as a visible red `[?]` so typos are spotted at proof
      // time, not at print time.
      name: 'refMark',
      level: 'inline',
      start(src: string) {
        const m = /\\ref\{/.exec(src);
        return m === null ? undefined : m.index;
      },
      tokenizer(src: string) {
        const match = /^\\ref\{([^}\n]+)\}/.exec(src);
        if (!match) return undefined;
        return {
          type: 'refMark',
          raw: match[0],
          key: (match[1] ?? '').trim(),
        };
      },
      renderer(token) {
        const t = token as unknown as { key: string };
        const entry = resolveRef(t.key);
        if (!entry) {
          const keyEsc = escapeHtml(t.key);
          return `<span class="xref-broken" title="référence inconnue: ${keyEsc}">[?]</span>`;
        }
        const href = escapeHtml(`#${anchorId(entry.kind, t.key)}`);
        return `<a class="xref" href="${href}">${escapeHtml(entry.text)}</a>`;
      },
    },
  ],
});

/**
 * Purpose: Thread the original fenced-block markdown into the first tag of `html`.
 * How: Insert a `data-source="<escaped raw>"` attribute via a single regex on `<\w+`.
 */
// `renderCategory` / `renderBda` now live in @orlarey/blocks (imported above).

/**
 * Purpose: Render a `demo` block — show the source markdown on one side
 *   and its rendered output on the other, side-by-side. Saves the user
 *   from writing the same snippet twice (once as a `markdown` code
 *   fence for display, once as the actual fence for rendering).
 * How: Highlight the body as Markdown for the source pane; re-enter
 *   `marked.parse` on the body for the rendered pane. The re-entrant
 *   parse runs with `inEndnotesRender = true` so the preprocess/
 *   postprocess hooks no-op — that keeps the outer doc's footnote and
 *   citation registries (and label pre-scan) intact while the inner
 *   content is processed. Compteurs de captions partagés volontairement
 *   avec le doc parent (les blocs captionnés intérieurs se numérotent
 *   dans la suite logique du doc).
 */
function renderDemoBlock(source: string, args: string[] = []): string {
  const sourceHtml = highlightCode(source, 'markdown');
  const wasInEndnotes = inEndnotesRender;
  inEndnotesRender = true;
  let renderedHtml: string;
  try {
    renderedHtml = marked.parse(source, { async: false }) as string;
  } finally {
    inEndnotesRender = wasInEndnotes;
  }
  const zoom = parseDemoZoom(args);
  let attrs = '';
  if (typeof zoom === 'number') {
    attrs = ` style="zoom: ${zoom}"`;
  } else {
    // `auto` is the default: an explicit `auto` keyword, or no zoom
    // arg at all. The marker triggers the slides-mode pre-pagination
    // measurement pass in preview-paginated.ts. Outside slides mode
    // it's inert and the CSS default zoom applies.
    attrs = ` data-auto-zoom="1"`;
  }
  return (
    `<div class="demo-block"${attrs}>` +
    `<div class="demo-pane demo-pane-source"><pre><code class="language-markdown">${sourceHtml}</code></pre></div>` +
    `<div class="demo-pane demo-pane-rendered">${renderedHtml}</div>` +
    `</div>\n`
  );
}

/**
 * Purpose: Extract a zoom factor from the demo fence's positional args.
 * How: Accept a bare number (`demo 0.7`), a `zoom=X` key-value
 *   (`demo zoom=0.7`), or the keyword `auto` (positional or `zoom=auto`).
 *   Validate 0.1 ≤ zoom ≤ 2.0 for numeric forms. Returns null when no
 *   valid zoom is present — the caller treats that as the default
 *   (`auto`).
 */
function parseDemoZoom(args: string[]): number | 'auto' | null {
  for (const arg of args) {
    const kvMatch = /^zoom\s*=\s*(.+)$/i.exec(arg);
    const raw = kvMatch ? (kvMatch[1] ?? '') : arg;
    if (raw.toLowerCase() === 'auto') return 'auto';
    const n = Number(raw);
    if (Number.isFinite(n) && n >= 0.1 && n <= 2.0) return n;
  }
  return null;
}

/**
 * Purpose: Turn a display-math source into the `<div class="math-block">`
 *   placeholder, handling equation labels uniformly across `$$…$$` and
 *   ```math fences.
 * How: If the source has a `\label{eq:foo}` and the cross-ref registry
 *   resolved it (pre-scan populated the number), strip the label and
 *   inject `\tag{N}` so MathJax renders the number on the right; also
 *   emit `id="eq-foo"` on the wrapper so `\ref{eq:foo}` jumps here.
 */
function renderMathPlaceholder(source: string): string {
  const labelKey = (/\\label\{([^}\n]+)\}/.exec(source) ?? [, ''])[1] ?? '';
  let mathSrc = source;
  let idAttr = '';
  if (labelKey !== '') {
    const entry = resolveRef(labelKey);
    mathSrc = stripLabels(mathSrc);
    if (entry !== null) {
      mathSrc = `${mathSrc} \\tag{${entry.text}}`;
      idAttr = ` id="${escapeHtml(anchorId('equation', labelKey))}"`;
    }
  }
  const escaped = escapeHtml(mathSrc);
  return `<div class="math-block block-rigid" data-math="${escaped}"${idAttr}></div>\n`;
}

function injectSource(html: string, raw: string): string {
  const escaped = escapeHtml(raw);
  return html.replace(/<(\w+)/, `<$1 data-source="${escaped}"`);
}

/**
 * Purpose: Minimal HTML entity escape for `&`, `<`, `>`, `"`, `'`.
 * How: Sequential `replaceAll`.
 */
function escapeHtml(s: string): string {
  return s
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

// Renders an ```inference fenced block as a display-math `\dfrac{...}
// {...}` placeholder, picked up downstream by renderMathBlocks. The
// block is split on a "horizontal bar" line (3+ dashes, optionally
// padded), premises above, conclusion below. Multiple premises on a
// single line are separated by `;` (converted to `\quad` for spacing);
// premises spread across several lines are joined with `\quad` too.
//
// We do NOT pre-substitute ASCII shortcuts like `|-` → `\vdash`: the
// editor's ligature pass is enabled inside ```inference (an
// exception in inCodeContext, see editor-ligatures.ts), so the source
// arriving here already contains the Unicode operators (`⊢`, `→`,
// `⟦`, …). MathJax 3 with the textmacros / unicode packages renders
// these directly in math mode.
// Typography heuristic following the Gunter / Scott convention for
// semantics papers (e.g. Gunter, *Semantics of Programming Languages*,
// MIT Press, 1992):
//
//   Rule A — a single capital letter followed immediately by `⟦` or
//   `[[` is a **semantic function** : `E⟦e⟧` → `\mathcal{E}⟦e⟧`,
//   rendered in calligraphic.
//
//   Rule B — a letter (case-insensitive) followed by digits is a
//   variable with a numeric subscript: `e1` / `T2` → `e_{1}` /
//   `T_{2}`, rendered with proper subscript instead of as adjacent
//   letter+digit.
//
//   Rule C (context-aware) — any other multi-letter identifier (not
//   inside a LaTeX macro argument) is wrapped depending on bracket
//   depth:
//     - **Inside** Scott brackets `⟦…⟧` (or `[[…]]`) — this is
//       abstract-syntax territory, so the identifier is a
//       **constructor**: wrap in `\mathbf{}`.
//     - **Outside** brackets — this is the semantic / meta level, so
//       the identifier is a **function / auxiliary name**: wrap in
//       `\mathsf{}`.
//   LaTeX commands (`\Gamma`, `\vdash`, `\to`, `\quad`, …) are skipped
//   because the preceding `\` is detected; identifiers immediately
//   inside `\xxx{…}` are skipped because the preceding `{` is
//   detected (gives idempotency over our own output).
//
// Single capital letters (`A`, `B`, `T`, `Γ` via `\Gamma`, …) remain
// italic — the standard math convention for type / context / term
// variables in typing-rule notation.
/**
 * Purpose: Apply the Gunter/Scott typography heuristics to an inference rule body.
 * How: Rules A (`\mathcal`) and B (subscript) via two regex passes, then Rule C
 *   via `wrapIdentifiersByBracketContext`.
 */
function applyInferenceTypography(src: string): string {
  let s = src;
  s = s.replace(/(?<![\\{])\b([A-Z])(?=⟦|\[\[)/g, '\\mathcal{$1}');
  s = s.replace(/(?<![\\{])\b([A-Za-z])([0-9]+)\b/g, '$1_{$2}');
  return wrapIdentifiersByBracketContext(s);
}

/**
 * Purpose: Wrap multi-letter identifiers depending on Scott-bracket depth —
 *   `\mathbf{}` inside `⟦…⟧` (constructors), `\mathsf{}` outside (functions).
 * How: Left-to-right scan tracking bracket depth; skip LaTeX command names
 *   and identifiers immediately inside `{…}` for idempotency.
 */
function wrapIdentifiersByBracketContext(s: string): string {
  const IDENT_RE = /^[A-Za-z]{2,}\b/;
  let out = '';
  let i = 0;
  let bracketDepth = 0;
  while (i < s.length) {
    const c = s[i];
    if (c === '⟦') {
      bracketDepth += 1;
      out += c;
      i += 1;
      continue;
    }
    if (c === '⟧') {
      if (bracketDepth > 0) bracketDepth -= 1;
      out += c;
      i += 1;
      continue;
    }
    if (c === '[' && s[i + 1] === '[') {
      bracketDepth += 1;
      out += '[[';
      i += 2;
      continue;
    }
    if (c === ']' && s[i + 1] === ']') {
      if (bracketDepth > 0) bracketDepth -= 1;
      out += ']]';
      i += 2;
      continue;
    }
    // LaTeX command: consume the leading `\` plus its alphabetic
    // name so the name itself isn't treated as an identifier to wrap.
    if (c === '\\') {
      out += '\\';
      i += 1;
      while (i < s.length && /[A-Za-z]/.test(s[i] ?? '')) {
        out += s[i];
        i += 1;
      }
      continue;
    }
    const idMatch = IDENT_RE.exec(s.slice(i));
    if (idMatch) {
      const id = idMatch[0];
      const prev = i > 0 ? s[i - 1] : '';
      // Idempotency / safety: identifiers right after `\` (LaTeX
      // command continuation — unreachable here but defensive) or
      // `{` (already inside a macro argument like `\mathrm{Foo}`)
      // are passed through.
      if (prev === '\\' || prev === '{') {
        out += id;
        i += id.length;
        continue;
      }
      const wrap = bracketDepth > 0 ? '\\mathbf' : '\\mathsf';
      out += `${wrap}{${id}}`;
      i += id.length;
      continue;
    }
    out += c;
    i += 1;
  }
  return out;
}

/**
 * Purpose: Render an ```inference block as a display-math `\dfrac{P}{C}` placeholder.
 * How: Split on the `---` bar, join premises with `\quad`, apply typography,
 *   optionally append a parenthesised rule label, emit a `<div class="math-block">`.
 */
function renderInference(src: string, label: string): string {
  const lines = src.replaceAll(/\r\n?/g, '\n').split('\n');
  const barIndex = lines.findIndex((l) => /^\s*-{3,}\s*$/.test(l));
  if (barIndex === -1) {
    // No bar: treat the whole thing as a fallback display math block
    // so the user sees *something* instead of nothing.
    const fallback = escapeHtml(applyInferenceTypography(src.trim()));
    return `<div class="math-block block-rigid" data-math="${fallback}"></div>\n`;
  }
  const premiseLines = lines
    .slice(0, barIndex)
    .map((l) => l.trim())
    .filter((l) => l !== '');
  const conclusionLines = lines
    .slice(barIndex + 1)
    .map((l) => l.trim())
    .filter((l) => l !== '');
  const QUAD = String.raw` \quad `;
  const premises = applyInferenceTypography(
    premiseLines
      .flatMap((l) => l.split(';').map((s) => s.trim()).filter((s) => s !== ''))
      .join(QUAD),
  );
  const conclusion = applyInferenceTypography(conclusionLines.join(QUAD));
  let latex = String.raw`\dfrac{${premises}}{${conclusion}}`;
  if (label !== '') {
    // Strip surrounding parens/brackets if the user wrote them — the
    // renderer adds its own pair so the label always reads as a
    // parenthesised side note next to the bar.
    const stripped = label.replaceAll(/^[([{]\s*|\s*[)\]}]$/g, '').trim();
    if (stripped !== '') {
      latex += String.raw` \quad \textsf{(${stripped})}`;
    }
  }
  return `<div class="math-block block-rigid" data-math="${escapeHtml(latex)}"></div>\n`;
}

/**
 * Purpose: Turn a CSV/TSV block into the equivalent Markdown pipe table. CSV
 *   and TSV are only ways of ENTERING a table's data: rendered through the
 *   pipe-table path, they look exactly like a Markdown table and their cells
 *   take inline Markdown (`code`, *emphasis*, $math$, links) like one.
 * How: First non-empty row = header. The header is padded to the widest row,
 *   so a longer row loses no cell (GFM drops cells beyond the header's
 *   count); shorter rows get empty cells. A `|` in a cell is escaped, and a
 *   trailing backslash doubled so it cannot escape the next separator.
 */
export function dataTableToMarkdown(src: string, sep: string): string {
  const rows = src
    .replaceAll(/\r\n?/g, '\n')
    .split('\n')
    .filter((l) => l.trim() !== '')
    .map((l) => parseCsvLine(l, sep));
  if (rows.length === 0) return '';
  const cols = Math.max(...rows.map((r) => r.length));
  const cell = (c: string) =>
    c.trim().replaceAll('|', '\\|').replace(/\\$/, '\\\\') || ' ';
  const line = (r: string[]) =>
    `| ${Array.from({ length: cols }, (_, k) => cell(r[k] ?? '')).join(' | ')} |`;
  return [
    line(rows[0] ?? []),
    `|${' --- |'.repeat(cols)}`,
    ...rows.slice(1).map(line),
  ].join('\n');
}

/**
 * Purpose: Render a CSV/TSV fenced block as an HTML `<table>`, identical to a
 *   Markdown pipe table (see dataTableToMarkdown).
 * How: Re-enter `marked.parse` on the converted table with the endnotes guard
 *   up, like a ```demo block: the outer document's registries stay intact.
 */
function renderDataTable(src: string, sep: string): string {
  const md = dataTableToMarkdown(src, sep);
  if (md === '') return '';
  const wasInEndnotes = inEndnotesRender;
  inEndnotesRender = true;
  try {
    return marked.parse(md, { async: false }) as string;
  } finally {
    inEndnotesRender = wasInEndnotes;
  }
}

/**
 * Purpose: Consume a Pandoc-style definition list (Term / `:` Def / 4-space
 *   continuations) from the head of `src`.
 * How: Loop while we see a Term line followed by a `:` line; fold 4-space
 *   continuations into the current def; return raw consumed text + parsed pairs.
 */
//
// Format (Pandoc-style):
//   Term
//   :   Definition
//       continuation lines indented by 4+ spaces (or a tab)
//   :   Second definition for the same term
//
// Multiple defs per term, multiple consecutive term-pairs in the
// same dl block are supported. 4-space (or tab) indented lines
// after a `:` line are folded into the current definition as a soft
// line break (rendered like a wrapped paragraph). A blank line or
// any line that's neither a `:` line nor a continuation closes the
// dl.
function parseDefListBlock(
  src: string,
): { raw: string; pairs: { term: string; defs: string[] }[] } | null {
  const lines = src.split('\n');
  const pairs: { term: string; defs: string[] }[] = [];
  let i = 0;
  const CONT_RE = /^(?: {4}|\t)(.*)$/;
  while (i < lines.length) {
    const termLine = lines[i] ?? '';
    // Term: non-empty, doesn't start with `:`. Stop the loop on
    // anything else — we only consume contiguous pairs.
    if (termLine === '' || termLine.startsWith(':')) break;
    const defLine = lines[i + 1];
    if (defLine === undefined || !/^:[ \t]+/.test(defLine)) break;
    const defs: string[] = [defLine.replace(/^:[ \t]+/, '')];
    i += 2;
    while (i < lines.length) {
      const line = lines[i] ?? '';
      const contMatch = CONT_RE.exec(line);
      if (contMatch) {
        // Indented continuation: append to the current def. We
        // join with a space rather than a literal newline so the
        // inline lexer sees one flowing line — emphasis and other
        // span markers stitch across the hard wrap.
        defs[defs.length - 1] = `${defs.at(-1) ?? ''} ${(contMatch[1] ?? '').trim()}`;
        i += 1;
        continue;
      }
      if (/^:[ \t]+/.test(line)) {
        defs.push(line.replace(/^:[ \t]+/, ''));
        i += 1;
        continue;
      }
      break;
    }
    pairs.push({ term: termLine, defs });
  }
  if (pairs.length === 0) return null;
  const raw = lines.slice(0, i).join('\n');
  return { raw, pairs };
}

/**
 * Purpose: Parse one CSV/TSV line — minimal RFC-4180-ish, double-quoted fields
 *   with `""` escape, no embedded newlines.
 * How: Char-by-char state machine toggling on the quote / separator chars.
 */
function parseCsvLine(line: string, sep: string): string[] {
  const fields: string[] = [];
  let cur = '';
  let inQuote = false;
  for (let i = 0; i < line.length; i += 1) {
    const c = line[i];
    if (inQuote) {
      if (c === '"' && line[i + 1] === '"') {
        cur += '"';
        i += 1;
      } else if (c === '"') {
        inQuote = false;
      } else {
        cur += c;
      }
    } else if (c === '"' && cur.trim() === '') {
      // Opening quote at the start of a field. We allow whitespace
      // between the previous separator and the quote (CSVs from
      // spreadsheets often pad after the comma) and drop it so the
      // padding doesn't end up inside the parsed field.
      inQuote = true;
      cur = '';
    } else if (c === sep) {
      fields.push(cur.trim());
      cur = '';
    } else {
      cur += c;
    }
  }
  fields.push(cur.trim());
  return fields;
}
