import { readFileSync, writeFileSync } from 'node:fs'
import { crc32, deflateRawSync } from 'node:zlib'

const UINT32_MAX = 0xffffffff
const VERSION = 20 // zip 2.0: deflate
const UTF8_NAMES = 0x0800
const DEFLATE = 8

/**
 * Write a zip file that holds one file. Enough for the pack, and no library needed.
 * `modified` is stored as the file time, so the same input gives the same bytes.
 */
export function writeZip(zipPath: string, inputPath: string, nameInZip: string, modified: Date): void {
  const data = readFileSync(inputPath)
  const packed = deflateRawSync(data, { level: 9 })
  if (data.length >= UINT32_MAX || packed.length >= UINT32_MAX) throw new Error(`${inputPath} is too large for a plain zip file`)

  const name = Buffer.from(nameInZip, 'utf8')
  const checksum = crc32(data)
  const time = (modified.getUTCHours() << 11) | (modified.getUTCMinutes() << 5) | (modified.getUTCSeconds() >> 1)
  const date = ((modified.getUTCFullYear() - 1980) << 9) | ((modified.getUTCMonth() + 1) << 5) | modified.getUTCDate()

  const local = Buffer.alloc(30)
  local.writeUInt32LE(0x04034b50, 0)
  local.writeUInt16LE(VERSION, 4)
  local.writeUInt16LE(UTF8_NAMES, 6)
  local.writeUInt16LE(DEFLATE, 8)
  local.writeUInt16LE(time, 10)
  local.writeUInt16LE(date, 12)
  local.writeUInt32LE(checksum, 14)
  local.writeUInt32LE(packed.length, 18)
  local.writeUInt32LE(data.length, 22)
  local.writeUInt16LE(name.length, 26)

  const central = Buffer.alloc(46)
  central.writeUInt32LE(0x02014b50, 0)
  central.writeUInt16LE(VERSION, 4)
  central.writeUInt16LE(VERSION, 6)
  central.writeUInt16LE(UTF8_NAMES, 8)
  central.writeUInt16LE(DEFLATE, 10)
  central.writeUInt16LE(time, 12)
  central.writeUInt16LE(date, 14)
  central.writeUInt32LE(checksum, 16)
  central.writeUInt32LE(packed.length, 20)
  central.writeUInt32LE(data.length, 24)
  central.writeUInt16LE(name.length, 28)
  // extra, comment, disk number, internal and external attributes, and the local header offset stay 0

  const centralStart = local.length + name.length + packed.length
  const end = Buffer.alloc(22)
  end.writeUInt32LE(0x06054b50, 0)
  end.writeUInt16LE(1, 8) // files on this disk
  end.writeUInt16LE(1, 10) // files in total
  end.writeUInt32LE(central.length + name.length, 12)
  end.writeUInt32LE(centralStart, 16)

  writeFileSync(zipPath, Buffer.concat([local, name, packed, central, name, end]))
}
