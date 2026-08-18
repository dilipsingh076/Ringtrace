"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";

import type { GraphPayload } from "@/lib/domain";
import { accountHref } from "@/lib/format";
import { shortName } from "@/lib/wording";
import {
  CONFIG,
  nodeColour,
  nodeRadius,
  Simulation,
  truncate,
  type SeedLayout,
  type SimNode,
  type Viewport,
} from "@/components/graph/simulation";

type Legend = { colour: string; label: string };

/**
 * Interactive payment graph.
 *
 * Fetched client-side rather than server-rendered, deliberately: the payload is
 * only useful once JavaScript is running the simulation, so shipping it in the
 * initial HTML would inflate the document for no benefit and delay First
 * Contentful Paint on the parts of the page that *are* readable without JS.
 * The surrounding page — every number, table and money flow — is fully
 * server-rendered and useful before this ever loads.
 *
 * React owns the DOM structure; the simulation mutates positions imperatively
 * through refs inside a requestAnimationFrame loop. Re-rendering 100+ nodes
 * through React state at 60fps would be the wrong tool — this is exactly the
 * case where escaping the render cycle is correct.
 */
export function GraphView({
  src,
  legend,
  ariaLabel,
  height = 520,
  layout = "spiral",
}: {
  src: string;
  legend: Legend[];
  ariaLabel: string;
  height?: number;
  /** `ring` seeds nodes on a circle in traversal order — use it for cycles. */
  layout?: SeedLayout;
}) {
  const router = useRouter();
  const containerRef = useRef<HTMLDivElement>(null);
  const svgRef = useRef<SVGSVGElement>(null);
  const rootRef = useRef<SVGGElement>(null);

  /**
   * The simulation lives in BOTH state and a ref, deliberately.
   *
   * State drives the render that creates the `<circle>` and `<line>` elements —
   * a ref alone would never trigger it, so the canvas would stay empty. The ref
   * is what the requestAnimationFrame loop reads, because that loop must not go
   * through React at all: re-rendering 100+ nodes through state at 60fps is the
   * wrong tool. React builds the elements once; the loop then mutates their
   * `transform` attributes directly.
   */
  const [sim, setSim] = useState<Simulation | null>(null);
  const simRef = useRef<Simulation | null>(null);
  const frameRef = useRef<number | null>(null);
  const nodeElsRef = useRef<Map<string, SVGGElement>>(new Map());
  const edgeElsRef = useRef<SVGLineElement[]>([]);
  const transformRef = useRef<Viewport>({ x: 0, y: 0, k: 1 });
  const shouldFitRef = useRef(true);

  const [tooltip, setTooltip] = useState<{ node: SimNode; x: number; y: number } | null>(null);

  const { data, isPending, isError, error } = useQuery({
    queryKey: ["graph", src],
    queryFn: async (): Promise<GraphPayload> => {
      const response = await fetch(src, { headers: { Accept: "application/json" } });
      if (!response.ok) {
        const body = (await response.json().catch(() => null)) as { detail?: string } | null;
        throw new Error(body?.detail ?? `Request failed (${response.status})`);
      }
      return (await response.json()) as GraphPayload;
    },
  });

  const applyTransform = useCallback(() => {
    const { x, y, k } = transformRef.current;
    rootRef.current?.setAttribute("transform", `translate(${x},${y}) scale(${k})`);
  }, []);

  const draw = useCallback(() => {
    const sim = simRef.current;
    if (!sim) return;

    sim.edges.forEach((edge, index) => {
      const element = edgeElsRef.current[index];
      if (!element) return;
      element.setAttribute("x1", String(edge.source.x));
      element.setAttribute("y1", String(edge.source.y));
      element.setAttribute("x2", String(edge.target.x));
      element.setAttribute("y2", String(edge.target.y));
    });

    for (const node of sim.nodes) {
      nodeElsRef.current.get(node.id)?.setAttribute("transform", `translate(${node.x},${node.y})`);
    }
  }, []);

  const animate = useCallback(() => {
    if (frameRef.current !== null) return; // a loop is already running

    const step = () => {
      const sim = simRef.current;
      if (!sim) {
        frameRef.current = null;
        return;
      }
      const running = sim.tick();
      draw();
      if (running) {
        frameRef.current = requestAnimationFrame(step);
      } else {
        frameRef.current = null; // settled — stop burning frames
        if (shouldFitRef.current) {
          transformRef.current = sim.fitTransform();
          applyTransform();
          shouldFitRef.current = false;
        }
      }
    };

    frameRef.current = requestAnimationFrame(step);
  }, [applyTransform, draw]);

  // Build the simulation once the payload arrives.
  useEffect(() => {
    if (!data?.nodes.length || !containerRef.current) return;

    const rect = containerRef.current.getBoundingClientRect();
    const width = rect.width || 800;
    const next = new Simulation(data.nodes, data.edges, width, height, layout);

    simRef.current = next;
    shouldFitRef.current = true;
    edgeElsRef.current = [];
    nodeElsRef.current.clear();
    svgRef.current?.setAttribute("viewBox", `0 0 ${width} ${height}`);
    setSim(next);

    return () => {
      if (frameRef.current !== null) cancelAnimationFrame(frameRef.current);
      frameRef.current = null;
      simRef.current = null;
      setSim(null);
    };
  }, [data, height, layout]);

  // Start the loop *after* the render that created the SVG elements, so the
  // first frame has something to position.
  useEffect(() => {
    if (!sim) return;
    animate();
  }, [sim, animate]);

  /** Convert a pointer event into simulation coordinates. */
  const toLocal = useCallback((event: { clientX: number; clientY: number }) => {
    const svg = svgRef.current;
    const sim = simRef.current;
    if (!svg || !sim) return { x: 0, y: 0 };
    const rect = svg.getBoundingClientRect();
    const scaleX = sim.width / rect.width;
    const scaleY = sim.height / rect.height;
    const { x, y, k } = transformRef.current;
    return {
      x: ((event.clientX - rect.left) * scaleX - x) / k,
      y: ((event.clientY - rect.top) * scaleY - y) / k,
    };
  }, []);

  /* --- Panning and zooming --- */
  const panRef = useRef<{ active: boolean; startX: number; startY: number; originX: number; originY: number }>(
    { active: false, startX: 0, startY: 0, originX: 0, originY: 0 },
  );

  const onSvgPointerDown = (event: React.PointerEvent<SVGSVGElement>) => {
    panRef.current = {
      active: true,
      startX: event.clientX,
      startY: event.clientY,
      originX: transformRef.current.x,
      originY: transformRef.current.y,
    };
  };

  const onSvgPointerMove = (event: React.PointerEvent<SVGSVGElement>) => {
    const pan = panRef.current;
    const sim = simRef.current;
    if (!pan.active || !sim || !svgRef.current) return;
    const rect = svgRef.current.getBoundingClientRect();
    const scale = sim.width / rect.width;
    transformRef.current.x = pan.originX + (event.clientX - pan.startX) * scale;
    transformRef.current.y = pan.originY + (event.clientY - pan.startY) * scale;
    applyTransform();
  };

  const endPan = () => {
    panRef.current.active = false;
  };

  // Wheel zoom is attached natively rather than via onWheel, because React's
  // synthetic wheel listener is passive and cannot call preventDefault().
  useEffect(() => {
    const svg = svgRef.current;
    if (!svg) return;

    function onWheel(event: WheelEvent) {
      event.preventDefault();
      const sim = simRef.current;
      if (!sim || !svg) return;

      const rect = svg.getBoundingClientRect();
      const scale = sim.width / rect.width;
      const pointerX = (event.clientX - rect.left) * scale;
      const pointerY = (event.clientY - rect.top) * scale;

      const current = transformRef.current;
      const factor = event.deltaY < 0 ? 1.12 : 1 / 1.12;
      const next = Math.min(3.5, Math.max(0.35, current.k * factor));

      // Zoom about the cursor, not the origin — otherwise content slides away
      // from wherever the user is actually looking.
      transformRef.current = {
        k: next,
        x: pointerX - (pointerX - current.x) * (next / current.k),
        y: pointerY - (pointerY - current.y) * (next / current.k),
      };
      applyTransform();
    }

    svg.addEventListener("wheel", onWheel, { passive: false });
    return () => svg.removeEventListener("wheel", onWheel);
  }, [applyTransform]);

  const resetView = () => {
    const sim = simRef.current;
    if (!sim) return;
    sim.alpha = 1;
    shouldFitRef.current = true;
    animate();
  };

  /* --- Node drag / click --- */
  const dragRef = useRef<{ node: SimNode; offsetX: number; offsetY: number; moved: boolean } | null>(
    null,
  );

  const onNodePointerDown = (node: SimNode) => (event: React.PointerEvent<SVGGElement>) => {
    event.stopPropagation(); // don't also pan the canvas
    (event.currentTarget as SVGGElement).setPointerCapture(event.pointerId);
    const point = toLocal(event);
    node.fixed = true;
    dragRef.current = { node, offsetX: node.x - point.x, offsetY: node.y - point.y, moved: false };
  };

  const onNodePointerMove = (event: React.PointerEvent<SVGGElement>) => {
    const drag = dragRef.current;
    if (!drag) return;
    const point = toLocal(event);
    drag.node.x = point.x + drag.offsetX;
    drag.node.y = point.y + drag.offsetY;
    drag.moved = true;
    simRef.current?.reheat();
    animate();
  };

  const onNodePointerUp = (event: React.PointerEvent<SVGGElement>) => {
    const drag = dragRef.current;
    dragRef.current = null;
    if (!drag) return;
    drag.node.fixed = false;
    (event.currentTarget as SVGGElement).releasePointerCapture(event.pointerId);

    // A click that never moved is a navigation, not a drag.
    if (!drag.moved) {
      const node = drag.node;
      router.push(accountHref(node.id));
    }
  };

  const showTooltip = (node: SimNode) => (event: React.PointerEvent<SVGGElement>) => {
    const rect = containerRef.current?.getBoundingClientRect();
    if (!rect) return;
    let x = event.clientX - rect.left + 14;
    let y = event.clientY - rect.top + 14;
    // Keep the tooltip inside the canvas rather than letting it clip.
    if (x + 250 > rect.width) x = event.clientX - rect.left - 250;
    if (y + 70 > rect.height) y = event.clientY - rect.top - 70;
    setTooltip({ node, x: Math.max(0, x), y: Math.max(0, y) });
  };

  return (
    <div className="graph" ref={containerRef} style={{ height }}>
      <div className="graph__controls">
        <button
          className="icon-button"
          type="button"
          onClick={resetView}
          title="Reset view"
          aria-label="Reset view"
        >
          <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true">
            <path d="M13 8a5 5 0 1 1-1.6-3.7" strokeLinecap="round" />
            <path d="M13 2.6V5h-2.4" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </button>
      </div>

      {(isPending || isError || !data?.nodes.length) && (
        <div className="graph__overlay">
          {isPending ? (
            <>
              <div className="spinner" role="status" aria-label="Loading graph" />
              <span className="xs muted">Tracing the payment graph…</span>
            </>
          ) : isError ? (
            <>
              <p className="empty__title">Couldn&apos;t load the graph</p>
              <p className="empty__text xs">{(error as Error).message}</p>
            </>
          ) : (
            <>
              <p className="empty__title">Nothing to draw</p>
              <p className="empty__text xs">No payments were returned for this view.</p>
            </>
          )}
        </div>
      )}

      <svg className="graph__svg" ref={svgRef} role="img" aria-label={ariaLabel}
        onPointerDown={onSvgPointerDown}
        onPointerMove={onSvgPointerMove}
        onPointerUp={endPan}
        onPointerCancel={endPan}
      >
        <g ref={rootRef}>
          <g>
            {sim?.edges.map((edge, index) => (
              <line
                key={`${edge.source.id}->${edge.target.id}-${index}`}
                ref={(element) => {
                  if (element) edgeElsRef.current[index] = element;
                }}
                // Highlight edges landing on an account with an open case — it
                // makes the route into a flagged account readable at a glance.
                className={edge.target.cases ? "graph__edge graph__edge--hot" : "graph__edge"}
              />
            ))}
          </g>
          <g>
            {sim?.nodes.map((node) => (
              <g
                key={node.id}
                className="graph__node"
                ref={(element) => {
                  if (element) nodeElsRef.current.set(node.id, element);
                  else nodeElsRef.current.delete(node.id);
                }}
                onPointerDown={onNodePointerDown(node)}
                onPointerMove={onNodePointerMove}
                onPointerUp={onNodePointerUp}
                onPointerEnter={showTooltip(node)}
                onPointerLeave={() => setTooltip(null)}
              >
                <circle r={nodeRadius(node)} fill={nodeColour(node)} />
                {/* Label only hubs and the focal node — labelling everything at
                    this density is unreadable. The rest carry their name on hover. */}
                {(node.isRoot ||
                  node.degree >= CONFIG.labelMinDegree ||
                  sim.nodes.length <= CONFIG.labelAllBelow) && (
                  // Label with the holder's name where there is one — a graph of
                  // people is readable, a graph of account numbers is not. The id
                  // stays available in the tooltip and on the linked page.
                  <text dy={nodeRadius(node) + 10}>
                    {truncate(node.holder ? shortName(node.holder) : node.label, 16)}
                  </text>
                )}
              </g>
            ))}
          </g>
        </g>
      </svg>

      {tooltip && (
        <div className="graph__tooltip" style={{ left: tooltip.x, top: tooltip.y }}>
          <div className="graph__tooltip-title">{tooltip.node.holder ?? tooltip.node.label}</div>
          <div className="graph__tooltip-meta">
            {[
              tooltip.node.holder ? tooltip.node.label : null,
              tooltip.node.isRoot ? "the account you are viewing" : null,
              tooltip.node.role,
              tooltip.node.bank,
              `paid ${tooltip.node.degree} other account${tooltip.node.degree === 1 ? "" : "s"}`,
              tooltip.node.cases
                ? `${tooltip.node.cases} open case${tooltip.node.cases === 1 ? "" : "s"}`
                : null,
            ]
              .filter(Boolean)
              .join(" · ")}
          </div>
          <div className="graph__tooltip-meta faint">click to open · drag to move</div>
        </div>
      )}

      <div className="graph__legend">
        {legend.map((item) => (
          <span className="legend__item" key={item.label}>
            <span className="legend__swatch" style={{ background: item.colour }} />
            {item.label}
          </span>
        ))}
      </div>
    </div>
  );
}
