// One search result: the sutta, where it is, and the words around the match.
import { Pressable, Text, View } from 'react-native'

import { displayTitle } from '@/core/library'
import type { SearchHit } from '@/core/search'
import { useApp } from './AppContext'
import { AppText } from './kit'

/** The snippet with its matches marked. The ranges cover whole words. */
function Snippet({ hit }: { hit: SearchHit }) {
  const { theme } = useApp()
  const parts: { text: string; mark: boolean }[] = []
  let at = 0
  for (const [start, end] of hit.ranges) {
    if (start > at) parts.push({ text: hit.snippet.slice(at, start), mark: false })
    parts.push({ text: hit.snippet.slice(start, end), mark: true })
    at = end
  }
  if (at < hit.snippet.length) parts.push({ text: hit.snippet.slice(at), mark: false })
  const size = theme.uiSize
  return (
    <Text style={{ color: theme.text, fontFamily: theme.font.regular, fontSize: size, lineHeight: theme.lineHeight(size), marginTop: 4 }}>
      {parts.map((part, index) => (part.mark ? <Text key={index} style={{ backgroundColor: theme.mark }}>{part.text}</Text> : part.text))}
    </Text>
  )
}

export function SearchResultRow({ hit, collectionName, onPress }: { hit: SearchHit; collectionName: string; onPress: () => void }) {
  const { theme, t } = useApp()
  const title = displayTitle(hit)
  const where = [collectionName, hit.parentTitle].filter(Boolean).join(' › ')
  const more = hit.hitsInNode > 1 ? t('search.moreInSutta', { count: hit.hitsInNode - 1 }) : ''
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={[title.main, where, hit.snippet, more].filter(Boolean).join('. ')}
      onPress={onPress}
      android_ripple={{ color: theme.border }}
      style={{ paddingHorizontal: theme.space, paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: theme.border, backgroundColor: theme.surface }}>
      <AppText bold>{title.main}</AppText>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap' }}>
        <AppText variant="small" muted>{where}</AppText>
        {hit.snippet === '' ? <AppText variant="small" style={{ color: theme.accent }}>{`  ${t('search.name')}`}</AppText> : null}
      </View>
      {hit.snippet !== '' ? <Snippet hit={hit} /> : null}
      {more ? <AppText variant="small" style={{ color: theme.accent, marginTop: 4 }}>{more}</AppText> : null}
    </Pressable>
  )
}
