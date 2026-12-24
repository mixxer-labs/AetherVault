import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Hash, Maximize2, RotateCcw, ZoomIn, ZoomOut } from 'lucide-react';
import { useVault } from '../context/VaultContext';
import { extractWikilinksFromBlocks } from '../services/markdownCodec';
import { GlassSurface } from './GlassSurface';

interface GraphNode {
  id: string;
  label: string;
  kind: 'note' | 'tag';
  noteId?: string;
  aiBlinded?: boolean;
  x: number;
  y: number;
  vx: number;
  vy: number;
}

interface GraphEdge {
  source: string;
  target: string;
  kind: 'wikilink' | 'tag';
}

export function GraphView() {
  const { notes, openNoteInEditor } = useVault();

  const [showTags, setShowTags] = useState(true);
  const [hoveredId, setHoveredId] = useState<string | null>(null);
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });

  const draggingNodeRef = useRef<string | null>(null);
  const panningRef = useRef<{ startX: number; startY: number; origX: number; origY: number } | null>(
    null
  );
  const svgRef = useRef<SVGSVGElement>(null);

  // Build deterministic topology from vault notes & [[Wikilinks]]
  const topology = useMemo(() => {
    const activeNotes = notes.filter((n) => !n.deleted);
    const titleToId = new Map(activeNotes.map((n) => [n.title.toLowerCase(), n.id]));
    const nodesList: GraphNode[] = [];
    const edgesList: GraphEdge[] = [];

    const centerX = 480;
    const centerY = 290;

    activeNotes.forEach((n, idx) => {
      const angle = (idx / Math.max(1, activeNotes.length)) * Math.PI * 2;
      const radius = 165;
      nodesList.push({
        id: n.id,
        label: n.title,
        kind: 'note',
        noteId: n.id,
        aiBlinded: n.aiBlinded,
        x: centerX + Math.cos(angle) * radius,
        y: centerY + Math.sin(angle) * radius,
        vx: 0,
        vy: 0,
      });
    });

    for (const n of activeNotes) {
      for (const link of extractWikilinksFromBlocks(n.blocks)) {
        const targetId = titleToId.get(link.toLowerCase());
        if (targetId && targetId !== n.id) {
          edgesList.push({ source: n.id, target: targetId, kind: 'wikilink' });
        }
      }
    }

    if (showTags) {
      const tagSet = new Set<string>();
      for (const n of activeNotes) {
        for (const t of n.tags) tagSet.add(t);
      }
      const tagsArr = Array.from(tagSet);
      tagsArr.forEach((tag, idx) => {
        const angle = (idx / Math.max(1, tagsArr.length)) * Math.PI * 2 + 0.35;
        const radius = 255;
        const tagNodeId = `tag:${tag}`;
        nodesList.push({
          id: tagNodeId,
          label: `#${tag}`,
          kind: 'tag',
          x: centerX + Math.cos(angle) * radius,
          y: centerY + Math.sin(angle) * radius,
          vx: 0,
          vy: 0,
        });
        for (const n of activeNotes) {
          if (n.tags.includes(tag)) {
            edgesList.push({ source: n.id, target: tagNodeId, kind: 'tag' });
          }
        }
      });
    }

    return { initialNodes: nodesList, edges: edgesList };
  }, [notes, showTags]);

  const [simNodes, setSimNodes] = useState<GraphNode[]>(topology.initialNodes);

  // Run bounded force-directed physics layout on topology change
  useEffect(() => {
    const working = topology.initialNodes.map((n) => ({ ...n }));
    const nodeIndex = new Map(working.map((n, i) => [n.id, i]));

    // 70 deterministic relaxation ticks (smooth, instant settle, zero CPU burn when idle)
    for (let tick = 0; tick < 70; tick++) {
      // Repulsion
      for (let i = 0; i < working.length; i++) {
        for (let j = i + 1; j < working.length; j++) {
          const dx = working[j].x - working[i].x;
          const dy = working[j].y - working[i].y;
          const dist = Math.hypot(dx, dy) || 1;
          const force = 5200 / (dist * dist);
          const fx = (dx / dist) * force;
          const fy = (dy / dist) * force;
          working[i].vx -= fx;
          working[i].vy -= fy;
          working[j].vx += fx;
          working[j].vy += fy;
        }
      }

      // Spring attraction along edges
      for (const edge of topology.edges) {
        const si = nodeIndex.get(edge.source);
        const ti = nodeIndex.get(edge.target);
        if (si === undefined || ti === undefined) continue;
        const a = working[si];
        const b = working[ti];
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const dist = Math.hypot(dx, dy) || 1;
        const targetDist = edge.kind === 'wikilink' ? 145 : 115;
        const pull = (dist - targetDist) * 0.028;
        const fx = (dx / dist) * pull;
        const fy = (dy / dist) * pull;
        a.vx += fx;
        a.vy += fy;
        b.vx -= fx;
        b.vy -= fy;
      }

      // Gentle gravity towards center
      for (const n of working) {
        n.vx += (480 - n.x) * 0.008;
        n.vy += (290 - n.y) * 0.008;
        n.vx *= 0.82;
        n.vy *= 0.82;
        n.x += n.vx;
        n.y += n.vy;
      }
    }

    setSimNodes(working);
  }, [topology]);

  // Direct neighbor lookup for glowing highlight
  const neighborSet = useMemo(() => {
    if (!hoveredId) return null;
    const set = new Set<string>([hoveredId]);
    for (const e of topology.edges) {
      if (e.source === hoveredId) set.add(e.target);
      if (e.target === hoveredId) set.add(e.source);
    }
    return set;
  }, [hoveredId, topology.edges]);

  const nodeMap = useMemo(() => new Map(simNodes.map((n) => [n.id, n])), [simNodes]);

  const toSvgCoords = (clientX: number, clientY: number) => {
    const svg = svgRef.current;
    if (!svg) return { x: 0, y: 0 };
    const rect = svg.getBoundingClientRect();
    const viewX = ((clientX - rect.left) / rect.width) * 960;
    const viewY = ((clientY - rect.top) / rect.height) * 580;
    return {
      x: (viewX - pan.x) / zoom,
      y: (viewY - pan.y) / zoom,
    };
  };

  const handlePointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
    if (draggingNodeRef.current) {
      const { x, y } = toSvgCoords(e.clientX, e.clientY);
      const targetId = draggingNodeRef.current;
      setSimNodes((prev) =>
        prev.map((n) => (n.id === targetId ? { ...n, x, y } : n))
      );
      return;
    }
    if (panningRef.current) {
      const dx = e.clientX - panningRef.current.startX;
      const dy = e.clientY - panningRef.current.startY;
      setPan({
        x: panningRef.current.origX + dx,
        y: panningRef.current.origY + dy,
      });
    }
  };

  const handlePointerUp = () => {
    draggingNodeRef.current = null;
    panningRef.current = null;
  };

  return (
    <div className="space-y-3 pb-8">
      <GlassSurface strong className="rounded-2xl px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-xs">
        <div>
          <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            Interaktiver Wissensgraph
          </h2>
          <p className="text-slate-500 dark:text-slate-400">
            Knoten ziehen, Nachbarn per Hover hervorheben · Klick öffnet die Notiz direkt.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setShowTags((v) => !v)}
            className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 font-medium transition-colors ${
              showTags
                ? 'bg-sky-500/15 text-sky-600 dark:text-sky-300'
                : 'text-slate-600 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-white/10'
            }`}
          >
            <Hash className="h-3.5 w-3.5" />
            Tag-Knoten {showTags ? 'an' : 'aus'}
          </button>

          <button
            type="button"
            aria-label="Hineinzoomen"
            onClick={() => setZoom((z) => Math.min(2.2, +(z + 0.15).toFixed(2)))}
            className="rounded-xl p-1.5 text-slate-600 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-white/10"
          >
            <ZoomIn className="h-4 w-4" />
          </button>
          <button
            type="button"
            aria-label="Herauszoomen"
            onClick={() => setZoom((z) => Math.max(0.5, +(z - 0.15).toFixed(2)))}
            className="rounded-xl p-1.5 text-slate-600 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-white/10"
          >
            <ZoomOut className="h-4 w-4" />
          </button>
          <button
            type="button"
            aria-label="Ansicht zurücksetzen"
            onClick={() => {
              setZoom(1);
              setPan({ x: 0, y: 0 });
            }}
            className="inline-flex items-center gap-1 rounded-xl px-2.5 py-1.5 text-slate-600 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-white/10"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            Zentrieren
          </button>
        </div>
      </GlassSurface>

      <GlassSurface
        className="relative h-[560px] rounded-2xl overflow-hidden select-none"
      >
        <svg
          ref={svgRef}
          viewBox="0 0 960 580"
          data-testid="knowledge-graph-svg"
          onPointerDown={(e) => {
            if ((e.target as Element).tagName === 'svg') {
              panningRef.current = {
                startX: e.clientX,
                startY: e.clientY,
                origX: pan.x,
                origY: pan.y,
              };
            }
          }}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerLeave={handlePointerUp}
          className="h-full w-full cursor-grab active:cursor-grabbing"
        >
          <g transform={`translate(${pan.x}, ${pan.y}) scale(${zoom})`}>
            {/* Edges */}
            {topology.edges.map((edge, idx) => {
              const a = nodeMap.get(edge.source);
              const b = nodeMap.get(edge.target);
              if (!a || !b) return null;
              const isHighlighted =
                !neighborSet ||
                (neighborSet.has(edge.source) && neighborSet.has(edge.target));
              return (
                <line
                  key={`${edge.source}-${edge.target}-${idx}`}
                  x1={a.x}
                  y1={a.y}
                  x2={b.x}
                  y2={b.y}
                  stroke={edge.kind === 'wikilink' ? '#38BDF8' : '#94A3B8'}
                  strokeWidth={edge.kind === 'wikilink' ? 2 : 1}
                  strokeDasharray={edge.kind === 'tag' ? '4 4' : undefined}
                  opacity={isHighlighted ? (edge.kind === 'wikilink' ? 0.72 : 0.38) : 0.08}
                />
              );
            })}

            {/* Nodes */}
            {simNodes.map((node) => {
              const isHighlighted = !neighborSet || neighborSet.has(node.id);
              const isHovered = hoveredId === node.id;
              const r = node.kind === 'note' ? 14 : 8;
              const fill =
                node.kind === 'tag'
                  ? '#818CF8'
                  : node.aiBlinded
                    ? '#FB7185'
                    : '#38BDF8';

              return (
                <g
                  key={node.id}
                  transform={`translate(${node.x}, ${node.y})`}
                  opacity={isHighlighted ? 1 : 0.22}
                  onMouseEnter={() => setHoveredId(node.id)}
                  onMouseLeave={() => setHoveredId(null)}
                  onPointerDown={(e) => {
                    e.stopPropagation();
                    draggingNodeRef.current = node.id;
                  }}
                  onClick={(e) => {
                    e.stopPropagation();
                    if (node.noteId) openNoteInEditor(node.noteId);
                  }}
                  className="cursor-pointer"
                >
                  {isHovered && (
                    <circle r={r + 8} fill={fill} opacity={0.22} />
                  )}
                  <circle
                    r={r}
                    fill={fill}
                    stroke="rgba(255,255,255,0.75)"
                    strokeWidth={isHovered ? 2.5 : 1.5}
                  />
                  <text
                    y={r + 15}
                    textAnchor="middle"
                    className="fill-slate-800 dark:fill-slate-100 text-[11px] font-medium pointer-events-none"
                  >
                    {node.label.length > 26 ? `${node.label.slice(0, 24)}…` : node.label}
                  </text>
                </g>
              );
            })}
          </g>
        </svg>

        <div className="pointer-events-none absolute bottom-3 left-4 flex items-center gap-4 text-[11px] text-slate-500 dark:text-slate-400">
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-full bg-sky-400" />
            Notiz
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-full bg-rose-400" />
            KI-Sperrzone
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-full bg-indigo-400" />
            Tag
          </span>
          <span className="inline-flex items-center gap-1">
            <Maximize2 className="h-3 w-3" /> {Math.round(zoom * 100)}%
          </span>
        </div>
      </GlassSurface>
    </div>
  );
}
