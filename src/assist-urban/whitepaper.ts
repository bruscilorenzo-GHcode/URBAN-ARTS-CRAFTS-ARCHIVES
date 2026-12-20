import type { UiLang } from './i18n'

export interface WhitepaperMeta {
  version: string
  date: string
  pages: number
  files: Record<UiLang, string>
}

export const WHITEPAPER: WhitepaperMeta = {
  version: 'v7.2',
  date: '16 December 2026',
  pages: 17,
  files: {
    it: '/whitepaper/versioni-oltre-i-confini-giornalisti-v7.2-it.pdf',
    en: '/whitepaper/versions-across-borders-journalists-v7.2-en.pdf',
  },
}

export function whitepaperFile(lang: UiLang): string {
  return WHITEPAPER.files[lang]
}
