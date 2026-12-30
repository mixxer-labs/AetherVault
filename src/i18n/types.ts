export type SupportedLocale = 'de' | 'en' | 'es' | 'fr' | 'it' | 'pt-BR' | 'tr' | 'pl';

export interface LocaleInfo {
  code: SupportedLocale;
  nativeName: string;
  englishName: string;
  intlLocale: string;
  speechLocale: string;
  completeness: 'full' | 'core';
}

export const SUPPORTED_LOCALES: LocaleInfo[] = [
  {
    code: 'de',
    nativeName: 'Deutsch',
    englishName: 'German',
    intlLocale: 'de-DE',
    speechLocale: 'de-DE',
    completeness: 'full',
  },
  {
    code: 'en',
    nativeName: 'English',
    englishName: 'English',
    intlLocale: 'en-US',
    speechLocale: 'en-US',
    completeness: 'full',
  },
  {
    code: 'es',
    nativeName: 'Español',
    englishName: 'Spanish',
    intlLocale: 'es-ES',
    speechLocale: 'es-ES',
    completeness: 'core',
  },
  {
    code: 'fr',
    nativeName: 'Français',
    englishName: 'French',
    intlLocale: 'fr-FR',
    speechLocale: 'fr-FR',
    completeness: 'core',
  },
  {
    code: 'it',
    nativeName: 'Italiano',
    englishName: 'Italian',
    intlLocale: 'it-IT',
    speechLocale: 'it-IT',
    completeness: 'core',
  },
  {
    code: 'pt-BR',
    nativeName: 'Português (Brasil)',
    englishName: 'Portuguese (Brazil)',
    intlLocale: 'pt-BR',
    speechLocale: 'pt-BR',
    completeness: 'core',
  },
  {
    code: 'tr',
    nativeName: 'Türkçe',
    englishName: 'Turkish',
    intlLocale: 'tr-TR',
    speechLocale: 'tr-TR',
    completeness: 'core',
  },
  {
    code: 'pl',
    nativeName: 'Polski',
    englishName: 'Polish',
    intlLocale: 'pl-PL',
    speechLocale: 'pl-PL',
    completeness: 'core',
  },
];
