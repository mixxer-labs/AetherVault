import React, { useRef, useState } from 'react';
import { Download, FileText, Image as ImageIcon, Lock, Paperclip, Upload } from 'lucide-react';
import type { NoteBlock } from '../../types';
import {
  ALLOWED_ATTACHMENT_MIMES,
  isSafeAttachmentDataUrl,
  MAX_ATTACHMENT_DATA_URL_LENGTH,
} from '../../services/vaultValidator';

interface AttachmentBlockProps {
  block: NoteBlock;
  encryptionEnabled: boolean;
  onChange: (patch: Partial<NoteBlock>) => void;
}

function formatFileSize(bytes?: number): string {
  if (!bytes || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function AttachmentBlock({
  block,
  encryptionEnabled,
  onChange,
}: AttachmentBlockProps) {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [error, setError] = useState<string | null>(null);

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setError(null);

    const mime = file.type.toLowerCase();
    if (!(ALLOWED_ATTACHMENT_MIMES as readonly string[]).includes(mime)) {
      setError(
        'Dateityp nicht erlaubt. Unterstützt: PNG, JPEG, WEBP, GIF, PDF, TXT, CSV, JSON (kein SVG/HTML).'
      );
      return;
    }

    if (file.size > 5 * 1024 * 1024) {
      setError('Datei ist größer als 5 MB. Bitte eine kleinere Datei wählen.');
      return;
    }

    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = typeof reader.result === 'string' ? reader.result : '';
      if (dataUrl.length > MAX_ATTACHMENT_DATA_URL_LENGTH || !isSafeAttachmentDataUrl(dataUrl)) {
        setError('Datei konnte nicht sicher validiert werden.');
        return;
      }
      onChange({
        attachmentId: block.attachmentId ?? `att_${Date.now().toString(36)}`,
        attachmentName: file.name,
        attachmentMime: mime,
        attachmentSize: file.size,
        attachmentDataUrl: dataUrl,
        content: file.name,
      });
    };
    reader.onerror = () => {
      setError('Datei konnte nicht gelesen werden.');
    };
    reader.readAsDataURL(file);
  };

  const handleDownload = () => {
    if (!block.attachmentDataUrl) return;
    const a = document.createElement('a');
    a.href = block.attachmentDataUrl;
    a.download = block.attachmentName || 'anhang';
    a.click();
  };

  const isImage = Boolean(
    block.attachmentMime?.startsWith('image/') && block.attachmentDataUrl
  );

  return (
    <div className="my-1.5 rounded-2xl border border-[var(--aether-border)] bg-zinc-50/70 dark:bg-white/[0.025] p-3.5 space-y-2.5">
      <input
        ref={inputRef}
        type="file"
        accept="image/png,image/jpeg,image/webp,image/gif,application/pdf,.txt,.csv,.json"
        className="hidden"
        onChange={handleFileChange}
      />

      {!block.attachmentDataUrl ? (
        <div className="flex flex-wrap items-center justify-between gap-3 py-1">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[var(--aether-accent-soft)] text-[var(--aether-accent)]">
              <Paperclip className="h-4 w-4" />
            </span>
            <div className="min-w-0">
              <div className="text-xs font-semibold text-zinc-900 dark:text-zinc-100">
                Bild oder Datei anhängen
              </div>
              <div className="text-[11px] text-zinc-500 dark:text-zinc-400">
                {encryptionEnabled
                  ? 'Wird direkt mit AES-256-GCM in deinem lokalen Tresor verschlüsselt (max. 5 MB).'
                  : 'Bleibt rein lokal im Tresor (max. 5 MB; mit Master-Passphrase AES-256-GCM verschlüsselt).'}
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={() => inputRef.current?.click()}
            className="inline-flex items-center gap-1.5 rounded-xl bg-[var(--aether-accent)] px-3 py-1.5 text-xs font-semibold text-[var(--aether-accent-contrast)] hover:opacity-90 transition-opacity"
          >
            <Upload className="h-3.5 w-3.5" />
            Datei wählen
          </button>
        </div>
      ) : (
        <div className="space-y-2.5">
          {isImage && (
            <div className="overflow-hidden rounded-xl border border-[var(--aether-border)] bg-zinc-950/5 dark:bg-black/30">
              <img
                src={block.attachmentDataUrl}
                alt={block.attachmentName || 'Verschlüsselter Bildanhang'}
                referrerPolicy="no-referrer"
                className="max-h-96 w-full object-contain"
              />
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="flex items-center gap-2 min-w-0">
              {isImage ? (
                <ImageIcon className="h-4 w-4 shrink-0 text-[var(--aether-accent)]" />
              ) : (
                <FileText className="h-4 w-4 shrink-0 text-[var(--aether-accent)]" />
              )}
              <span className="truncate font-medium text-zinc-900 dark:text-zinc-100">
                {block.attachmentName || 'Anhang'}
              </span>
              <span className="shrink-0 text-[11px] text-zinc-400 tabular-nums">
                {formatFileSize(block.attachmentSize)}
              </span>
              <span className="inline-flex shrink-0 items-center gap-1 text-[11px] text-emerald-600 dark:text-emerald-400">
                <Lock className="h-3 w-3" />
                {encryptionEnabled ? 'AES-256-GCM' : 'Lokal'}
              </span>
            </div>

            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={handleDownload}
                className="inline-flex items-center gap-1 rounded-lg border border-[var(--aether-border)] px-2.5 py-1 text-[11px] font-medium text-zinc-700 dark:text-zinc-200 hover:bg-zinc-200/60 dark:hover:bg-white/10"
              >
                <Download className="h-3 w-3" />
                Laden
              </button>
              <button
                type="button"
                onClick={() => inputRef.current?.click()}
                className="inline-flex items-center gap-1 rounded-lg border border-[var(--aether-border)] px-2.5 py-1 text-[11px] font-medium text-zinc-600 dark:text-zinc-300 hover:bg-zinc-200/60 dark:hover:bg-white/10"
              >
                Ersetzen
              </button>
            </div>
          </div>
        </div>
      )}

      {error && <p className="text-[11px] text-rose-500">{error}</p>}
    </div>
  );
}
