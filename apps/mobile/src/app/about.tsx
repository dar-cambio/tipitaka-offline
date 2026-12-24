// About: where the text comes from, what the three texts are, and what the app does with your data (nothing).
import { Linking, ScrollView, View } from 'react-native'

import { useApp } from '@/ui/AppContext'
import { AppText, Btn, Screen } from '@/ui/kit'

const SITES = ['tipitaka.lk', 'pitaka.lk', 'tripitaka.online'] as const
const TEXTS = [
  ['about.paliTitle', 'about.pali'],
  ['about.sinhTitle', 'about.sinh'],
  ['about.apzTitle', 'about.apz'],
] as const

export default function About() {
  const { theme, t, packState, packInfo } = useApp()
  const version = packState.kind === 'ready' ? packState.packVersion : '—'
  return (
    <Screen title={t('about.title')}>
      <ScrollView contentContainerStyle={{ padding: theme.space, paddingBottom: theme.space * 3 }}>
        <AppText bold>{t('about.attribution')}</AppText>

        {TEXTS.map(([title, body]) => (
          <View key={title} style={{ marginTop: theme.space }}>
            <AppText variant="label" accessibilityRole="header">{t(title)}</AppText>
            <AppText>{t(body)}</AppText>
          </View>
        ))}

        <AppText style={{ marginTop: theme.space }}>{t('about.version', { version, commit: packInfo?.sourceCommit.slice(0, 12) || '—' })}</AppText>
        <AppText style={{ marginTop: 8 }}>{t('about.errors')}</AppText>

        <AppText variant="label" accessibilityRole="header" style={{ marginTop: theme.space }}>{t('about.linksTitle')}</AppText>
        <View style={{ gap: 8, marginTop: 8 }}>
          {SITES.map((site) => (
            <Btn key={site} label={site} hint={t('about.open', { site })} kind="plain" onPress={() => void Linking.openURL(`https://${site}/`).catch(() => {})} />
          ))}
        </View>

        <AppText variant="label" accessibilityRole="header" style={{ marginTop: theme.space }}>{t('about.privacyTitle')}</AppText>
        <AppText>{t('about.privacy')}</AppText>
      </ScrollView>
    </Screen>
  )
}
