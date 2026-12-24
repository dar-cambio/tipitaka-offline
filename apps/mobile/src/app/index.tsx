// Home: search, continue reading, the five collections, topics.
import { useFocusEffect, useRouter } from 'expo-router'
import { useCallback, useEffect, useState } from 'react'
import { Pressable, ScrollView, View } from 'react-native'

import { displayTitle, getRoots } from '@/core/library'
import type { NodeRow } from '@/core/library'
import { libraryHref, readerHref } from '@/core/reader'
import { getLastRead } from '@/core/settings'
import type { LastRead } from '@/core/settings'
import { useApp, usePackDb } from '@/ui/AppContext'
import { AppText, Btn, ListRow, Screen } from '@/ui/kit'

export default function Home() {
  const { theme, t, settings, userDb, packState } = useApp()
  const db = usePackDb()
  const router = useRouter()
  const [roots, setRoots] = useState<NodeRow[]>([])
  const [last, setLast] = useState<LastRead | null>(null)

  useEffect(() => {
    void getRoots(db).then(setRoots)
  }, [db])

  // The last-read place changes while the reader is open, so read it again each time Home comes back.
  useFocusEffect(
    useCallback(() => {
      void getLastRead(userDb).then(setLast)
    }, [userDb]),
  )

  const tooOld = packState.kind === 'ready' && packState.appTooOld
  const notice = tooOld ? (
    <AppText accessibilityRole="alert" style={{ margin: theme.space, marginBottom: 0, padding: 12, borderRadius: 10, borderWidth: 1, borderColor: theme.danger, color: theme.text }}>
      {t('settings.appTooOld')}
    </AppText>
  ) : null
  const openLast = () => last && router.push(readerHref(last.nodeKey, { pos: last.pos }))
  const settingsButton = () => (
    <Pressable accessibilityRole="button" accessibilityLabel={t('home.settings')} onPress={() => router.push('/settings')} style={{ minHeight: 48, minWidth: 48, alignItems: 'center', justifyContent: 'center' }}>
      <AppText style={{ fontSize: 24, lineHeight: 30 }}>⚙</AppText>
    </Pressable>
  )

  if (settings.elderMode) {
    const big = { minHeight: 88, marginBottom: theme.space }
    return (
      <Screen title={t('app.name')} headerRight={settingsButton}>
        {notice}
        <ScrollView contentContainerStyle={{ padding: theme.space }}>
          <Btn label={t('home.search')} onPress={() => router.push('/search')} style={big} />
          <Btn label={last ? `${t('home.continue')}\n${last.titleSinh}` : t('home.continue')} kind="plain" disabled={!last} onPress={openLast} style={big} />
          <Btn label={t('home.browse')} kind="plain" onPress={() => router.push(libraryHref('all'))} style={big} />
          <Btn label={t('home.topics')} kind="plain" onPress={() => router.push('/topics')} style={big} />
        </ScrollView>
      </Screen>
    )
  }

  return (
    <Screen title={t('app.name')} headerRight={settingsButton}>
      <ScrollView contentContainerStyle={{ paddingBottom: theme.space * 2 }}>
        {notice}
        <Pressable
          accessibilityRole="search"
          accessibilityLabel={t('home.search')}
          onPress={() => router.push('/search')}
          style={{ margin: theme.space, minHeight: theme.touch + 4, borderRadius: 12, borderWidth: 1, borderColor: theme.border, backgroundColor: theme.surface, justifyContent: 'center', paddingHorizontal: theme.space }}>
          <AppText muted>{`🔍  ${t('home.search')}`}</AppText>
        </Pressable>

        {last ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`${t('home.continue')}, ${last.titleSinh}`}
            onPress={openLast}
            style={{ marginHorizontal: theme.space, marginBottom: theme.space, padding: theme.space, borderRadius: 12, backgroundColor: theme.accent }}>
            <AppText variant="small" style={{ color: theme.onAccent }}>{t('home.continue')}</AppText>
            <AppText bold style={{ color: theme.onAccent }}>{last.titleSinh}</AppText>
          </Pressable>
        ) : null}

        <AppText variant="label" accessibilityRole="header" style={{ marginHorizontal: theme.space, marginBottom: 6 }}>{t('home.collections')}</AppText>
        <View style={{ borderTopWidth: 1, borderTopColor: theme.border }}>
          {roots.map((root) => {
            const title = displayTitle(root)
            return <ListRow key={root.key} title={title.main} subtitle={title.pali} onPress={() => router.push(libraryHref(root.key))} />
          })}
        </View>

        <View style={{ padding: theme.space, gap: 10 }}>
          <Btn label={t('home.topics')} kind="plain" onPress={() => router.push('/topics')} />
          <Btn label={t('home.about')} kind="plain" onPress={() => router.push('/about')} />
        </View>
      </ScrollView>
    </Screen>
  )
}
