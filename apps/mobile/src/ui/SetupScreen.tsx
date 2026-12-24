// Shown instead of the app until the text is on the phone.
import { useState } from 'react'
import { ActivityIndicator, ScrollView, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

import { spaceNeeded } from '@/core/pack'
import type { PackErrorReason } from '@/core/pack'
import type { MessageKey } from '@/i18n'
import { useApp } from './AppContext'
import { DeviceChecks } from './DeviceChecks'
import { AppText, Btn } from './kit'

const mb = (bytes: number) => Math.ceil(bytes / 1_000_000)
const ERROR_TEXT: Record<PackErrorReason, MessageKey> = {
  offline: 'error.offline', 'no-space': 'error.noSpace', 'bad-file': 'error.badFile', 'app-too-old': 'error.appTooOld',
  'not-configured': 'error.notConfigured', 'cannot-open': 'error.cannotOpen',
}

export function SetupScreen() {
  const { theme, t, pack, packState: state } = useApp()
  const insets = useSafeAreaInsets()
  const [checks, setChecks] = useState(false)
  // A fresh try reads the published manifest again; only a cut download goes straight on with the one it has.
  const retry = () => void (state.kind === 'error' && state.reason === 'offline' && pack.manifest ? pack.installNow() : pack.start())

  // The device checks must be reachable before any text is installed: they are how a failed install is explained.
  if (checks) {
    return (
      <View style={{ flex: 1, backgroundColor: '#FFFFFF', paddingTop: insets.top, paddingBottom: insets.bottom }}>
        <DeviceChecks />
        <Btn label={t('common.back')} kind="plain" onPress={() => setChecks(false)} style={{ margin: theme.space }} />
      </View>
    )
  }

  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: theme.bg }}
      contentContainerStyle={{ flexGrow: 1, justifyContent: 'center', padding: theme.space * 1.5, paddingTop: theme.space * 1.5 + insets.top, paddingBottom: theme.space * 1.5 + insets.bottom }}>
      <AppText variant="title" accessibilityRole="header" style={{ textAlign: 'center' }}>{t('app.name')}</AppText>
      <AppText style={{ textAlign: 'center', marginVertical: theme.space }}>{t('setup.intro')}</AppText>

      {state.kind === 'checking' ? (
        <View style={{ alignItems: 'center' }}>
          <ActivityIndicator size="large" color={theme.accent} />
          <AppText muted style={{ marginTop: 8 }}>{t('setup.checking')}</AppText>
        </View>
      ) : null}

      {state.kind === 'missing' ? (
        <View>
          <AppText>{t('setup.size', { mb: mb(state.manifest.zipBytes) })}</AppText>
          <AppText>{t('setup.space', { mb: mb(state.needsBytes) })}</AppText>
          <AppText style={{ color: state.freeBytes < state.needsBytes ? theme.danger : theme.text }}>{t('setup.free', { mb: mb(state.freeBytes) })}</AppText>
          <Btn label={t('setup.download')} onPress={() => void pack.installNow()} style={{ marginTop: theme.space }} />
        </View>
      ) : null}

      {state.kind === 'downloading' ? (
        <View accessibilityRole="progressbar" accessibilityValue={{ min: 0, max: 100, now: Math.floor((state.received / Math.max(state.total, 1)) * 100) }}>
          <View style={{ height: 14, borderRadius: 7, backgroundColor: theme.border, overflow: 'hidden' }}>
            <View style={{ height: 14, width: `${Math.min(100, (state.received / Math.max(state.total, 1)) * 100)}%`, backgroundColor: theme.accent }} />
          </View>
          <AppText style={{ textAlign: 'center', marginTop: 8 }}>
            {t('setup.downloading', { percent: Math.floor((state.received / Math.max(state.total, 1)) * 100), mb: mb(state.total) })}
          </AppText>
        </View>
      ) : null}

      {state.kind === 'installing' || state.kind === 'ready' ? (
        <View style={{ alignItems: 'center' }}>
          <ActivityIndicator size="large" color={theme.accent} />
          <AppText muted style={{ marginTop: 8 }}>{t(state.kind === 'installing' ? 'setup.installing' : 'setup.gettingReady')}</AppText>
        </View>
      ) : null}

      {state.kind === 'error' ? (
        <View>
          <AppText accessibilityRole="alert" style={{ color: theme.danger }}>
            {t(ERROR_TEXT[state.reason], { need: pack.manifest ? mb(spaceNeeded(pack.manifest)) : '?' })}
          </AppText>
          <Btn label={t('setup.retry')} onPress={retry} style={{ marginTop: theme.space }} />
        </View>
      ) : null}

      {state.kind === 'error' || state.kind === 'missing' ? (
        <Btn label={t('debug.title')} kind="plain" onPress={() => setChecks(true)} style={{ marginTop: theme.space * 2 }} />
      ) : null}
    </ScrollView>
  )
}
