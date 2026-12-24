// The footnotes of one printed page, in a panel that slides up from the bottom.
import { Modal, Pressable, ScrollView, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

import { useApp } from './AppContext'
import { AppText, Btn } from './kit'
import { RichText } from './RichText'

export interface FootnoteList {
  pali: boolean
  notes: { seq: number; text: string }[]
}

export function FootnoteSheet({ list, onClose }: { list: FootnoteList | null; onClose: () => void }) {
  const { theme, t } = useApp()
  const insets = useSafeAreaInsets()
  return (
    <Modal visible={list !== null} transparent animationType="slide" onRequestClose={onClose}>
      <Pressable accessibilityLabel={t('common.close')} onPress={onClose} style={{ flex: 1, backgroundColor: '#00000066' }} />
      <View style={{ maxHeight: '60%', backgroundColor: theme.surface, borderTopLeftRadius: 16, borderTopRightRadius: 16, padding: theme.space, paddingBottom: theme.space + insets.bottom }}>
        <AppText variant="title" accessibilityRole="header">{t('reader.footnotes')}</AppText>
        <ScrollView style={{ marginVertical: 8 }}>
          {(list?.notes ?? []).map((note) => (
            <RichText
              key={note.seq}
              raw={note.text}
              pali={list?.pali === true}
              terms={[]}
              fold={false}
              style={{ color: theme.text, fontFamily: theme.font.regular, fontSize: theme.readSize * 0.9, lineHeight: theme.lineHeight(theme.readSize * 0.9), marginBottom: 8 }}
            />
          ))}
          {list && list.notes.length === 0 ? <AppText muted>{t('library.empty')}</AppText> : null}
        </ScrollView>
        <Btn label={t('common.close')} kind="plain" onPress={onClose} />
      </View>
    </Modal>
  )
}
