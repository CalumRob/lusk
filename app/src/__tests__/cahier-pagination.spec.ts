import { describe, expect, it } from 'vitest'

import { cahierPaginationFor } from '@/fiche/prototype/cahierPagination'
import { sousGroupesFiche } from '@/fiche/content/ficheGrammar'
import type { Payload, Theme } from '@/payload/types'

function contenuPour(theme: Theme) {
  return {
    theme,
    units: sousGroupesFiche(theme).map(({ key, label }) => ({ key, label })),
  } as unknown as Parameters<typeof cahierPaginationFor>[1]
}

const payloadCanonique: Payload = { territoires: [], runReport: null, vintages: null }

describe('cahierPaginationFor — le fil global de présentation du Cahier', () => {
  it.each([
    ['mobilite', 1, 3],
    ['demographie', 4, 2],
    ['habitat', 6, 3],
    ['economie', 9, 2],
    ['milieux', 11, 1],
    ['programmes', 12, 2],
  ] as const)('keeps %s at its global position in isolated and all-unit modes', (theme, firstPage, count) => {
    const content = contenuPour(theme)
    const isolated = cahierPaginationFor(payloadCanonique, content)
    const allUnits = cahierPaginationFor(payloadCanonique, content, true)

    expect(isolated).toMatchObject({ currentPage: firstPage, totalPages: 13 })
    expect(isolated.entries.map(({ page }) => page)).toEqual([firstPage, null])
    expect(allUnits).toMatchObject({ currentPage: firstPage, totalPages: 13 })
    expect(allUnits.entries.map(({ page }) => page)).toEqual([
      ...Array.from({ length: count }, (_, index) => firstPage + index), null,
    ])
  })

})
