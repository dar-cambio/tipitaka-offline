// The reader: one sutta, in the text or pair of texts the reader chose.
import { FlashList } from '@shopify/flash-list'
import type { ViewToken } from '@shopify/flash-list'
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router'
import { useCallback, useEffect, useRef, useState } from 'react'
import { AppState, View } from 'react-native'

import { displayTitle, getBreadcrumb, getFootnotes, getNeighbours, getNodeByKey, getReaderEntries, opensReader } from '@/core/library'
import type { EntryRow, NodeRow, TextColumn } from '@/core/library'
import { PlaceSaver, itemIndexOfPos, libraryHref, nextMode, parseReaderParams, readerHref, readerItems, topEntryKey } from '@/core/reader'
import type { ReaderItem } from '@/core/reader'
import { FONT_SCALE_MAX, FONT_SCALE_MIN, setLastRead } from '@/core/settings'
import { useApp, usePackDb } from '@/ui/AppContext'
import { EntryView } from '@/ui/EntryView'
import { FootnoteSheet } from '@/ui/FootnoteSheet'
import type { FootnoteList } from '@/ui/FootnoteSheet'
import { AppText, Btn, Busy, Notice, Screen } from '@/ui/kit'

interface Loaded {
  node: NodeRow
  entries: EntryRow[]
  /** false when the node is too large and only its own text was loaded. */
  whole: boolean
  crumbs: string
  prev: NodeRow | null
  next: NodeRow | null
}

const SIZE_STEP = 0.1
// A paragraph counts as on screen as soon as it covers a sliver of it; some paragraphs are many screens long.
const VIEWABILITY = { viewAreaCoveragePercentThreshold: 1 }

export default function Reader() {
  const { theme, t, settings, update, userDb } = useApp()
  const db = usePackDb()
  const router = useRouter()
  const params = parseReaderParams(useLocalSearchParams())
  const { nodeKey, pos, fold } = params
  const termsKey = params.terms.join(',')
  const [loaded, setLoaded] = useState<Loaded | null | 'missing'>(null)
  const [footnotes, setFootnotes] = useState<FootnoteList | null>(null)
  const title = useRef({ nodeKey: '', text: '' })
  // Writes the place a moment after the scrolling stops, and at once when the reader is left.
  const [saver] = useState(
    () =>
      new PlaceSaver((place) => {
        if (!title.current.nodeKey) return
        void setLastRead(userDb, { nodeKey: title.current.nodeKey, pos: place, titleSinh: title.current.text, at: new Date().toISOString() })
      }),
  )

  useEffect(() => {
    let alive = true
    setLoaded(null)
    void (async () => {
      const node = await getNodeByKey(db, nodeKey)
      if (!node) {
        if (alive) setLoaded('missing')
        return
      }
      const [text, crumbs, around] = await Promise.all([getReaderEntries(db, node), getBreadcrumb(db, node.id), getNeighbours(db, node)])
      if (!alive) return
      title.current = { nodeKey: node.key, text: displayTitle(node).main }
      setLoaded({ node, ...text, crumbs: crumbs.filter((c) => c.id !== node.id).map((c) => displayTitle(c).main).join(' › '), ...around })
    })()
    return () => {
      alive = false
    }
  }, [db, nodeKey])

  // The list says which rows are on screen; the paragraph nearest the top is the place to come back to.
  const onViewable = useCallback(
    ({ viewableItems }: { viewableItems: ViewToken<ReaderItem>[] }) => {
      const top = topEntryKey(viewableItems)
      if (top) saver.note(top)
    },
    [saver],
  )
  useFocusEffect(useCallback(() => () => saver.flush(), [saver]))
  useEffect(() => {
    const watch = AppState.addEventListener('change', (state) => {
      if (state !== 'active') saver.flush()
    })
    return () => watch.remove()
  }, [saver])

  if (loaded === null) return <Busy label={t('common.loading')} />
  if (loaded === 'missing') {
    return (
      <Screen title={t('app.name')}>
        <Notice text={t('reader.notFound')} />
      </Screen>
    )
  }

  const terms = termsKey ? termsKey.split(',') : []
  const items = readerItems(loaded.entries, settings.readMode)
  const start = itemIndexOfPos(items, pos)
  const resize = (step: number) => void update({ fontScale: Math.round((settings.fontScale + step) * 100) / 100 })
  const openNode = (node: NodeRow) => router.replace(opensReader(node) ? readerHref(node.key) : libraryHref(node.key))
  const showFootnotes = async (entry: EntryRow, column: TextColumn) => {
    const lang = column === 'pali' ? 'pali' : 'sinh'
    setFootnotes({ pali: lang === 'pali', notes: await getFootnotes(db, entry.file, entry.pageIdx, lang) })
  }

  return (
    <Screen title={displayTitle(loaded.node).main}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: theme.space, paddingVertical: 6, borderBottomWidth: 1, borderBottomColor: theme.border, backgroundColor: theme.surface }}>
        <Btn
          label={t('reader.mode', { mode: t(`mode.${settings.readMode}`) })}
          hint={t('reader.changeText')}
          kind="plain"
          onPress={() => void update({ readMode: nextMode(settings.readMode) })}
          style={{ flex: 1 }}
        />
        <Btn label="A−" hint={t('reader.textSmaller')} kind="plain" disabled={settings.fontScale <= FONT_SCALE_MIN} onPress={() => resize(-SIZE_STEP)} />
        <Btn label="A+" hint={t('reader.textLarger')} kind="plain" disabled={settings.fontScale >= FONT_SCALE_MAX} onPress={() => resize(SIZE_STEP)} />
      </View>
      <FlashList
        key={loaded.node.key}
        data={items}
        keyExtractor={(item) => item.key}
        getItemType={(item) => item.kind}
        initialScrollIndex={start > 0 ? start : undefined}
        onViewableItemsChanged={onViewable}
        viewabilityConfig={VIEWABILITY}
        ListHeaderComponent={loaded.crumbs ? <AppText variant="small" muted style={{ paddingHorizontal: theme.space, paddingTop: 10 }}>{loaded.crumbs}</AppText> : null}
        ListFooterComponent={
          <View style={{ padding: theme.space, paddingBottom: theme.space * 3, gap: 10 }}>
            {!loaded.whole ? <Btn label={t('reader.parts')} onPress={() => router.push(libraryHref(loaded.node.key))} /> : null}
            <View style={{ flexDirection: 'row', gap: 10 }}>
            {loaded.prev ? <Btn label={`‹ ${t('reader.prev')}`} hint={displayTitle(loaded.prev).main} kind="plain" onPress={() => loaded.prev && openNode(loaded.prev)} style={{ flex: 1 }} /> : <View style={{ flex: 1 }} />}
            {loaded.next ? <Btn label={`${t('reader.next')} ›`} hint={displayTitle(loaded.next).main} kind="plain" onPress={() => loaded.next && openNode(loaded.next)} style={{ flex: 1 }} /> : <View style={{ flex: 1 }} />}
            </View>
          </View>
        }
        renderItem={({ item }) =>
          item.kind === 'page' ? (
            <AppText variant="small" muted accessibilityLabel={t('reader.page', { n: item.numbers.join(', ') })} style={{ textAlign: 'right', paddingHorizontal: theme.space, paddingTop: 8 }}>
              {t('reader.page', { n: item.numbers.join(' · ') })}
            </AppText>
          ) : (
            <EntryView entry={item.entry} texts={item.texts} terms={terms} fold={fold} onFootnote={(entry, column) => void showFootnotes(entry, column)} />
          )
        }
      />
      <FootnoteSheet list={footnotes} onClose={() => setFootnotes(null)} />
    </Screen>
  )
}
