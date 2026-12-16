import { describe, expect, it } from 'vitest'

import {
  ECHELLES_UNITES, ErreurLoi, echelleUnite, moyennePoolee, valeursDesComposantes,
  type ComposantesAlignees,
} from '@/comparaison/loi'
import type { CelluleStatus } from '@/payload/celluleStatus'

const M: CelluleStatus = 'measured'
const S: CelluleStatus = 'suppressed'
const NA: CelluleStatus = 'not_available'

/**
 * Les 23 unités du catalogue v2 vivant (API locale, référence rapport_1365,
 * 2026-12-16) et leur échelle. Un producteur qui publie une unité hors de
 * cette liste fait échouer `echelleUnite` — jamais un taux faux d'un facteur
 * 1 000.
 */
const UNITES_CATALOGUE: ReadonlyArray<readonly [string, number]> = [
  ['%', 100],
  ['adhésion', 1],
  ['bornes', 1],
  ['bornes / 1 000 hab', 1000],
  ['bornes / station', 1],
  ['ha', 1],
  ['hab.', 1],
  ['hab/km²', 1],
  ['km', 1],
  ['km / 1 000 hab', 1000],
  ['km / 1 000 hab.', 1000],
  ['m²/hab', 1],
  ['pers./ménage', 1],
  ['places / 1 000 hab', 1000],
  ['places vélo / place voiture', 1],
  ['salariés', 1],
  ['stations', 1],
  ['stations / 1 000 hab', 1000],
  ['équipements', 1],
  ['équipements / adresse', 1],
  ['‰/an', 1000],
  ['€', 1],
  ['€/m²', 1],
]

const composantes = (
  numerateurs: (number | null)[],
  denominateurs: (number | null)[],
  statuts: CelluleStatus[] = numerateurs.map(() => M),
): ComposantesAlignees => ({ numerateurs, denominateurs, statuts })

describe('échelle d’unité depuis son texte (liste fermée)', () => {
  it.each(UNITES_CATALOGUE)('%s -> ×%d', (unite, echelle) => {
    expect(echelleUnite(unite)).toBe(echelle)
  })

  it('couvre exactement les 23 unités du catalogue, sans unité en plus ni en moins', () => {
    expect(UNITES_CATALOGUE).toHaveLength(23)
    expect(Object.keys(ECHELLES_UNITES).sort()).toEqual(UNITES_CATALOGUE.map(([unite]) => unite).sort())
  })

  it.each(['', 'unités', 'km / 1 000 habitants', ' %', 'percent', 'hab/km2'])(
    'refuse bruyamment l’unité inconnue %j',
    (unite) => {
      expect(() => echelleUnite(unite)).toThrow(ErreurLoi)
      try {
        echelleUnite(unite)
      } catch (erreur) {
        expect(erreur).toMatchObject({ code: 'unite_inconnue' })
      }
    },
  )
})

describe('Moyenne poolée × échelle de l’unité', () => {
  it('multiplie le ratio poolé par l’échelle de l’unité, une seule fois sur les sommes', () => {
    // (10 + 30) / (100 + 200) = 40 / 300 ; × 100 -> 13,333… %.
    expect(moyennePoolee(composantes([10, 30], [100, 200]), [0, 1], 100).valeur)
      .toBeCloseTo((40 / 300) * 100)
  })

  it('garde le ratio brut quand aucune échelle n’est donnée (appelants existants)', () => {
    expect(moyennePoolee(composantes([10, 30], [100, 200]), [0, 1]).valeur)
      .toBeCloseTo(40 / 300)
  })

  it('écarte les membres manquants et garde une échelle de 1 pour une unité brute', () => {
    expect(moyennePoolee(composantes([10, 999, 30], [100, 999, 200], [M, S, M]), [0, 1, 2], 1))
      .toEqual({ valeur: 40 / 300, eligibles: 2, manquants: 1, raison: null })
  })

  it('signale un débordement d’échelle, jamais une valeur finie inventée', () => {
    expect(moyennePoolee(composantes([Number.MAX_VALUE, Number.MAX_VALUE], [1, 1]), [0, 1], 1000))
      .toEqual({ valeur: null, eligibles: 2, manquants: 0, raison: 'valeur-non-finie' })
  })

  it('applique l’échelle aux valeurs alignées des composantes', () => {
    expect(valeursDesComposantes({
      numerateurs: [10, 40, 20],
      denominateurs: [100, 100, 0],
      statuts: [M, M, NA],
    }, 100)).toEqual({ valeurs: [10, 40, null], statuts: [M, M, NA] })
  })
})
