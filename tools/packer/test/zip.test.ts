import { execFileSync } from 'node:child_process'
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { crc32, inflateRawSync } from 'node:zlib'
import { expect, test } from 'vitest'
import { writeZip } from '../src/zip.ts'

const dir = mkdtempSync(join(tmpdir(), 'zip-'))
const content = Buffer.from('සබ්බෙ සත්තා භවන්තු සුඛිතත්තා. '.repeat(500), 'utf8')
writeFileSync(join(dir, 'sutta.db'), content)
const zipPath = join(dir, 'sutta-pack.zip')
writeZip(zipPath, join(dir, 'sutta.db'), 'sutta.db', new Date('2026-12-24T10:20:30Z'))
const zip = readFileSync(zipPath)

test('the zip holds one deflated file with the right name, size and checksum', () => {
  const end = zip.length - 22
  expect(zip.readUInt32LE(end)).toBe(0x06054b50) // end of central directory
  expect(zip.readUInt16LE(end + 10)).toBe(1) // one file
  const central = zip.readUInt32LE(end + 16)
  expect(zip.readUInt32LE(central)).toBe(0x02014b50)
  expect(zip.readUInt16LE(central + 10)).toBe(8) // deflate
  expect(zip.readUInt32LE(central + 16)).toBe(crc32(content))
  const packedSize = zip.readUInt32LE(central + 20)
  expect(zip.readUInt32LE(central + 24)).toBe(content.length)
  const nameLength = zip.readUInt16LE(central + 28)
  expect(zip.subarray(central + 46, central + 46 + nameLength).toString('utf8')).toBe('sutta.db')

  const local = zip.readUInt32LE(central + 42)
  expect(zip.readUInt32LE(local)).toBe(0x04034b50)
  const dataStart = local + 30 + zip.readUInt16LE(local + 26) + zip.readUInt16LE(local + 28)
  expect(inflateRawSync(zip.subarray(dataStart, dataStart + packedSize)).equals(content)).toBe(true)
  expect(packedSize).toBeLessThan(content.length / 10)
})

test('the system unzip tool accepts the file', () => {
  expect(execFileSync('unzip', ['-p', zipPath, 'sutta.db']).equals(content)).toBe(true)
})

test('the same input gives the same bytes', () => {
  const again = join(dir, 'again.zip')
  writeZip(again, join(dir, 'sutta.db'), 'sutta.db', new Date('2026-12-24T10:20:30Z'))
  expect(readFileSync(again).equals(zip)).toBe(true)
})
