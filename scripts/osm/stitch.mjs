/**
 * Stitch a trail's OSM ways into shippable lines: one trunk (the route itself) plus any
 * branches and separate pieces, with duplicates and tiny fragments removed.
 *
 * The ways are split at every junction into a graph. The trunk is the longest shortest
 * path through the largest component (two Dijkstra sweeps — exact on a tree, a good
 * approximation with small loops). For a route relation, member order is the mapper's
 * own statement of the route, so it is tried first: if the members chain end to end in
 * order, that chain *is* the trunk (which also gets loops right, where a diameter would
 * cut the ring in half). If they do not chain, the graph decides — member order is a
 * hint, and connectivity is verified rather than assumed.
 */
import { geodesicLength } from './geo.mjs';

/** Split ways into junction-to-junction edges. */
function toEdges(ways) {
  const uses = new Map();
  for (const w of ways) {
    for (let i = 0; i < w.refs.length; i++) {
      const n = w.refs[i];
      // Endpoints always split; interior nodes split when another way (or this one,
      // a second time) passes through them.
      uses.set(n, (uses.get(n) ?? 0) + (i === 0 || i === w.refs.length - 1 ? 2 : 1));
    }
  }
  const edges = [];
  const seen = new Set();
  for (const w of ways) {
    let start = 0;
    for (let i = 1; i < w.refs.length; i++) {
      if (i < w.refs.length - 1 && (uses.get(w.refs[i]) ?? 0) < 2) continue;
      const refs = w.refs.slice(start, i + 1);
      const coords = w.coords.slice(start, i + 1);
      start = i;
      // Two ways drawing the same node sequence are one path drawn twice.
      const fwd = refs.join(',');
      const key = refs[0] <= refs.at(-1) ? fwd : [...refs].reverse().join(',');
      if (seen.has(key) || refs.length < 2) continue;
      seen.add(key);
      const lengthM = geodesicLength(coords);
      if (lengthM === 0) continue;
      edges.push({ a: refs[0], b: refs.at(-1), refs, coords, lengthM, wayId: w.id });
    }
  }
  return edges;
}

function adjacency(edges) {
  const adj = new Map();
  edges.forEach((e, i) => {
    if (!adj.has(e.a)) adj.set(e.a, []);
    if (!adj.has(e.b)) adj.set(e.b, []);
    adj.get(e.a).push(i);
    adj.get(e.b).push(i);
  });
  return adj;
}

function componentsOf(edges, adj) {
  const compOfEdge = new Array(edges.length).fill(-1);
  const comps = [];
  for (let i = 0; i < edges.length; i++) {
    if (compOfEdge[i] >= 0) continue;
    const id = comps.length;
    const list = [];
    const stack = [i];
    compOfEdge[i] = id;
    while (stack.length) {
      const ei = stack.pop();
      list.push(ei);
      for (const n of [edges[ei].a, edges[ei].b]) {
        for (const ej of adj.get(n)) {
          if (compOfEdge[ej] < 0) {
            compOfEdge[ej] = id;
            stack.push(ej);
          }
        }
      }
    }
    comps.push(list);
  }
  return comps;
}

/** Dijkstra over a component; returns distances and the edge used to reach each node. */
function sweep(edges, adj, allowed, source) {
  const dist = new Map([[source, 0]]);
  const via = new Map();
  const heap = [[0, source]];
  const push = (item) => {
    heap.push(item);
    let i = heap.length - 1;
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (heap[p][0] <= heap[i][0]) break;
      [heap[p], heap[i]] = [heap[i], heap[p]];
      i = p;
    }
  };
  const pop = () => {
    const top = heap[0];
    const last = heap.pop();
    if (heap.length) {
      heap[0] = last;
      let i = 0;
      for (;;) {
        const l = 2 * i + 1;
        const r = l + 1;
        let m = i;
        if (l < heap.length && heap[l][0] < heap[m][0]) m = l;
        if (r < heap.length && heap[r][0] < heap[m][0]) m = r;
        if (m === i) break;
        [heap[m], heap[i]] = [heap[i], heap[m]];
        i = m;
      }
    }
    return top;
  };
  while (heap.length) {
    const [d, n] = pop();
    if (d > dist.get(n)) continue;
    for (const ei of adj.get(n)) {
      if (!allowed.has(ei)) continue;
      const e = edges[ei];
      const m = e.a === n ? e.b : e.a;
      const nd = d + e.lengthM;
      if (nd < (dist.get(m) ?? Infinity)) {
        dist.set(m, nd);
        via.set(m, ei);
        push([nd, m]);
      }
    }
  }
  return { dist, via };
}

/** Concatenate edges along a node path into one coordinate line. */
function walk(edges, startNode, edgeSeq) {
  const coords = [];
  let at = startNode;
  for (const ei of edgeSeq) {
    const e = edges[ei];
    const seg = e.a === at ? e.coords : [...e.coords].reverse();
    coords.push(...(coords.length ? seg.slice(1) : seg));
    at = e.a === at ? e.b : e.a;
  }
  return { coords, endNode: at };
}

function farthest(dist) {
  let best = null;
  let bestD = -1;
  for (const [n, d] of dist) {
    if (d > bestD) {
      bestD = d;
      best = n;
    }
  }
  return best;
}

/** Longest shortest path through one component, as an edge sequence from u to v. */
function diameter(edges, adj, compEdges) {
  const allowed = new Set(compEdges);
  const s0 = edges[compEdges[0]].a;
  const u = farthest(sweep(edges, adj, allowed, s0).dist);
  const { dist, via } = sweep(edges, adj, allowed, u);
  const v = farthest(dist);
  const seq = [];
  for (let n = v; n !== u; ) {
    const ei = via.get(n);
    seq.push(ei);
    const e = edges[ei];
    n = e.a === n ? e.b : e.a;
  }
  seq.reverse();
  return { start: u, seq };
}

/**
 * Chain the remaining (non-trunk) edges of a component into maximal paths that stop at
 * junctions, so a spur to a viewpoint ships as one part rather than a dozen.
 */
function chains(edges, remaining) {
  const adj = new Map();
  for (const ei of remaining) {
    for (const n of [edges[ei].a, edges[ei].b]) {
      if (!adj.has(n)) adj.set(n, []);
      adj.get(n).push(ei);
    }
  }
  const used = new Set();
  const out = [];
  const extend = (node, ei) => {
    const seq = [ei];
    used.add(ei);
    let at = edges[ei].a === node ? edges[ei].b : edges[ei].a;
    while ((adj.get(at) ?? []).length === 2) {
      const next = adj.get(at).find((x) => !used.has(x));
      if (next === undefined) break;
      used.add(next);
      seq.push(next);
      at = edges[next].a === at ? edges[next].b : edges[next].a;
    }
    return seq;
  };
  // Start from chain ends (junctions and dead ends) first, then any leftover rings.
  const starts = [...adj.keys()].filter((n) => adj.get(n).length !== 2);
  for (const n of [...starts, ...adj.keys()]) {
    for (const ei of adj.get(n)) {
      if (used.has(ei)) continue;
      const seq = extend(n, ei);
      out.push(walk(edges, n, seq).coords);
    }
  }
  return out;
}

/** Try the relation's member order as the trunk. Returns null unless every way chains. */
function memberChain(ways, order) {
  if (!order || ways.length === 0) return null;
  const byId = new Map(ways.map((w) => [w.id, w]));
  const seq = order.map((id) => byId.get(id)).filter(Boolean);
  if (seq.length !== ways.length) return null;
  const ends = (w, flip) => (flip ? [w.refs.at(-1), w.refs[0]] : [w.refs[0], w.refs.at(-1)]);
  // Orient the first way by whichever end meets the second.
  let flip0 = false;
  if (seq.length > 1) {
    const [s1, e1] = [seq[1].refs[0], seq[1].refs.at(-1)];
    const [a, b] = ends(seq[0], false);
    if (b === s1 || b === e1) flip0 = false;
    else if (a === s1 || a === e1) flip0 = true;
    else return null;
  }
  const coords = [...(flip0 ? [...seq[0].coords].reverse() : seq[0].coords)];
  const startNode = ends(seq[0], flip0)[0];
  let tail = ends(seq[0], flip0)[1];
  for (let i = 1; i < seq.length; i++) {
    const w = seq[i];
    if (w.refs[0] === tail) {
      coords.push(...w.coords.slice(1));
      tail = w.refs.at(-1);
    } else if (w.refs.at(-1) === tail) {
      coords.push(...[...w.coords].reverse().slice(1));
      tail = w.refs[0];
    } else return null;
  }
  return { coords, startNode, endNode: tail };
}

/**
 * @param ways  [{ id, refs, coords, lengthM }] — the trail's ways, full resolution
 * @param opts  { minFragmentM, minBranchM, memberOrder?: wayId[] }
 * @returns { trunk: {coords, startNode, endNode, lengthM, source}, branches: coords[],
 *            others: coords[], lengthM, droppedM, components }
 */
export function stitch(ways, opts) {
  const edges = toEdges(ways);
  if (edges.length === 0) return null;
  const adj = adjacency(edges);
  const comps = componentsOf(edges, adj)
    .map((list) => ({ list, lengthM: list.reduce((s, i) => s + edges[i].lengthM, 0) }))
    .sort((a, b) => b.lengthM - a.lengthM);

  let droppedM = 0;
  const kept = comps.filter((c, i) => {
    if (i === 0 || c.lengthM >= opts.minFragmentM) return true;
    droppedM += c.lengthM;
    return false;
  });

  const len = (coords) => geodesicLength(coords);
  const chained = memberChain(ways, opts.memberOrder);
  let trunk;
  const branches = [];
  const others = [];

  if (chained) {
    trunk = { ...chained, lengthM: len(chained.coords), source: 'member-order' };
  } else {
    const main = kept[0];
    const d = diameter(edges, adj, main.list);
    const w = walk(edges, d.start, d.seq);
    trunk = { coords: w.coords, startNode: d.start, endNode: w.endNode, lengthM: len(w.coords), source: 'graph' };
    const onTrunk = new Set(d.seq);
    for (const c of chains(edges, main.list.filter((i) => !onTrunk.has(i)))) {
      const l = len(c);
      if (l >= opts.minBranchM) branches.push(c);
      else droppedM += l;
    }
    for (const comp of kept.slice(1)) {
      const dd = diameter(edges, adj, comp.list);
      others.push(walk(edges, dd.start, dd.seq).coords);
      const on = new Set(dd.seq);
      for (const c of chains(edges, comp.list.filter((i) => !on.has(i)))) {
        const l = len(c);
        if (l >= opts.minBranchM) others.push(c);
        else droppedM += l;
      }
    }
  }

  const lengthM = trunk.lengthM + [...branches, ...others].reduce((s, c) => s + len(c), 0);
  return { trunk, branches, others, lengthM, droppedM, components: comps.length };
}

/**
 * Order the parts so the app's three "first/last coordinate" readers see the route:
 * coordinates[0] is the trailhead and the very last coordinate is the trunk's far end.
 * With branches or extra pieces, the trunk is split in two around them — the halves
 * meet at a shared vertex, so the drawn line is unbroken.
 */
export function orderParts(st, reverseTrunk) {
  const trunk = reverseTrunk ? [...st.trunk.coords].reverse() : st.trunk.coords;
  const middle = [...st.branches, ...st.others];
  if (middle.length === 0) return [trunk];
  let head;
  let tail;
  if (trunk.length >= 3) {
    const k = trunk.length >> 1;
    head = trunk.slice(0, k + 1);
    tail = trunk.slice(k);
  } else {
    const mid = [(trunk[0][0] + trunk[1][0]) / 2, (trunk[0][1] + trunk[1][1]) / 2];
    head = [trunk[0], mid];
    tail = [mid, trunk[1]];
  }
  return [head, ...middle, tail];
}
