/**
 * Le rang directionnel de présentation (#1505) : la loi produit le classement
 * de compétition du groupe ; ce helper applique la direction une seule fois.
 * Les cas sont calculés à la main (ex æquo, sens inverse, focal hors groupe,
 * valeur manquante, unité mise à l'échelle).
 */
import { describe, expect, it } from 'vitest'

import { rangOrienteDeLigne } from '@/comparaison/rangOriente'
import type { CelluleStatus } from '@/payload/celluleStatus'
import type { Descripteur, LigneRessource, RessourceLue } from '@/donnees'

function ressource(
  valeurs: Array<number | null>,
  statuts: CelluleStatus[],
  options: { unit?: string; composable?: boolean; numerateurs?: Array<number | null>; denominateurs?: Array<number | null> } = {},
): RessourceLue {
  const ligne: LigneRessource = options.composable
    ? {
      type: 'composantes',
      coordonnees: {},
      statuts,
      indexJeuxSources: statuts.map(() => 1),
      genre: 'propre',
      numerateurs: options.numerateurs ?? [],
      denominateurs: options.denominateurs ?? [],
    }
    : {
      type: 'valeur',
      coordonnees: {},
      statuts,
      indexJeuxSources: statuts.map(() => 1),
      genre: 'propre',
      valeurs,
    }
  const descripteur = {
    resource_id: 'essai',
    unit: options.unit ?? 'stations',
    composable: options.composable ?? false,
    axes: [],
    valid_combinations: null,
    target_set: 'tous_territoires',
    sources: [],
    source_sets: [],
    reference_version: 'ref',
  } as unknown as Descripteur
  return {
    id: 'essai',
    contentHash: 'h',
    referenceVersion: 'ref',
    targetSet: 'tous_territoires',
    descripteur,
    cibles: null,
    lignes: [ligne],
    lecture: () => { throw new Error('inutilisé') },
  } as unknown as RessourceLue
}

describe('rangOrienteDeLigne — rang de la loi orienté par la présentation', () => {
  const mesure: CelluleStatus[] = ['measured', 'measured', 'measured']

  it('plus est mieux : 1 = plus haute valeur, ex æquo partagés', () => {
    const r = ressource([45, 45, 40], mesure)
    expect(rangOrienteDeLigne(r, 0, [0, 1, 2], 0, 'plus-est-mieux'))
      .toEqual({ position: 1, size: 3, ties: 2 })
    expect(rangOrienteDeLigne(r, 0, [0, 1, 2], 2, 'plus-est-mieux'))
      .toEqual({ position: 3, size: 3, ties: null })
  })

  it('moins est mieux : 1 = plus basse valeur, l’ex æquo reste partagé', () => {
    const r = ressource([45, 45, 40], mesure)
    expect(rangOrienteDeLigne(r, 0, [0, 1, 2], 0, 'moins-est-mieux'))
      .toEqual({ position: 2, size: 3, ties: 2 })
    expect(rangOrienteDeLigne(r, 0, [0, 1, 2], 2, 'moins-est-mieux'))
      .toEqual({ position: 1, size: 3, ties: null })
  })

  it('focal hors du groupe : la taille et les ex æquo restent ceux du groupe', () => {
    const r = ressource([10, 10, 10], mesure)
    expect(rangOrienteDeLigne(r, 0, [0, 1], 2, 'plus-est-mieux'))
      .toEqual({ position: 1, size: 2, ties: 2 })
    const r2 = ressource([10, 5, 10], mesure)
    expect(rangOrienteDeLigne(r2, 0, [0, 1], 2, 'moins-est-mieux'))
      .toEqual({ position: 2, size: 2, ties: null })
  })

  it('ignore les membres du groupe sans valeur', () => {
    const r = ressource([10, null, 5], ['measured', 'not_available', 'measured'])
    expect(rangOrienteDeLigne(r, 0, [0, 1, 2], 0, 'plus-est-mieux'))
      .toEqual({ position: 1, size: 2, ties: null })
  })

  it('rend null quand le focal n’a pas de valeur', () => {
    const r = ressource([null, 5, 3], ['not_available', 'measured', 'measured'])
    expect(rangOrienteDeLigne(r, 0, [0, 1, 2], 0, 'plus-est-mieux')).toBeNull()
  })

  it('lit l’échelle de l’unité par la loi, dans les deux sens', () => {
    const r = ressource(
      [],
      mesure,
      { unit: '%', composable: true, numerateurs: [30, 30, 20], denominateurs: [100, 100, 100] },
    )
    expect(rangOrienteDeLigne(r, 0, [0, 1, 2], 0, 'plus-est-mieux'))
      .toEqual({ position: 1, size: 3, ties: 2 })
    expect(rangOrienteDeLigne(r, 0, [0, 1, 2], 2, 'moins-est-mieux'))
      .toEqual({ position: 1, size: 3, ties: null })
  })
})
