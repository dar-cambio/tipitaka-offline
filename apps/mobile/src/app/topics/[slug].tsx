// The suttas of one topic.
import { useLocalSearchParams, useRouter } from 'expo-router'
import { useEffect, useState } from 'react'
import { FlatList } from 'react-native'

import { displayTitle, getTopicSuttas, getTopics, opensReader } from '@/core/library'
import type { NodeRow } from '@/core/library'
import { libraryHref, readerHref } from '@/core/reader'
import { useApp, usePackDb } from '@/ui/AppContext'
import { Busy, ListRow, Notice, Screen } from '@/ui/kit'

interface Loaded {
  title: string
  suttas: (NodeRow & { noteSi: string })[]
}

export default function Topic() {
  const { t, settings } = useApp()
  const db = usePackDb()
  const router = useRouter()
  const { slug } = useLocalSearchParams<{ slug: string }>()
  const english = settings.uiLanguage === 'en'
  const [loaded, setLoaded] = useState<Loaded | null>(null)

  useEffect(() => {
    let alive = true
    void (async () => {
      const [topics, suttas] = await Promise.all([getTopics(db), getTopicSuttas(db, slug)])
      const topic = topics.find((row) => row.slug === slug)
      if (alive) setLoaded({ title: topic ? (english ? topic.titleEn : topic.titleSi) : '', suttas })
    })()
    return () => {
      alive = false
    }
  }, [db, slug, english])

  if (!loaded) return <Busy label={t('common.loading')} />
  return (
    <Screen title={loaded.title || t('topics.title')}>
      <FlatList
        data={loaded.suttas}
        keyExtractor={(sutta) => sutta.key}
        ListEmptyComponent={<Notice text={t('library.empty')} />}
        renderItem={({ item }) => {
          const title = displayTitle(item)
          return (
            <ListRow
              title={title.main}
              subtitle={title.pali}
              note={item.noteSi}
              onPress={() => router.push(opensReader(item) ? readerHref(item.key) : libraryHref(item.key))}
            />
          )
        }}
      />
    </Screen>
  )
}
