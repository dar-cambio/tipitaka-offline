// Search: a word, a name, a question, in Sinhala letters or Latin letters.
import { getPossibleMatches } from '@pnfo/singlish-search'
import { useRouter } from 'expo-router'
import { useEffect, useRef, useState } from 'react'
import { FlatList, Pressable, ScrollView, TextInput, View } from 'react-native'

import { displayTitle, getRoots } from '@/core/library'
import type { NodeRow, TextColumn } from '@/core/library'
import { readerHref } from '@/core/reader'
import { search } from '@/core/search'
import type { SearchHit, SearchOutcome } from '@/core/search'
import { addRecentSearch, getRecentSearches } from '@/core/settings'
import type { MessageKey } from '@/i18n'
import { useApp, usePackDb } from '@/ui/AppContext'
import { AppText, Chip, Screen } from '@/ui/kit'
import { SearchResultRow } from '@/ui/SearchResultRow'

const DEBOUNCE_MS = 300
const ALL_COLUMNS: TextColumn[] = ['apz', 'sinh', 'pali']
const TEXT_CHOICES: { label: MessageKey; columns: TextColumn[] }[] = [
  { label: 'search.allTexts', columns: ALL_COLUMNS },
  { label: 'mode.apz', columns: ['apz'] },
  { label: 'mode.sinh', columns: ['sinh'] },
  { label: 'mode.pali', columns: ['pali'] },
]
const singlish = async (latin: string) => getPossibleMatches(latin, { maxMatches: 300 })

export default function Search() {
  const { theme, t, settings, update, userDb } = useApp()
  const db = usePackDb()
  const router = useRouter()
  const [text, setText] = useState('')
  const [collection, setCollection] = useState<string | null>(null)
  const [phrase, setPhrase] = useState(false)
  const [outcome, setOutcome] = useState<SearchOutcome | null>(null)
  const [roots, setRoots] = useState<NodeRow[]>([])
  const [recent, setRecent] = useState<string[]>([])
  const latest = useRef(0)

  const columns = settings.searchColumns
  const columnsKey = columns.join(',')
  const query = text.trim()

  useEffect(() => {
    void getRoots(db).then(setRoots)
    void getRecentSearches(userDb).then(setRecent)
  }, [db, userDb])

  // Search a moment after the last key press. A newer search always wins over an older one that finishes late.
  useEffect(() => {
    const ticket = ++latest.current
    if (!query) {
      setOutcome(null)
      return
    }
    const timer = setTimeout(() => {
      const chosen = columnsKey.split(',') as TextColumn[]
      void search(db, query, {
        columns: chosen.length === ALL_COLUMNS.length ? undefined : chosen,
        collections: collection ? [collection] : undefined,
        phrase,
        singlish,
      }).then(
        (found) => {
          if (ticket === latest.current) setOutcome(found)
        },
        () => {
          if (ticket === latest.current) setOutcome({ stage: 'none', textStage: 'none', hits: [], totalEntries: 0, understoodAs: [], suggestions: [] })
        },
      )
    }, DEBOUNCE_MS)
    return () => clearTimeout(timer)
  }, [db, query, columnsKey, collection, phrase])

  const remember = async () => {
    if (!query) return
    await addRecentSearch(userDb, query)
    setRecent(await getRecentSearches(userDb))
  }
  const openHit = (hit: SearchHit) => {
    void remember()
    router.push(readerHref(hit.nodeKey, { pos: hit.pos, terms: hit.terms, fold: hit.fold }))
  }
  const collectionName = (code: string) => {
    const root = roots.find((r) => r.collection === code)
    return root ? displayTitle(root).main : code.toUpperCase()
  }

  const notes: string[] = []
  if (outcome) {
    if (outcome.understoodAs.length > 0) notes.push(t('search.understood', { words: outcome.understoodAs.slice(0, 6).join(', ') }))
    if (outcome.textStage === 'forgiving') notes.push(t('search.similar'))
    if (outcome.textStage === 'question') notes.push(t('search.question'))
    if (outcome.hits.length === 0) notes.push(t('search.nothing'))
    else if (outcome.totalEntries > 0) notes.push(t('search.count', { count: outcome.totalEntries }))
  }

  const header = (
    <View>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} accessibilityLabel={t('search.textFilter')} contentContainerStyle={{ paddingHorizontal: theme.space, paddingTop: 8 }}>
        {TEXT_CHOICES.map((choice) => (
          <Chip key={choice.label} label={t(choice.label)} selected={choice.columns.join(',') === columnsKey} onPress={() => void update({ searchColumns: choice.columns })} />
        ))}
        <Chip label={t('search.exactPhrase')} selected={phrase} onPress={() => setPhrase(!phrase)} />
      </ScrollView>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} accessibilityLabel={t('search.collectionFilter')} contentContainerStyle={{ paddingHorizontal: theme.space }}>
        <Chip label={t('search.allCollections')} selected={collection === null} onPress={() => setCollection(null)} />
        {roots.map((root) => (
          <Chip key={root.key} label={displayTitle(root).main} selected={collection === root.collection} onPress={() => setCollection(root.collection)} />
        ))}
      </ScrollView>
      {notes.length > 0 ? (
        <View accessibilityLiveRegion="polite" style={{ paddingHorizontal: theme.space, paddingBottom: 8 }}>
          {notes.map((note) => <AppText key={note} variant="small" muted>{note}</AppText>)}
        </View>
      ) : null}
      {outcome && outcome.suggestions.length > 0 ? (
        <View style={{ paddingHorizontal: theme.space, paddingBottom: 8 }}>
          <AppText variant="small" muted>{t('search.didYouMean')}</AppText>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', marginTop: 6 }}>
            {outcome.suggestions.map((word) => <Chip key={word} label={word} selected={false} onPress={() => setText(word)} />)}
          </View>
        </View>
      ) : null}
      {!query && recent.length > 0 ? (
        <View style={{ paddingHorizontal: theme.space }}>
          <AppText variant="label" accessibilityRole="header">{t('search.recent')}</AppText>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', marginTop: 6 }}>
            {recent.map((past) => <Chip key={past} label={past} selected={false} onPress={() => setText(past)} />)}
          </View>
        </View>
      ) : null}
    </View>
  )

  return (
    <Screen title={t('home.search')}>
      <View style={{ flexDirection: 'row', alignItems: 'center', margin: theme.space, marginBottom: 0, borderRadius: 12, borderWidth: 1, borderColor: theme.border, backgroundColor: theme.surface }}>
        <TextInput
          autoFocus
          value={text}
          onChangeText={setText}
          onSubmitEditing={() => void remember()}
          placeholder={t('search.placeholder')}
          placeholderTextColor={theme.muted}
          accessibilityLabel={t('home.search')}
          returnKeyType="search"
          autoCapitalize="none"
          autoCorrect={false}
          style={{ flex: 1, minHeight: theme.touch + 4, paddingHorizontal: theme.space, color: theme.text, fontFamily: theme.uiFont.regular, fontSize: theme.uiSize * 1.1 }}
        />
        {text ? (
          <Pressable accessibilityRole="button" accessibilityLabel={t('search.clear')} onPress={() => setText('')} style={{ minWidth: 48, minHeight: 48, alignItems: 'center', justifyContent: 'center' }}>
            <AppText muted>✕</AppText>
          </Pressable>
        ) : null}
      </View>
      <FlatList
        data={outcome?.hits ?? []}
        keyExtractor={(hit) => `${hit.nodeKey}:${hit.pos}`}
        keyboardShouldPersistTaps="handled"
        ListHeaderComponent={header}
        renderItem={({ item }) => <SearchResultRow hit={item} collectionName={collectionName(item.collection)} onPress={() => openHit(item)} />}
      />
    </Screen>
  )
}
