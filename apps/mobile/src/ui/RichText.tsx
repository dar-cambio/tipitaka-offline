// Draws one stored text: bold and underlined parts, marked search words, footnote pointers.
import { Text } from 'react-native'
import type { StyleProp, TextStyle } from 'react-native'

import { richPieces } from '@/core/rich'
import { useApp } from './AppContext'

const SUPERSCRIPT: Record<string, string> = { '0': '⁰', '1': '¹', '2': '²', '3': '³', '4': '⁴', '5': '⁵', '6': '⁶', '7': '⁷', '8': '⁸', '9': '⁹' }
const raised = (pointer: string) => [...pointer].map((char) => SUPERSCRIPT[char] ?? char).join('')

export function RichText({ raw, pali, terms, fold, style, lead = '', onFootnote }: {
  raw: string
  pali: boolean
  terms: string[]
  fold: boolean
  style: StyleProp<TextStyle>
  /** Drawn before the text, for the first-line indent of a paragraph. */
  lead?: string
  onFootnote?: (pointer: string) => void
}) {
  const { theme, t } = useApp()
  const pieces = richPieces(raw, { pali, terms, fold })
  return (
    <Text style={style}>
      {lead}
      {pieces.map((piece, index) =>
        piece.footnote !== undefined ? (
          <Text
            key={index}
            accessibilityRole="button"
            accessibilityLabel={t('reader.footnote', { n: piece.footnote })}
            onPress={onFootnote ? () => onFootnote(piece.footnote ?? '') : undefined}
            style={{ color: theme.accent, fontFamily: theme.uiFont.bold }}>
            {` ${raised(piece.footnote)} `}
          </Text>
        ) : piece.bold || piece.underline || piece.mark ? (
          <Text
            key={index}
            style={{
              fontFamily: piece.bold ? theme.font.bold : undefined,
              textDecorationLine: piece.underline ? 'underline' : undefined,
              backgroundColor: piece.mark ? theme.mark : undefined,
            }}>
            {piece.text}
          </Text>
        ) : (
          piece.text
        ),
      )}
    </Text>
  )
}
