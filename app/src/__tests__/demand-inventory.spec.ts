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
 * roster and the app grammar, not from a hardcoded chapter item list. These
 * assertions are the packing proof required before promising "<= 3 semantic
 * POSTs for page 2".
 */

/** The structural subset of a producer resource declaration the inventory reads. */
interface DeclarationDemande {
  readonly theme_id: string
  readonly indicator_id: string
  readonly target_kinds: readonly string[]
  readonly shapes: readonly string[]
}

const DECLARATIONS_MOBILITE: ReadonlyArray<DeclarationDemande & { allowed_levels: string[] }> = [
  ...['reseaux', 'reseaux_par_habitant', 'surface_reseaux_routiers',
    'places_stationnement_velo_1000', 'places_stationnement_voiture_1000',
    'stationnement_velo_par_voiture', 'offre_cyclable', 'voitures_menage',
    'bornes_recharge', 'bornes_ev_par_station_service',
    'bornes_recharge_1000', 'stations_service', 'stations_service_1000',
    'offre_tc', 'raccordement_tc', 'raccordement_courbe'].map((indicator_id) => ({
    theme_id: 'mobilite', indicator_id, target_kinds: ['territory'], shapes: ['scalar'],
    allowed_levels: ['commune', 'epci', 'departement', 'region'],
  })),
  {
    theme_id: 'mobilite', indicator_id: 'raccordement_reference',
    target_kinds: ['named_reference'], shapes: ['named_reference'],
    allowed_levels: ['commune', 'epci', 'departement', 'region'],
  },
]

/** Commune-level declarations only: a chapter's demand is level-scoped. */
function communeDeclarations(theme: Theme): DeclarationDemande[] {
  return (theme === 'mobilite' ? DECLARATIONS_MOBILITE : [])
    .filter((declaration) => declaration.allowed_levels.includes('commune'))
}

describe('demand inventory — Mobilite page 2', () => {
  it('divides the producer indicators across the three app chapters without losing one', () => {
    const chapters = chapitresDemandes('mobilite', communeDeclarations('mobilite'))
    expect(chapters.map((chapter) => chapter.key)).toEqual(
      sousGroupesFiche('mobilite').map((subgroup) => subgroup.key))
    expect(chapters[0]!.indicators).toEqual([])
    expect([...chapters[1]!.indicators]).toEqual([
      'reseaux', 'reseaux_par_habitant', 'surface_reseaux_routiers', 'places_stationnement_velo_1000',
      'places_stationnement_voiture_1000', 'stationnement_velo_par_voiture', 'offre_cyclable',
      'voitures_menage', 'bornes_recharge', 'bornes_ev_par_station_service',
      // unclaimed by the grammar, drawn by the paired parking/refuelling figure
      'bornes_recharge_1000', 'stations_service', 'stations_service_1000',
    ])
    expect([...chapters[2]!.indicators]).toEqual([
      'offre_tc', 'raccordement_tc', 'raccordement_courbe', 'raccordement_reference',
    ])
    expect(chapters[2]!.namedReferences).toEqual(['raccordement_reference'])
    expect(chapters[1]!.namedReferences).toEqual([])
  })

  it('names the page-2 numeric chapter as the default chapter of the theme', () => {
    expect(chapitreNumeriqueParDefaut('mobilite', communeDeclarations('mobilite'))?.key)
      .toBe('partage-de-lespace-public')
  })

  it('returns the requested chapter by key and nothing for an unknown chapter', () => {
    const declarations = communeDeclarations('mobilite')
    expect(chapitreDemande('mobilite', 'partage-de-lespace-public', declarations)?.key)
      .toBe('partage-de-lespace-public')
    expect(chapitreDemande('mobilite', 'chapitre-inconnu', declarations)).toBeUndefined()
  })
})
