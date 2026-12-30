import { de, type TranslationKey } from './locales/de';
import { en } from './locales/en';
import { EXTRA_LOCALES } from './locales/extra';
import { SUPPORTED_LOCALES, type LocaleInfo, type SupportedLocale } from './types';

export { SUPPORTED_LOCALES };
export type { LocaleInfo, SupportedLocale, TranslationKey };

export function normalizeLocale(input: string | undefined | null): SupportedLocale | null {
  if (!input || typeof input !== 'string') return null;
  const cleaned = input.trim().toLowerCase();
  if (!cleaned) return null;

  if (cleaned === 'pt-br' || cleaned.startsWith('pt')) return 'pt-BR';
  const base = cleaned.split('-')[0];
  switch (base) {
    case 'de':
      return 'de';
    case 'en':
      return 'en';
    case 'es':
      return 'es';
    case 'fr':
      return 'fr';
    case 'it':
      return 'it';
    case 'tr':
      return 'tr';
    case 'pl':
      return 'pl';
    default:
      return null;
  }
}

export function detectBrowserLocale(candidates?: readonly string[]): SupportedLocale {
  const list =
    candidates ??
    (typeof navigator !== 'undefined'
      ? [...(navigator.languages ?? []), navigator.language].filter(Boolean)
      : []);

  if (list.length === 0) return 'de';
  for (const cand of list) {
    const match = normalizeLocale(cand);
    if (match) return match;
  }
  return 'en';
}

export function getLocaleInfo(locale: SupportedLocale): LocaleInfo {
  return SUPPORTED_LOCALES.find((l) => l.code === locale) ?? SUPPORTED_LOCALES[0];
}

export function getIntlLocale(locale: SupportedLocale): string {
  return getLocaleInfo(locale).intlLocale;
}

export function getSpeechLocale(locale: SupportedLocale): string {
  return getLocaleInfo(locale).speechLocale;
}

export function translate(
  locale: SupportedLocale,
  key: TranslationKey,
  params?: Record<string, string | number>
): string {
  let template: string;
  if (locale === 'de') {
    template = de[key];
  } else if (locale === 'en') {
    template = en[key];
  } else {
    template = EXTRA_LOCALES[locale]?.[key] ?? en[key] ?? de[key];
  }

  if (!params) return template;
  return template.replace(/\{(\w+)\}/g, (_, k: string) =>
    params[k] !== undefined ? String(params[k]) : `{${k}}`
  );
}

export function formatRelativeTimeLocalized(
  timestamp: number,
  locale: SupportedLocale,
  now = Date.now()
): string {
  const diffMs = Math.max(0, now - timestamp);
  const mins = Math.floor(diffMs / 60_000);
  if (mins < 1) return translate(locale, 'time.justNow');
  if (mins < 60) return translate(locale, 'time.minutesAgo', { n: mins });

  const hours = Math.floor(mins / 60);
  const date = new Date(timestamp);
  const today = new Date(now);
  const intl = getIntlLocale(locale);

  const sameDay =
    date.getFullYear() === today.getFullYear() &&
    date.getMonth() === today.getMonth() &&
    date.getDate() === today.getDate();

  if (sameDay) {
    const time = date.toLocaleTimeString(intl, { hour: '2-digit', minute: '2-digit' });
    return translate(locale, 'time.todayAt', { time });
  }

  if (hours < 48) {
    const yesterday = new Date(now - 86_400_000);
    if (
      date.getFullYear() === yesterday.getFullYear() &&
      date.getMonth() === yesterday.getMonth() &&
      date.getDate() === yesterday.getDate()
    ) {
      return translate(locale, 'time.yesterday');
    }
  }

  return date.toLocaleDateString(intl, { day: '2-digit', month: 'short' });
}

export function getTimeOfDayGreetingLocalized(
  locale: SupportedLocale,
  hour = new Date().getHours()
): string {
  if (hour < 12) return translate(locale, 'greeting.morning');
  if (hour < 18) return translate(locale, 'greeting.day');
  return translate(locale, 'greeting.evening');
}
