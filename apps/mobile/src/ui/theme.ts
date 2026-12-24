// Colours, letter styles and sizes. Every pair of text and background colour here has a contrast of at least 4.5 to 1.
import type { Settings } from '@/core/settings'

export interface Palette {
  dark: boolean
  bg: string
  surface: string
  text: string
  muted: string
  border: string
  accent: string
  onAccent: string
  mark: string
  danger: string
}

const PALETTES: Record<Settings['theme'], Palette> = {
  light: { dark: false, bg: '#FBFAF7', surface: '#FFFFFF', text: '#1D1B16', muted: '#5F5A4F', border: '#DDD8CC', accent: '#8A4B08', onAccent: '#FFFFFF', mark: '#FFE08A', danger: '#A3261F' },
  sepia: { dark: false, bg: '#F4ECD8', surface: '#FBF5E6', text: '#3B2F1E', muted: '#66563F', border: '#D9CBAA', accent: '#7A4A12', onAccent: '#FFFFFF', mark: '#F2CE6B', danger: '#9A2A1F' },
  dark: { dark: true, bg: '#121212', surface: '#1E1E1E', text: '#E8E3D8', muted: '#A8A296', border: '#3A3833', accent: '#E0A458', onAccent: '#1A1204', mark: '#6B5200', danger: '#FF8A80' },
}

const FONTS = {
  serif: { regular: 'NotoSerifSinhala_400Regular', bold: 'NotoSerifSinhala_700Bold' },
  sans: { regular: 'NotoSansSinhala_400Regular', bold: 'NotoSansSinhala_700Bold' },
} as const

const READ_BASE = 18
const UI_BASE = 16
/** Sinhala letters carry marks above and below the line, so lines need more room than Latin text. */
const LINE = 1.75

export interface Theme extends Palette {
  /** Letter style for reading. */
  font: { regular: string; bold: string }
  /** Letter style for buttons and lists. */
  uiFont: { regular: string; bold: string }
  readSize: number
  uiSize: number
  lineHeight: (size: number) => number
  /** Smallest height of anything that can be tapped. */
  touch: number
  space: number
}

export function makeTheme(settings: Settings): Theme {
  const uiSize = Math.round(UI_BASE * (settings.elderMode ? 1.3 : 1))
  return {
    ...PALETTES[settings.theme],
    font: FONTS[settings.font],
    uiFont: FONTS.sans,
    readSize: Math.round(READ_BASE * settings.fontScale),
    uiSize,
    lineHeight: (size) => Math.round(size * LINE),
    touch: settings.elderMode ? 64 : 48,
    space: 16,
  }
}
