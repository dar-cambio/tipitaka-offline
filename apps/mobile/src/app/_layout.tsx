// The frame of the app: letter styles, the user's settings, and the gate that keeps
// every screen closed until the text is on the phone.
import { NotoSansSinhala_400Regular, NotoSansSinhala_700Bold } from '@expo-google-fonts/noto-sans-sinhala'
import { NotoSerifSinhala_400Regular, NotoSerifSinhala_700Bold } from '@expo-google-fonts/noto-serif-sinhala'
import Constants from 'expo-constants'
import { useFonts } from 'expo-font'
import * as Localization from 'expo-localization'
import { Stack } from 'expo-router'
import * as SplashScreen from 'expo-splash-screen'
import { StatusBar } from 'expo-status-bar'
import { useEffect, useState } from 'react'
import { Text, View } from 'react-native'

import type { UserDb } from '@/core/db'
import { PACK_BASE_URL, PackManager } from '@/core/pack'
import type { PackState } from '@/core/pack'
import { defaultSettings, loadSettings, saveSettings } from '@/core/settings'
import type { Settings } from '@/core/settings'
import { openPack, openUserDb } from '@/device/open'
import type { OpenPack } from '@/device/open'
import { createPackIo } from '@/device/packIo'
import { translator } from '@/i18n'
import { AppProvider } from '@/ui/AppContext'
import { SetupScreen } from '@/ui/SetupScreen'
import { makeTheme } from '@/ui/theme'

void SplashScreen.preventAutoHideAsync().catch(() => {})

const OPEN_RETRY_MS = 500

interface Boot {
  userDb: UserDb
  defaults: Settings
  pack: PackManager
}

function packBaseUrl(): string {
  const fromConfig: unknown = Constants.expoConfig?.extra?.packBaseUrl
  return typeof fromConfig === 'string' ? fromConfig : PACK_BASE_URL
}

export default function RootLayout() {
  const [fontsReady, fontError] = useFonts({ NotoSansSinhala_400Regular, NotoSansSinhala_700Bold, NotoSerifSinhala_400Regular, NotoSerifSinhala_700Bold })
  const [boot, setBoot] = useState<Boot | null>(null)
  const [settings, setSettings] = useState<Settings | null>(null)
  const [packState, setPackState] = useState<PackState>({ kind: 'checking' })
  const [open, setOpen] = useState<OpenPack | null>(null)
  const [bootError, setBootError] = useState<string | null>(null)

  // Once, at start: the user's database and settings, then the pack.
  useEffect(() => {
    let alive = true
    let unsubscribe = () => {}
    void (async () => {
      const userDb = await openUserDb()
      const defaults = defaultSettings(Localization.getLocales()[0]?.languageCode)
      const loaded = await loadSettings(userDb, defaults)
      const url = packBaseUrl()
      const pack = new PackManager(createPackIo(userDb, url), url)
      await pack.applyWaitingUpdate()
      if (!alive) return
      unsubscribe = pack.subscribe((state) => setPackState(state))
      setSettings(loaded)
      setBoot({ userDb, defaults, pack })
      await pack.start()
    })().catch((error: unknown) => {
      if (alive) setBootError(String(error))
    })
    return () => {
      alive = false
      unsubscribe()
    }
  }, [])

  // When a pack is installed and not yet open: open it. A pack that cannot be read is forgotten.
  const ready = packState.kind === 'ready'
  useEffect(() => {
    if (!boot || !ready || open) return
    let alive = true
    void (async () => {
      // One failed open can be a passing fault, so try once more before saying the pack cannot be read.
      const opened = await openPack().catch(async () => {
        await new Promise((resolve) => setTimeout(resolve, OPEN_RETRY_MS))
        return openPack().catch(() => null)
      })
      if (!alive) return
      if (!opened) {
        await boot.pack.reportUnreadable()
        return
      }
      setOpen(opened)
      void boot.pack.checkForUpdate()
    })()
    return () => {
      alive = false
    }
  }, [boot, ready, open])

  const started = (fontsReady || fontError !== null) && boot !== null && settings !== null
  useEffect(() => {
    if (started || bootError) void SplashScreen.hideAsync().catch(() => {})
  }, [started, bootError])

  // The phone refused something basic, such as opening the app's own database. Say so instead of showing nothing.
  if (bootError && !started) {
    return (
      <View style={{ flex: 1, backgroundColor: '#F4EBD8', justifyContent: 'center', padding: 24 }}>
        <Text accessibilityRole="alert" style={{ color: '#1D1B16', fontSize: 16, lineHeight: 26 }}>
          {`The app could not start. Close it and open it again.\nයෙදුම ආරම්භ කළ නොහැකි විය. වසා නැවත විවෘත කරන්න.\n\n${bootError}`}
        </Text>
      </View>
    )
  }
  if (!started) return <View style={{ flex: 1, backgroundColor: '#F4EBD8' }} />

  const theme = makeTheme(settings)
  const update = async (patch: Partial<Settings>) => setSettings(await saveSettings(boot.userDb, patch, boot.defaults))

  return (
    <AppProvider
      value={{
        userDb: boot.userDb, settings, update, theme, t: translator(settings.uiLanguage),
        pack: boot.pack, packState, db: open?.db ?? null, packInfo: open?.info ?? null,
      }}>
      <StatusBar style={theme.dark ? 'light' : 'dark'} />
      {open ? (
        <Stack
          screenOptions={{
            title: '',
            headerStyle: { backgroundColor: theme.surface },
            headerTintColor: theme.text,
            headerTitleStyle: { fontFamily: theme.uiFont.bold },
            contentStyle: { backgroundColor: theme.bg },
          }}
        />
      ) : (
        <SetupScreen />
      )}
    </AppProvider>
  )
}
