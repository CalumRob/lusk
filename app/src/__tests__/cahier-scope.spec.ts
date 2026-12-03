import { describe, expect, it } from 'vitest'

import { clePerimetreCahier } from '@/fiche/cahierScope'
import type { IdentitePerimetreCahier } from '@/fiche/cahierScope'

/**
 * #1286 / S7 — the loading scope keys on real inputs, never the Page/URL hash.
 */
const base: IdentitePerimetreCahier = {
  theme: 'mobilite',
  type: 'commune',
  code: '35238',
  selection: undefined,
  reference: [{ type: 'region', territoire: '53' }],
  retry: 0,
}

describe('clePerimetreCahier', () => {
  it('keeps one identity across a Page change (the hash is not an input)', () => {
    // Nothing about the open Page enters the key: the same inputs always agree.
    expect(clePerimetreCahier({ ...base })).toBe(clePerimetreCahier({ ...base }))
  })

  it('changes when the territory, theme, comparison group, reference or retry changes', () => {
    const cle = clePerimetreCahier(base)
    expect(clePerimetreCahier({ ...base, code: '22001' })).not.toBe(cle)
    expect(clePerimetreCahier({ ...base, theme: 'habitat' })).not.toBe(cle)
    expect(clePerimetreCahier({ ...base, selection: [{ territory_type: 'commune', territory_id: '35240' }] })).not.toBe(cle)
    expect(clePerimetreCahier({ ...base, reference: [{ type: 'region', territoire: '35' }] })).not.toBe(cle)
    expect(clePerimetreCahier({ ...base, retry: 1 })).not.toBe(cle)
  })

  it('separates the default selection, the empty selection and named members', () => {
    const defaut = clePerimetreCahier({ ...base, selection: undefined })
    const vide = clePerimetreCahier({ ...base, selection: null })
    const membres = clePerimetreCahier({ ...base,
      selection: [{ territory_type: 'commune', territory_id: '35240' }] })
    expect(new Set([defaut, vide, membres]).size).toBe(3)
  })
})
