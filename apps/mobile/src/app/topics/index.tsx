// The topic index: a short list of subjects, each pointing to suttas.
import { foldSpelling } from '@tipitaka/textkit'
import { useRouter } from 'expo-router'
import { useEffect, useState } from 'react'
import { FlatList, TextInput, View } from 'react-native'

import { getTopics } from '@/core/library'
import type { TopicRow } from '@/core/library'
import { useApp, usePackDb } from '@/ui/AppContext'
import { AppText, ListRow, Notice, Screen } from '@/ui/kit'

export default function Topics() {
  const { theme, t, settings } = useApp()
  const db = usePackDb()
  const router = useRouter()
  const [topics, setTopics] = useState<TopicRow[]>([])
  const [filter, setFilter] = useState('')

  useEffect(() => {
    void getTopics(db).then(setTopics)
  }, [db])

  const wanted = filter.trim().toLowerCase()
  const wantedFold = foldSpelling(filter)
  const shown = !wanted
    ? topics
    : topics.filter((topic) => topic.titleEn.toLowerCase().includes(wanted) || (wantedFold !== '' && foldSpelling(topic.titleSi).includes(wantedFold)))
  const english = settings.uiLanguage === 'en'

  return (
    <Screen title={t('topics.title')}>
      <FlatList
        data={shown}
        keyExtractor={(topic) => topic.slug}
        keyboardShouldPersistTaps="handled"
        ListHeaderComponent={
          <View style={{ padding: theme.space }}>
            <TextInput
              value={filter}
              onChangeText={setFilter}
              placeholder={t('topics.filter')}
              placeholderTextColor={theme.muted}
              accessibilityLabel={t('topics.filter')}
              autoCapitalize="none"
              autoCorrect={false}
              style={{ minHeight: theme.touch, borderRadius: 12, borderWidth: 1, borderColor: theme.border, backgroundColor: theme.surface, paddingHorizontal: theme.space, color: theme.text, fontFamily: theme.uiFont.regular, fontSize: theme.uiSize }}
            />
            <AppText variant="small" muted style={{ marginTop: 8 }}>{t('topics.draft')}</AppText>
          </View>
        }
        ListEmptyComponent={topics.length > 0 ? <Notice text={t('topics.none')} /> : undefined}
        renderItem={({ item }) => (
          <ListRow
            title={english ? item.titleEn : item.titleSi}
            subtitle={english ? item.titleSi : item.titleEn}
            note={t('topics.count', { count: item.count })}
            onPress={() => router.push({ pathname: '/topics/[slug]', params: { slug: item.slug } })}
          />
        )}
      />
    </Screen>
  )
}
