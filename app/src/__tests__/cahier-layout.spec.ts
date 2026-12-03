import { describe, expect, it } from 'vitest'

import {
  CAHIER_SCHEMA_VERSION, parseCahier, type Cahier, type CahierBloc, type CahierColonne,
  type CahierPage, type CahierRangee,
} from '../cahier/cahier'
import {
  RATIOS_COLONNES, ajouterColonne, basculerEncadre, blocsEnLecture, bornesEncadre,
  changerAlignement, changerRepartition, deplacerBloc, deplacerBlocDelta, deplacerBlocSurBloc,
  deplacerBlocVersColonne, deplacerBlocVersRangee, deplacerRangee, deplacerRangeeSur,
  deplacerRangeeVers, inverserColonnes, localiserBloc, normaliserEncadres, placerBlocACote,
  positionBloc, positionBlocDetaillee, positionRangee, remplacerRangee, retirerRangee,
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

/** Un Bloc figure : la mise en page ne lit que son identité, jamais sa grammaire. */
const figure = (id: string): CahierBloc => ({
  kind: 'figure',
  id,
  figure: {
    prereglage: 'nuage',
    mark: 'point',
    rows: { kind: 'level', level: 'commune' },
    encodings: { x: { resource: 'prix', coordinates: { year: '2022' } } },
    display: { title: true, axisTitles: true, legend: true, sources: true },
    texts: {},
  },
})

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

function cahier(page: CahierPage): Cahier {
  return { schemaVersion: CAHIER_SCHEMA_VERSION, id: 'cahier-test', title: 'Test', pages: [page] }
}

function accepte(page: CahierPage): void {
  const resultat = parseCahier(JSON.parse(JSON.stringify(cahier(page))))
  expect(resultat.ok, resultat.ok ? '' : `${resultat.rejection}: ${resultat.detail}`).toBe(true)
}

function toutesLesOperations(pageInitiale: CahierPage): CahierPage[] {
  const resultats: CahierPage[] = []
  for (const [index, rangee] of pageInitiale.rangees.entries()) {
    resultats.push(remplacerRangee(pageInitiale, index, changerAlignement(rangee, 'centre')))
    resultats.push(remplacerRangee(pageInitiale, index, inverserColonnes(rangee)))
    resultats.push(basculerEncadre(pageInitiale, rangee.id))
    const ajoutee = ajouterColonne(rangee)
    if (ajoutee) resultats.push(remplacerRangee(pageInitiale, index, ajoutee))
    for (const ratio of RATIOS_COLONNES[rangee.colonnes.length] ?? []) {
      resultats.push(remplacerRangee(pageInitiale, index, changerRepartition(rangee, ratio)))
    }
    for (const [colonneIndex, colonne] of rangee.colonnes.entries()) {
      for (const bloc of colonne.blocs) {
        resultats.push(deplacerBlocDelta(pageInitiale, bloc.id, 1))
        resultats.push(deplacerBlocVersColonne(pageInitiale, bloc.id, 1))
        resultats.push(deplacerBlocVersColonne(pageInitiale, bloc.id, -1))
        resultats.push(deplacerBlocVersRangee(pageInitiale, bloc.id, 1))
        resultats.push(deplacerBlocVersRangee(pageInitiale, bloc.id, -1))
        resultats.push(placerBlocACote(pageInitiale, bloc.id, 'droite'))
        resultats.push(placerBlocACote(pageInitiale, bloc.id, 'gauche'))
        for (const [cibleIndex, cible] of rangee.colonnes.entries()) {
          resultats.push(deplacerBloc(pageInitiale, bloc.id, {
            type: 'colonne', rangeeId: rangee.id, colonneIndex: cibleIndex, index: cible.blocs.length,
          }))
          if (cible.blocs[0]) {
            resultats.push(deplacerBlocSurBloc(
              pageInitiale, bloc.id, rangee.id, cibleIndex, 0))
          }
        }
      }
      if (colonne.blocs[0]) {
        resultats.push(deplacerBloc(pageInitiale, colonne.blocs[0].id, {
          type: 'colonne-voisine', rangeeId: rangee.id, colonneIndex, cote: 'droite',
        }))
      }
    }
  }
  if (pageInitiale.rangees.length > 1) {
    const premiere = pageInitiale.rangees[0]!
    resultats.push(deplacerRangee(pageInitiale, premiere.id, 1))
    resultats.push(deplacerRangeeSur(pageInitiale, premiere.id, pageInitiale.rangees[1]!.id))
    resultats.push(retirerRangee(pageInitiale, premiere.id))
  }
  return resultats
}

describe('Rangées — largeurs relatives et répartition', () => {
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

  it('change la répartition seulement vers un ratio sensible de la même largeur', () => {
    const avant = rangee('r', [1, 1], [[texte('a')], [texte('b')]])
    const apres = changerRepartition(avant, [2, 1])

    expect(apres.colonnes.map((c) => c.poids)).toEqual([2, 1])
    expect(apres.colonnes[0]!.blocs).toEqual([texte('a')])
    expect(changerRepartition(avant, [3, 1])).toBe(avant)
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

  it('rend deux cadres pour e,e,-,e,e, jamais trois', () => {
    const normalise = normaliserEncadres([
      rangee('r1', [1], [], 'e'),
      rangee('r2', [1], [], 'e'),
      rangee('r3', [1]),
      rangee('r4', [1], [], 'e'),
      rangee('r5', [1], [], 'e'),
    ])
    expect(normalise.map((r) => r.encadre ?? null))
      .toEqual(['e', 'e', null, expect.any(String), normalise[3]!.encadre])
    expect(normalise[3]!.encadre).not.toBe('e')
    expect(normalise[4]!.encadre).toBe(normalise[3]!.encadre)
  })

  it('lit les bornes d’un Encadré, y compris sur une Rangée seule', () => {
    const p = page(
      rangee('r1', [1]), rangee('r2', [1], [], 'e'), rangee('r3', [1], [], 'e'), rangee('r4', [1]),
    )
    expect(bornesEncadre(p, 0)).toEqual({ id: null, debut: false, fin: false })
    expect(bornesEncadre(p, 1)).toEqual({ id: 'e', debut: true, fin: false })
    expect(bornesEncadre(p, 2)).toEqual({ id: 'e', debut: false, fin: true })
    expect(bornesEncadre(p, 3)).toEqual({ id: null, debut: false, fin: false })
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

  it('dépose une Rangée sur une autre, dans le sens du geste', () => {
    const avant = page(rangee('r1', [1]), rangee('r2', [1]), rangee('r3', [1]))
    expect(deplacerRangeeSur(avant, 'r1', 'r2').rangees.map((r) => r.id))
      .toEqual(['r2', 'r1', 'r3'])
    expect(deplacerRangeeSur(avant, 'r3', 'r2').rangees.map((r) => r.id))
      .toEqual(['r1', 'r3', 'r2'])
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

  it('déplace une Figure d’une colonne à l’autre sans perdre sa grammaire', () => {
    const avant = page(rangee('r1', [1, 1], [[figure('f1')], [texte('b1', 'Un')]]))

    const apres = deplacerBloc(avant, 'f1', {
      type: 'colonne', rangeeId: 'r1', colonneIndex: 1, index: 1,
    })

    expect(apres.rangees[0]!.colonnes).toHaveLength(1)
    expect(apres.rangees[0]!.colonnes[0]!.blocs.map((b) => b.id)).toEqual(['b1', 'f1'])
    expect(apres.rangees[0]!.colonnes[0]!.blocs[1]).toEqual(figure('f1'))
    expect(accepte(apres)).toBeUndefined()
  })

  it('dépose un Bloc sur un autre : après en descendant, avant en montant', () => {
    const avant = page(rangee('r1', [1], [[texte('a'), texte('b'), texte('c')]]))
    expect(deplacerBlocSurBloc(avant, 'a', 'r1', 0, 2).rangees[0]!.colonnes[0]!.blocs.map((b) => b.id))
      .toEqual(['b', 'c', 'a'])
    expect(deplacerBlocSurBloc(avant, 'c', 'r1', 0, 0).rangees[0]!.colonnes[0]!.blocs.map((b) => b.id))
      .toEqual(['c', 'a', 'b'])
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

  it('change un Bloc de colonne et de Rangée au clavier', () => {
    const avant = page(
      rangee('r1', [1, 1], [[texte('b1')], [texte('b2')]]),
      rangee('r2', [1], [[texte('b3')]]),
    )

    const versColonne = deplacerBlocVersColonne(avant, 'b1', 1)
    expect(versColonne.rangees[0]!.colonnes).toHaveLength(1)
    expect(versColonne.rangees[0]!.colonnes[0]!.blocs.map((b) => b.id)).toEqual(['b2', 'b1'])

    const versRangee = deplacerBlocVersRangee(avant, 'b1', 1)
    expect(versRangee.rangees.map((r) => r.id)).toEqual(['r1', 'r2'])
    expect(versRangee.rangees[0]!.colonnes[0]!.blocs.map((b) => b.id)).toEqual(['b2'])
    expect(versRangee.rangees[1]!.colonnes[0]!.blocs.map((b) => b.id)).toEqual(['b3', 'b1'])

    expect(deplacerBlocVersColonne(avant, 'b2', 1)).toBe(avant)
    expect(deplacerBlocVersRangee(avant, 'b3', 1)).toBe(avant)
  })

  it('place un Bloc à côté par la même opération que le dépôt', () => {
    const avant = page(rangee('r1', [1], [[texte('b1'), texte('b2')]]))
    const apres = placerBlocACote(avant, 'b2')

    expect(apres.rangees[0]!.colonnes).toHaveLength(2)
    expect(apres.rangees[0]!.colonnes[1]!.blocs.map((b) => b.id)).toEqual(['b2'])
  })

  it('lit les Blocs dans l’ordre de lecture et situe chacun dans sa colonne et sa Rangée', () => {
    const p = page(
      rangee('r1', [1, 1], [[texte('b1')], [texte('b2')]]),
      rangee('r2', [1], [[texte('b3')]]),
    )

    expect(blocsEnLecture(p).map((b) => b.id)).toEqual(['b1', 'b2', 'b3'])
    expect(positionBloc(p, 'b2')).toBe(2)
    expect(positionBloc(p, 'b3')).toBe(3)
    expect(positionBloc(p, 'absent')).toBeNull()
    expect(positionBlocDetaillee(p, 'b2')).toEqual({
      position: 1,
      total: 1,
      colonne: { position: 2, total: 2 },
      rangee: { position: 1, total: 2 },
    })
    expect(localiserBloc(p, 'b3')).toEqual({ rangeeIndex: 1, colonneIndex: 0, blocIndex: 0 })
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

describe('Invariant de forme — aucune opération ne casse le Cahier', () => {
  const jeux: CahierPage[] = []
  for (const ratio of [RATIOS_COLONNES[1]![0]!, ...RATIOS_COLONNES[2]!, ...RATIOS_COLONNES[3]!]) {
    jeux.push(page(rangee('r1', ratio, ratio.map((_, index) => [texte(`b${index}`)]))))
    jeux.push(page(
      rangee('r1', ratio, ratio.map((_, index) => [texte(`b${index}`)])),
      rangee('r2', ratio, ratio.map((_, index) => [texte(`c${index}`)])),
    ))
  }

  it('produit toujours un Cahier accepté par parseCahier, pour chaque ratio et chaque opération', () => {
    for (const jeu of jeux) {
      accepte(jeu)
      for (const resultat of toutesLesOperations(jeu)) accepte(resultat)
    }
  })

  it('re-normalise la largeur d’une Rangée dont la colonne étroite est vidée', () => {
    const avant = page(rangee('r1', [2, 1], [[texte('b1')], [texte('b2')]]))
    const apres = deplacerBloc(avant, 'b2', {
      type: 'colonne', rangeeId: 'r1', colonneIndex: 0, index: 1,
    })

    expect(apres.rangees[0]!.colonnes.map((c) => c.poids)).toEqual([1])
    accepte(apres)
  })
})

describe('Élagage — seulement ce que le déplacement a vidé', () => {
  it('garde une colonne vide ajoutée à la main', () => {
    const avant = page(
      rangee('r1', [1, 1], [[texte('b1')], []]),
      rangee('r2', [1], [[texte('b2')]]),
    )
    const apres = deplacerBloc(avant, 'b1', {
      type: 'colonne', rangeeId: 'r2', colonneIndex: 0, index: 1,
    })

    // La Rangée source n'avait plus qu'une colonne vide ajoutée à la main :
    // elle survit, et la Rangée aussi.
    const source = apres.rangees.find((r) => r.id === 'r1')
    expect(source?.colonnes).toHaveLength(1)
    expect(source?.colonnes[0]!.blocs).toEqual([])
    accepte(apres)
  })

  it('garde une Rangée vide ajoutée à la main', () => {
    const avant = page(
      rangee('r1', [1], [[texte('b1')]]),
      rangee('r2', [1], [[]]),
      rangee('r3', [1]),
    )
    const apres = deplacerBloc(avant, 'b1', {
      type: 'colonne', rangeeId: 'r2', colonneIndex: 0, index: 0,
    })

    expect(apres.rangees.map((r) => r.id)).toEqual(['r2', 'r3'])
    accepte(apres)
  })
})
