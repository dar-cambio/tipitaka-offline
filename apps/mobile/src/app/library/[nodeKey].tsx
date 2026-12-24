// The list under a collection, a book or a chapter.
import { useLocalSearchParams, useRouter } from 'expo-router'
import { useEffect, useState } from 'react'
import { FlatList } from 'react-native'

import { displayTitle, getChildren, getNodeByKey, getRoots, opensReader } from '@/core/library'
import type { NodeRow } from '@/core/library'
import { libraryHref, parseLibraryKey, readerHref } from '@/core/reader'
import { useApp, usePackDb } from '@/ui/AppContext'
import { Busy, ListRow, Notice, Screen } from '@/ui/kit'

interface Loaded {
  title: string
  rows: NodeRow[]
}

export default function Library() {
  const { t } = useApp()
  const db = usePackDb()
  const router = useRouter()
  const nodeKey = parseLibraryKey(useLocalSearchParams<{ nodeKey: string }>().nodeKey)
  const [loaded, setLoaded] = useState<Loaded | null>(null)

  useEffect(() => {
    let alive = true
    void (async () => {
      const node = nodeKey === 'all' ? null : await getNodeByKey(db, nodeKey)
      const rows = node ? await getChildren(db, node.id) : nodeKey === 'all' ? await getRoots(db) : []
      if (alive) setLoaded({ title: node ? displayTitle(node).main : '', rows })
    })()
    return () => {
      alive = false
    }
  }, [db, nodeKey])

  if (!loaded) return <Busy label={t('common.loading')} />
  return (
    <Screen title={loaded.title || t('library.title')}>
      <FlatList
        data={loaded.rows}
        keyExtractor={(row) => row.key}
        ListEmptyComponent={<Notice text={t('library.empty')} />}
        renderItem={({ item }) => {
          const title = displayTitle(item)
          return (
            <ListRow
              title={title.main}
              subtitle={title.pali}
              onPress={() => router.push(opensReader(item) ? readerHref(item.key) : libraryHref(item.key))}
            />
          )
        }}
      />
    </Screen>
  )
}
