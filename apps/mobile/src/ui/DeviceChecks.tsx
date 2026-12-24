// Device checks. These three things cannot be proved on a computer, only on a real phone.
import { NotoSansSinhala_400Regular, NotoSansSinhala_700Bold } from '@expo-google-fonts/noto-sans-sinhala'
import { NotoSerifSinhala_400Regular, NotoSerifSinhala_700Bold } from '@expo-google-fonts/noto-serif-sinhala'
import { useFonts } from 'expo-font'
import { Directory, File, Paths } from 'expo-file-system'
import * as SQLite from 'expo-sqlite'
import { useEffect, useState } from 'react'
import { ScrollView, StyleSheet, Text, View } from 'react-native'
import { unzip } from 'react-native-zip-archive'

import { displayPali } from '@tipitaka/textkit'

import { toPath } from '@/device/paths'

const TOKENIZER = `unicode61 remove_diacritics 0 categories 'L* N* Co Mn Mc'`
// A zip with one file, hello.txt, that holds "unzip works".
const SMALL_ZIP =
  'UEsDBBQAAAgIAAAAmF0GqfZaDQAAAAsAAAAJAAAAaGVsbG8udHh0K82ryixQKM8vyi4GAFBLAQIUABQAAAgIAAAAmF0GqfZaDQAAAAsAAAAJAAAAAAAAAAAAAAAAAAAAAABoZWxsby50eHRQSwUGAAAAAAEAAQA3AAAANAAAAAAA'
const HEADINGS = ['බ්රහ්මජාලසුත්තං', 'සාමඤ්ඤඵලසුත්තං', 'අය්යො', 'ව්යග්ඝපජ්ජ සුත්තං', 'ධම්මචක්කප්පවත්තනසුත්තං', 'මඞ්ගලසුත්තං']

type Result = { name: string; pass: boolean; detail: string }

async function checkSearchSetting(): Promise<Result> {
  const name = '1. Sinhala search setting'
  try {
    const db = await SQLite.openDatabaseAsync(':memory:')
    try {
      await db.execAsync(`CREATE VIRTUAL TABLE t USING fts5(a, tokenize="${TOKENIZER}")`)
      await db.runAsync('INSERT INTO t(a) VALUES (?)', ['ධම්මං සරණං ගච්ඡාමි'])
      const whole = await db.getFirstAsync<{ c: number }>(`SELECT count(*) c FROM t WHERE t MATCH '"ධම්මං"'`)
      const part = await db.getFirstAsync<{ c: number }>(`SELECT count(*) c FROM t WHERE t MATCH '"ධම"'`)
      await db.execAsync(`CREATE VIRTUAL TABLE v USING fts5vocab(t, 'row')`)
      const terms = await db.getFirstAsync<{ c: number }>('SELECT count(*) c FROM v')
      const version = await db.getFirstAsync<{ v: string }>('SELECT sqlite_version() v')
      const pass = whole?.c === 1 && part?.c === 0 && terms?.c === 3
      return { name, pass, detail: `whole word ${whole?.c}, part of word ${part?.c}, terms ${terms?.c}, SQLite ${version?.v}` }
    } finally {
      await db.closeAsync()
    }
  } catch (e) {
    return { name, pass: false, detail: String(e) }
  }
}

async function checkUnzip(): Promise<Result> {
  const name = '2. Unzip'
  try {
    const dir = new Directory(Paths.cache, 'debug-unzip')
    if (dir.exists) dir.delete()
    dir.create()
    const zip = new File(dir, 't.zip')
    await zip.write(SMALL_ZIP, { encoding: 'base64' })
    await unzip(toPath(zip.uri), toPath(dir.uri))
    const text = await new File(dir, 'hello.txt').text()
    dir.delete()
    return { name, pass: text === 'unzip works', detail: `read back: "${text}"` }
  } catch (e) {
    return { name, pass: false, detail: String(e) }
  }
}

/** Always drawn dark on white, whatever theme is chosen: this page is for the builder, not the reader. */
export function DeviceChecks() {
  const [fontsReady] = useFonts({ NotoSansSinhala_400Regular, NotoSansSinhala_700Bold, NotoSerifSinhala_400Regular, NotoSerifSinhala_700Bold })
  const [results, setResults] = useState<Result[]>([])

  useEffect(() => {
    let live = true
    void (async () => {
      const done = [await checkSearchSetting(), await checkUnzip()]
      if (live) setResults(done)
    })()
    return () => {
      live = false
    }
  }, [])

  return (
    <ScrollView style={styles.scroll} contentContainerStyle={styles.page}>
      {results.length === 0 && <Text style={styles.text}>Running…</Text>}
      {results.map((r) => (
        <View key={r.name} style={styles.block}>
          <Text style={[styles.title, { color: r.pass ? '#1B6E3C' : '#A3261F' }]}>
            {r.name}: {r.pass ? 'PASS' : 'FAIL'}
          </Text>
          <Text selectable style={styles.text}>{r.detail}</Text>
        </View>
      ))}
      <View style={styles.block}>
        <Text style={styles.title}>3. Sinhala letters (compare with tipitaka.lk in the browser)</Text>
        {!fontsReady && <Text style={styles.text}>Loading fonts…</Text>}
        {fontsReady &&
          (['NotoSerifSinhala', 'NotoSansSinhala'] as const).map((family) => (
            <View key={family} style={styles.sample}>
              <Text style={styles.small}>{family}</Text>
              <Text style={{ fontFamily: `${family}_400Regular`, fontSize: 20, lineHeight: 34, color: '#1D1B16' }}>
                බ්‍රහ්මජාල සූත්‍රය · අය්‍යො · ශ්‍රී{'\n'}
                එකල <Text style={{ fontFamily: `${family}_700Bold` }}>උදායී</Text> තෙම මෙසේ කීය.
              </Text>
              {HEADINGS.map((h) => (
                <Text key={h} style={{ fontFamily: `${family}_400Regular`, fontSize: 18, lineHeight: 30, color: '#1D1B16' }}>
                  {displayPali(h)}
                </Text>
              ))}
            </View>
          ))}
      </View>
    </ScrollView>
  )
}

const styles = StyleSheet.create({
  scroll: { flex: 1, backgroundColor: '#FFFFFF' },
  page: { padding: 16, gap: 16 },
  block: { gap: 6 },
  text: { color: '#1D1B16' },
  title: { fontSize: 16, fontWeight: '700' },
  sample: { gap: 2, marginTop: 8 },
  small: { fontSize: 12, color: '#666' },
})
