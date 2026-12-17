import { describe, expect, it } from 'vitest'

import { LIBELLES_INDICATEURS_APP } from '../fiche/content/libellesAffichage'
import type { Theme } from '../payload/types'

/**
 * Label ownership boundary (#827). App content carries ONLY genuine editorial
 * wording; every fact-bearing label — observation boundaries and periods,
 * employment/unemployment definitions, thresholds, units/scales, age/year/time
 * bands, reference scope, classification/domain vocabulary — resolves from the
 * verified producer declaration. These tests assert the boundary itself.
 */

const THEMES = Object.keys(LIBELLES_INDICATEURS_APP) as Theme[]

/** Fact-bearing labels the app must never own (producer declarations). */
const FACT_BEARING = [
  // measure, ratio and per-capita scales
  ['mobilite', 'reseaux_par_habitant'],
  ['mobilite', 'surface_reseaux_routiers'],
  ['mobilite', 'places_stationnement_velo_1000'],
  ['mobilite', 'places_stationnement_voiture_1000'],
  ['mobilite', 'stationnement_velo_par_voiture'],
  ['mobilite', 'voitures_menage'],
  ['mobilite', 'bornes_ev_par_station_service'],
  ['demographie', 'taille_menages'],
  ['habitat', 'part_passoires'],
  ['habitat', 'prix_m2'],
  ['economie', 'eco_activites'],
  ['milieux', 'artif_par_habitant'],
  ['milieux', 'conso_enaf_annuel'],
  // classification and source/product scope
  ['habitat', 'distribution_dpe'],
  ['programmes', 'subventions_annuelles'],
  ['programmes', 'subventions_par_domaine'],
  // observation boundary / period
  ['demographie', 'evolution_1968'],
  // employment location / unemployment population definitions
  ['economie', 'effectifs_salaries'],
  ['economie', 'chomage'],
  // transport thresholds / reach
  ['mobilite', 'offre_tc'],
  ['mobilite', 'raccordement_tc'],
  // unit / ratio scales
  ['habitat', 'prix_m2'],
  // reference scope
  ['mobilite', 'raccordement_reference'],
  // programme domain vocabulary
  ['programmes', 'subventions_par_domaine'],
] as const

describe('libelles d’affichage — frontière éditorial / factuel', () => {
  it.each(THEMES)('ne porte aucun libellé factuel pour le thème %s', (theme) => {
    const appIndicateurs = Object.keys(LIBELLES_INDICATEURS_APP[theme])
    for (const [factTheme, clef] of FACT_BEARING) {
      if (factTheme !== theme) continue
      expect(appIndicateurs).not.toContain(clef)
    }
  })

  it('ne fige ni échelle, ni seuil, ni période, ni domaine dans le contenu app', () => {
    const valeurs = Object.values(LIBELLES_INDICATEURS_APP).flatMap((labels) => Object.values(labels))
    for (const valeur of valeurs) {
      expect(valeur).not.toMatch(/\d{4}|\d+\s?(m|mètres|minutes|min|hab|‰)/)
      expect(valeur).not.toMatch(/lieu de travail|population active|par an/)
    }
  })
})
