/**
 * Force-directed layout.
 *
 * A payment graph is the one thing in this product that a table genuinely
 * cannot show: the shape of the flow, and where many paths funnel through a
 * single account. So it gets a real layout rather than a nested list.
 *
 * Written by hand rather than pulled from d3-force. At this size (<150 nodes)
 * the model below is a couple of hundred lines, adds no dependency — which would
 * be an awkward thing for *this particular application* to carry — and keeps the
 * client bundle small enough not to hurt the Core Web Vitals numbers.
 *
 * The model is standard: Coulomb repulsion between every pair, Hooke springs
 * along edges, weak gravity toward the centre, velocity damping, and an alpha
 * that decays so the layout settles instead of jittering forever. Repulsion is
 * O(n^2); at this node count that is a fraction of a millisecond per tick and a
 * quadtree would be premature optimisation.
 *
 * Deliberately framework-free: no React imports. The component owns the DOM and
 * the animation frame; this file owns the physics, which makes it independently
 * testable.
 */

import type { GraphEdge, GraphNode } from "@/lib/domain";

export const CONFIG = {
  repulsion: 9000, // Coulomb constant — how hard nodes push apart
  springLength: 78, // rest length of an edge
  springStrength: 0.035,
  gravity: 0.014, // pull toward centre, stops islands drifting away
  damping: 0.86, // velocity retained per tick
  alphaDecay: 0.014, // how fast the simulation cools
  alphaMin: 0.006,
  maxVelocity: 14, // clamp, so a bad initial state can't explode
  minDistance: 34, // floor on separation, avoids divide-by-zero blowups
  labelMinDegree: 6, // in a dense graph, only hubs get a label
  /**
   * At or below this many nodes, label every one.
   *
   * `labelMinDegree` is the right rule for a 40-node neighbourhood, where
   * labelling everything is unreadable. It is the wrong rule for a detected ring:
   * a three-account loop has no node of degree 6, so nothing was labelled at all
   * and the drawing became three anonymous dots.
   */
  labelAllBelow: 14,
  fitPadding: 34,
} as const;

export type SimNode = GraphNode & {
  x: number;
  y: number;
  vx: number;
  vy: number;
  degree: number;
  fixed: boolean;
};

type SimEdge = { source: SimNode; target: SimNode };

export type Viewport = { x: number; y: number; k: number };

/**
 * How initial positions are chosen.
 *
 * `spiral` suits a hub-and-spoke neighbourhood: one focal node at the centre,
 * everything else fanned out around it.
 *
 * `ring` exists because a cycle laid out by the spiral settles *crossed*. The
 * golden angle interleaves consecutive nodes, so a four-account loop ends up as a
 * bowtie — topologically correct and visually useless, since the whole point of
 * the page is that the money goes round. Seeding evenly on a circle in traversal
 * order makes a ring look like a ring from the first frame.
 */
export type SeedLayout = "spiral" | "ring";

export class Simulation {
  readonly nodes: SimNode[];
  readonly edges: SimEdge[];
  readonly width: number;
  readonly height: number;
  alpha = 1;

  constructor(
    nodes: GraphNode[],
    edges: GraphEdge[],
    width: number,
    height: number,
    layout: SeedLayout = "spiral",
  ) {
    this.width = width;
    this.height = height;

    const centreX = width / 2;
    const centreY = height / 2;
    const count = Math.max(1, nodes.length);
    const ringRadius = Math.min(width, height) * 0.3;

    this.nodes = nodes.map((node, index) => {
      // Deterministic in both modes, never random, so the same graph always
      // settles the same way — which matters when a README screenshot has to
      // match what a reviewer sees.
      let x: number;
      let y: number;

      if (layout === "ring") {
        // Nodes arrive in traversal order, so index order *is* loop order.
        const angle = (index / count) * Math.PI * 2 - Math.PI / 2;
        x = centreX + Math.cos(angle) * ringRadius;
        y = centreY + Math.sin(angle) * ringRadius;
      } else if (node.isRoot === true) {
        // The focal account sits at the centre; everything else spirals out.
        x = centreX;
        y = centreY;
      } else {
        const angle = index * 2.399963; // golden angle
        const radius = 22 + Math.sqrt(index) * 24;
        x = centreX + Math.cos(angle) * radius;
        y = centreY + Math.sin(angle) * radius;
      }

      return { ...node, x, y, vx: 0, vy: 0, degree: 0, fixed: false };
    });

    const byId = new Map(this.nodes.map((node) => [node.id, node]));
    this.edges = [];
    for (const edge of edges) {
      const source = byId.get(edge.source);
      const target = byId.get(edge.target);
      if (!source || !target || source === target) continue; // drop danglers
      source.degree += 1;
      target.degree += 1;
      this.edges.push({ source, target });
    }
  }

  /** Advance one step. Returns false once the layout has settled. */
  tick(): boolean {
    const { nodes } = this;
    const count = nodes.length;

    // --- Coulomb repulsion, every pair ---
    for (let i = 0; i < count; i += 1) {
      const a = nodes[i]!;
      for (let j = i + 1; j < count; j += 1) {
        const b = nodes[j]!;
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        let distSq = dx * dx + dy * dy;
        const dist = Math.sqrt(distSq) || 0.01;

        if (dist < CONFIG.minDistance) {
          distSq = CONFIG.minDistance * CONFIG.minDistance;
        }

        const force = CONFIG.repulsion / distSq;
        const fx = (dx / dist) * force;
        const fy = (dy / dist) * force;

        a.vx -= fx;
        a.vy -= fy;
        b.vx += fx;
        b.vy += fy;
      }
    }

    // --- Hooke springs along edges ---
    for (const { source, target } of this.edges) {
      const dx = target.x - source.x;
      const dy = target.y - source.y;
      const dist = Math.sqrt(dx * dx + dy * dy) || 0.01;
      const force = (dist - CONFIG.springLength) * CONFIG.springStrength;
      const fx = (dx / dist) * force;
      const fy = (dy / dist) * force;

      source.vx += fx;
      source.vy += fy;
      target.vx -= fx;
      target.vy -= fy;
    }

    // --- Gravity, damping, integration ---
    const centreX = this.width / 2;
    const centreY = this.height / 2;

    for (const node of nodes) {
      node.vx += (centreX - node.x) * CONFIG.gravity;
      node.vy += (centreY - node.y) * CONFIG.gravity;

      node.vx *= CONFIG.damping;
      node.vy *= CONFIG.damping;

      const speed = Math.hypot(node.vx, node.vy);
      if (speed > CONFIG.maxVelocity) {
        node.vx = (node.vx / speed) * CONFIG.maxVelocity;
        node.vy = (node.vy / speed) * CONFIG.maxVelocity;
      }

      if (node.fixed) continue; // being dragged
      node.x += node.vx * this.alpha;
      node.y += node.vy * this.alpha;
    }

    this.alpha = Math.max(0, this.alpha - CONFIG.alphaDecay);
    return this.alpha > CONFIG.alphaMin;
  }

  /** Re-heat so neighbours make room after a node is moved. */
  reheat(to = 0.35): void {
    this.alpha = Math.max(this.alpha, to);
  }

  /**
   * Compute the transform that frames the whole graph.
   *
   * Without this the simulation settles wherever gravity happens to put it and a
   * wide graph runs off the edges of a fixed-height panel. Applied once the
   * simulation cools, so the user always lands on a framed view and panning is a
   * choice rather than a necessity.
   */
  fitTransform(): Viewport {
    if (this.nodes.length === 0) return { x: 0, y: 0, k: 1 };

    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    for (const node of this.nodes) {
      if (node.x < minX) minX = node.x;
      if (node.y < minY) minY = node.y;
      if (node.x > maxX) maxX = node.x;
      if (node.y > maxY) maxY = node.y;
    }

    const pad = CONFIG.fitPadding;
    const boxWidth = Math.max(1, maxX - minX);
    const boxHeight = Math.max(1, maxY - minY);

    // Never zoom past 1:1 — a three-node graph blown up to fill the panel looks
    // broken rather than helpful.
    const scale = Math.min(
      1,
      Math.max(0.28, Math.min((this.width - pad * 2) / boxWidth, (this.height - pad * 2) / boxHeight)),
    );

    return {
      k: scale,
      x: (this.width - boxWidth * scale) / 2 - minX * scale,
      y: (this.height - boxHeight * scale) / 2 - minY * scale,
    };
  }
}

/* ------------------------------------------------------------------------- *
 * Visual encoding
 * ------------------------------------------------------------------------- */

function cssVar(name: string): string {
  if (typeof document === "undefined") return "#888";
  return getComputedStyle(document.documentElement).getPropertyValue(name).trim() || "#888";
}

/**
 * Three states, in priority order: the account the page is about, accounts with an
 * open case, everything else. Colour is never the only signal — the tooltip states
 * the same facts in words.
 */
export function nodeColour(node: SimNode): string {
  if (node.isRoot) return cssVar("--accent");
  if (node.cases && node.cases > 0) return cssVar("--sev-critical");
  if (node.role && node.role !== "personal") return cssVar("--sev-low");
  return cssVar("--text-faint");
}

export function nodeRadius(node: SimNode): number {
  if (node.isRoot) return 11;
  // Area scales with degree, so a conduit account reads as a conduit.
  return Math.min(9.5, 4 + Math.sqrt(node.degree || 1) * 1.5);
}

export function truncate(text: string, max: number): string {
  return text.length <= max ? text : `${text.slice(0, max - 1)}…`;
}
