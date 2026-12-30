import React, { useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  Check,
  ChevronDown,
  ChevronRight,
  ClipboardPaste,
  Copy,
  Download,
  HardDrive,
  Laptop,
  QrCode,
  Radio,
  RefreshCw,
  ShieldCheck,
  Smartphone,
  Upload,
  Wifi,
  X,
} from 'lucide-react';
import { useVault } from '../context/VaultContext';
import { MIN_EXPORT_PASSPHRASE_LENGTH } from '../utils/passphraseStrength';
import {
  generateQrMatrix,
  ServerlessWebRtcSession,
  type WebRtcPairingBundle,
} from '../services/p2pSync';
import type { MergeSummary, VaultSnapshot } from '../types';
import { useModalFocusTrap } from '../utils/useModalFocusTrap';
import { SPRING_BOUNCY, SPRING_SNAPPY } from '../utils/motion';
import { GlassSurface } from './GlassSurface';

function SvgQrCode({ value }: { value: string }) {
  const matrix = useMemo(() => generateQrMatrix(value), [value]);
  const size = matrix.length;
  return (
    <svg
      viewBox={`0 0 ${size + 8} ${size + 8}`}
      shapeRendering="crispEdges"
      className="h-44 w-44 rounded-2xl bg-white p-2 shadow-sm border border-zinc-200/80"
      role="img"
      aria-label="Standardkonformer ISO/IEC-18004 QR-Code für E2E-Kopplung"
    >
      <rect width={size + 8} height={size + 8} fill="#FFFFFF" />
      {matrix.map((row, r) =>
        row.map((cell, c) =>
          cell ? (
            <rect key={`${r}-${c}`} x={c + 4} y={r + 4} width={1} height={1} fill="#18181B" />
          ) : null
        )
      )}
    </svg>
  );
}

export function P2PSyncModal() {
  const {
    p2pModalOpen,
    setP2pModalOpen,
    syncState,
    setDeviceName,
    toggleBroadcastMesh,
    broadcastSyncPulse,
    exportCurrentSnapshot,
    mergeIncomingSnapshot,
    appendSyncLog,
    setWebRtcStatus,
    exportEncryptedAetherFile,
    importEncryptedAetherFile,
    pushToast,
  } = useVault();

  const dialogRef = useModalFocusTrap(p2pModalOpen, () => setP2pModalOpen(false));
  const [tab, setTab] = useState<'pair' | 'live' | 'file'>('pair');
  const [pairRole, setPairRole] = useState<'show' | 'enter'>('show');
  const [showSafetyDetails, setShowSafetyDetails] = useState(false);
  const [showLogs, setShowLogs] = useState(false);

  // Direct P2P pairing state
  const rtcRef = useRef<ServerlessWebRtcSession | null>(null);
  const [offerCode, setOfferCode] = useState('');
  const [incomingOffer, setIncomingOffer] = useState('');
  const [answerCode, setAnswerCode] = useState('');
  const [incomingAnswer, setIncomingAnswer] = useState('');
  const [pairedPeer, setPairedPeer] = useState<WebRtcPairingBundle | null>(null);
  const [sharedSafety, setSharedSafety] = useState<{
    safetyNumber: string;
    emojiFingerprint: string[];
  } | null>(null);
  const [safetyVerified, setSafetyVerified] = useState(false);
  const [copiedId, setCopiedId] = useState<'offer' | 'answer' | null>(null);

  // Encrypted file sync state
  const [filePass, setFilePass] = useState('');
  const [lastMergePreview, setLastMergePreview] = useState<MergeSummary | null>(null);

  const ensureRtcSession = () => {
    if (!rtcRef.current) {
      rtcRef.current = new ServerlessWebRtcSession(
        () => {
          setWebRtcStatus('connected');
          if (rtcRef.current?.isAuthenticated()) {
            const snap = exportCurrentSnapshot();
            void rtcRef.current.sendEncrypted(JSON.stringify(snap)).then((sent) => {
              if (sent) {
                appendSyncLog({
                  channel: 'WebRTC',
                  direction: 'out',
                  peerName: pairedPeer?.deviceName ?? 'Verbundenes Gerät',
                  summary: 'Authentifizierte E2E-Verbindung hergestellt & Notizen verschlüsselt übertragen.',
                });
                pushToast('Geräte E2E-verbunden', 'Notizen werden AES-256-GCM-verschlüsselt abgeglichen.', 'success');
              }
            });
          } else {
            pushToast(
              'Sicherheitsnummer prüfen',
              'Bestätige den gemeinsamen Sicherheits-Code auf beiden Geräten, um den E2E-Abgleich freizugeben.',
              'info'
            );
          }
        },
        (raw) => {
          try {
            const snap = JSON.parse(raw) as VaultSnapshot;
            const summary = mergeIncomingSnapshot(
              snap,
              'WebRTC',
              pairedPeer?.deviceName ?? 'Verbundenes Gerät'
            );
            pushToast(
              'E2E-Abgleich abgeschlossen',
              `+${summary.added} neu · ${summary.updated} aktualisiert · ${summary.conflictsPreserved} Konflikte geschützt.`,
              'success'
            );
          } catch {
            // ignore malformed
          }
        },
        () => {
          setWebRtcStatus('idle');
          setSafetyVerified(false);
        }
      );
    }
    return rtcRef.current;
  };

  const handleConfirmSafetyNumber = async () => {
    const rtc = rtcRef.current;
    if (!rtc) return;
    rtc.markSafetyNumberVerified();
    setSafetyVerified(true);
    const snap = exportCurrentSnapshot();
    const sent = await rtc.sendEncrypted(JSON.stringify(snap));
    if (sent) {
      appendSyncLog({
        channel: 'WebRTC',
        direction: 'out',
        peerName: pairedPeer?.deviceName ?? 'Verbundenes Gerät',
        summary: 'Sicherheitsnummer bestätigt & Tresor E2E-verschlüsselt übertragen.',
      });
      pushToast('E2E-Abgleich gestartet', 'Notizen werden verschlüsselt synchronisiert.', 'success');
    } else {
      pushToast('Sicherheitsnummer bestätigt', 'Abgleich startet automatisch, sobald der Kanal steht.', 'success');
    }
  };

  const handleCreatePairingCode = async () => {
    try {
      setWebRtcStatus('creating-offer');
      setSafetyVerified(false);
      setSharedSafety(null);
      const rtc = ensureRtcSession();
      const code = await rtc.createOffer(
        syncState.deviceId,
        syncState.deviceName,
        syncState.safetyNumber
      );
      setOfferCode(code);
      setWebRtcStatus('awaiting-answer');
      pushToast('E2E-Kopplungscode bereit', 'QR-Code scannen oder Code ans zweite Gerät senden.', 'success');
    } catch {
      setWebRtcStatus('idle');
      pushToast(
        'Hinweis',
        'Direktverbindung konnte in diesem Browser nicht gestartet werden. Nutze alternativ „Datei teilen“.',
        'warning'
      );
    }
  };

  const handleAcceptPairingCode = async () => {
    if (!incomingOffer.trim()) return;
    try {
      setSafetyVerified(false);
      const rtc = ensureRtcSession();
      const { answerCode: ans, remotePeer, verifiedSafety } = await rtc.acceptOfferAndCreateAnswer(
        incomingOffer.trim(),
        syncState.deviceId,
        syncState.deviceName,
        syncState.safetyNumber
      );
      setAnswerCode(ans);
      setPairedPeer(remotePeer);
      setSharedSafety(verifiedSafety);
      setWebRtcStatus('awaiting-offer');
      pushToast('Bestätigungs-Code erstellt', 'Sende ihn zurück & vergleiche die Sicherheits-Symbole.', 'success');
    } catch (err) {
      pushToast('Code nicht erkannt', (err as Error).message, 'warning');
    }
  };

  const handleFinishConnection = async () => {
    if (!incomingAnswer.trim()) return;
    try {
      setSafetyVerified(false);
      const rtc = ensureRtcSession();
      const { remotePeer, verifiedSafety } = await rtc.applyAnswer(
        incomingAnswer.trim(),
        syncState.safetyNumber
      );
      setPairedPeer(remotePeer);
      setSharedSafety(verifiedSafety);
      appendSyncLog({
        channel: 'WebRTC',
        direction: 'in',
        peerName: remotePeer.deviceName,
        summary: 'Antwort-Code erhalten – warte auf Bestätigung der Sicherheitsnummer.',
      });
      pushToast(
        'Sicherheitsnummer vergleichen',
        `Prüfe die 6 Symbole mit „${remotePeer.deviceName}“ und bestätige sie.`,
        'info'
      );
    } catch (err) {
      pushToast('Bestätigungs-Code ungültig', (err as Error).message, 'warning');
    }
  };

  const copyCode = (text: string, which: 'offer' | 'answer') => {
    navigator.clipboard?.writeText(text).catch(() => {});
    setCopiedId(which);
    pushToast('Code kopiert', 'Du kannst ihn jetzt auf dem anderen Gerät einfügen.', 'success');
    setTimeout(() => setCopiedId(null), 1800);
  };

  const pasteInto = async (setter: (v: string) => void) => {
    try {
      const clip = await navigator.clipboard.readText();
      if (clip) {
        setter(clip.trim());
        pushToast('Aus Zwischenablage eingefügt', undefined, 'info');
      }
    } catch {
      pushToast('Tipp', 'Drücke Strg/⌘+V, um den Code direkt einzufügen.', 'info');
    }
  };

  const handleFileExport = async () => {
    if (filePass.length < MIN_EXPORT_PASSPHRASE_LENGTH) {
      pushToast(
        'Starkes Passwort nötig',
        `Bitte vergib mindestens ${MIN_EXPORT_PASSPHRASE_LENGTH} Zeichen für die verschlüsselte Datei.`,
        'warning'
      );
      return;
    }
    const content = await exportEncryptedAetherFile(filePass);
    const blob = new Blob([content], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `aether-backup-${new Date().toISOString().slice(0, 10)}.aether`;
    a.click();
    URL.revokeObjectURL(url);
    pushToast('Tresor gesichert', 'Verschlüsselte .aether-Datei heruntergeladen.', 'success');
  };

  const handleFileImport = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !filePass) {
      pushToast('Passwort fehlt', 'Gib zuerst das Passwort der Datei ein.', 'warning');
      e.target.value = '';
      return;
    }
    const raw = await file.text();
    const res = await importEncryptedAetherFile(raw, filePass);
    if (res.ok && res.summary) {
      setLastMergePreview(res.summary);
    } else {
      pushToast('Import fehlgeschlagen', res.error, 'warning');
    }
    e.target.value = '';
  };

  const isConnected = syncState.webrtcStatus === 'connected';

  return (
    <AnimatePresence>
      {p2pModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-zinc-950/60 p-4"
          onClick={() => setP2pModalOpen(false)}
        >
          <motion.div
            ref={dialogRef}
            initial={{ opacity: 0, scale: 0.96, y: 12 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: 8 }}
            transition={SPRING_BOUNCY}
            onClick={(e) => e.stopPropagation()}
            role="dialog"
            aria-modal="true"
            aria-label="Geräte synchronisieren"
            tabIndex={-1}
            className="w-full max-w-2xl max-h-[90vh] overflow-y-auto focus:outline-none"
          >
            <GlassSurface strong className="rounded-3xl p-5 sm:p-6 space-y-5">
              {/* Calm Consumer Header */}
              <div className="flex items-start justify-between gap-4">
                <div className="flex items-center gap-3">
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-zinc-900/[0.07] dark:bg-white/[0.09] text-zinc-900 dark:text-zinc-100">
                    <Wifi className="h-5 w-5" />
                  </div>
                  <div>
                    <h2 className="text-base sm:text-lg font-semibold text-zinc-900 dark:text-zinc-50">
                      Geräte synchronisieren
                    </h2>
                    <p className="text-xs text-zinc-500 dark:text-zinc-400">
                      Direkt von Gerät zu Gerät · Ende-zu-Ende-verschlüsselt ohne Cloud
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  aria-label="Synchronisation schließen"
                  onClick={() => setP2pModalOpen(false)}
                  className="rounded-xl p-1.5 text-zinc-400 hover:bg-zinc-200/70 dark:hover:bg-white/10 transition-colors"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              {/* Editable Device Identity Bar */}
              <div className="rounded-2xl border border-zinc-200/80 dark:border-white/[0.08] bg-zinc-50/80 dark:bg-white/[0.025] px-4 py-3 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-2.5 min-w-0 flex-1">
                    <Laptop className="h-4 w-4 shrink-0 text-zinc-400" />
                    <input
                      type="text"
                      value={syncState.deviceName}
                      onChange={(e) => setDeviceName(e.target.value)}
                      aria-label="Name dieses Geräts"
                      placeholder="Gerätename…"
                      className="min-w-0 flex-1 bg-transparent text-sm font-medium text-zinc-900 dark:text-zinc-100 focus:outline-none focus:underline"
                    />
                  </div>
                  <button
                    type="button"
                    onClick={() => setShowSafetyDetails((v) => !v)}
                    className="inline-flex items-center gap-1.5 rounded-lg px-2 py-1 text-xs text-zinc-500 hover:bg-zinc-200/60 dark:hover:bg-white/[0.07] transition-colors"
                    title="Persönliches Sicherheits-Symbol anzeigen"
                  >
                    <ShieldCheck className="h-3.5 w-3.5 text-emerald-500" />
                    <span className="text-sm leading-none">
                      {(sharedSafety?.emojiFingerprint ?? syncState.emojiFingerprint)
                        .slice(0, 4)
                        .join(' ')}
                    </span>
                  </button>
                </div>

                {showSafetyDetails && (
                  <div className="border-t border-zinc-200/70 dark:border-white/[0.07] pt-2 text-[11px] text-zinc-500 dark:text-zinc-400 space-y-1">
                    <div>
                      {sharedSafety
                        ? 'Gemeinsamer Sicherheits-Code (auf beiden Geräten identisch):'
                        : 'Dein persönlicher Geräte-Fingerabdruck:'}
                    </div>
                    <div className="font-mono text-zinc-800 dark:text-zinc-200 tabular-nums">
                      {sharedSafety?.safetyNumber ?? syncState.safetyNumber}
                    </div>
                  </div>
                )}
              </div>

              {/* Clean 3-Way Consumer Switcher */}
              <div
                role="tablist"
                aria-label="Synchronisationsart wählen"
                className="grid grid-cols-3 gap-1 rounded-2xl bg-zinc-200/70 dark:bg-white/[0.06] p-1 text-xs"
              >
                {(
                  [
                    { id: 'pair', label: 'Gerät koppeln', icon: <QrCode className="h-3.5 w-3.5" /> },
                    { id: 'live', label: 'Live-Abgleich', icon: <Radio className="h-3.5 w-3.5" /> },
                    { id: 'file', label: 'Datei teilen', icon: <HardDrive className="h-3.5 w-3.5" /> },
                  ] as const
                ).map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    role="tab"
                    aria-selected={tab === item.id}
                    onClick={() => setTab(item.id)}
                    className={`relative flex items-center justify-center gap-1.5 rounded-xl px-2.5 py-2 font-medium transition-colors ${
                      tab === item.id
                        ? 'text-zinc-950 dark:text-white'
                        : 'text-zinc-500 dark:text-zinc-400'
                    }`}
                  >
                    {tab === item.id && (
                      <motion.span
                        layoutId="p2p-consumer-tab"
                        transition={SPRING_SNAPPY}
                        className="absolute inset-0 rounded-xl bg-white dark:bg-white/14 shadow-xs"
                      />
                    )}
                    <span className="relative z-10 inline-flex items-center gap-1.5">
                      {item.icon}
                      <span className="truncate">{item.label}</span>
                    </span>
                  </button>
                ))}
              </div>

              {/* MODE 1: EFFORTLESS 2-STEP DEVICE PAIRING */}
              {tab === 'pair' && (
                <div className="space-y-4 text-xs">
                  {isConnected && (
                    <div className="flex items-center justify-between rounded-2xl border border-emerald-500/30 bg-emerald-500/10 px-4 py-3 text-emerald-700 dark:text-emerald-300">
                      <span className="inline-flex items-center gap-2 font-medium">
                        <Check className="h-4 w-4" />
                        Direkt verbunden mit {pairedPeer?.deviceName ?? 'deinem Gerät'}
                      </span>
                      <span className="text-[11px]">Aktiv</span>
                    </div>
                  )}

                  {/* Simple Role Picker: Start here vs Enter code */}
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => setPairRole('show')}
                      className={`flex flex-col items-start gap-1 rounded-2xl border p-3.5 text-left transition-colors ${
                        pairRole === 'show'
                          ? 'border-zinc-900 dark:border-zinc-200 bg-zinc-900/[0.04] dark:bg-white/[0.07]'
                          : 'border-zinc-200/80 dark:border-white/[0.08] hover:bg-zinc-100/70 dark:hover:bg-white/[0.03]'
                      }`}
                    >
                      <span className="inline-flex items-center gap-1.5 font-semibold text-zinc-900 dark:text-zinc-100">
                        <QrCode className="h-4 w-4 text-sky-500" />
                        Code anzeigen
                      </span>
                      <span className="text-[11px] text-zinc-500 dark:text-zinc-400">
                        Starte hier und teile den Code mit dem neuen Gerät
                      </span>
                    </button>

                    <button
                      type="button"
                      onClick={() => setPairRole('enter')}
                      className={`flex flex-col items-start gap-1 rounded-2xl border p-3.5 text-left transition-colors ${
                        pairRole === 'enter'
                          ? 'border-zinc-900 dark:border-zinc-200 bg-zinc-900/[0.04] dark:bg-white/[0.07]'
                          : 'border-zinc-200/80 dark:border-white/[0.08] hover:bg-zinc-100/70 dark:hover:bg-white/[0.03]'
                      }`}
                    >
                      <span className="inline-flex items-center gap-1.5 font-semibold text-zinc-900 dark:text-zinc-100">
                        <Smartphone className="h-4 w-4 text-emerald-500" />
                        Code eingeben
                      </span>
                      <span className="text-[11px] text-zinc-500 dark:text-zinc-400">
                        Du hast schon einen Code vom anderen Gerät
                      </span>
                    </button>
                  </div>

                  {pairRole === 'show' ? (
                    <div className="rounded-2xl border border-zinc-200/80 dark:border-white/[0.08] bg-zinc-50/70 dark:bg-white/[0.025] p-4 space-y-4">
                      {!offerCode ? (
                        <div className="py-3 text-center space-y-3">
                          <p className="text-zinc-600 dark:text-zinc-300 max-w-sm mx-auto leading-relaxed">
                            Erstelle mit einem Klick einen einmaligen Verbindungscode. Kein Konto,
                            kein Server – nur deine beiden Geräte.
                          </p>
                          <motion.button
                            whileTap={{ scale: 0.97 }}
                            transition={SPRING_SNAPPY}
                            type="button"
                            onClick={handleCreatePairingCode}
                            className="inline-flex items-center gap-2 rounded-xl bg-zinc-900 dark:bg-zinc-100 px-5 py-2.5 text-xs font-semibold text-white dark:text-zinc-900 hover:opacity-90 transition-opacity"
                          >
                            <QrCode className="h-4 w-4" />
                            Verbindungscode erstellen
                          </motion.button>
                        </div>
                      ) : (
                        <div className="space-y-4">
                          <div className="flex flex-col sm:flex-row items-center gap-4">
                            <SvgQrCode value={offerCode} />
                            <div className="flex-1 space-y-2.5 w-full">
                              <div className="font-semibold text-zinc-900 dark:text-zinc-100">
                                Schritt 1: Code ans andere Gerät senden
                              </div>
                              <p className="text-zinc-500 dark:text-zinc-400 leading-relaxed">
                                Öffne Aether Vault auf deinem zweiten Gerät, wähle „Code eingeben“
                                und füge diesen Code ein.
                              </p>
                              <div className="flex items-center gap-2">
                                <button
                                  type="button"
                                  onClick={() => copyCode(offerCode, 'offer')}
                                  className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-zinc-900 dark:bg-zinc-100 px-3.5 py-2 font-medium text-white dark:text-zinc-900 hover:opacity-90"
                                >
                                  {copiedId === 'offer' ? (
                                    <Check className="h-3.5 w-3.5" />
                                  ) : (
                                    <Copy className="h-3.5 w-3.5" />
                                  )}
                                  {copiedId === 'offer' ? 'Kopiert!' : 'Verbindungscode kopieren'}
                                </button>
                                <button
                                  type="button"
                                  onClick={handleCreatePairingCode}
                                  title="Neuen Code erzeugen"
                                  aria-label="Neuen Code erzeugen"
                                  className="rounded-xl border border-zinc-200 dark:border-white/10 p-2 text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-100"
                                >
                                  <RefreshCw className="h-3.5 w-3.5" />
                                </button>
                              </div>
                            </div>
                          </div>

                          <div className="border-t border-zinc-200/70 dark:border-white/[0.08] pt-3.5 space-y-2">
                            <div className="font-semibold text-zinc-900 dark:text-zinc-100">
                              Schritt 2: Bestätigungs-Code einfügen
                            </div>
                            <div className="flex gap-2">
                              <input
                                type="text"
                                value={incomingAnswer}
                                onChange={(e) => setIncomingAnswer(e.target.value)}
                                placeholder="Bestätigungs-Code vom zweiten Gerät…"
                                aria-label="Bestätigungs-Code einfügen"
                                className="flex-1 rounded-xl border border-zinc-200 dark:border-white/10 bg-white dark:bg-zinc-900 px-3 py-2 text-xs text-zinc-900 dark:text-zinc-100 focus:outline-none focus:ring-2 focus:ring-sky-500/35"
                              />
                              <button
                                type="button"
                                onClick={() => pasteInto(setIncomingAnswer)}
                                title="Aus Zwischenablage einfügen"
                                aria-label="Aus Zwischenablage einfügen"
                                className="rounded-xl border border-zinc-200 dark:border-white/10 px-2.5 text-zinc-600 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-white/10"
                              >
                                <ClipboardPaste className="h-4 w-4" />
                              </button>
                              <button
                                type="button"
                                onClick={handleFinishConnection}
                                className="rounded-xl bg-emerald-600 px-4 py-2 font-semibold text-white hover:bg-emerald-500 transition-colors"
                              >
                                Prüfen
                              </button>
                            </div>
                          </div>

                          {sharedSafety && (
                            <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-3 space-y-2 text-emerald-800 dark:text-emerald-200">
                              <div className="flex items-center justify-between gap-2">
                                <span className="font-semibold">
                                  Schritt 3: Sicherheitsnummer vergleichen (ECDH P-256)
                                </span>
                                <span className="text-base">{sharedSafety.emojiFingerprint.join(' ')}</span>
                              </div>
                              <div className="font-mono text-[11px] tabular-nums">
                                {sharedSafety.safetyNumber}
                              </div>
                              <button
                                type="button"
                                disabled={safetyVerified}
                                onClick={() => void handleConfirmSafetyNumber()}
                                className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl bg-emerald-600 px-3 py-2 font-semibold text-white hover:bg-emerald-500 disabled:opacity-60 transition-colors"
                              >
                                <ShieldCheck className="h-4 w-4" />
                                {safetyVerified
                                  ? 'Bestätigt · E2E-Abgleich freigegeben'
                                  : 'Symbole stimmen überein — E2E-Abgleich starten'}
                              </button>
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  ) : (
                    <div className="rounded-2xl border border-zinc-200/80 dark:border-white/[0.08] bg-zinc-50/70 dark:bg-white/[0.025] p-4 space-y-3.5">
                      <div className="font-semibold text-zinc-900 dark:text-zinc-100">
                        Schritt 1: Code vom anderen Gerät einfügen
                      </div>
                      <div className="flex gap-2">
                        <input
                          type="text"
                          value={incomingOffer}
                          onChange={(e) => setIncomingOffer(e.target.value)}
                          placeholder="Verbindungscode hier einfügen…"
                          aria-label="Verbindungscode einfügen"
                          className="flex-1 rounded-xl border border-zinc-200 dark:border-white/10 bg-white dark:bg-zinc-900 px-3 py-2 text-xs text-zinc-900 dark:text-zinc-100 focus:outline-none focus:ring-2 focus:ring-sky-500/35"
                        />
                        <button
                          type="button"
                          onClick={() => pasteInto(setIncomingOffer)}
                          title="Aus Zwischenablage einfügen"
                          aria-label="Aus Zwischenablage einfügen"
                          className="inline-flex items-center gap-1 rounded-xl border border-zinc-200 dark:border-white/10 px-3 py-2 text-zinc-600 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-white/10"
                        >
                          <ClipboardPaste className="h-3.5 w-3.5" />
                          Einfügen
                        </button>
                      </div>
                      <button
                        type="button"
                        onClick={handleAcceptPairingCode}
                        className="w-full rounded-xl bg-zinc-900 dark:bg-zinc-100 px-4 py-2.5 font-semibold text-white dark:text-zinc-900 hover:opacity-90 transition-opacity"
                      >
                        Bestätigungs-Code erzeugen
                      </button>

                      {answerCode && (
                        <div className="border-t border-zinc-200/70 dark:border-white/[0.08] pt-3.5 space-y-2.5">
                          <div className="font-semibold text-zinc-900 dark:text-zinc-100">
                            Schritt 2: Bestätigungs-Code zurücksenden
                          </div>
                          <button
                            type="button"
                            onClick={() => copyCode(answerCode, 'answer')}
                            className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl bg-zinc-900 dark:bg-zinc-100 px-4 py-2.5 font-semibold text-white dark:text-zinc-900 hover:opacity-90 transition-opacity"
                          >
                            {copiedId === 'answer' ? (
                              <Check className="h-4 w-4" />
                            ) : (
                              <Copy className="h-4 w-4" />
                            )}
                            {copiedId === 'answer'
                              ? 'Bestätigungs-Code kopiert!'
                              : 'Bestätigungs-Code kopieren'}
                          </button>
                          {sharedSafety && (
                            <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-3 space-y-2 text-emerald-800 dark:text-emerald-200">
                              <div className="flex items-center justify-between gap-2">
                                <span className="font-semibold">
                                  Schritt 3: Sicherheits-Symbole abgleichen
                                </span>
                                <span className="text-base">{sharedSafety.emojiFingerprint.join(' ')}</span>
                              </div>
                              <div className="font-mono text-[11px] tabular-nums">
                                {sharedSafety.safetyNumber}
                              </div>
                              <button
                                type="button"
                                disabled={safetyVerified}
                                onClick={() => void handleConfirmSafetyNumber()}
                                className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl bg-emerald-600 px-3 py-2 font-semibold text-white hover:bg-emerald-500 disabled:opacity-60 transition-colors"
                              >
                                <ShieldCheck className="h-4 w-4" />
                                {safetyVerified
                                  ? 'Bestätigt · E2E-Abgleich freigegeben'
                                  : 'Symbole stimmen überein — E2E-Abgleich starten'}
                              </button>
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )}

              {/* MODE 2: INSTANT LIVE SYNC ACROSS WINDOWS / TABS */}
              {tab === 'live' && (
                <div className="rounded-2xl border border-zinc-200/80 dark:border-white/[0.08] bg-zinc-50/70 dark:bg-white/[0.025] p-5 space-y-4 text-xs">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <h3 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                        Automatischer Live-Abgleich
                      </h3>
                      <p className="mt-0.5 text-zinc-500 dark:text-zinc-400">
                        Öffne Aether Vault in einem zweiten Fenster – jede Änderung erscheint sofort
                        synchron, ganz ohne Server.
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => toggleBroadcastMesh(!syncState.meshEnabled)}
                        className={`rounded-xl px-4 py-2 font-semibold transition-colors ${
                          syncState.meshEnabled
                            ? 'bg-emerald-600 text-white hover:bg-emerald-500'
                            : 'bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-900 hover:opacity-90'
                        }`}
                      >
                        {syncState.meshEnabled ? 'Aktiv (Ausschalten)' : 'Einschalten'}
                      </button>
                      {syncState.meshEnabled && (
                        <motion.button
                          whileTap={{ scale: 0.95 }}
                          transition={SPRING_SNAPPY}
                          type="button"
                          onClick={broadcastSyncPulse}
                          className="inline-flex items-center gap-1.5 rounded-xl border border-zinc-200 dark:border-white/15 px-3 py-2 font-medium text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-white/10"
                        >
                          <RefreshCw className="h-3.5 w-3.5" />
                          Jetzt abgleichen
                        </motion.button>
                      )}
                    </div>
                  </div>

                  <div className="flex flex-col sm:flex-row items-center justify-center gap-5 py-3">
                    <div className="rounded-2xl border border-zinc-200/80 dark:border-white/10 bg-[var(--aether-surface)] px-4 py-3 text-center min-w-[150px]">
                      <Laptop className="mx-auto h-5 w-5 text-zinc-700 dark:text-zinc-200" />
                      <div className="mt-1 font-semibold text-zinc-900 dark:text-zinc-100">
                        {syncState.deviceName}
                      </div>
                      <div className="text-[11px] text-zinc-400">Dieses Fenster</div>
                    </div>

                    <div className="relative flex items-center justify-center w-24 h-6">
                      <div className="h-[2px] w-full bg-zinc-300 dark:bg-white/15" />
                      {syncState.meshEnabled && (
                        <motion.div
                          animate={{ x: [-34, 34, -34] }}
                          transition={{ duration: 2, repeat: Infinity, ease: 'easeInOut' }}
                          className="absolute h-2 w-2 rounded-full bg-emerald-500"
                        />
                      )}
                    </div>

                    <div className="rounded-2xl border border-zinc-200/80 dark:border-white/10 bg-[var(--aether-surface)] px-4 py-3 text-center min-w-[160px]">
                      <Smartphone className="mx-auto h-5 w-5 text-zinc-500 dark:text-zinc-300" />
                      <div className="mt-1 font-semibold text-zinc-900 dark:text-zinc-100">
                        {syncState.connectedPeers.length > 0
                          ? `${syncState.connectedPeers.length} Verbunden`
                          : 'Bereit für 2. Fenster'}
                      </div>
                      <div className="text-[11px] text-zinc-400">
                        {syncState.connectedPeers[0]?.name ?? 'Wartet auf Verbindung'}
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {/* MODE 3: ENCRYPTED FILE SHARE (USB / AIRDROP / NAS) */}
              {tab === 'file' && (
                <div className="rounded-2xl border border-zinc-200/80 dark:border-white/[0.08] bg-zinc-50/70 dark:bg-white/[0.025] p-5 space-y-4 text-xs">
                  <div>
                    <h3 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                      Verschlüsselte Sicherungsdatei teilen
                    </h3>
                    <p className="mt-0.5 text-zinc-500 dark:text-zinc-400">
                      Ideal für AirDrop, USB-Stick oder Heimnetzwerk. Beim Einlesen werden beide
                      Geräte automatisch und verlustfrei zusammengeführt.
                    </p>
                  </div>

                  <div className="space-y-2.5">
                    <input
                      type="password"
                      value={filePass}
                      onChange={(e) => setFilePass(e.target.value)}
                      placeholder="Passwort für deine Sicherungsdatei…"
                      aria-label="Passwort für Sicherungsdatei"
                      className="w-full rounded-xl border border-zinc-200 dark:border-white/10 bg-white dark:bg-zinc-900 px-3.5 py-2.5 text-xs text-zinc-900 dark:text-zinc-100 focus:outline-none focus:ring-2 focus:ring-sky-500/35"
                    />
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      <button
                        type="button"
                        onClick={handleFileExport}
                        className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-zinc-900 dark:bg-zinc-100 px-4 py-2.5 font-semibold text-white dark:text-zinc-900 hover:opacity-90 transition-opacity"
                      >
                        <Download className="h-3.5 w-3.5" />
                        Tresor sichern (.aether)
                      </button>
                      <label className="inline-flex cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-zinc-200 dark:border-white/15 px-4 py-2.5 font-semibold text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-white/10 transition-colors">
                        <Upload className="h-3.5 w-3.5" />
                        Datei zusammenführen
                        <input
                          type="file"
                          accept=".aether,.json"
                          onChange={handleFileImport}
                          className="sr-only"
                        />
                      </label>
                    </div>
                  </div>

                  {lastMergePreview && (
                    <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-3 text-emerald-700 dark:text-emerald-300 tabular-nums">
                      Erfolgreich zusammengeführt: +{lastMergePreview.added} neu ·{' '}
                      {lastMergePreview.updated} aktualisiert ·{' '}
                      {lastMergePreview.conflictsPreserved} Konflikte geschützt.
                    </div>
                  )}
                </div>
              )}

              {/* Quiet Collapsible Activity Log */}
              <div className="border-t border-zinc-200/70 dark:border-white/[0.07] pt-3 text-xs">
                <button
                  type="button"
                  onClick={() => setShowLogs((v) => !v)}
                  aria-expanded={showLogs}
                  className="flex w-full items-center justify-between text-zinc-500 dark:text-zinc-400 hover:text-zinc-800 dark:hover:text-zinc-200"
                >
                  <span>Letzte Aktivitäten ({syncState.logs.length})</span>
                  {showLogs ? (
                    <ChevronDown className="h-3.5 w-3.5" />
                  ) : (
                    <ChevronRight className="h-3.5 w-3.5" />
                  )}
                </button>
                {showLogs && (
                  <div className="mt-2.5">
                    {syncState.logs.length === 0 ? (
                      <p className="text-zinc-400">Noch keine Synchronisationen aufgezeichnet.</p>
                    ) : (
                      <ul className="max-h-28 overflow-y-auto space-y-1.5">
                        {syncState.logs.map((entry) => (
                          <li
                            key={entry.id}
                            className="flex items-center justify-between gap-2 text-[11px] text-zinc-600 dark:text-zinc-300"
                          >
                            <span className="truncate">{entry.summary}</span>
                            <span className="shrink-0 text-zinc-400 tabular-nums">
                              {new Date(entry.timestamp).toLocaleTimeString('de-DE', {
                                hour: '2-digit',
                                minute: '2-digit',
                              })}
                            </span>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                )}
              </div>
            </GlassSurface>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}
