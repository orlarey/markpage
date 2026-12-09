/********************************* category-svg.ts ***************************
 *
 * Purpose: Render a `category` AST as a native SVG — textbook-quality
 *   commutative diagram with objects placed on a grid such that every
 *   skeletal morphism becomes a strictly horizontal or vertical arrow.
 *   Implements CD-SPEC §7.A.
 * How: Three passes.
 *   1. `classifyEdges` — separate skeletal (true generators) / shortcut
 *      (declared morphisms that equal a composition) / induced (universal).
 *   2. `layoutOnGrid` — BFS with backtracking on the skeletal subgraph,
 *      scoring each complete layout by (skeletal edges satisfied, lines
 *      that don't cross objects, bounding-box compactness). Returns null
 *      when no acceptable layout is found — caller falls back to Mermaid.
 *   3. `emitSvg` — straight-line SVG: objects as plain text labels at
 *      grid positions, arrows as `<line>` from edge-of-text to
 *      edge-of-text, arrowheads via `<marker>`, edge labels at midpoint
 *      with perpendicular offset.
 *
 *******************************************************************************/

import type { CdAst, Morphism, Induced } from './category.js';

// All geometry in pixels at a 16 px base font-size. The SVG carries
// explicit width / height in px so the diagram retains its intrinsic
// scale next to body text; the outer wrapper's CSS lets it shrink on
// narrow pages.
const CELL = 64;
const PADDING = 16;
const FONT_PX = 14;
const LABEL_OFFSET = 6; // perpendicular distance from arrow to its label
const NODE_HALF_HEIGHT = 8; // half cap-height — used for edge endpoint trim
// Bounds of the `scale=` fence option.
const MIN_SCALE = 0.5;
const MAX_SCALE = 3;

interface Position {
  x: number;
  y: number;
}

interface Classification {
  skeletal: Morphism[];
  shortcut: Morphism[];
  induced: Induced[];
}

interface Layout {
  positions: Map<string, Position>;
  score: number;
}

// ---- Phase 1 — classify edges ------------------------------------------

/**
 * Purpose: Split declared morphisms into "skeletal" (true generators) and
 *   "shortcut" (a single morphism that equals a composition of length > 1
 *   in some equation, with no induced arrow in the composition).
 *   Induced arrows are passed through as their own bag.
 * How: A morphism `m` is a shortcut iff some equation has `m` on one
 *   side and a path of length ≥ 2 on the other AND no morphism in
 *   that path is induced. The induced exception matters for universal
 *   properties: e.g. in a pullback the equation `pi1 . u = f` (with `u`
 *   induced) is the universal property of `u`, NOT a shortcut for `f`.
 *   `f` stays skeletal (a primary cone arrow that should sit on the
 *   layout grid).
 */
export function classifyEdges(ast: CdAst): Classification {
  const inducedNames = new Set(ast.induced.map((i) => i.name));
  // An endomorphism in a path does not move it: `g . id` goes where `g`
  // goes. Counted as a step, it made `g . id = g` read as "g is a shortcut
  // for a composition", and g was drawn as a straight shortcut — on top of
  // any other arrow between the same two objects.
  const endos = new Set(
    [...ast.morphisms, ...ast.induced].filter((m) => m.dom === m.cod).map((m) => m.name),
  );
  const shortcutNames = new Set<string>();
  const isShortcutCandidate = (single: string, composition: string[]): boolean =>
    single !== '' &&
    composition.filter((n) => !endos.has(n)).length > 1 &&
    !composition.some((n) => inducedNames.has(n));
  for (const eq of ast.equations) {
    if (eq.lhs.length === 1 && isShortcutCandidate(eq.lhs[0] ?? '', eq.rhs)) {
      shortcutNames.add(eq.lhs[0] ?? '');
    }
    if (eq.rhs.length === 1 && isShortcutCandidate(eq.rhs[0] ?? '', eq.lhs)) {
      shortcutNames.add(eq.rhs[0] ?? '');
    }
  }
  const skeletal: Morphism[] = [];
  const shortcut: Morphism[] = [];
  for (const m of ast.morphisms) {
    if (shortcutNames.has(m.name)) shortcut.push(m);
    else skeletal.push(m);
  }
  return { skeletal, shortcut, induced: ast.induced };
}

// ---- Phase 2 — layout on grid ------------------------------------------

/**
 * Purpose: Find a grid embedding where every skeletal edge connects two
 *   objects at Manhattan distance 1 (strictly H or V) and the overall
 *   layout doesn't pass shortcut arrows through other objects.
 * How: BFS with backtracking. Anchor at the highest-degree skeletal node,
 *   place its neighbours in the four cardinal directions, recurse, score
 *   each complete layout. Returns the best layout or null if nothing
 *   satisfying was reached.
 */
// Two-stage candidate sets. The tight set (cardinal-1 only) handles all
// the well-behaved topologies — triangle, square, product, coproduct,
// equalizer — without surprises. The extended set is only used when the
// tight pass leaves crossings unresolved (pullback-like K_{2,3} cases).
const TIGHT_DIRS: Position[] = [
  { x: 1, y: 0 }, { x: -1, y: 0 }, { x: 0, y: 1 }, { x: 0, y: -1 },
];
const EXTENDED_DIRS: Position[] = [
  ...TIGHT_DIRS,
  { x: 1, y: 1 }, { x: -1, y: 1 }, { x: 1, y: -1 }, { x: -1, y: -1 },
  { x: 2, y: 0 }, { x: -2, y: 0 }, { x: 0, y: 2 }, { x: 0, y: -2 },
];

export function layoutOnGrid(ast: CdAst, skeletal: Morphism[]): Layout | null {
  if (ast.objects.length === 0) return null;
  // First pass: tight cardinal-1 placements only. This is what well-
  // behaved topologies (triangle, K_{2,2} product, square) need, and
  // produces compact predictable layouts. If it returns a layout with
  // no crossings, we keep it — no need for the extended search.
  const tight = layoutWith(ast, skeletal, TIGHT_DIRS);
  if (tight !== null && countCrossings(ast, tight.positions) === 0) {
    return tight;
  }
  // Second pass: extended candidate set (12 directions including
  // diagonals and cardinal-2). Lets the BFS find scaled-up layouts
  // for dense topologies where the tight version inevitably crosses.
  const extended = layoutWith(ast, skeletal, EXTENDED_DIRS);
  if (extended === null) return tight;
  if (tight === null) return extended;
  // Pick the layout with strictly fewer crossings; on a tie, prefer
  // the tight one (it's more compact).
  const tightCx = countCrossings(ast, tight.positions);
  const extCx = countCrossings(ast, extended.positions);
  if (extCx < tightCx) return extended;
  return tight;
}

/**
 * Purpose: Run the BFS placement with a specific candidate-direction set.
 * How: Standard backtracking — anchor highest-degree node, place each
 *   subsequent node adjacent to a placed skeletal neighbour using one of
 *   `dirs`, score complete layouts, retain the best.
 */
function layoutWith(
  ast: CdAst,
  skeletal: Morphism[],
  dirs: Position[],
): Layout | null {
  // Undirected adjacency in the skeleton.
  const adj = new Map<string, Set<string>>();
  for (const o of ast.objects) adj.set(o.name, new Set());
  for (const m of skeletal) {
    adj.get(m.dom)?.add(m.cod);
    adj.get(m.cod)?.add(m.dom);
  }
  // Sort objects by skeleton-degree descending — anchor is the most
  // connected one (more constraints satisfied early).
  const sorted = [...ast.objects].sort(
    (a, b) => (adj.get(b.name)?.size ?? 0) - (adj.get(a.name)?.size ?? 0),
  );
  const anchor = sorted[0]?.name ?? '';
  if (anchor === '') return null;

  const state = { best: null as Layout | null, nodes: 0 };
  const NODE_LIMIT = 30000;

  function recurse(positions: Map<string, Position>): void {
    if (state.nodes++ > NODE_LIMIT) return;
    if (positions.size === ast.objects.length) {
      const score = scoreLayout(ast, skeletal, positions);
      if (state.best === null || score > state.best.score) {
        state.best = { positions: new Map(positions), score };
      }
      return;
    }
    let target: string | null = null;
    let parent: Position | null = null;
    for (const o of sorted) {
      if (positions.has(o.name)) continue;
      const ns = adj.get(o.name) ?? new Set();
      for (const n of ns) {
        if (positions.has(n)) {
          target = o.name;
          parent = positions.get(n) ?? null;
          break;
        }
      }
      if (target) break;
    }
    if (target === null) {
      const unplaced = sorted.find((o) => !positions.has(o.name));
      if (!unplaced) return;
      const maxX = Math.max(...[...positions.values()].map((p) => p.x), 0);
      const next = new Map(positions);
      next.set(unplaced.name, { x: maxX + 2, y: 0 });
      recurse(next);
      return;
    }
    const occupied = new Set(
      [...positions.values()].map((p) => `${p.x},${p.y}`),
    );
    for (const d of dirs) {
      if (parent === null) continue;
      const np = { x: parent.x + d.x, y: parent.y + d.y };
      if (occupied.has(`${np.x},${np.y}`)) continue;
      const next = new Map(positions);
      next.set(target, np);
      recurse(next);
    }
  }

  const init = new Map<string, Position>([[anchor, { x: 0, y: 0 }]]);
  recurse(init);
  if (state.best === null) return null;
  if (skeletal.length > 0) {
    const minAcceptable = skeletal.length * 5;
    if (state.best.score < minAcceptable) return null;
  }
  return state.best;
}

/**
 * Purpose: Count line-line crossings in a given layout — used by the
 *   two-pass `layoutOnGrid` to decide whether the tight pass was enough.
 * How: Walk each unordered pair of edges (all morphisms + induced),
 *   test with `segmentsCross`.
 */
function countCrossings(ast: CdAst, positions: Map<string, Position>): number {
  const edges: { dom: string; cod: string }[] = [];
  for (const m of ast.morphisms) edges.push({ dom: m.dom, cod: m.cod });
  for (const i of ast.induced) edges.push({ dom: i.dom, cod: i.cod });
  let count = 0;
  for (let i = 0; i < edges.length; i += 1) {
    for (let j = i + 1; j < edges.length; j += 1) {
      const e1 = edges[i]!;
      const e2 = edges[j]!;
      const a1 = positions.get(e1.dom);
      const a2 = positions.get(e1.cod);
      const b1 = positions.get(e2.dom);
      const b2 = positions.get(e2.cod);
      if (!a1 || !a2 || !b1 || !b2) continue;
      if (segmentsCross(a1, a2, b1, b2)) count += 1;
    }
  }
  return count;
}

/**
 * Purpose: Score a complete layout per CD-SPEC §7.A.3.
 * How: Skeletal edges score +10 when aligned in either of the two natural
 *   frames — cardinal H/V (`dx == 0 || dy == 0`) or rotated H/V
 *   (`|dx| == |dy|`). Length beyond 1 unit decays the bonus slightly so
 *   compact arrangements are preferred when they exist. Line-line
 *   crossings cost -15 each (significant — visually the worst defect).
 *   Object-on-line crossings cost -5. Bounding box perimeter -0.1 each
 *   as a final compactness tiebreaker.
 */
function scoreLayout(
  ast: CdAst,
  skeletal: Morphism[],
  positions: Map<string, Position>,
): number {
  let score = 0;
  const skelSet = new Set(skeletal.map((m) => m.name));
  for (const m of skeletal) {
    const a = positions.get(m.dom);
    const b = positions.get(m.cod);
    if (!a || !b) continue;
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const adx = Math.abs(dx);
    const ady = Math.abs(dy);
    const cardinalAligned = adx === 0 || ady === 0;
    const diagonalAligned = adx === ady;
    if (cardinalAligned || diagonalAligned) {
      score += 10;
      // Bonus for natural reading direction in either frame.
      if (cardinalAligned) {
        if ((adx > 0 && dx > 0) || (ady > 0 && dy > 0)) score += 3;
      } else if (diagonalAligned) {
        // Diagonal pointing down-right or down-left feels natural too.
        if (dy > 0) score += 2;
      }
      // Length penalty: longer arrows are visually less appealing.
      const len = Math.max(adx, ady);
      if (len > 1) score -= (len - 1) * 0.5;
    } else {
      score -= 3;
    }
  }
  // Object-on-segment crossings — a straight edge that passes literally
  // through another object's grid cell hides the label and looks broken.
  for (const m of ast.morphisms) {
    const a = positions.get(m.dom);
    const b = positions.get(m.cod);
    if (!a || !b) continue;
    if (skelSet.has(m.name)) {
      const adx = Math.abs(b.x - a.x);
      const ady = Math.abs(b.y - a.y);
      // 1-step edges (in either frame) by construction don't pass through
      // anything else; skip the check.
      if ((adx <= 1 && ady <= 1)) continue;
    }
    for (const [name, p] of positions) {
      if (name === m.dom || name === m.cod) continue;
      if (segmentPassesThrough(p, a, b)) score -= 5;
    }
  }
  for (const i of ast.induced) {
    const a = positions.get(i.dom);
    const b = positions.get(i.cod);
    if (!a || !b) continue;
    for (const [name, p] of positions) {
      if (name === i.dom || name === i.cod) continue;
      if (segmentPassesThrough(p, a, b)) score -= 5;
    }
  }
  // Line-line crossings — when two edges intersect at a point that's
  // not an endpoint of either, the resulting "X" pattern is the most
  // visually disruptive defect a diagram can have. -15 per crossing is
  // strong enough to flip the BFS toward a "scaled-up" layout (e.g. for
  // the pullback's K_{2,3} topology, where the user-canonical placement
  // with P at the centre of an outer 2×2 square has 0 crossings and is
  // chosen even though it has 4 length-2 edges instead of 4 length-1).
  const allEdges: { dom: string; cod: string }[] = [];
  for (const m of ast.morphisms) allEdges.push({ dom: m.dom, cod: m.cod });
  for (const i of ast.induced) allEdges.push({ dom: i.dom, cod: i.cod });
  for (let i = 0; i < allEdges.length; i += 1) {
    for (let j = i + 1; j < allEdges.length; j += 1) {
      const e1 = allEdges[i]!;
      const e2 = allEdges[j]!;
      const a1 = positions.get(e1.dom);
      const a2 = positions.get(e1.cod);
      const b1 = positions.get(e2.dom);
      const b2 = positions.get(e2.cod);
      if (!a1 || !a2 || !b1 || !b2) continue;
      if (segmentsCross(a1, a2, b1, b2)) score -= 15;
    }
  }
  // Compactness — prefer small bounding box.
  const xs = [...positions.values()].map((p) => p.x);
  const ys = [...positions.values()].map((p) => p.y);
  const w = Math.max(...xs) - Math.min(...xs);
  const h = Math.max(...ys) - Math.min(...ys);
  score -= (w + h) * 0.1;
  return score;
}

/**
 * Purpose: Test whether two line segments cross at a point that is NOT an
 *   endpoint of either. Shared endpoints (two arrows meeting at the same
 *   object) don't count — they're a normal feature of the diagram.
 * How: Standard CCW orientation test. Two segments cross iff each one's
 *   endpoints are on opposite sides of the other.
 */
function segmentsCross(
  a1: Position,
  a2: Position,
  b1: Position,
  b2: Position,
): boolean {
  // Endpoint sharing — explicit early exit.
  if (
    (a1.x === b1.x && a1.y === b1.y) ||
    (a1.x === b2.x && a1.y === b2.y) ||
    (a2.x === b1.x && a2.y === b1.y) ||
    (a2.x === b2.x && a2.y === b2.y)
  ) {
    return false;
  }
  const ccw = (p: Position, q: Position, r: Position): number =>
    (q.x - p.x) * (r.y - p.y) - (q.y - p.y) * (r.x - p.x);
  const o1 = ccw(a1, a2, b1);
  const o2 = ccw(a1, a2, b2);
  const o3 = ccw(b1, b2, a1);
  const o4 = ccw(b1, b2, a2);
  return Math.sign(o1) !== Math.sign(o2) && Math.sign(o3) !== Math.sign(o4);
}

/**
 * Purpose: Test whether the integer point `p` lies on the open segment
 *   between integer points `a` and `b`.
 * How: Colinearity (cross = 0) + strict-betweenness via dot products.
 */
function segmentPassesThrough(p: Position, a: Position, b: Position): boolean {
  const cross = (b.x - a.x) * (p.y - a.y) - (b.y - a.y) * (p.x - a.x);
  if (cross !== 0) return false;
  const dot = (p.x - a.x) * (b.x - a.x) + (p.y - a.y) * (b.y - a.y);
  if (dot <= 0) return false;
  const lenSq = (b.x - a.x) ** 2 + (b.y - a.y) ** 2;
  if (dot >= lenSq) return false;
  return true;
}

// ---- Phase 3 — emit SVG ------------------------------------------------

/**
 * Purpose: Public entry — render an AST to an SVG string, or return null
 *   when the native renderer can't produce an acceptable layout (caller
 *   falls back to Mermaid).
 * How: Classify edges → layout on grid → render. Stylesheet hooks are
 *   exposed via classes (`.cd-obj`, `.cd-edge`, `.cd-edge-induced`,
 *   `.cd-edge-label`).
 */
export function emitSvg(ast: CdAst, opts: { scale?: number } = {}): string | null {
  const { skeletal, shortcut, induced } = classifyEdges(ast);
  // An endomorphism (s : A -> A) has no place to take on the grid: it is
  // drawn as a loop on its object, after the layout.
  const layout = layoutOnGrid(ast, skeletal.filter((m) => m.dom !== m.cod));
  if (layout === null) return null;

  // Normalise to (0,0) origin.
  const xs = [...layout.positions.values()].map((p) => p.x);
  const ys = [...layout.positions.values()].map((p) => p.y);
  const minX = Math.min(...xs);
  const minY = Math.min(...ys);
  const positions = new Map<string, Position>();
  for (const [name, p] of layout.positions) {
    positions.set(name, { x: p.x - minX, y: p.y - minY });
  }
  const maxX = Math.max(...[...positions.values()].map((p) => p.x));
  const maxY = Math.max(...[...positions.values()].map((p) => p.y));
  const W = maxX * CELL + 2 * PADDING;
  const H = maxY * CELL + 2 * PADDING;

  const toPx = (p: Position) => ({
    x: PADDING + p.x * CELL,
    y: PADDING + p.y * CELL,
  });
  // Centroid of all object positions, in pixels. Used by edge-label
  // placement to put labels on the *outside* of the figure (the side
  // opposite the centroid).
  const cx =
    [...positions.values()].reduce((s, p) => s + p.x, 0) / positions.size;
  const cy =
    [...positions.values()].reduce((s, p) => s + p.y, 0) / positions.size;
  const centroidPx = toPx({ x: cx, y: cy });

  // Build the SVG body and track the overall bounding box. Labels —
  // both object names and edge labels — can stick out beyond the
  // object grid, so we expand the viewBox to include them rather
  // than clipping (the previous behaviour).
  const bodyParts: string[] = [];
  let bbox = { minX: 0, minY: 0, maxX: W, maxY: H };

  // Group skeletal morphisms by (dom, cod) pair to detect parallel
  // pairs (equalizer-style). Each pair gets a perpendicular offset so
  // the two arrows don't overlap visually.
  // Every straight arrow counts — a shortcut or an induced arrow between
  // the same two objects as a skeletal one must not be drawn on top of it.
  const parallelOffsets = computeParallelOffsets([...skeletal, ...shortcut, ...induced]);

  // Loops already drawn on each object: a second endomorphism of the same
  // object turns its loop to another side.
  const loopsOn = new Map<string, number>();
  // Half the drawn width of an object's name: its LaTeX label's when it has
  // one (`object Vn $\mathbb{V}_n$`), else its own characters'.
  const objHalf = (name: string): number => {
    const latex = ast.objectLabels?.get(name)?.latex;
    return latex !== undefined ? latexHalfWidth(latex, 1) : textHalfWidth(name, 1);
  };
  const renderEdgeAndTrack = (
    a: Position,
    b: Position,
    label: EdgeLabel,
    kind: 'skeletal' | 'shortcut' | 'induced',
    domName: string,
    codName: string,
    perpShift = 0,
  ): void => {
    if (domName === codName) {
      const k = loopsOn.get(domName) ?? 0;
      loopsOn.set(domName, k + 1);
      const loop = drawLoop(toPx(a), label, kind, objHalf(domName), centroidPx, k);
      bodyParts.push(loop.svg);
      bbox = expandBbox(bbox, loop.bbox);
      return;
    }
    const result = drawEdge(
      toPx(a),
      toPx(b),
      label,
      kind,
      objHalf(domName),
      objHalf(codName),
      centroidPx,
      perpShift,
    );
    bodyParts.push(result.svg);
    bbox = expandBbox(bbox, result.labelBbox);
  };

  // Draw skeletal edges first (behind), then shortcut, then induced.
  for (const m of skeletal) {
    const a = positions.get(m.dom);
    const b = positions.get(m.cod);
    if (!a || !b) continue;
    const offset = parallelOffsets.get(m) ?? 0;
    renderEdgeAndTrack(a, b, labelOf(m), 'skeletal', m.dom, m.cod, offset);
  }
  for (const m of shortcut) {
    const a = positions.get(m.dom);
    const b = positions.get(m.cod);
    if (!a || !b) continue;
    renderEdgeAndTrack(a, b, labelOf(m), 'shortcut', m.dom, m.cod, parallelOffsets.get(m) ?? 0);
  }
  for (const i of induced) {
    const a = positions.get(i.dom);
    const b = positions.get(i.cod);
    if (!a || !b) continue;
    const label: EdgeLabel = i.label !== undefined ? { text: i.name, latex: i.label } : { text: i.name };
    renderEdgeAndTrack(a, b, label, 'induced', i.dom, i.cod, parallelOffsets.get(i) ?? 0);
  }

  // Notes on equations (`… = … $\equiv_{\mathrm{AC}}$`), in the cell the two
  // paths enclose: the barycentre of the objects either path goes through.
  // A degenerate cell — every object on one line, as with a path through a
  // loop — has no inside: the note goes beside that line, away from the
  // figure's centre.
  const arrowsByName = new Map<string, { dom: string; cod: string }>();
  for (const m of [...ast.morphisms, ...ast.induced]) arrowsByName.set(m.name, m);
  for (const eq of ast.equations) {
    if (eq.note === undefined) continue;
    const objs = new Set<string>();
    for (const path of [eq.lhs, eq.rhs]) {
      for (const n of path) {
        const m = arrowsByName.get(n);
        if (m) {
          objs.add(m.dom);
          objs.add(m.cod);
        }
      }
    }
    const pts = [...objs].map((o) => positions.get(o)).filter((p): p is Position => p !== undefined).map(toPx);
    if (pts.length === 0) continue;
    const gx = pts.reduce((a, p) => a + p.x, 0) / pts.length;
    const gy = pts.reduce((a, p) => a + p.y, 0) / pts.length;
    // Collinear: the cross product of every point with the first two is 0.
    const [p0, p1] = [pts[0]!, pts.find((p) => p.x !== pts[0]!.x || p.y !== pts[0]!.y)];
    const flat = !p1 || pts.every((p) => Math.abs((p1.x - p0.x) * (p.y - p0.y) - (p1.y - p0.y) * (p.x - p0.x)) < 1e-6);
    let [nx, ny, dx, dy] = [gx, gy, 0, 0];
    // A path through a loop (`g . id = g`): the note goes by the loop's
    // object, beside it — perpendicular to the loop, which points away from
    // the figure's centre, on the lower side —, clear of the arrows' labels,
    // which sit at their midpoints.
    const loopObj = [...eq.lhs, ...eq.rhs]
      .map((n) => arrowsByName.get(n))
      .find((m) => m !== undefined && m.dom === m.cod)?.dom;
    const at = loopObj !== undefined ? positions.get(loopObj) : undefined;
    if (flat && at) {
      const o = toPx(at);
      const away = Math.hypot(o.x - centroidPx.x, o.y - centroidPx.y) < 1
        ? -Math.PI / 2
        : Math.atan2(o.y - centroidPx.y, o.x - centroidPx.x);
      const a1 = away + Math.PI / 2;
      const a2 = away - Math.PI / 2;
      // The lower of the two sides (then the right one).
      const t = Math.sin(a1) > Math.sin(a2) + 1e-9 || (Math.abs(Math.sin(a1) - Math.sin(a2)) < 1e-9 && Math.cos(a1) > Math.cos(a2)) ? a1 : a2;
      dx = Math.cos(t);
      dy = Math.sin(t);
      nx = o.x + dx * (FONT_PX / 2 + LABEL_OFFSET);
      ny = o.y + dy * (FONT_PX / 2 + LABEL_OFFSET);
    } else if (flat) {
      // Perpendicular to the line (or upward for a single object), on the
      // side away from the figure's centre.
      let px = 0;
      let py = -1;
      if (p1) {
        const len = Math.hypot(p1.x - p0.x, p1.y - p0.y);
        px = -(p1.y - p0.y) / len;
        py = (p1.x - p0.x) / len;
        if (px * (centroidPx.x - gx) + py * (centroidPx.y - gy) > 0) [px, py] = [-px, -py];
      }
      nx = gx + px * (FONT_PX + LABEL_OFFSET);
      ny = gy + py * (FONT_PX + LABEL_OFFSET);
      [dx, dy] = [px, py];
    }
    const placed = dx === 0 && dy === 0
      ? { svg: mathPlaceholder(eq.note, 'cd-cell', LABEL_EM, nx, ny, 0, 0), bbox: centredBox(nx, ny, eq.note) }
      : placeLabel({ text: '', latex: eq.note }, nx, ny, dx, dy);
    bodyParts.push(placed.svg.replace('cd-edge-label', 'cd-cell'));
    bbox = expandBbox(bbox, placed.bbox);
  }

  // Object labels — drawn last so they sit on top of any arrow head.
  // Each object label may also stick out past the grid origin (e.g. a
  // multi-char name like `F(X)` extends past x=0 when placed at column 0).
  for (const [name, p] of positions) {
    const px = toPx(p);
    const latex = ast.objectLabels?.get(name)?.latex;
    bodyParts.push(
      latex !== undefined
        ? mathPlaceholder(latex, 'cd-obj', 1, px.x, px.y, 0, 0)
        : `<text x="${px.x}" y="${px.y}" text-anchor="middle" ` +
            `dominant-baseline="middle" class="cd-obj" fill="currentColor">${escapeXml(name)}</text>`,
    );
    const hw = objHalf(name);
    const hh = FONT_PX / 2;
    bbox = expandBbox(bbox, {
      minX: px.x - hw,
      minY: px.y - hh,
      maxX: px.x + hw,
      maxY: px.y + hh,
    });
  }

  // Add a small safety margin so glyphs don't kiss the SVG border.
  const SAFETY = 4;
  const vbX = Math.floor(bbox.minX) - SAFETY;
  const vbY = Math.floor(bbox.minY) - SAFETY;
  const vbW = Math.ceil(bbox.maxX - bbox.minX) + 2 * SAFETY;
  const vbH = Math.ceil(bbox.maxY - bbox.minY) + 2 * SAFETY;

  // Sized in em of the surrounding text, not in px: FONT_PX drawing units
  // are one em, so the objects are set at the size of the body text and the
  // labels at LABEL_EM of it, whatever the style's body size. `scale`
  // enlarges (or reduces) the whole figure.
  const scale = Math.min(MAX_SCALE, Math.max(MIN_SCALE, opts.scale ?? 1));
  const em = (units: number): string => `${Number(((units / FONT_PX) * scale).toFixed(3))}em`;
  const header =
    `<svg xmlns="http://www.w3.org/2000/svg" class="category-svg" ` +
    `width="${em(vbW)}" height="${em(vbH)}" viewBox="${vbX} ${vbY} ${vbW} ${vbH}" ` +
    `font-family="inherit" font-size="${FONT_PX}" role="img">`;
  const defs =
    `<defs><marker id="cd-arrow" viewBox="0 0 10 10" refX="9" refY="5" ` +
    `markerWidth="7" markerHeight="7" orient="auto-start-reverse">` +
    `<path d="M0,0 L10,5 L0,10 Z" fill="currentColor"/></marker>` +
    // (epi): a double head, the second just behind the first.
    `<marker id="cd-arrow-epi" viewBox="0 0 16 10" refX="15" refY="5" ` +
    `markerWidth="11.2" markerHeight="7" orient="auto">` +
    `<path d="M0,0 L10,5 L0,10 Z M6,0 L16,5 L6,10 Z" fill="currentColor"/></marker>` +
    // (mono): a tail at the start, its point on the line, its arms back.
    `<marker id="cd-tail" viewBox="0 0 10 10" refX="6" refY="5" ` +
    `markerWidth="7" markerHeight="7" orient="auto">` +
    `<path d="M1,1 L6,5 L1,9" fill="none" stroke="currentColor" stroke-width="1.4"/></marker></defs>`;
  return `${header}${defs}${bodyParts.join('')}</svg>`;
}

interface BBox {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
}

function expandBbox(a: BBox, b: BBox): BBox {
  return {
    minX: Math.min(a.minX, b.minX),
    minY: Math.min(a.minY, b.minY),
    maxX: Math.max(a.maxX, b.maxX),
    maxY: Math.max(a.maxY, b.maxY),
  };
}

// ---- Helpers ------------------------------------------------------------

// (mono) and (epi) are drawn by the arrow itself — a tail, a double head —,
// as in print; (iso) is written next to the label, ≅.
const MOD_GLYPH = { iso: '≅' } as const;
const MOD_TEX = { iso: '\\cong' } as const;

/** The markers of an arrow: a tail for a mono, a double head for an epi. */
function arrowMarkers(props: readonly string[]): string {
  const start = props.includes('mono') ? ' marker-start="url(#cd-tail)"' : '';
  const end = props.includes('epi') ? 'url(#cd-arrow-epi)' : 'url(#cd-arrow)';
  return `${start} marker-end="${end}"`;
}

/** The label of an arrow: its name, or its LaTeX label when it has one. */
interface EdgeLabel {
  text: string;
  latex?: string;
  /** The arrow's markers (arrowMarkers). */
  markers?: string;
}

/**
 * Purpose: Build the visible edge label — the morphism's name, or its LaTeX
 *   label (`$\tilde{\pi}$`), plus any `(mono)` / `(epi)` / `(iso)` mark.
 */
function labelOf(m: Morphism): EdgeLabel {
  const order: (keyof typeof MOD_GLYPH)[] = ['iso'];
  const props = order.filter((p) => m.props.includes(p));
  const markers = arrowMarkers(m.props);
  if (m.label !== undefined) {
    const marks = props.map((p) => MOD_TEX[p]).join('\\,');
    return { text: m.name, latex: marks === '' ? m.label : `${m.label}\\;${marks}`, markers };
  }
  const suffix = props.map((p) => MOD_GLYPH[p]).join(' ');
  return { text: suffix === '' ? m.name : `${m.name} ${suffix}`, markers };
}

// Arrow labels are set at LABEL_EM of the objects' size (the stylesheet's
// .cd-edge-label { font-size: 0.85em }).
const LABEL_EM = 0.85;

/** The half extents of a label, in drawing units (estimates). */
function labelExtent(l: EdgeLabel): { hw: number; hh: number } {
  return l.latex !== undefined
    ? { hw: latexHalfWidth(l.latex, LABEL_EM), hh: FONT_PX * LABEL_EM * 0.6 }
    : { hw: textHalfWidth(l.text, LABEL_EM), hh: (FONT_PX * LABEL_EM) / 2 };
}

/**
 * Purpose: Place a label beyond an anchor point: (ax, ay) is where the
 *   label's near edge should be, (dx, dy) the unit direction away from the
 *   arrow. The centre is pushed out by the label's half extent in that
 *   direction — its half height for a label above or below a horizontal
 *   arrow, its half width beside a vertical one.
 * How: A plain name is a <text>. A LaTeX label is a placeholder that the
 *   host's hydrate step fills with MathJax's SVG (renderCategoryMath): it
 *   keeps the anchor and the direction, so the label is placed again once
 *   its real size is known.
 */
function placeLabel(l: EdgeLabel, ax: number, ay: number, dx: number, dy: number): { svg: string; bbox: BBox } {
  const { hw, hh } = labelExtent(l);
  const d = Math.abs(dx) * hw + Math.abs(dy) * hh;
  const cx = ax + dx * d;
  const cy = ay + dy * d;
  const svg =
    l.latex !== undefined
      ? mathPlaceholder(l.latex, 'cd-edge-label', LABEL_EM, ax, ay, dx, dy)
      : `<text x="${round(cx)}" y="${round(cy)}" text-anchor="middle" dominant-baseline="middle" ` +
        `class="cd-edge-label" fill="currentColor">${escapeXml(l.text)}</text>`;
  return { svg, bbox: { minX: cx - hw, minY: cy - hh, maxX: cx + hw, maxY: cy + hh } };
}

/** The estimated box of a LaTeX note centred on (x, y). */
function centredBox(x: number, y: number, latex: string): BBox {
  const hw = latexHalfWidth(latex, LABEL_EM);
  const hh = FONT_PX * LABEL_EM * 0.6;
  return { minX: x - hw, minY: y - hh, maxX: x + hw, maxY: y + hh };
}

/**
 * A LaTeX label to be composed by MathJax at hydrate time. (x, y) is the
 * anchor and (dx, dy) the direction (0, 0: centred on the anchor, for an
 * object); `em` the size relative to the objects.
 */
function mathPlaceholder(latex: string, cls: string, em: number, x: number, y: number, dx: number, dy: number): string {
  return (
    `<g class="cd-math ${cls}" data-math="${escapeXml(latex)}" data-em="${em}" ` +
    `data-x="${round(x)}" data-y="${round(y)}" data-dx="${round(dx * 1000) / 1000}" ` +
    `data-dy="${round(dy * 1000) / 1000}"></g>`
  );
}

/**
 * Purpose: Detect parallel skeletal arrows — same two objects, in either
 *   direction — and give each a perpendicular offset so none is drawn on
 *   top of another.
 * How: Group morphisms by their UNORDERED pair of objects: `ι : S -> V` and
 *   `φ : V -> S` were in two groups, each alone, both at offset 0 — one line
 *   with a head at each end, the two arrows indistinguishable. Within a
 *   group, offsets alternate ±0.5, ±1.5… spreads, measured on the side of
 *   the group's canonical direction; an arrow drawn the other way has its
 *   own perpendicular reversed, hence its offset negated.
 */
function computeParallelOffsets(
  skeletal: (Morphism | Induced)[],
): Map<Morphism | Induced, number> {
  const groups = new Map<string, (Morphism | Induced)[]>();
  for (const m of skeletal) {
    if (m.dom === m.cod) continue; // a loop, drawn apart
    const key = [m.dom, m.cod].sort().join('\u0000');
    const list = groups.get(key) ?? [];
    list.push(m);
    groups.set(key, list);
  }
  const out = new Map<Morphism | Induced, number>();
  for (const list of groups.values()) {
    if (list.length === 1) {
      out.set(list[0]!, 0);
      continue;
    }
    // Spread evenly about the straight line: a pair lands ~12 px apart,
    // its two labels outside. From three arrows on, an inner arrow's label
    // sits between two lines: they are spaced to leave it room (a label's
    // height and its gap on either side). Arrows of the canonical direction
    // come first, then the others, so each direction keeps to one side.
    const spacing = list.length > 2 ? FONT_PX + 2 * LABEL_OFFSET + 2 : 12;
    const canonicalDom = [list[0]!.dom, list[0]!.cod].sort()[0];
    const ordered = [
      ...list.filter((m) => m.dom === canonicalDom),
      ...list.filter((m) => m.dom !== canonicalDom),
    ];
    ordered.forEach((m, idx) => {
      const offset = ((ordered.length - 1) / 2 - idx) * spacing;
      const own = m.dom === canonicalDom ? 1 : -1;
      out.set(m, own * offset);
    });
  }
  return out;
}

/**
 * Purpose: Emit a single edge — line + arrowhead + label. `kind` drives
 *   the CSS class (and the dashed style for `induced`).
 * How: Trim the endpoints by a half-label width so the line stops short
 *   of the object glyph; compute perpendicular offset for the label;
 *   emit one `<line>` and one `<text>`.
 */
function drawEdge(
  a: { x: number; y: number },
  b: { x: number; y: number },
  label: EdgeLabel,
  kind: 'skeletal' | 'shortcut' | 'induced',
  domHalf: number,
  codHalf: number,
  centroidPx: { x: number; y: number },
  perpShift = 0,
): { svg: string; labelBbox: BBox } {
  const emptyBbox: BBox = { minX: 0, minY: 0, maxX: 0, maxY: 0 };
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const len = Math.hypot(dx, dy);
  if (len === 0) return { svg: '', labelBbox: emptyBbox };
  const ux = dx / len;
  const uy = dy / len;
  // Per-endpoint trim: each end gets shortened by half the text width
  // of THAT endpoint's object label (plus a small gap) so the line
  // stops just at the glyph edge. Previously a single shared trim
  // mis-centred the visible segment when the endpoints had labels of
  // different widths.
  // The glyph box seen along the arrow: its half width for a horizontal
  // arrow, its half height for a vertical one, in between for a diagonal.
  const reachOf = (half: number): number =>
    Math.max(NODE_HALF_HEIGHT, Math.abs(ux) * half + Math.abs(uy) * (FONT_PX / 2)) + 4;
  const trimA = reachOf(domHalf);
  const trimB = reachOf(codHalf);
  // Perpendicular unit (90° CCW rotation of the direction).
  const perpX = -uy;
  const perpY = ux;
  const sx = a.x + ux * trimA + perpX * perpShift;
  const sy = a.y + uy * trimA + perpY * perpShift;
  const ex = b.x - ux * trimB + perpX * perpShift;
  const ey = b.y - uy * trimB + perpY * perpShift;
  const dash = kind === 'induced' ? ' stroke-dasharray="4,3"' : '';
  const lineCls = `cd-edge cd-edge-${kind}`;
  const lineEl =
    `<line x1="${round(sx)}" y1="${round(sy)}" x2="${round(ex)}" y2="${round(ey)}" ` +
    `class="${lineCls}" stroke="currentColor" stroke-width="1"${dash} ` +
    `${label.markers ?? ' marker-end="url(#cd-arrow)"'}/>`;
  // Label placement: on the perpendicular side opposite to the figure
  // centroid (i.e. outside the figure for closed shapes like triangles
  // and squares). The label is offset by LABEL_OFFSET plus half its
  // own width so the text doesn't visually touch the line.
  const mx = (sx + ex) / 2;
  const my = (sy + ey) / 2;
  // Decide which side of the line to place the label.
  // For parallel pairs (perpShift !== 0): the line itself has been
  // pushed in some perpendicular direction; we want the label to stay
  // on that SAME side so the two labels of a pair don't stack on top of
  // each other. This overrides the centroid heuristic — the parallel
  // pair handles its own visual separation.
  // For solo arrows: the centroid heuristic picks the outside of the
  // figure (perpendicular pointing away from the centre).
  let sign: number;
  if (perpShift !== 0) {
    sign = Math.sign(perpShift);
  } else {
    const vcx = centroidPx.x - mx;
    const vcy = centroidPx.y - my;
    const dot = perpX * vcx + perpY * vcy;
    sign = dot > 0 ? -1 : 1;
    if (dot === 0) {
      sign = Math.abs(ux) >= Math.abs(uy) ? -1 : 1;
    }
  }
  // The label's near edge sits LABEL_OFFSET from the line, on that side.
  const placed = placeLabel(
    label,
    mx + sign * perpX * LABEL_OFFSET,
    my + sign * perpY * LABEL_OFFSET,
    sign * perpX,
    sign * perpY,
  );
  return { svg: lineEl + placed.svg, labelBbox: placed.bbox };
}

/**
 * Purpose: Draw an endomorphism (s : A -> A) as a loop on its object, with
 *   its label beyond the loop.
 * How: A cubic Bézier that leaves the object's glyph and comes back to it,
 *   bulging in the direction `angle`: away from the figure's centroid, so
 *   the loop sits outside the figure; the n-th loop of an object (n = 0, 1,
 *   …) is turned by a quarter turn each time, alternately to either side.
 *   An object alone in its figure gets its loop above it.
 */
function drawLoop(
  c: { x: number; y: number },
  label: EdgeLabel,
  kind: 'skeletal' | 'shortcut' | 'induced',
  objHalf: number,
  centroidPx: { x: number; y: number },
  nth: number,
): { svg: string; bbox: BBox } {
  const vx = c.x - centroidPx.x;
  const vy = c.y - centroidPx.y;
  const base = Math.hypot(vx, vy) < 1 ? -Math.PI / 2 : Math.atan2(vy, vx);
  const turn = nth === 0 ? 0 : (nth % 2 === 1 ? 1 : -1) * Math.ceil(nth / 2) * (Math.PI / 2);
  const angle = base + turn;
  const hw = objHalf;
  const hh = FONT_PX / 2;
  // Distance from the object's centre to the edge of its glyph box, in
  // direction t (an ellipse through the box's half-width and half-height).
  const reach = (t: number): number => {
    const cx = Math.cos(t) / (hw + 4);
    const cy = Math.sin(t) / (hh + 4);
    return 1 / Math.hypot(cx, cy);
  };
  const SPREAD = 0.5; // half the angle between the loop's two ends
  const BULGE = 34; // how far the control points reach past the glyph
  const at = (t: number, r: number) => ({ x: c.x + Math.cos(t) * r, y: c.y + Math.sin(t) * r });
  const s0 = at(angle - SPREAD, reach(angle - SPREAD));
  const e0 = at(angle + SPREAD, reach(angle + SPREAD));
  const r = reach(angle) + BULGE;
  const c1 = at(angle - SPREAD * 1.6, r);
  const c2 = at(angle + SPREAD * 1.6, r);
  const dash = kind === 'induced' ? ' stroke-dasharray="4,3"' : '';
  const path =
    `<path d="M${round(s0.x)},${round(s0.y)} C${round(c1.x)},${round(c1.y)} ` +
    `${round(c2.x)},${round(c2.y)} ${round(e0.x)},${round(e0.y)}" ` +
    `class="cd-edge cd-edge-${kind} cd-edge-loop" fill="none" stroke="currentColor" ` +
    `stroke-width="1"${dash}${label.markers ?? ' marker-end="url(#cd-arrow)"'}/>`;
  // The label sits beyond the loop's apex — the curve at t = 1/2 —, its
  // near edge LABEL_OFFSET away.
  const mid = {
    x: (s0.x + 3 * c1.x + 3 * c2.x + e0.x) / 8,
    y: (s0.y + 3 * c1.y + 3 * c2.y + e0.y) / 8,
  };
  const ux = Math.cos(angle);
  const uy = Math.sin(angle);
  const placed = placeLabel(label, mid.x + ux * LABEL_OFFSET, mid.y + uy * LABEL_OFFSET, ux, uy);
  const xs = [s0.x, e0.x, c1.x, c2.x, placed.bbox.minX, placed.bbox.maxX];
  const ys = [s0.y, e0.y, c1.y, c2.y, placed.bbox.minY, placed.bbox.maxY];
  return {
    svg: path + placed.svg,
    bbox: { minX: Math.min(...xs), minY: Math.min(...ys), maxX: Math.max(...xs), maxY: Math.max(...ys) },
  };
}

/**
 * The advance of a character, in em: an estimate, since the SVG is drawn
 * before any font is measured. A flat 0.57 em a character underestimated the
 * mathematical letters: the script 𝒩 of a fallback face is about 1.07 em,
 * and a loop on it started inside the glyph.
 */
function charEm(ch: string): number {
  const c = ch.codePointAt(0) ?? 0;
  if (/\p{M}/u.test(ch)) return 0; // combining marks take no room of their own
  if (c >= 0x1d49c && c <= 0x1d537) return 1.05; // script, fraktur: 𝒩, 𝔉
  if (c >= 0x1d400 && c <= 0x1d7ff) return 0.8; // other math alphanumerics: 𝕍, 𝐀
  if (c >= 0x2100 && c <= 0x214f) return 0.8; // letterlike: ℕ, ℝ, ℒ
  if (
    (c >= 0x1d2c && c <= 0x1d6a) || // modifier capitals and small letters: ᴺ, ᵢ
    (c >= 0x1d9b && c <= 0x1dbf) || // modifier small letters: ᶜ
    (c >= 0x2070 && c <= 0x209f) || // super- and subscripts: ⁿ, ₙ, ₁
    (c >= 0x2b0 && c <= 0x2ff) // spacing modifier letters: ʰ, ˢ
  ) {
    return 0.42;
  }
  if (c >= 0x61 && c <= 0x7a) return 0.52; // a–z
  if ((c >= 0x41 && c <= 0x5a) || (c >= 0x30 && c <= 0x39)) return 0.68; // A–Z, 0–9
  if (c >= 0x370 && c <= 0x3ff) return 0.58; // Greek
  return 0.62;
}

/** Half the drawn width of a name, set at `em` of the objects' size. */
function textHalfWidth(s: string, em: number): number {
  let w = 0;
  for (const ch of s) w += charEm(ch);
  return (w * FONT_PX * em) / 2;
}

// LaTeX commands that only decorate or select a font: no width of their own.
const TEX_WRAPPERS = new Set([
  'tilde', 'widetilde', 'hat', 'widehat', 'bar', 'overline', 'underline', 'vec', 'dot', 'ddot',
  'check', 'breve', 'acute', 'grave', 'mathring', 'mathbb', 'mathcal', 'mathscr', 'mathfrak',
  'mathrm', 'mathbf', 'mathit', 'mathsf', 'mathtt', 'boldsymbol', 'operatorname', 'text',
  'left', 'right', 'big', 'Big', 'bigl', 'bigr', 'displaystyle', 'scriptstyle',
]);

/**
 * Half the drawn width of a LaTeX label, estimated before MathJax composes
 * it: a command is one symbol (or nothing for an accent or a font switch),
 * what a ^ or _ raises or lowers counts at 0.7, spacing commands at their
 * width. The hydrate step places the label again at its real size.
 */
function latexHalfWidth(tex: string, em: number): number {
  let w = 0;
  let scale = 1;
  let groupDepth = 0;
  let scriptDepth = -1; // the group depth at which a script began
  for (let i = 0; i < tex.length; i += 1) {
    const ch = tex[i]!;
    if (ch === '\\') {
      const m = /^\\([A-Za-z]+|.)/.exec(tex.slice(i));
      const name = m?.[1] ?? '';
      i += name.length;
      if (name === ',' || name === ':' || name === ';') w += 0.25 * scale;
      else if (name === 'quad') w += 1 * scale;
      else if (!TEX_WRAPPERS.has(name)) w += 0.62 * scale;
    } else if (ch === '^' || ch === '_') {
      scale = 0.7;
      scriptDepth = groupDepth;
      // A script without braces covers one token only.
      if (tex[i + 1] !== '{') {
        const next = tex[i + 1] ?? '';
        if (next !== '\\') {
          w += charEm(next) * scale;
          i += 1;
          scale = 1;
          scriptDepth = -1;
        }
      }
    } else if (ch === '{') {
      groupDepth += 1;
    } else if (ch === '}') {
      groupDepth -= 1;
      if (scriptDepth === groupDepth) {
        scale = 1;
        scriptDepth = -1;
      }
    } else if (!/\s/.test(ch)) {
      w += charEm(ch) * scale;
    }
  }
  return (Math.max(w, 0.4) * FONT_PX * em) / 2;
}

function round(n: number): number {
  return Math.round(n * 10) / 10;
}

function escapeXml(s: string): string {
  return s
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}
