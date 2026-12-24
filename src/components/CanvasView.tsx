import React, { useRef, useState } from 'react';
import {
  ExternalLink,
  Link2,
  Maximize2,
  Plus,
  StickyNote,
  Trash2,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import type { CanvasNode, CardTint } from '../types';
import { useVault } from '../context/VaultContext';
import { GlassSurface } from './GlassSurface';

const CANVAS_TINTS: CardTint[] = ['neutral', 'sky', 'indigo', 'emerald', 'amber', 'rose', 'violet'];

export function CanvasView() {
  const {
    notes,
    canvasNodes,
    canvasEdges,
    setCanvasNodes,
    setCanvasEdges,
    addNoteToCanvas,
    addFreeCanvasCard,
    openNoteInEditor,
  } = useVault();

  const [zoom, setZoom] = useState(0.95);
  const [pan, setPan] = useState({ x: 30, y: 20 });
  const [connectFromId, setConnectFromId] = useState<string | null>(null);
  const [selectedNoteToPlace, setSelectedNoteToPlace] = useState<string>(notes[0]?.id ?? '');
  const [editingNodeId, setEditingNodeId] = useState<string | null>(null);

  const dragNodeRef = useRef<{
    id: string;
    startX: number;
    startY: number;
    origX: number;
    origY: number;
  } | null>(null);

  const panRef = useRef<{
    startX: number;
    startY: number;
    origX: number;
    origY: number;
  } | null>(null);

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (dragNodeRef.current) {
      const { id, startX, startY, origX, origY } = dragNodeRef.current;
      const dx = (e.clientX - startX) / zoom;
      const dy = (e.clientY - startY) / zoom;
      setCanvasNodes((prev) =>
        prev.map((n) => (n.id === id ? { ...n, x: origX + dx, y: origY + dy } : n))
      );
      return;
    }
    if (panRef.current) {
      const dx = e.clientX - panRef.current.startX;
      const dy = e.clientY - panRef.current.startY;
      setPan({ x: panRef.current.origX + dx, y: panRef.current.origY + dy });
    }
  };

  const handlePointerUp = () => {
    dragNodeRef.current = null;
    panRef.current = null;
  };

  const handleConnectClick = (nodeId: string) => {
    if (!connectFromId) {
      setConnectFromId(nodeId);
      return;
    }
    if (connectFromId === nodeId) {
      setConnectFromId(null);
      return;
    }
    const exists = canvasEdges.some(
      (e) =>
        (e.fromNodeId === connectFromId && e.toNodeId === nodeId) ||
        (e.fromNodeId === nodeId && e.toNodeId === connectFromId)
    );
    if (!exists) {
      setCanvasEdges((prev) => [
        ...prev,
        {
          id: `ce_${Date.now().toString(36)}`,
          fromNodeId: connectFromId,
          toNodeId: nodeId,
          label: 'Verknüpfung',
        },
      ]);
    }
    setConnectFromId(null);
  };

  const fitToView = () => {
    if (canvasNodes.length === 0) {
      setZoom(1);
      setPan({ x: 30, y: 20 });
      return;
    }
    const minX = Math.min(...canvasNodes.map((n) => n.x));
    const minY = Math.min(...canvasNodes.map((n) => n.y));
    setZoom(0.92);
    setPan({ x: Math.max(24, 48 - minX * 0.92), y: Math.max(24, 48 - minY * 0.92) });
  };

  const removeNode = (id: string) => {
    setCanvasNodes((prev) => prev.filter((n) => n.id !== id));
    setCanvasEdges((prev) => prev.filter((e) => e.fromNodeId !== id && e.toNodeId !== id));
  };

  const cycleTint = (node: CanvasNode) => {
    const idx = (CANVAS_TINTS.indexOf(node.tint) + 1) % CANVAS_TINTS.length;
    setCanvasNodes((prev) =>
      prev.map((n) => (n.id === node.id ? { ...n, tint: CANVAS_TINTS[idx] } : n))
    );
  };

  return (
    <div className="space-y-3 pb-8">
      {/* Canvas Controls Bar */}
      <GlassSurface strong className="rounded-2xl px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-xs">
        <div className="flex flex-wrap items-center gap-2">
          <select
            value={selectedNoteToPlace}
            onChange={(e) => setSelectedNoteToPlace(e.target.value)}
            aria-label="Bestehende Notiz für Canvas wählen"
            className="max-w-[220px] rounded-xl border border-slate-200 dark:border-white/10 bg-white/80 dark:bg-slate-900/80 px-2.5 py-1.5 text-slate-800 dark:text-slate-100"
          >
            {notes
              .filter((n) => !n.deleted)
              .map((n) => (
                <option key={n.id} value={n.id}>
                  {n.title}
                </option>
              ))}
          </select>

          <button
            type="button"
            onClick={() => selectedNoteToPlace && addNoteToCanvas(selectedNoteToPlace)}
            className="inline-flex items-center gap-1 rounded-xl bg-sky-500/15 px-3 py-1.5 font-medium text-sky-700 dark:text-sky-300 hover:bg-sky-500/25 transition-colors"
          >
            <Plus className="h-3.5 w-3.5" />
            Notiz platzieren
          </button>

          <button
            type="button"
            onClick={() => addFreeCanvasCard()}
            className="inline-flex items-center gap-1 rounded-xl border border-slate-200 dark:border-white/10 px-3 py-1.5 font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-200/60 dark:hover:bg-white/10 transition-colors"
          >
            <StickyNote className="h-3.5 w-3.5" />
            Freie Karte
          </button>

          {connectFromId && (
            <span className="text-sky-500 font-medium">
              Zielkarte anklicken, um Pfeil zu verbinden…
            </span>
          )}
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            aria-label="Canvas hineinzoomen"
            onClick={() => setZoom((z) => Math.min(1.8, +(z + 0.1).toFixed(2)))}
            className="rounded-xl p-1.5 text-slate-600 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-white/10"
          >
            <ZoomIn className="h-4 w-4" />
          </button>
          <span className="w-11 text-center text-slate-500 tabular-nums">
            {Math.round(zoom * 100)}%
          </span>
          <button
            type="button"
            aria-label="Canvas herauszoomen"
            onClick={() => setZoom((z) => Math.max(0.45, +(z - 0.1).toFixed(2)))}
            className="rounded-xl p-1.5 text-slate-600 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-white/10"
          >
            <ZoomOut className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={fitToView}
            className="inline-flex items-center gap-1 rounded-xl px-2.5 py-1.5 text-slate-600 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-white/10"
          >
            <Maximize2 className="h-3.5 w-3.5" />
            Einpassen
          </button>
        </div>
      </GlassSurface>

      {/* Infinite Dotted Whiteboard Surface */}
      <div
        data-testid="infinite-canvas"
        onPointerDown={(e) => {
          if (e.target === e.currentTarget) {
            panRef.current = {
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
        className="relative h-[580px] rounded-2xl border border-slate-200/80 dark:border-white/10 bg-slate-50/70 dark:bg-[#080B14]/85 overflow-hidden select-none cursor-grab active:cursor-grabbing"
        style={{
          backgroundImage:
            'radial-gradient(circle, rgba(148,163,184,0.28) 1px, transparent 1px)',
          backgroundSize: `${24 * zoom}px ${24 * zoom}px`,
          backgroundPosition: `${pan.x}px ${pan.y}px`,
        }}
      >
        <div
          style={{
            transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})`,
            transformOrigin: '0 0',
          }}
          className="relative h-full w-full pointer-events-none"
        >
          {/* Smooth Bezier Connection Arrows */}
          <svg
            width={2400}
            height={1600}
            className="pointer-events-none absolute left-0 top-0 overflow-visible"
          >
            <defs>
              <marker
                id="aether-arrow"
                viewBox="0 0 10 10"
                refX="8"
                refY="5"
                markerWidth="6"
                markerHeight="6"
                orient="auto-start-reverse"
              >
                <path d="M 0 1 L 10 5 L 0 9 z" fill="#38BDF8" />
              </marker>
            </defs>

            {canvasEdges.map((edge) => {
              const from = canvasNodes.find((n) => n.id === edge.fromNodeId);
              const to = canvasNodes.find((n) => n.id === edge.toNodeId);
              if (!from || !to) return null;

              const x1 = from.x + from.width / 2;
              const y1 = from.y + from.height / 2;
              const x2 = to.x + to.width / 2;
              const y2 = to.y + to.height / 2;
              const cx = (x1 + x2) / 2;

              return (
                <g key={edge.id}>
                  <path
                    d={`M ${x1} ${y1} C ${cx} ${y1}, ${cx} ${y2}, ${x2} ${y2}`}
                    fill="none"
                    stroke="#38BDF8"
                    strokeWidth={2}
                    strokeOpacity={0.65}
                    markerEnd="url(#aether-arrow)"
                  />
                  {edge.label && (
                    <text
                      x={cx}
                      y={(y1 + y2) / 2 - 6}
                      textAnchor="middle"
                      className="fill-slate-500 dark:fill-slate-400 text-[11px]"
                    >
                      {edge.label}
                    </text>
                  )}
                </g>
              );
            })}
          </svg>

          {/* Draggable Canvas Cards */}
          {canvasNodes.map((node) => {
            const isConnectingSource = connectFromId === node.id;
            return (
              <div
                key={node.id}
                style={{
                  left: node.x,
                  top: node.y,
                  width: node.width,
                  minHeight: node.height,
                }}
                onPointerDown={(e) => {
                  e.stopPropagation();
                  if (connectFromId && connectFromId !== node.id) {
                    handleConnectClick(node.id);
                    return;
                  }
                  dragNodeRef.current = {
                    id: node.id,
                    startX: e.clientX,
                    startY: e.clientY,
                    origX: node.x,
                    origY: node.y,
                  };
                }}
                onDoubleClick={(e) => {
                  e.stopPropagation();
                  setEditingNodeId(node.id);
                }}
                className={`pointer-events-auto absolute cursor-move rounded-2xl transition-shadow ${
                  isConnectingSource ? 'ring-2 ring-sky-400' : ''
                }`}
              >
                <GlassSurface strong tint={node.tint} className="rounded-2xl p-3.5 shadow-lg">
                  <div className="flex items-start justify-between gap-2">
                    {editingNodeId === node.id ? (
                      <input
                        type="text"
                        autoFocus
                        value={node.title}
                        onPointerDown={(e) => e.stopPropagation()}
                        onChange={(e) =>
                          setCanvasNodes((prev) =>
                            prev.map((n) =>
                              n.id === node.id ? { ...n, title: e.target.value } : n
                            )
                          )
                        }
                        onBlur={() => setEditingNodeId(null)}
                        className="w-full bg-transparent text-xs font-semibold text-slate-900 dark:text-slate-50 focus:outline-none"
                      />
                    ) : (
                      <h4 className="text-xs font-semibold text-slate-900 dark:text-slate-50 leading-snug">
                        {node.title}
                      </h4>
                    )}
                    <div className="flex items-center gap-0.5 shrink-0">
                      <button
                        type="button"
                        aria-label={`Karte "${node.title}" verknüpfen`}
                        title="Pfeil verbinden"
                        onPointerDown={(e) => e.stopPropagation()}
                        onClick={() => handleConnectClick(node.id)}
                        className={`rounded-md p-1 transition-colors ${
                          isConnectingSource
                            ? 'bg-sky-500 text-white'
                            : 'text-slate-400 hover:bg-slate-200/70 dark:hover:bg-white/10'
                        }`}
                      >
                        <Link2 className="h-3 w-3" />
                      </button>
                      {node.noteId && (
                        <button
                          type="button"
                          aria-label={`Notiz "${node.title}" öffnen`}
                          onPointerDown={(e) => e.stopPropagation()}
                          onClick={() => openNoteInEditor(node.noteId!)}
                          className="rounded-md p-1 text-slate-400 hover:text-sky-500 hover:bg-slate-200/70 dark:hover:bg-white/10"
                        >
                          <ExternalLink className="h-3 w-3" />
                        </button>
                      )}
                      <button
                        type="button"
                        aria-label={`Karte "${node.title}" entfernen`}
                        onPointerDown={(e) => e.stopPropagation()}
                        onClick={() => removeNode(node.id)}
                        className="rounded-md p-1 text-slate-400 hover:text-rose-500 hover:bg-rose-500/10"
                      >
                        <Trash2 className="h-3 w-3" />
                      </button>
                    </div>
                  </div>

                  {editingNodeId === node.id ? (
                    <textarea
                      rows={3}
                      value={node.body}
                      onPointerDown={(e) => e.stopPropagation()}
                      onChange={(e) =>
                        setCanvasNodes((prev) =>
                          prev.map((n) =>
                            n.id === node.id ? { ...n, body: e.target.value } : n
                          )
                        )
                      }
                      className="mt-2 w-full resize-none bg-transparent text-[11px] leading-relaxed text-slate-700 dark:text-slate-300 focus:outline-none"
                    />
                  ) : (
                    <p className="mt-2 text-[11px] leading-relaxed text-slate-600 dark:text-slate-300">
                      {node.body}
                    </p>
                  )}

                  <div className="mt-2.5 flex items-center justify-between text-[10px] text-slate-400">
                    <span>{node.kind === 'note' ? 'Tresor-Notiz' : 'Freie Karte'}</span>
                    <button
                      type="button"
                      onPointerDown={(e) => e.stopPropagation()}
                      onClick={() => cycleTint(node)}
                      className="hover:text-slate-700 dark:hover:text-slate-200"
                    >
                      Farbe wechseln
                    </button>
                  </div>
                </GlassSurface>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
