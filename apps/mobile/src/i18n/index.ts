// The words of the interface, in Sinhala and English. Sutta text never passes through here.
import enJson from './en.json'
import siJson from './si.json'

export type MessageKey = keyof typeof enJson
export type Language = 'si' | 'en'
export const en: Record<MessageKey, string> = enJson
export const si: Record<MessageKey, string> = siJson

let current: Language = 'en'

export function setLanguage(language: Language): void {
  current = language
}

export function getLanguage(): Language {
  return current
}

export type Translate = (key: MessageKey, vars?: Record<string, string | number>) => string

/**
 * The text function for one language. Screens take theirs from the app context, so a change
 * of language gives them a new function and they draw again.
 */
export function translator(language: Language): Translate {
  const table = language === 'si' ? si : en
  return (key, vars = {}) => {
    const template = table[key] ?? en[key] ?? key
    return template.replace(/\{([a-zA-Z]+)\}/g, (hole, name: string) => (name in vars ? String(vars[name]) : hole))
  }
}

/** The text for a key in the language set with setLanguage, with {name} places filled in. */
export function t(key: MessageKey, vars: Record<string, string | number> = {}): string {
  return translator(current)(key, vars)
}
