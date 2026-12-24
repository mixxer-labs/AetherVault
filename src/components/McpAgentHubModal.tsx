import React, { useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  Bot,
  Check,
  CheckCircle2,
  Copy,
  EyeOff,
  History,
  Play,
  Plus,
  RotateCcw,
  Shield,
  Terminal,
  Wrench,
  X,
  XCircle,
} from 'lucide-react';
import type { McpPermissionLevel } from '../types';
import { useVault } from '../context/VaultContext';
import {
  generateMcpClientConfigs,
  isNoteAiBlinded,
  MCP_SPEC_VERSION,
  type JsonRpcRequest,
  type JsonRpcResponse,
} from '../services/mcpEngine';
import { platformAdapter } from '../services/platformAdapter';
import { SPRING_BOUNCY, SPRING_SNAPPY } from '../utils/motion';
import { GlassSurface } from './GlassSurface';

const PERMISSION_OPTIONS: {
  id: McpPermissionLevel;
  title: string;
  desc: string;
}[] = [
  {
    id: 'disabled',
    title: 'Deaktiviert (Komplett aus)',
    desc: 'Blockiert alle MCP- und Agenten-Aufrufe sofort.',
  },
  {
    id: 'read-only',
    title: 'Nur Lesen (Read-Only)',
    desc: 'Agenten dürfen nur sichtbare Notizen suchen & lesen.',
  },
  {
    id: 'approval',
    title: 'Freigabe-Modus (Human-in-the-Loop)',
    desc: 'Empfohlen: Schreibaktionen landen zuerst in der Diff-Warteschlange.',
  },
  {
    id: 'full',
    title: 'Vollzugriff (Lesen & Schreiben)',
    desc: 'Direkte Ausführung mit automatischem Snapshot & 1-Klick-Rollback.',
  },
];

const INSPECTOR_PRESETS: { label: string; payload: JsonRpcRequest }[] = [
  {
    label: 'server/discover (Spec 2026-07-28)',
    payload: {
      jsonrpc: '2.0',
      id: 1,
      method: 'server/discover',
      meta: { client: 'MCP-Inspector (Lokal)' },
    },
  },
  {
    label: 'vault_search: „Finanzen“ (KI-Sperrzone testen!)',
    payload: {
      jsonrpc: '2.0',
      id: 2,
      method: 'tools/call',
      params: { name: 'vault_search', arguments: { query: 'Finanzen' } },
      meta: { client: 'Claude Desktop (Lokal)' },
    },
  },
  {
    label: 'vault_search: „P2P“ (Sichtbare Notizen)',
    payload: {
      jsonrpc: '2.0',
      id: 3,
      method: 'tools/call',
      params: { name: 'vault_search', arguments: { query: 'P2P' } },
      meta: { client: 'Claude Code (Lokal)' },
    },
  },
  {
    label: 'note_create (Triggert Freigabe-Queue!)',
    payload: {
      jsonrpc: '2.0',
      id: 4,
      method: 'tools/call',
      params: {
        name: 'note_create',
        arguments: {
          title: 'Agenten-Zusammenfassung: P2P & MCP',
          folder: 'Projekte',
          objectType: 'Wissen',
          tags: ['ki-agent', 'zusammenfassung'],
          content:
            'Erstellt über lokalen Zero-Trust MCP-Agenten. Verknüpft mit [[Architektur: Datenschutz & P2P]].',
        },
      },
      meta: { client: 'Cursor Agent (Lokal)' },
    },
  },
  {
    label: 'database_query: Status „Aktiv“',
    payload: {
      jsonrpc: '2.0',
      id: 5,
      method: 'tools/call',
      params: { name: 'database_query', arguments: { status: 'Aktiv' } },
      meta: { client: 'Ollama Qwen 2.5 (127.0.0.1)' },
    },
  },
  {
    label: 'graph_neighbors: Architektur (Tiefe 2)',
    payload: {
      jsonrpc: '2.0',
      id: 6,
      method: 'tools/call',
      params: {
        name: 'graph_neighbors',
        arguments: { noteId: 'note-architektur', depth: 2 },
      },
      meta: { client: 'MCP-Inspector (Lokal)' },
    },
  },
  {
    label: 'resources/read: aether://tasks/due',
    payload: {
      jsonrpc: '2.0',
      id: 7,
      method: 'resources/read',
      params: { uri: 'aether://tasks/due' },
      meta: { client: 'MCP-Inspector (Lokal)' },
    },
  },
  {
    label: 'prompts/get: extract_open_tasks',
    payload: {
      jsonrpc: '2.0',
      id: 8,
      method: 'prompts/get',
      params: { name: 'extract_open_tasks', arguments: {} },
      meta: { client: 'MCP-Inspector (Lokal)' },
    },
  },
];

export function McpAgentHubModal() {
  const {
    mcpModalOpen,
    setMcpModalOpen,
    notes,
    mcpPolicy,
    updateMcpPolicy,
    mcpAudit,
    mcpApprovals,
    runMcpJsonRpc,
    approveMcpItem,
    rejectMcpItem,
    rollbackMcpAuditEntry,
    pushToast,
  } = useVault();

  const [tab, setTab] = useState<'firewall' | 'inspector' | 'queue' | 'configs'>('inspector');
  const [newBlindedTag, setNewBlindedTag] = useState('');
  const [rawRequest, setRawRequest] = useState(() =>
    JSON.stringify(INSPECTOR_PRESETS[1].payload, null, 2)
  );
  const [lastResponse, setLastResponse] = useState<JsonRpcResponse | null>(null);
  const [parseError, setParseError] = useState('');
  const [configSubTab, setConfigSubTab] = useState<'stdio' | 'http' | 'ollama' | 'openapi'>('stdio');
  const [loopbackStatus, setLoopbackStatus] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const pendingApprovals = useMemo(
    () => mcpApprovals.filter((a) => a.status === 'pending'),
    [mcpApprovals]
  );

  const blindedNotes = useMemo(
    () => notes.filter((n) => !n.deleted && isNoteAiBlinded(n, mcpPolicy)),
    [notes, mcpPolicy]
  );

  const configs = useMemo(() => generateMcpClientConfigs(mcpPolicy), [mcpPolicy]);

  const executeRawPayload = (payloadText = rawRequest) => {
    setParseError('');
    try {
      const parsed = JSON.parse(payloadText) as JsonRpcRequest;
      const res = runMcpJsonRpc(parsed);
      setLastResponse(res);
    } catch {
      setParseError('Ungültiges JSON im Request-Payload.');
    }
  };

  const addBlindedTag = () => {
    const clean = newBlindedTag.trim().replace(/^#/, '').toLowerCase();
    if (!clean) return;
    if (!mcpPolicy.blindedTags.includes(clean)) {
      updateMcpPolicy({ blindedTags: [...mcpPolicy.blindedTags, clean] });
    }
    setNewBlindedTag('');
  };

  const handleLoopbackTest = async (url: string, label: string) => {
    setLoopbackStatus(`Teste lokalen Loopback (${label})…`);
    const res = await platformAdapter.mcpBridge.testLocalLoopback(url);
    setLoopbackStatus(`${label}: ${res.detail}`);
  };

  const copyConfig = (key: string, text: string) => {
    navigator.clipboard?.writeText(text).catch(() => {});
    setCopiedKey(key);
    pushToast('Konfiguration kopiert', 'Lokal in die Zwischenablage kopiert.', 'success');
    setTimeout(() => setCopiedKey(null), 1800);
  };

  return (
    <AnimatePresence>
      {mcpModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/55 p-4 backdrop-blur-xs"
          onClick={() => setMcpModalOpen(false)}
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.95, y: 12 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.95, y: 8 }}
            transition={SPRING_BOUNCY}
            onClick={(e) => e.stopPropagation()}
            role="dialog"
            aria-label="MCP und KI-Agenten Kontrollzentrum"
            className="w-full max-w-5xl max-h-[90vh] overflow-y-auto"
          >
            <GlassSurface strong className="rounded-3xl p-6 space-y-5">
              {/* Header */}
              <div className="flex items-start justify-between gap-4">
                <div className="flex items-center gap-3">
                  <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-violet-500/15 text-violet-400">
                    <Bot className="h-5 w-5" />
                  </div>
                  <div>
                    <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-50">
                      Zero-Trust MCP &amp; KI-Agenten-Hub
                    </h2>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      MCP Spec {MCP_SPEC_VERSION} · Stateless JSON-RPC 2.0 ·{' '}
                      {blindedNotes.length} Notiz(en) in der KI-Sperrzone
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  aria-label="MCP-Hub schließen"
                  onClick={() => setMcpModalOpen(false)}
                  className="rounded-xl p-1.5 text-slate-400 hover:bg-slate-200/70 dark:hover:bg-white/10"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              {/* Navigation Tabs */}
              <div
                role="tablist"
                aria-label="MCP-Hub Bereiche"
                className="inline-flex flex-wrap gap-1 rounded-xl bg-slate-200/70 dark:bg-white/[0.06] p-1 text-xs"
              >
                {(
                  [
                    { id: 'inspector', label: 'Live MCP-Inspector', icon: <Terminal className="h-3.5 w-3.5" /> },
                    { id: 'firewall', label: 'Zero-Trust Firewall', icon: <Shield className="h-3.5 w-3.5" /> },
                    {
                      id: 'queue',
                      label: `Freigaben (${pendingApprovals.length}) & Audit`,
                      icon: <History className="h-3.5 w-3.5" />,
                    },
                    { id: 'configs', label: 'Agenten-Configs & Local-API', icon: <Wrench className="h-3.5 w-3.5" /> },
                  ] as const
                ).map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    role="tab"
                    aria-selected={tab === t.id}
                    onClick={() => setTab(t.id)}
                    className={`relative inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 font-medium transition-colors ${
                      tab === t.id
                        ? 'text-slate-900 dark:text-white'
                        : 'text-slate-600 dark:text-slate-400'
                    }`}
                  >
                    {tab === t.id && (
                      <motion.span
                        layoutId="mcp-tab-pill"
                        transition={SPRING_SNAPPY}
                        className="absolute inset-0 rounded-lg bg-white dark:bg-white/15 shadow-sm"
                      />
                    )}
                    <span className="relative z-10 inline-flex items-center gap-1.5">
                      {t.icon}
                      {t.label}
                    </span>
                  </button>
                ))}
              </div>

              {/* TAB 1: LIVE MCP-INSPECTOR */}
              {tab === 'inspector' && (
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 text-xs">
                  <div className="lg:col-span-5 space-y-2">
                    <div className="font-semibold text-slate-700 dark:text-slate-200">
                      Schnelltests gegen den echten Tresor
                    </div>
                    <div className="space-y-1.5 max-h-[340px] overflow-y-auto pr-1">
                      {INSPECTOR_PRESETS.map((preset) => (
                        <button
                          key={preset.label}
                          type="button"
                          onClick={() => {
                            const txt = JSON.stringify(preset.payload, null, 2);
                            setRawRequest(txt);
                            executeRawPayload(txt);
                          }}
                          className="flex w-full items-center justify-between gap-2 rounded-xl border border-slate-200/70 dark:border-white/[0.08] bg-slate-50/70 dark:bg-white/[0.03] px-3 py-2 text-left hover:border-sky-500/40 transition-colors"
                        >
                          <span className="font-medium text-slate-800 dark:text-slate-100">
                            {preset.label}
                          </span>
                          <Play className="h-3.5 w-3.5 shrink-0 text-sky-500" />
                        </button>
                      ))}
                    </div>

                    {pendingApprovals.length > 0 && (
                      <button
                        type="button"
                        onClick={() => setTab('queue')}
                        className="w-full rounded-xl border border-amber-500/35 bg-amber-500/15 px-3 py-2 font-medium text-amber-700 dark:text-amber-300"
                      >
                        {pendingApprovals.length} wartende Freigabe(n) in der Warteschlange prüfen →
                      </button>
                    )}
                  </div>

                  <div className="lg:col-span-7 space-y-3">
                    <div>
                      <div className="mb-1.5 flex items-center justify-between">
                        <label
                          htmlFor="mcp-json-request"
                          className="font-semibold text-slate-700 dark:text-slate-200"
                        >
                          JSON-RPC 2.0 Request
                        </label>
                        <motion.button
                          whileTap={{ scale: 0.96 }}
                          transition={SPRING_SNAPPY}
                          type="button"
                          onClick={() => executeRawPayload()}
                          className="inline-flex items-center gap-1.5 rounded-xl bg-sky-500 px-3.5 py-1.5 font-medium text-white hover:bg-sky-600"
                        >
                          <Play className="h-3.5 w-3.5" />
                          Ausführen
                        </motion.button>
                      </div>
                      <textarea
                        id="mcp-json-request"
                        rows={7}
                        value={rawRequest}
                        onChange={(e) => setRawRequest(e.target.value)}
                        spellCheck={false}
                        className="w-full rounded-xl border border-slate-200 dark:border-white/10 bg-slate-950 p-3 font-mono text-[11px] text-sky-200 focus:outline-none focus:ring-2 focus:ring-sky-500/40"
                      />
                      {parseError && <p className="mt-1 text-rose-500">{parseError}</p>}
                    </div>

                    <div>
                      <div className="mb-1.5 font-semibold text-slate-700 dark:text-slate-200">
                        Live JSON-RPC 2.0 Antwort
                      </div>
                      <pre
                        data-testid="mcp-inspector-response"
                        className="max-h-56 overflow-auto rounded-xl border border-slate-200 dark:border-white/10 bg-slate-950 p-3 font-mono text-[11px] text-emerald-300"
                      >
                        {lastResponse
                          ? JSON.stringify(lastResponse, null, 2)
                          : '// Klicke links auf einen Schnelltest oder oben auf „Ausführen“.'}
                      </pre>
                    </div>
                  </div>
                </div>
              )}

              {/* TAB 2: ZERO-TRUST FIREWALL */}
              {tab === 'firewall' && (
                <div className="space-y-4 text-xs">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    {PERMISSION_OPTIONS.map((opt) => {
                      const active = mcpPolicy.level === opt.id;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => updateMcpPolicy({ level: opt.id })}
                          className={`rounded-2xl border p-4 text-left transition-all ${
                            active
                              ? 'border-sky-500/50 bg-sky-500/12 ring-1 ring-sky-500/30'
                              : 'border-slate-200/70 dark:border-white/[0.08] bg-slate-50/70 dark:bg-white/[0.03] hover:border-sky-500/30'
                          }`}
                        >
                          <div className="font-semibold text-slate-900 dark:text-slate-50">
                            {opt.title}
                          </div>
                          <p className="mt-1 text-slate-500 dark:text-slate-400">{opt.desc}</p>
                        </button>
                      );
                    })}
                  </div>

                  {/* AI-Blinded Tags & Protected Notes */}
                  <div className="rounded-2xl border border-rose-500/25 bg-rose-500/[0.06] p-4 space-y-3">
                    <div className="flex items-center gap-2 font-semibold text-rose-600 dark:text-rose-300">
                      <EyeOff className="h-4 w-4" />
                      KI-Sperrzonen („AI-Blinded“) — Strikt vor allen Agenten verborgen
                    </div>
                    <p className="text-slate-600 dark:text-slate-300">
                      Notizen mit dem Schalter <strong>🛡️ KI-Unsichtbar</strong> oder einem der
                      folgenden geschützten Tags existieren für MCP-Tools, Ressourcen und
                      Graph-Abfragen nicht.
                    </p>
                    <div className="flex flex-wrap items-center gap-2">
                      {mcpPolicy.blindedTags.map((tag) => (
                        <span
                          key={tag}
                          className="inline-flex items-center gap-1 rounded-lg bg-rose-500/15 px-2.5 py-1 font-medium text-rose-700 dark:text-rose-200"
                        >
                          #{tag}
                          <button
                            type="button"
                            aria-label={`Geschützten Tag ${tag} entfernen`}
                            onClick={() =>
                              updateMcpPolicy({
                                blindedTags: mcpPolicy.blindedTags.filter((t) => t !== tag),
                              })
                            }
                            className="hover:text-rose-500"
                          >
                            <X className="h-3 w-3" />
                          </button>
                        </span>
                      ))}
                      <div className="inline-flex items-center gap-1">
                        <input
                          type="text"
                          value={newBlindedTag}
                          onChange={(e) => setNewBlindedTag(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') {
                              e.preventDefault();
                              addBlindedTag();
                            }
                          }}
                          placeholder="Tag sperren (z. B. gesundheit)"
                          className="rounded-lg border border-rose-500/30 bg-white/80 dark:bg-slate-900 px-2.5 py-1 text-xs"
                        />
                        <button
                          type="button"
                          onClick={addBlindedTag}
                          className="rounded-lg bg-rose-500 px-2.5 py-1 text-white"
                        >
                          <Plus className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                    <div className="pt-1 text-[11px] text-slate-500 dark:text-slate-400">
                      Aktuell geschützt ({blindedNotes.length}):{' '}
                      {blindedNotes.map((n) => `„${n.title}“`).join(', ') || 'Keine'}
                    </div>
                  </div>
                </div>
              )}

              {/* TAB 3: APPROVAL QUEUE & AUDIT LOG WITH 1-CLICK ROLLBACK */}
              {tab === 'queue' && (
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 text-xs">
                  {/* Pending Approvals */}
                  <div className="space-y-2.5">
                    <h3 className="font-semibold text-slate-900 dark:text-slate-100">
                      Freigabe-Warteschlange (Human-in-the-Loop)
                    </h3>
                    {pendingApprovals.length === 0 ? (
                      <div className="rounded-2xl border border-slate-200/70 dark:border-white/[0.08] p-6 text-center text-slate-400">
                        Keine offenen Schreibanfragen. Teste im MCP-Inspector z. B.{' '}
                        <code className="text-sky-400">note_create</code>.
                      </div>
                    ) : (
                      pendingApprovals.map((item) => (
                        <div
                          key={item.id}
                          className="rounded-2xl border border-amber-500/35 bg-amber-500/[0.07] p-4 space-y-2.5"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-semibold text-slate-900 dark:text-slate-50">
                              {item.toolName} · {item.targetNoteTitle}
                            </span>
                            <span className="text-[11px] text-slate-400">{item.client}</span>
                          </div>
                          <div className="rounded-xl bg-slate-950 p-2.5 font-mono text-[11px] space-y-1">
                            <div className="text-rose-300">− {item.diffPreview.before}</div>
                            <div className="text-emerald-300 whitespace-pre-wrap">
                              {item.diffPreview.after}
                            </div>
                          </div>
                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() => approveMcpItem(item.id)}
                              className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-500 px-3.5 py-1.5 font-medium text-white hover:bg-emerald-600"
                            >
                              <CheckCircle2 className="h-3.5 w-3.5" />
                              Genehmigen
                            </button>
                            <button
                              type="button"
                              onClick={() => rejectMcpItem(item.id)}
                              className="inline-flex items-center gap-1.5 rounded-xl border border-rose-500/40 bg-rose-500/10 px-3.5 py-1.5 font-medium text-rose-600 dark:text-rose-300 hover:bg-rose-500/20"
                            >
                              <XCircle className="h-3.5 w-3.5" />
                              Ablehnen
                            </button>
                          </div>
                        </div>
                      ))
                    )}
                  </div>

                  {/* Audit Log with 1-Click Rollback */}
                  <div className="space-y-2.5">
                    <h3 className="font-semibold text-slate-900 dark:text-slate-100">
                      MCP-Audit-Log ({mcpAudit.length})
                    </h3>
                    <div className="max-h-80 overflow-y-auto space-y-2 pr-1">
                      {mcpAudit.length === 0 ? (
                        <div className="rounded-2xl border border-slate-200/70 dark:border-white/[0.08] p-6 text-center text-slate-400">
                          Noch keine JSON-RPC-Aufrufe protokolliert.
                        </div>
                      ) : (
                        mcpAudit.map((entry) => (
                          <div
                            key={entry.id}
                            className="rounded-xl border border-slate-200/70 dark:border-white/[0.08] bg-slate-50/70 dark:bg-white/[0.03] p-3 space-y-1.5"
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="font-mono font-semibold text-slate-800 dark:text-slate-100">
                                {entry.toolName ?? entry.method}
                              </span>
                              <span className="text-[10px] text-slate-400 tabular-nums">
                                {new Date(entry.timestamp).toLocaleTimeString('de-DE')}
                              </span>
                            </div>
                            <p className="text-[11px] text-slate-600 dark:text-slate-300">
                              {entry.summary}
                            </p>
                            <div className="flex items-center justify-between text-[11px]">
                              <span className="text-slate-400">
                                {entry.client} · Status: <strong>{entry.status}</strong>
                              </span>
                              {entry.rollbackVersionId && !entry.rolledBack && (
                                <button
                                  type="button"
                                  onClick={() => rollbackMcpAuditEntry(entry.id)}
                                  className="inline-flex items-center gap-1 rounded-lg bg-rose-500/15 px-2 py-0.5 font-medium text-rose-600 dark:text-rose-300 hover:bg-rose-500/25"
                                >
                                  <RotateCcw className="h-3 w-3" />
                                  1-Klick-Rollback
                                </button>
                              )}
                            </div>
                          </div>
                        ))
                      )}
                    </div>
                  </div>
                </div>
              )}

              {/* TAB 4: AGENT CONFIGS, OLLAMA LOOPBACK & WINDOW.AETHERAPI */}
              {tab === 'configs' && (
                <div className="space-y-4 text-xs">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap gap-1.5">
                      {(
                        [
                          { id: 'stdio', label: 'Claude Desktop / Cursor (stdio)' },
                          { id: 'http', label: 'Streamable HTTP (127.0.0.1:3847)' },
                          { id: 'ollama', label: 'Ollama / LM Studio Tools' },
                          { id: 'openapi', label: 'OpenAPI 3.1 & window.aetherAPI' },
                        ] as const
                      ).map((c) => (
                        <button
                          key={c.id}
                          type="button"
                          onClick={() => setConfigSubTab(c.id)}
                          className={`rounded-xl px-3 py-1.5 font-medium transition-colors ${
                            configSubTab === c.id
                              ? 'bg-sky-500 text-white'
                              : 'bg-slate-200/70 dark:bg-white/[0.06] text-slate-700 dark:text-slate-300'
                          }`}
                        >
                          {c.label}
                        </button>
                      ))}
                    </div>

                    <button
                      type="button"
                      onClick={() => {
                        const text =
                          configSubTab === 'stdio'
                            ? configs.claudeDesktopStdio
                            : configSubTab === 'http'
                              ? configs.streamableHttpConfig
                              : configSubTab === 'ollama'
                                ? configs.ollamaToolsSchema
                                : configs.openApiSpec;
                        copyConfig(configSubTab, text);
                      }}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 dark:bg-white text-white dark:text-slate-900 px-3 py-1.5 font-medium"
                    >
                      {copiedKey === configSubTab ? (
                        <Check className="h-3.5 w-3.5" />
                      ) : (
                        <Copy className="h-3.5 w-3.5" />
                      )}
                      Konfiguration kopieren
                    </button>
                  </div>

                  <pre className="max-h-60 overflow-auto rounded-2xl border border-slate-200 dark:border-white/10 bg-slate-950 p-4 font-mono text-[11px] text-sky-200">
                    {configSubTab === 'stdio'
                      ? configs.claudeDesktopStdio
                      : configSubTab === 'http'
                        ? configs.streamableHttpConfig
                        : configSubTab === 'ollama'
                          ? configs.ollamaToolsSchema
                          : `${configs.openApiSpec}\n\n// Direkt in der Browser-Konsole verfügbar:\n// window.aetherAPI.search("P2P")\n// window.aetherAPI.request({ jsonrpc: "2.0", id: 1, method: "server/discover" })`}
                  </pre>

                  {/* Optional Manual Local Loopback Test (127.0.0.1 only) */}
                  <div className="rounded-2xl border border-slate-200/70 dark:border-white/[0.08] bg-slate-50/70 dark:bg-white/[0.03] p-4 space-y-2.5">
                    <div className="font-semibold text-slate-800 dark:text-slate-100">
                      Manueller Localhost-Test für lokale LLMs (nur 127.0.0.1 — niemals Cloud)
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => handleLoopbackTest(mcpPolicy.ollamaEndpoint, 'Ollama (127.0.0.1:11434)')}
                        className="rounded-xl border border-slate-200 dark:border-white/15 px-3 py-1.5 font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-200/60 dark:hover:bg-white/10"
                      >
                        Ollama Loopback testen
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          handleLoopbackTest(mcpPolicy.lmStudioEndpoint, 'LM Studio (127.0.0.1:1234)')
                        }
                        className="rounded-xl border border-slate-200 dark:border-white/15 px-3 py-1.5 font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-200/60 dark:hover:bg-white/10"
                      >
                        LM Studio Loopback testen
                      </button>
                      {loopbackStatus && (
                        <span className="text-slate-500 dark:text-slate-300">{loopbackStatus}</span>
                      )}
                    </div>
                  </div>
                </div>
              )}
            </GlassSurface>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}
