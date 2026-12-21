import type { UiLang } from './i18n'

export interface WhitepaperMeta {
  version: string
  date: string
  pages: number
  files: Record<UiLang, string>
  /** Languages actually available as a separate PDF. */
  available: UiLang[]
}

export const WHITEPAPER: WhitepaperMeta = {
  version: 'v1.0',
  date: '21 December 2026',
  pages: 13,
  available: ['it'],
  files: {
    it: '/whitepaper/archivi-viventi-spazio-pubblico-v1.0-it.pdf',
    en: '/whitepaper/archivi-viventi-spazio-pubblico-v1.0-it.pdf',
  },
}

export function whitepaperFile(lang: UiLang): string {
  return WHITEPAPER.files[lang]
}
