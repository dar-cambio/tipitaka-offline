// One paragraph of a sutta, in one or two texts.
import { View } from 'react-native'
import type { TextStyle } from 'react-native'

import type { EntryRow, ShownText, TextColumn } from '@/core/library'
import { useApp } from './AppContext'
import { AppText } from './kit'
import { RichText } from './RichText'

/** Two em spaces: the first-line indent of a paragraph. Drawn, never stored. */
const INDENT = '\u2003\u2003'
const HEADING_SCALE = [1.05, 1.05, 1.15, 1.3, 1.4, 1.5]

export function EntryView({ entry, texts, terms, fold, onFootnote }: {
  entry: EntryRow
  texts: ShownText[]
  terms: string[]
  fold: boolean
  onFootnote: (entry: EntryRow, column: TextColumn) => void
}) {
  const { theme, t } = useApp()

  const styleFor = (shown: ShownText, second: boolean): TextStyle => {
    const heading = shown.type === 'heading'
    const size = Math.round(theme.readSize * (heading ? (HEADING_SCALE[Math.min(Math.max(entry.level, 0), 5)] ?? 1.05) : 1))
    return {
      color: second ? theme.muted : theme.text,
      fontFamily: heading ? theme.font.bold : theme.font.regular,
      fontSize: size,
      lineHeight: theme.lineHeight(size),
      textAlign: heading || shown.type === 'centered' ? 'center' : 'left',
      marginLeft: shown.type === 'gatha' ? theme.space * 1.5 : 0,
      marginTop: heading ? theme.space : 0,
    }
  }

  return (
    <View style={{ paddingHorizontal: theme.space, paddingVertical: 6 }}>
      {texts.map((shown, index) => (
        <View
          key={shown.column}
          style={index > 0 ? { marginTop: 6, paddingLeft: 10, borderLeftWidth: 3, borderLeftColor: theme.border } : undefined}>
          {shown.fallback ? (
            <AppText variant="small" muted accessibilityLabel={t('reader.fallback', { label: t(`label.${shown.column}`) })}>
              {t(`label.${shown.column}`)}
            </AppText>
          ) : null}
          <RichText
            raw={shown.text}
            pali={shown.column === 'pali'}
            terms={terms}
            fold={fold}
            lead={shown.type === 'paragraph' ? INDENT : ''}
            style={styleFor(shown, index > 0)}
            onFootnote={() => onFootnote(entry, shown.column)}
          />
        </View>
      ))}
    </View>
  )
}
