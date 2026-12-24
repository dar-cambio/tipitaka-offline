// Settings: language, which text to read, size, letter style, colours, large-and-simple mode, text version.
import { useRouter } from 'expo-router'
import { useState } from 'react'
import { ScrollView, Switch, Text, View } from 'react-native'

import { READ_MODES } from '@/core/library'
import type { UpdateResult } from '@/core/pack'
import { FONT_SCALE_MAX, FONT_SCALE_MIN } from '@/core/settings'
import type { MessageKey } from '@/i18n'
import { useApp } from '@/ui/AppContext'
import { AppText, Btn, Chip, Screen } from '@/ui/kit'

const SIZE_STEP = 0.1
const SAMPLE = 'එවං මෙ සුතං. එක් කලෙක භාග්‍යවතුන් වහන්සේ සැවැත් නුවර ජේතවනයෙහි වැඩ වසන සේක.'
const RESULT_TEXT: Record<Exclude<UpdateResult, 'available'>, MessageKey> = {
  current: 'settings.upToDate', waiting: 'settings.updateWaiting', 'app-too-old': 'settings.appTooOld', failed: 'settings.checkFailed',
}
const mb = (bytes: number) => Math.ceil(bytes / 1_000_000)

export default function SettingsScreen() {
  const { theme, t, settings, update, pack, packState } = useApp()
  const router = useRouter()
  const [phase, setPhase] = useState<'idle' | 'checking' | 'downloading'>('idle')
  const [result, setResult] = useState<UpdateResult | null>(null)
  const [onWifi, setOnWifi] = useState(true)
  const [percent, setPercent] = useState(0)

  const resize = (step: number) => void update({ fontScale: Math.round((settings.fontScale + step) * 100) / 100 })
  // Looking is free; fetching 50 MB is not. So the check only looks, and the person starts the download.
  const check = async () => {
    setPhase('checking')
    setResult(null)
    const found = await pack.checkNow()
    if (found === 'available') setOnWifi(await pack.isOnWifi())
    setResult(found)
    setPhase('idle')
  }
  const download = async () => {
    setPhase('downloading')
    setPercent(0)
    setResult(await pack.downloadUpdate((received, total) => setPercent(Math.floor((received / Math.max(total, 1)) * 100))))
    setPhase('idle')
  }
  const section = { paddingHorizontal: theme.space, paddingTop: theme.space } as const
  const wrap = { flexDirection: 'row', flexWrap: 'wrap', marginTop: 8 } as const
  const waiting = packState.kind === 'ready' && packState.updateWaiting

  return (
    <Screen title={t('settings.title')}>
      <ScrollView contentContainerStyle={{ paddingBottom: theme.space * 3 }}>
        <View style={section}>
          <AppText variant="label" accessibilityRole="header">{t('settings.language')}</AppText>
          <View style={wrap}>
            <Chip label="සිංහල" selected={settings.uiLanguage === 'si'} onPress={() => void update({ uiLanguage: 'si' })} />
            <Chip label="English" selected={settings.uiLanguage === 'en'} onPress={() => void update({ uiLanguage: 'en' })} />
          </View>
        </View>

        <View style={section}>
          <AppText variant="label" accessibilityRole="header">{t('settings.readingText')}</AppText>
          <View style={wrap}>
            {READ_MODES.map((mode) => (
              <Chip key={mode} label={t(`mode.${mode}`)} selected={settings.readMode === mode} onPress={() => void update({ readMode: mode })} />
            ))}
          </View>
        </View>

        <View style={section}>
          <AppText variant="label" accessibilityRole="header">{t('settings.textSize')}</AppText>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, marginTop: 8 }}>
            <Btn label="A−" hint={t('reader.textSmaller')} kind="plain" disabled={settings.fontScale <= FONT_SCALE_MIN} onPress={() => resize(-SIZE_STEP)} />
            <AppText accessibilityLabel={`${Math.round(settings.fontScale * 100)}%`}>{`${Math.round(settings.fontScale * 100)}%`}</AppText>
            <Btn label="A+" hint={t('reader.textLarger')} kind="plain" disabled={settings.fontScale >= FONT_SCALE_MAX} onPress={() => resize(SIZE_STEP)} />
          </View>
          <Text
            accessibilityLabel={t('settings.sample')}
            style={{ marginTop: 10, color: theme.text, fontFamily: theme.font.regular, fontSize: theme.readSize, lineHeight: theme.lineHeight(theme.readSize) }}>
            {SAMPLE}
          </Text>
        </View>

        <View style={section}>
          <AppText variant="label" accessibilityRole="header">{t('settings.font')}</AppText>
          <View style={wrap}>
            <Chip label={t('font.serif')} selected={settings.font === 'serif'} onPress={() => void update({ font: 'serif' })} />
            <Chip label={t('font.sans')} selected={settings.font === 'sans'} onPress={() => void update({ font: 'sans' })} />
          </View>
        </View>

        <View style={section}>
          <AppText variant="label" accessibilityRole="header">{t('settings.theme')}</AppText>
          <View style={wrap}>
            {(['light', 'sepia', 'dark'] as const).map((name) => (
              <Chip key={name} label={t(`theme.${name}`)} selected={settings.theme === name} onPress={() => void update({ theme: name })} />
            ))}
          </View>
        </View>

        <View style={[section, { flexDirection: 'row', alignItems: 'center' }]}>
          <View style={{ flex: 1 }}>
            <AppText variant="label">{t('settings.elder')}</AppText>
            <AppText variant="small" muted>{t('settings.elderHint')}</AppText>
          </View>
          <Switch
            accessibilityLabel={t('settings.elder')}
            value={settings.elderMode}
            onValueChange={(on) => void update({ elderMode: on })}
            trackColor={{ true: theme.accent, false: theme.border }}
          />
        </View>

        <View style={section}>
          <AppText>{t('settings.textVersion', { version: packState.kind === 'ready' ? packState.packVersion : '—' })}</AppText>
          {waiting && result === null ? <AppText variant="small" muted>{t('settings.updateWaiting')}</AppText> : null}
          {packState.kind === 'ready' && packState.appTooOld && result === null ? <AppText variant="small" style={{ color: theme.danger }}>{t('settings.appTooOld')}</AppText> : null}
          {phase !== 'downloading' ? (
            <Btn label={phase === 'checking' ? t('settings.checking') : t('settings.checkUpdate')} kind="plain" disabled={phase !== 'idle'} onPress={() => void check()} style={{ marginTop: 8 }} />
          ) : null}
          <View accessibilityLiveRegion="polite">
            {result === 'available' && phase !== 'downloading' ? (
              <View style={{ marginTop: 8 }}>
                <AppText>{t('settings.available', { mb: pack.manifest ? mb(pack.manifest.zipBytes) : '?' })}</AppText>
                {!onWifi ? <AppText style={{ color: theme.danger }}>{t('settings.notWifi')}</AppText> : null}
                <Btn label={t('settings.download')} onPress={() => void download()} style={{ marginTop: 8 }} />
              </View>
            ) : null}
            {phase === 'downloading' ? <AppText style={{ marginTop: 8 }}>{t('settings.downloading', { percent })}</AppText> : null}
            {result && result !== 'available' && phase === 'idle' ? (
              <AppText style={{ marginTop: 8, color: result === 'failed' ? theme.danger : theme.text }}>{t(RESULT_TEXT[result])}</AppText>
            ) : null}
          </View>
        </View>

        <View style={[section, { gap: 10 }]}>
          <Btn label={t('home.about')} kind="plain" onPress={() => router.push('/about')} />
          <Btn label={t('debug.title')} kind="plain" onPress={() => router.push('/debug')} />
        </View>
      </ScrollView>
    </Screen>
  )
}
