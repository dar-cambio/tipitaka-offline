// The few building blocks every screen uses: text, button, chip, list row, page frame.
import { Stack } from 'expo-router'
import type { ReactNode } from 'react'
import { ActivityIndicator, Pressable, Text, View } from 'react-native'
import type { StyleProp, TextProps, TextStyle, ViewStyle } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

import { useApp } from './AppContext'

type Variant = 'body' | 'title' | 'small' | 'label'

/** Interface text in the app's letter style and colours. */
export function AppText({ variant = 'body', muted, bold, style, ...rest }: TextProps & { variant?: Variant; muted?: boolean; bold?: boolean }) {
  const { theme } = useApp()
  const size = variant === 'title' ? theme.uiSize * 1.35 : variant === 'small' ? theme.uiSize * 0.85 : theme.uiSize
  const heavy = bold || variant === 'title' || variant === 'label'
  const base: TextStyle = {
    color: muted ? theme.muted : theme.text,
    fontFamily: heavy ? theme.uiFont.bold : theme.uiFont.regular,
    fontSize: size,
    lineHeight: theme.lineHeight(size),
  }
  return <Text {...rest} style={[base, style]} />
}

/** A page: background colour and the title in the top bar. */
export function Screen({ title, children, headerRight }: { title: string; children: ReactNode; headerRight?: () => ReactNode }) {
  const { theme } = useApp()
  const insets = useSafeAreaInsets()
  return (
    // The top bar looks after the top edge; the bottom edge needs room for Android's own buttons.
    <View style={{ flex: 1, backgroundColor: theme.bg, paddingBottom: insets.bottom }}>
      <Stack.Screen options={{ title, headerRight }} />
      {children}
    </View>
  )
}

export function Btn({ label, onPress, kind = 'primary', disabled, style, hint }: {
  label: string; onPress: () => void; kind?: 'primary' | 'plain'; disabled?: boolean; style?: StyleProp<ViewStyle>; hint?: string
}) {
  const { theme } = useApp()
  const primary = kind === 'primary'
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityHint={hint}
      accessibilityState={{ disabled: disabled === true }}
      disabled={disabled}
      onPress={onPress}
      android_ripple={{ color: theme.border }}
      style={[{
        minHeight: theme.touch, paddingHorizontal: theme.space, paddingVertical: 8, borderRadius: 10, alignItems: 'center', justifyContent: 'center',
        backgroundColor: primary ? theme.accent : theme.surface, borderWidth: primary ? 0 : 1, borderColor: theme.border, opacity: disabled ? 0.5 : 1,
      }, style]}>
      <AppText bold style={{ color: primary ? theme.onAccent : theme.text, textAlign: 'center' }}>{label}</AppText>
    </Pressable>
  )
}

/** A small choice that is either on or off. */
export function Chip({ label, selected, onPress }: { label: string; selected: boolean; onPress: () => void }) {
  const { theme } = useApp()
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ selected }}
      onPress={onPress}
      style={{
        minHeight: theme.touch, paddingHorizontal: 14, borderRadius: theme.touch / 2, justifyContent: 'center', marginRight: 8, marginBottom: 8,
        backgroundColor: selected ? theme.accent : theme.surface, borderWidth: 1, borderColor: selected ? theme.accent : theme.border,
      }}>
      <AppText style={{ color: selected ? theme.onAccent : theme.text }}>{label}</AppText>
    </Pressable>
  )
}

/** One line of a list: a main text, a smaller text under it, and an arrow. */
export function ListRow({ title, subtitle, note, onPress }: { title: string; subtitle?: string; note?: string; onPress: () => void }) {
  const { theme } = useApp()
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={[title, subtitle, note].filter(Boolean).join(', ')}
      onPress={onPress}
      android_ripple={{ color: theme.border }}
      style={{
        minHeight: theme.touch + 8, paddingHorizontal: theme.space, paddingVertical: 10, flexDirection: 'row', alignItems: 'center',
        borderBottomWidth: 1, borderBottomColor: theme.border, backgroundColor: theme.surface,
      }}>
      <View style={{ flex: 1 }}>
        <AppText bold>{title}</AppText>
        {subtitle ? <AppText variant="small" muted>{subtitle}</AppText> : null}
        {note ? <AppText variant="small" muted>{note}</AppText> : null}
      </View>
      <AppText muted style={{ marginLeft: 8 }}>›</AppText>
    </Pressable>
  )
}

export function Busy({ label }: { label: string }) {
  const { theme } = useApp()
  return (
    <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', padding: theme.space, backgroundColor: theme.bg }}>
      <ActivityIndicator size="large" color={theme.accent} />
      <AppText muted style={{ marginTop: 12 }}>{label}</AppText>
    </View>
  )
}

export function Notice({ text }: { text: string }) {
  const { theme } = useApp()
  return (
    <View style={{ padding: theme.space }}>
      <AppText muted>{text}</AppText>
    </View>
  )
}
