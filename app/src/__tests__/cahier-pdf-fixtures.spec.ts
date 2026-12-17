import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'

import { describe, expect, it } from 'vitest'

import { PNG_FIXTURE_BYTES } from './helpers/cahierPdfFixtures'

describe('frozen PDF map fixture bytes (#1505)', () => {
  it('keeps the helper browser-safe: no node:* import in the probe bundle path', () => {
    const source = readFileSync(resolve(process.cwd(), 'src', '__tests__', 'helpers', 'cahierPdfFixtures.ts'), 'utf8')
    expect(source).not.toMatch(/from\s+['"]node:/u)
    expect(source).not.toMatch(/Buffer\.(?:alloc|from|concat)/u)
  })

  it('produces a valid 2x2 RGBA PNG matching the browser harness raster', () => {
    const bytes = new Uint8Array(PNG_FIXTURE_BYTES)
    expect([...bytes.slice(0, 8)]).toEqual([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])
    // IHDR payload starts at byte 16 (8 signature + 4 length + 4 type).
    const width = (bytes[16]! << 24 | bytes[17]! << 16 | bytes[18]! << 8 | bytes[19]!) >>> 0
    const height = (bytes[20]! << 24 | bytes[21]! << 16 | bytes[22]! << 8 | bytes[23]!) >>> 0
    expect(width).toBe(2)
    expect(height).toBe(2)
    expect(bytes[24]).toBe(8)
    expect(bytes[25]).toBe(6)
    // The IDAT payload begins with the zlib header.
    const idatStart = 8 + 25 + 8
    expect([bytes[idatStart], bytes[idatStart + 1]]).toEqual([0x78, 0x01])
  })
})
