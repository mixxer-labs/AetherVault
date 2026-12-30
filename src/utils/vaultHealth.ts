import type { SupportedLocale, UserPreferences, VaultSecurityMeta } from '../types';
import type { StorageStats } from '../services/platformAdapter';
import { BACKUP_REMINDER_INTERVAL_DAYS } from './vaultMaintenance';

/**
 * Ehrliche Tresor-Gesundheitsampel ohne Spielereien oder ausgedachte Prozentwerte.
 * Bewertet strikt drei reale Fakten:
 * 1. Verschlüsselung (Format v2 + PBKDF2 600k + Recovery vs. v1 vs. unverschlüsselt)
 * 2. Backup-Alter & Backup-Probe (≤30 Tage geprüft vs. älter/ungeprüft vs. kein Backup)
 * 3. Speicher-Persistenz (IndexedDB + navigator.storage.persisted() vs. unbestätigt vs. Fallback)
 */

export type HealthLevel = 'good' | 'warn' | 'risk';

export interface VaultHealthPillar {
  id: 'encryption' | 'backup' | 'persistence';
  level: HealthLevel;
  title: string;
  statusLabel: string;
  detail: string;
  actionId?: 'setup-encryption' | 'run-backup' | 'run-probe' | 'request-persistence';
  actionLabel?: string;
}

export interface VaultHealthReport {
  overall: HealthLevel;
  overallLabel: string;
  pillars: VaultHealthPillar[];
}

export interface VaultHealthInput {
  security: VaultSecurityMeta;
  preferences: Pick<
    UserPreferences,
    'lastBackupAt' | 'lastBackupVerifiedAt' | 'lastAutoBackupAt' | 'autoBackupFileName'
  >;
  storageStats: Pick<StorageStats, 'backend' | 'persisted' | 'isFallback'> | null;
  activeNotesCount: number;
  locale?: SupportedLocale;
  now?: number;
}

const MS_PER_DAY = 86_400_000;

export function evaluateVaultHealth(input: VaultHealthInput): VaultHealthReport {
  const isEn = input.locale === 'en';
  const now = input.now ?? Date.now();
  const pillars: VaultHealthPillar[] = [];

  // 1. Encryption Pillar
  if (!input.security.encryptionEnabled) {
    pillars.push({
      id: 'encryption',
      level: 'risk',
      title: isEn ? 'Encryption' : 'Verschlüsselung',
      statusLabel: isEn ? 'Off (plaintext)' : 'Aus (Klartext)',
      detail: isEn
        ? 'Notes are stored locally without AES-256-GCM encryption.'
        : 'Notizen liegen aktuell ohne AES-256-GCM-Verschlüsselung im lokalen Speicher.',
      actionId: 'setup-encryption',
      actionLabel: isEn ? 'Enable encryption' : 'Verschlüsselung aktivieren',
    });
  } else if (input.security.keyFormatVersion !== 2 || !input.security.wrappedByRecovery) {
    pillars.push({
      id: 'encryption',
      level: 'warn',
      title: isEn ? 'Encryption' : 'Verschlüsselung',
      statusLabel: isEn ? 'Legacy v1' : 'Format v1 (Upgrade offen)',
      detail: isEn
        ? 'Encrypted, but still on format v1 without wrapped recovery key. Lock & unlock once to migrate.'
        : 'Verschlüsselt, aber noch Format v1 ohne verpackten Recovery-Schlüssel. Einmal sperren & entsperren migriert automatisch.',
    });
  } else {
    const kdfK = Math.round((input.security.kdfIterations ?? 600_000) / 1000);
    pillars.push({
      id: 'encryption',
      level: 'good',
      title: isEn ? 'Encryption' : 'Verschlüsselung',
      statusLabel: isEn ? `AES-256-GCM v2 (${kdfK}k)` : `AES-256-GCM v2 (${kdfK}k)`,
      detail: isEn
        ? 'Per-note AES-256-GCM encryption with 12-word recovery key wrapping active.'
        : 'Per-Notiz AES-256-GCM mit 12-Wörter-Recovery-Key-Wrapping aktiv.',
    });
  }

  // 2. Backup Age & Verification Pillar
  const latestBackupTs = Math.max(
    input.preferences.lastBackupAt ?? 0,
    input.preferences.lastAutoBackupAt ?? 0
  );
  const lastProbeTs = input.preferences.lastBackupVerifiedAt ?? 0;

  if (input.activeNotesCount === 0 && latestBackupTs === 0) {
    pillars.push({
      id: 'backup',
      level: 'good',
      title: isEn ? 'Backup' : 'Backup & Probe',
      statusLabel: isEn ? 'Ready' : 'Bereit',
      detail: isEn
        ? 'No notes yet. Create an encrypted .aether backup once you start writing.'
        : 'Noch keine Notizen vorhanden. Sobald du schreibst, lohnt sich ein verschlüsseltes .aether-Backup.',
    });
  } else if (latestBackupTs === 0) {
    pillars.push({
      id: 'backup',
      level: 'risk',
      title: isEn ? 'Backup' : 'Backup & Probe',
      statusLabel: isEn ? 'No backup yet' : 'Kein Backup vorhanden',
      detail: isEn
        ? 'No encrypted backup has been created yet on this device.'
        : 'Es wurde noch kein verschlüsseltes Backup für diesen Tresor erstellt.',
      actionId: 'run-backup',
      actionLabel: isEn ? 'Create backup' : 'Backup erstellen',
    });
  } else {
    const ageDays = Math.max(0, Math.floor((now - latestBackupTs) / MS_PER_DAY));
    if (ageDays > 90) {
      pillars.push({
        id: 'backup',
        level: 'risk',
        title: isEn ? 'Backup' : 'Backup & Probe',
        statusLabel: isEn ? `${ageDays}d old` : `${ageDays} Tage alt`,
        detail: isEn
          ? `Your last backup is ${ageDays} days old. Export a fresh .aether backup.`
          : `Dein letztes Backup ist ${ageDays} Tage alt. Erstelle ein aktuelles .aether-Backup.`,
        actionId: 'run-backup',
        actionLabel: isEn ? 'Update backup' : 'Backup erneuern',
      });
    } else if (ageDays > BACKUP_REMINDER_INTERVAL_DAYS || lastProbeTs === 0) {
      pillars.push({
        id: 'backup',
        level: 'warn',
        title: isEn ? 'Backup' : 'Backup & Probe',
        statusLabel:
          lastProbeTs === 0
            ? isEn
              ? `${ageDays}d · Unverified`
              : `${ageDays} T. · Ungeprüft`
            : isEn
              ? `${ageDays}d old`
              : `${ageDays} Tage alt`,
        detail:
          lastProbeTs === 0
            ? isEn
              ? 'Backup exists, but has not been decryption-tested yet with Backup Probe.'
              : 'Backup vorhanden, aber noch nicht per Backup-Probe auf Entschlüsselbarkeit geprüft.'
            : isEn
              ? `Last backup was ${ageDays} days ago (recommended: every 30 days).`
              : `Letztes Backup vor ${ageDays} Tagen (Empfehlung: alle 30 Tage).`,
        actionId: lastProbeTs === 0 ? 'run-probe' : 'run-backup',
        actionLabel:
          lastProbeTs === 0
            ? isEn
              ? 'Run Backup Probe'
              : 'Backup-Probe starten'
            : isEn
              ? 'Refresh backup'
              : 'Backup aktualisieren',
      });
    } else {
      pillars.push({
        id: 'backup',
        level: 'good',
        title: isEn ? 'Backup' : 'Backup & Probe',
        statusLabel: isEn
          ? ageDays === 0
            ? 'Verified today'
            : `${ageDays}d · Verified`
          : ageDays === 0
            ? 'Heute geprüft'
            : `${ageDays} T. · Geprüft`,
        detail: input.preferences.autoBackupFileName
          ? isEn
            ? `Verified backup · Auto-backup file: ${input.preferences.autoBackupFileName}`
            : `Geprüftes Backup · Auto-Backup-Datei: ${input.preferences.autoBackupFileName}`
          : isEn
            ? 'Recent backup verified with decryption probe.'
            : 'Aktuelles Backup vorhanden und per Entschlüsselungs-Probe bestätigt.',
      });
    }
  }

  // 3. Storage Persistence Pillar
  const backend = input.storageStats?.backend ?? 'IndexedDB';
  const isIndexedDb = backend.toLowerCase() === 'indexeddb';
  const persisted = Boolean(input.storageStats?.persisted);
  if (!isIndexedDb || input.storageStats?.isFallback) {
    pillars.push({
      id: 'persistence',
      level: 'risk',
      title: isEn ? 'Storage Persistence' : 'Speicher-Persistenz',
      statusLabel: isEn ? `Fallback (${backend})` : `Fallback (${backend})`,
      detail: isEn
        ? 'IndexedDB is unavailable; browser may evict fallback storage. Export backups regularly.'
        : 'IndexedDB nicht verfügbar; Ersatzspeicher kann vom Browser geleert werden. Bitte regelmäßig sichern.',
    });
  } else if (!persisted) {
    pillars.push({
      id: 'persistence',
      level: 'warn',
      title: isEn ? 'Storage Persistence' : 'Speicher-Persistenz',
      statusLabel: isEn ? 'IndexedDB · Not persistent' : 'IndexedDB · Nicht dauerhaft',
      detail: isEn
        ? 'Browser has not granted persistent storage yet; low disk space could clear site data.'
        : 'Der Browser hat dauerhaften Speicher noch nicht garantiert; bei Speichermangel können Daten gelöscht werden.',
      actionId: 'request-persistence',
      actionLabel: isEn ? 'Request persistence' : 'Persistenz anfragen',
    });
  } else {
    pillars.push({
      id: 'persistence',
      level: 'good',
      title: isEn ? 'Storage Persistence' : 'Speicher-Persistenz',
      statusLabel: isEn ? 'IndexedDB · Persistent' : 'IndexedDB · Dauerhaft',
      detail: isEn
        ? 'Browser granted persistent storage (protected against automatic cleanup).'
        : 'Dauerhafter Speicher (Persistent Storage) vom Browser bestätigt.',
    });
  }

  const hasRisk = pillars.some((p) => p.level === 'risk');
  const hasWarn = pillars.some((p) => p.level === 'warn');
  const overall: HealthLevel = hasRisk ? 'risk' : hasWarn ? 'warn' : 'good';

  const overallLabel =
    overall === 'good'
      ? isEn
        ? 'Good — Vault protected'
        : 'Gut — Tresor abgesichert'
      : overall === 'warn'
        ? isEn
          ? 'Attention — Recommended improvements'
          : 'Achtung — Empfohlene Schritte offen'
        : isEn
          ? 'Action needed — Unprotected points'
          : 'Handlungsbedarf — Wichtiger Schutz fehlt';

  return {
    overall,
    overallLabel,
    pillars,
  };
}
