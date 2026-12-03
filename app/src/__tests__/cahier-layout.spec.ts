import { describe, expect, it } from 'vitest'

import {
  CAHIER_SCHEMA_VERSION, type CahierColonne, type CahierPage, type CahierRangee,
} from '../cahier/cahier'
import {
  RATIOS_COLONNES, ajouterColonne, basculerEncadre, blocsEnLecture, changerAlignement,
  changerRepartition, deplacerBloc, deplacerBlocDelta, deplacerRangee, deplacerRangeeVers,
  inverserColonnes, poidsArrondis, positionBloc, positionRangee, retirerRangee,
} from '../cahier/layout'

/**
 * La mise en page d'une Page (ADR-0051, #1273) : Rangées à une à trois
 * colonnes de largeurs relatives, alignement, Encadrés sur des Rangées
 * contiguës, et déplacements de Rangées et de Blocs.
 *
 * Le module est pur. Chaque cas part d'une Page explicite et lit la Page
 * rendue par la même opération que celle qu'exécute l'Atelier : rien n'est
 * recopié dans la vue. Un Bloc déplacé garde son identité et son contenu.
 */
const texte = (id: string, markdown = id) => ({ kind: 'text' as const, id, markdown })

function colonne(poids: number, blocs: CahierColonne['blocs'] = []): CahierColonne {
  return { poids, blocs }
}

function rangee(
  id: string,
  poids: readonly number[],
  blocs: CahierColonne['blocs'][] = [],
  encadre?: string,
): CahierRangee {
  return {
    id,
    alignement: 'haut',
    colonnes: poids.map((p, index) => colonne(p, blocs[index] ?? [])),
    ...(encadre === undefined ? {} : { encadre }),
  }
}

function page(...rangees: CahierRangee[]): CahierPage {
  return { id: `page-${rangees.length}`, title: 'Page', rangees }
}

describe('Rangées — largeurs relatives et répartition', () => {
  it('ramène une demande de largeurs sur les ratios attendus pour le nombre de colonnes', () => {
    expect(poidsArrondis([0.2, 0.8])).toEqual([1, 2])
    expect(poidsArrondis([0.7, 0.3])).toEqual([2, 1])
    expect(poidsArrondis([0.5, 0.5])).toEqual([1, 1])
    expect(poidsArrondis([0.34, 0.33, 0.33])).toEqual([1, 1, 1])
    expect(poidsArrondis([0.25, 0.5, 0.25])).toEqual([1, 2, 1])
    expect(poidsArrondis([0.5, 0.25, 0.25])).toEqual([2, 1, 1])
    expect(poidsArrondis([1])).toEqual([1])
  })

  it('ne propose que des ratios sensibles, et seulement pour une à trois colonnes', () => {
    expect(RATIOS_COLONNES[1]).toEqual([[1]])
    expect(RATIOS_COLONNES[2]).toEqual([[1, 1], [2, 1], [1, 2]])
    expect(RATIOS_COLONNES[3]).toEqual([[1, 1, 1], [2, 1, 1], [1, 2, 1], [1, 1, 2]])
    expect(RATIOS_COLONNES[4]).toBeUndefined()
  })

  it('ajoute une colonne sans perdre les Blocs déjà placés, et s’arrête à trois', () => {
    const une = rangee('r', [1], [[texte('b1')]])
    const deux = ajouterColonne(une)!
    expect(deux.colonnes.map((c) => c.poids)).toEqual([1, 1])
    expect(deux.colonnes[0]!.blocs).toEqual([texte('b1')])
    expect(deux.colonnes[1]!.blocs).toEqual([])

    const trois = ajouterColonne(deux)!
    expect(trois.colonnes.map((c) => c.poids)).toEqual([1, 1, 1])
    expect(ajouterColonne(trois)).toBeNull()
  })

  it('inverse les colonnes avec leurs Blocs et leurs largeurs', () => {
    const avant = rangee('r', [2, 1], [[texte('large')], [texte('etroit')]])
    const apres = inverserColonnes(avant)

    expect(apres.colonnes.map((c) => c.blocs)).toEqual([[texte('etroit')], [texte('large')]])
    expect(apres.colonnes.map((c) => c.poids)).toEqual([1, 2])
  })

  it('change la répartition vers un ratio sensible de la même largeur', () => {
    const avant = rangee('r', [1, 1], [[texte('a')], [texte('b')]])
    const apres = changerRepartition(avant, [2, 1])

    expect(apres.colonnes.map((c) => c.poids)).toEqual([2, 1])
    expect(apres.colonnes[0]!.blocs).toEqual([texte('a')])
    // Une demande quelconque est ramenée au ratio sensible le plus proche.
    expect(changerRepartition(avant, [3, 1]).colonnes.map((c) => c.poids)).toEqual([2, 1])
    expect(changerRepartition(avant, [0.3, 0.7]).colonnes.map((c) => c.poids)).toEqual([1, 2])
    // Un nombre de colonnes différent ne s'applique pas.
    expect(changerRepartition(avant, [1, 1, 1])).toBe(avant)
  })

  it('change l’alignement de la Rangée sans toucher aux colonnes', () => {
    const avant = rangee('r', [1, 1], [[texte('a')], [texte('b')]])
    const centre = changerAlignement(avant, 'centre')

    expect(centre.alignement).toBe('centre')
    expect(centre.colonnes).toBe(avant.colonnes)
    expect(changerAlignement(centre, 'haut').alignement).toBe('haut')
  })
})

describe('Encadrés — des Rangées contiguës, rien de plus', () => {
  const ids = (p: CahierPage) => p.rangees.map((r) => r.encadre ?? null)

  it('encadre une Rangée seule, puis la retire', () => {
    const avant = page(rangee('r1', [1]))

    const encadree = basculerEncadre(avant, 'r1')
    expect(encadree.rangees[0]!.encadre).toEqual(expect.any(String))

    const retiree = basculerEncadre(encadree, 'r1')
    expect(retiree.rangees[0]!.encadre).toBeUndefined()
  })

  it('rejoint l’Encadré de la Rangée précédente, puis celui de la suivante', () => {
    const base = page(rangee('r1', [1]), rangee('r2', [1]), rangee('r3', [1]))
    const une = basculerEncadre(base, 'r1')
    const deux = basculerEncadre(une, 'r2')
    expect(ids(deux)[0]).toEqual(ids(deux)[1])

    const base2 = page(rangee('r1', [1]), rangee('r2', [1]))
    const suivante = basculerEncadre(base2, 'r2')
    const rejointe = basculerEncadre(suivante, 'r1')
    expect(ids(rejointe)[0]).toEqual(ids(rejointe)[1])
  })

  it('scinde un Encadré quand la Rangée du milieu en sort, sans réutiliser l’identité', () => {
    let p = page(rangee('r1', [1]), rangee('r2', [1]), rangee('r3', [1]))
    p = basculerEncadre(p, 'r1')
    p = basculerEncadre(p, 'r2')
    p = basculerEncadre(p, 'r3')
    const [premier, , dernier] = ids(p)
    expect(premier).toEqual(dernier)

    const scinde = basculerEncadre(p, 'r2')
    expect(ids(scinde)[0]).toEqual(premier)
    expect(ids(scinde)[1]).toBeNull()
    expect(ids(scinde)[2]).toEqual(expect.any(String))
    expect(ids(scinde)[2]).not.toBe(ids(scinde)[0])
  })
})

describe('Déplacements de Rangées', () => {
  it('déplace une Rangée avant une autre sans perdre son contenu', () => {
    const avant = page(
      rangee('r1', [1], [[texte('a')]]),
      rangee('r2', [1], [[texte('b')]]),
      rangee('r3', [1], [[texte('c')]]),
    )

    const apres = deplacerRangeeVers(avant, 'r1', 2)
    expect(apres.rangees.map((r) => r.id)).toEqual(['r2', 'r1', 'r3'])
    expect(apres.rangees[1]!.colonnes[0]!.blocs).toEqual([texte('a')])
    expect(positionRangee(apres, 'r1')).toBe(2)
  })

  it('déplace d’un cran avec le même mécanisme, et ne bouge pas hors des bornes', () => {
    const avant = page(rangee('r1', [1]), rangee('r2', [1]))

    expect(deplacerRangee(avant, 'r1', 1).rangees.map((r) => r.id)).toEqual(['r2', 'r1'])
    expect(deplacerRangee(avant, 'r1', -1)).toBe(avant)
    expect(deplacerRangee(avant, 'r2', 1)).toBe(avant)
  })

  it('garde un Encadré contigu après un déplacement, quitte à séparer deux tronçons', () => {
    let p = page(rangee('r1', [1]), rangee('r2', [1]), rangee('r3', [1]))
    p = basculerEncadre(p, 'r1')
    p = basculerEncadre(p, 'r2')

    // La Rangée encadrée passe après la Rangée libre : l'Encadré se coupe.
    const apres = deplacerRangeeVers(p, 'r2', 3)
    expect(apres.rangees.map((r) => r.id)).toEqual(['r1', 'r3', 'r2'])
    expect(apres.rangees[0]!.encadre).toEqual(expect.any(String))
    expect(apres.rangees[1]!.encadre).toBeUndefined()
    expect(apres.rangees[2]!.encadre).toEqual(expect.any(String))
    expect(apres.rangees[2]!.encadre).not.toBe(apres.rangees[0]!.encadre)
  })

  it('retire une Rangée et ses Blocs', () => {
    const avant = page(rangee('r1', [1], [[texte('a')]]), rangee('r2', [1], [[texte('b')]]))
    const apres = retirerRangee(avant, 'r1')

    expect(apres.rangees.map((r) => r.id)).toEqual(['r2'])
    expect(blocsEnLecture(apres)).toEqual([texte('b')])
  })
})

describe('Déplacements de Blocs', () => {
  const deuxColonnes = () => page(rangee('r1', [1, 1], [
    [texte('b1', 'Un'), texte('b2', 'Deux')],
    [texte('b3', 'Trois')],
  ]))

  it('déplace un Bloc dans sa colonne, en gardant son identité et son texte', () => {
    const avant = deuxColonnes()

    const apres = deplacerBloc(avant, 'b1', {
      type: 'colonne', rangeeId: 'r1', colonneIndex: 0, index: 2,
    })

    expect(apres.rangees[0]!.colonnes[0]!.blocs.map((b) => b.id)).toEqual(['b2', 'b1'])
    expect(apres.rangees[0]!.colonnes[0]!.blocs[1]).toEqual(texte('b1', 'Un'))
    expect(positionBloc(apres, 'b1')).toBe(2)
  })

  it('déplace un Bloc d’une colonne à l’autre et élague la colonne vidée', () => {
    const avant = deuxColonnes()

    const apres = deplacerBloc(avant, 'b3', {
      type: 'colonne', rangeeId: 'r1', colonneIndex: 0, index: 1,
    })

    expect(apres.rangees[0]!.colonnes).toHaveLength(1)
    expect(apres.rangees[0]!.colonnes[0]!.blocs.map((b) => b.id)).toEqual(['b1', 'b3', 'b2'])
    expect(blocsEnLecture(apres).map((b) => b.id)).toEqual(['b1', 'b3', 'b2'])
  })

  it('crée une colonne en déposant un Bloc à côté d’une autre colonne', () => {
    const avant = page(rangee('r1', [1], [[texte('b1', 'Un'), texte('b2', 'Deux')]]))

    const apres = deplacerBloc(avant, 'b2', {
      type: 'colonne-voisine', rangeeId: 'r1', colonneIndex: 0, cote: 'droite',
    })

    expect(apres.rangees[0]!.colonnes).toHaveLength(2)
    expect(apres.rangees[0]!.colonnes.map((c) => c.poids)).toEqual([1, 1])
    expect(apres.rangees[0]!.colonnes[0]!.blocs.map((b) => b.id)).toEqual(['b1'])
    expect(apres.rangees[0]!.colonnes[1]!.blocs.map((b) => b.id)).toEqual(['b2'])
  })

  it('crée la colonne à gauche dans l’ordre demandé', () => {
    const avant = page(rangee('r1', [1], [[texte('b1', 'Un'), texte('b2', 'Deux')]]))

    const apres = deplacerBloc(avant, 'b2', {
      type: 'colonne-voisine', rangeeId: 'r1', colonneIndex: 0, cote: 'gauche',
    })

    expect(apres.rangees[0]!.colonnes.map((c) => c.blocs.map((b) => b.id)))
      .toEqual([['b2'], ['b1']])
  })

  it('refuse une quatrième colonne sans perdre le Bloc déplacé', () => {
    const avant = page(rangee('r1', [1, 1, 1], [
      [texte('b1')], [texte('b2')], [texte('b3')],
    ]))

    const apres = deplacerBloc(avant, 'b1', {
      type: 'colonne-voisine', rangeeId: 'r1', colonneIndex: 2, cote: 'droite',
    })

    expect(apres).toBe(avant)
    expect(blocsEnLecture(apres).map((b) => b.id)).toEqual(['b1', 'b2', 'b3'])
  })

  it('monte et descend un Bloc d’un cran, et ne bouge pas en bout de colonne', () => {
    const avant = deuxColonnes()

    const descendu = deplacerBlocDelta(avant, 'b1', 1)
    expect(descendu.rangees[0]!.colonnes[0]!.blocs.map((b) => b.id)).toEqual(['b2', 'b1'])

    const remonte = deplacerBlocDelta(descendu, 'b1', -1)
    expect(remonte.rangees[0]!.colonnes[0]!.blocs.map((b) => b.id)).toEqual(['b1', 'b2'])

    expect(deplacerBlocDelta(avant, 'b1', -1)).toBe(avant)
    expect(deplacerBlocDelta(avant, 'b2', 1)).toBe(avant)
  })

  it('lit les Blocs dans l’ordre de lecture des colonnes', () => {
    const p = page(
      rangee('r1', [1, 1], [[texte('b1')], [texte('b2')]]),
      rangee('r2', [1], [[texte('b3')]]),
    )

    expect(blocsEnLecture(p).map((b) => b.id)).toEqual(['b1', 'b2', 'b3'])
    expect(positionBloc(p, 'b2')).toBe(2)
    expect(positionBloc(p, 'b3')).toBe(3)
    expect(positionBloc(p, 'absent')).toBeNull()
  })

  it('refuse une destination qui n’existe pas et laisse la Page intacte', () => {
    const avant = deuxColonnes()

    expect(deplacerBloc(avant, 'b1', {
      type: 'colonne', rangeeId: 'inconnue', colonneIndex: 0, index: 0,
    })).toBe(avant)
    expect(deplacerBloc(avant, 'b1', {
      type: 'colonne', rangeeId: 'r1', colonneIndex: 9, index: 0,
    })).toBe(avant)
    expect(deplacerBloc(avant, 'inconnu', {
      type: 'colonne', rangeeId: 'r1', colonneIndex: 0, index: 0,
    })).toBe(avant)
  })
})

describe('Cahier — version de schéma portée par la mise en page', () => {
  it('fait de la version 2 la forme écrite', () => {
    expect(CAHIER_SCHEMA_VERSION).toBe(2)
  })
})
