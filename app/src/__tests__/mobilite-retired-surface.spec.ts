import { describe, expect, it } from 'vitest'

import { CLES_HISTOIRES_PAR_THEME, GROUPES_PAR_STORY, RAISONS_SAILLANCE } from '../payload/types'
import { SOURCES_METHODES } from '../methodes/sources'
import { histoiresMobiliteFixture } from '../payload/fixtures'

/**
 * Slice 3 of #1048 — the retired Mobilité snapshot surface is gone from the
 * app contract.
 */
describe('registres — la Mobilité ne porte plus de lecture ni de saillance', () => {
  it('ne déclare aucune histoire Mobilité (le thème reste canonique)', () => {
    expect(CLES_HISTOIRES_PAR_THEME.mobilite).toEqual([])
    expect(GROUPES_PAR_STORY.mobilite).toEqual({})
  })

  it('ne connaît plus la raison de saillance du vélo retiré', () => {
    expect(RAISONS_SAILLANCE).toEqual(['defaut'])
  })

  it('ne déclare plus la source du snapshot porté dans les Méthodes', () => {
    expect(Object.keys(SOURCES_METHODES)).not.toContain(['mobilite', 'snapshot'].join('_'))
  })

  it('la fixture Mobilité ne porte plus aucune ligne de snapshot', () => {
    expect(histoiresMobiliteFixture).toEqual([])
  })
})
