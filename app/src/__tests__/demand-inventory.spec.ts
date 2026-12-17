import { describe, expect, it } from 'vitest'

import { sousGroupesFiche } from '@/fiche/content/ficheGrammar'
import {
  chapitreDemande,
  chapitresDemandes,
  chapitreNumeriqueParDefaut,
} from '@/fiche/content/demandInventory'
import type { Theme } from '@/payload/types'

/**
 * #986 — the page-2 critical demand is measured from the declared resource
 * roster and the app grammar. The v2 descriptors carry no v1 theme_id,
 * target_kinds or shapes fields, so these declarations are synthetic inputs
 * that exercise the inventory law itself.
 */

interface DeclarationDemande {
  readonly theme_id: string
  readonly indicator_id: string
  readonly target_kinds: readonly string[]
  readonly shapes: readonly string[]
}

const DECLARATIONS_SYNTHETIQUES: readonly DeclarationDemande[] = [
  { theme_id: 'mobilite', indicator_id: 'reseaux', target_kinds: ['territory'], shapes: ['scalar'] },
  {
    theme_id: 'mobilite', indicator_id: 'raccordement_reference',
    target_kinds: ['named_reference'], shapes: ['named_reference'],
  },
  { theme_id: 'mobilite', indicator_id: 'indicateur_non_place', target_kinds: ['territory'], shapes: ['scalar'] },
  { theme_id: 'demographie', indicator_id: 'densite', target_kinds: ['territory'], shapes: ['scalar'] },
]

function declarationsPour(theme: Theme): DeclarationDemande[] {
  return DECLARATIONS_SYNTHETIQUES.filter((declaration) => declaration.theme_id === theme)
}

describe('demand inventory — Mobilite page 2', () => {
  it('divides the declared indicators across the three app chapters without losing one', () => {
    const chapters = chapitresDemandes('mobilite', declarationsPour('mobilite'))
    expect(chapters.map((chapter) => chapter.key)).toEqual(
      sousGroupesFiche('mobilite').map((subgroup) => subgroup.key))
    expect(chapters[0]!.indicators).toEqual([])
    expect(chapters[1]!.indicators).toContain('reseaux')
    expect(chapters[1]!.indicators).toContain('indicateur_non_place')
    expect(chapters[2]!.namedReferences).toEqual(['raccordement_reference'])
    expect(chapters[1]!.namedReferences).toEqual([])
  })

  it('names the page-2 numeric chapter as the default chapter of the theme', () => {
    expect(chapitreNumeriqueParDefaut('mobilite', declarationsPour('mobilite'))?.key)
      .toBe('partage-de-lespace-public')
  })

  it('returns the requested chapter by key and nothing for an unknown chapter', () => {
    const declarations = declarationsPour('mobilite')
    expect(chapitreDemande('mobilite', 'partage-de-lespace-public', declarations)?.key)
      .toBe('partage-de-lespace-public')
    expect(chapitreDemande('mobilite', 'chapitre-inconnu', declarations)).toBeUndefined()
  })
})
