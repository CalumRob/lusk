/**
 * La mise en page d'une Page de Cahier (#1273, ADR-0051) : largeurs de
 * colonnes, alignement, Encadrés et déplacements de Rangées et de Blocs.
 *
 * Module pur : il ne connaît ni Vue ni le DOM. Il réutilise l'unique
 * déplacement de liste (`deplacement.ts`, code du #1074) pour les Pages, les
 * Rangées et les Blocs. Toute opération qui ne change rien renvoie la Page
 * reçue, afin que la vue puisse annoncer l'extrémité atteinte sans comparer
 * des copies.
 *
 * Une colonne vidée par le déplacement lui-même est retirée et les largeurs
 * survivantes sont ramenées au ratio égal de leur nouveau nombre ; une colonne
 * ou une Rangée encore vide que le lecteur vient d'ajouter n'est jamais
 * supprimée.
 */

import {
  ALIGNEMENT_PAR_DEFAUT, MAX_COLONNES, RATIOS_COLONNES, newCahierId, ratioSensible,
  type AlignementRangee, type CahierBloc, type CahierColonne, type CahierPage, type CahierRangee,
} from './cahier'
import { deplacerElement, deplacerElementParDelta, deplacerSurElement } from './deplacement'

export { MAX_COLONNES, RATIOS_COLONNES }

/** Une Rangée neuve : une colonne vide, ou le ratio égal du nombre demandé. */
export function nouvelleRangee(nbColonnes = 1): CahierRangee {
  const ratio = (RATIOS_COLONNES[nbColonnes] ?? RATIOS_COLONNES[1]!)[0]!
  return {
    id: newCahierId('rangee'),
    alignement: ALIGNEMENT_PAR_DEFAUT,
    colonnes: ratio.map((poids) => ({ poids, blocs: [] })),
  }
}

/** Les largeurs égales du nombre de colonnes : toujours un ratio sensible. */
function poidsEgaux(nbColonnes: number): readonly number[] {
  return RATIOS_COLONNES[nbColonnes]?.[0] ?? [1]
}

/** Ajoute une colonne vide à droite, en repartant sur des largeurs égales. */
export function ajouterColonne(rangee: CahierRangee): CahierRangee | null {
  if (rangee.colonnes.length >= MAX_COLONNES) return null
  const ratio = poidsEgaux(rangee.colonnes.length + 1)
  return {
    ...rangee,
    colonnes: [
      ...rangee.colonnes.map((colonne, index) => ({ ...colonne, poids: ratio[index]! })),
      { poids: ratio[ratio.length - 1]!, blocs: [] },
    ],
  }
}

/** Inverse l'ordre des colonnes : les Blocs et leur largeur voyagent ensemble. */
export function inverserColonnes(rangee: CahierRangee): CahierRangee {
  if (rangee.colonnes.length < 2) return rangee
  return { ...rangee, colonnes: [...rangee.colonnes].reverse() }
}

/** Change la répartition des largeurs vers un autre ratio sensible de la même
 * largeur. Le sélecteur n'offre que ces ratios ; aucun autre n'est accepté. */
export function changerRepartition(rangee: CahierRangee, poids: readonly number[]): CahierRangee {
  if (poids.length !== rangee.colonnes.length || !ratioSensible(poids)) return rangee
  if (rangee.colonnes.every((colonne, index) => colonne.poids === poids[index])) return rangee
  return {
    ...rangee,
    colonnes: rangee.colonnes.map((colonne, index) => ({ ...colonne, poids: poids[index]! })),
  }
}

/** Aligne les colonnes en haut ou les centre verticalement. */
export function changerAlignement(rangee: CahierRangee, alignement: AlignementRangee): CahierRangee {
  if (rangee.alignement === alignement) return rangee
  return { ...rangee, alignement }
}

/* ------------------------------------------------------------- Encadrés */

/**
 * Une identité d'Encadré ne décrit qu'une suite contiguë : chaque tronçon
 * ultérieur qui réutilise une identité déjà vue reçoit une identité neuve,
 * pour tout le tronçon à la fois. `e,e,-,e,e` donne donc deux cadres, jamais
 * trois. L'Encadré ne porte que son identité.
 */
export function normaliserEncadres(rangees: readonly CahierRangee[]): CahierRangee[] {
  const vus = new Set<string>()
  const resultat: CahierRangee[] = []
  for (let debut = 0; debut < rangees.length;) {
    const identite = rangees[debut]!.encadre
    if (!identite) {
      resultat.push(rangees[debut]!)
      debut += 1
      continue
    }
    let fin = debut
    while (fin + 1 < rangees.length && rangees[fin + 1]!.encadre === identite) fin += 1
    const resolue = vus.has(identite) ? newCahierId('encadre') : identite
    vus.add(resolue)
    for (let index = debut; index <= fin; index += 1) {
      const rangee = rangees[index]!
      resultat.push(rangee.encadre === resolue ? rangee : { ...rangee, encadre: resolue })
    }
    debut = fin + 1
  }
  return resultat
}

function sansEncadre(rangee: CahierRangee): CahierRangee {
  if (rangee.encadre === undefined) return rangee
  const copie = { ...rangee }
  delete copie.encadre
  return copie
}

/** Les bornes d'Encadré d'une Rangée : identité, ouverture et fermeture. */
export interface BornesEncadre {
  id: string | null
  debut: boolean
  fin: boolean
}

export function bornesEncadre(page: CahierPage, index: number): BornesEncadre {
  const id = page.rangees[index]?.encadre ?? null
  return {
    id,
    debut: id !== null && page.rangees[index - 1]?.encadre !== id,
    fin: id !== null && page.rangees[index + 1]?.encadre !== id,
  }
}

/**
 * Entre ou sort une Rangée de l'Encadré : elle rejoint l'Encadré voisin
 * (précédent, sinon suivant) pour que deux clics suffisent à en cadrer deux,
 * et la sortir du milieu d'un Encadré le scinde en deux sans identité
 * partagée.
 */
export function basculerEncadre(page: CahierPage, rangeeId: string): CahierPage {
  const index = page.rangees.findIndex((rangee) => rangee.id === rangeeId)
  if (index < 0) return page
  const rangee = page.rangees[index]!
  const identite = rangee.encadre
    ? null
    : page.rangees[index - 1]?.encadre ?? page.rangees[index + 1]?.encadre ?? newCahierId('encadre')
  const rangees = page.rangees.map((courante, courant) => {
    if (courant !== index) return courante
    if (identite === null) return sansEncadre(courante)
    return { ...courante, encadre: identite }
  })
  return { ...page, rangees: normaliserEncadres(rangees) }
}

/* ----------------------------------------------------------- Rangées */

/** Remplace une Rangée par son index dans la Page. */
export function remplacerRangee(page: CahierPage, index: number, rangee: CahierRangee): CahierPage {
  return { ...page, rangees: page.rangees.map((courante, courant) => courant === index ? rangee : courante) }
}

/** Déplace une Rangée pour la placer avant `avantIndex` (0..n). */
export function deplacerRangeeVers(page: CahierPage, rangeeId: string, avantIndex: number): CahierPage {
  const index = page.rangees.findIndex((rangee) => rangee.id === rangeeId)
  if (index < 0) return page
  const rangees = deplacerElement(page.rangees, index, avantIndex)
  if (rangees === page.rangees) return page
  return { ...page, rangees: normaliserEncadres(rangees) }
}

/** Dépose une Rangée sur une autre : la convention unique de dépôt sur un
 * élément (après en descendant, avant en montant). */
export function deplacerRangeeSur(page: CahierPage, rangeeId: string, cibleId: string): CahierPage {
  const depuis = page.rangees.findIndex((rangee) => rangee.id === rangeeId)
  const cible = page.rangees.findIndex((rangee) => rangee.id === cibleId)
  if (depuis < 0 || cible < 0) return page
  const rangees = deplacerSurElement(page.rangees, depuis, cible)
  if (rangees === page.rangees) return page
  return { ...page, rangees: normaliserEncadres(rangees) }
}

/** Déplace une Rangée d'un cran, borné aux extrémités. */
export function deplacerRangee(page: CahierPage, rangeeId: string, delta: -1 | 1): CahierPage {
  const index = page.rangees.findIndex((rangee) => rangee.id === rangeeId)
  if (index < 0) return page
  const rangees = deplacerElementParDelta(page.rangees, index, delta)
  if (rangees === page.rangees) return page
  return { ...page, rangees: normaliserEncadres(rangees) }
}

export function retirerRangee(page: CahierPage, rangeeId: string): CahierPage {
  const rangees = page.rangees.filter((rangee) => rangee.id !== rangeeId)
  if (rangees.length === page.rangees.length) return page
  return { ...page, rangees: normaliserEncadres(rangees) }
}

/** Le rang affiché (1-based) d'une Rangée, ou null. */
export function positionRangee(page: CahierPage, rangeeId: string): number | null {
  const index = page.rangees.findIndex((rangee) => rangee.id === rangeeId)
  return index < 0 ? null : index + 1
}

/* ------------------------------------------------------------- Blocs */

/** Tous les Blocs d'une Page dans l'ordre de lecture : Rangée, colonne, pile. */
export function blocsEnLecture(page: CahierPage): CahierBloc[] {
  return page.rangees.flatMap((rangee) =>
    rangee.colonnes.flatMap((colonne) => colonne.blocs))
}

/** Le rang affiché (1-based) d'un Bloc dans la lecture, ou null. */
export function positionBloc(page: CahierPage, blocId: string): number | null {
  const index = blocsEnLecture(page).findIndex((bloc) => bloc.id === blocId)
  return index < 0 ? null : index + 1
}

export interface LocalisationBloc {
  rangeeIndex: number
  colonneIndex: number
  blocIndex: number
}

/** La position d'un Bloc dans sa Rangée et sa colonne, jamais une position
 * globale : l'annonce et le nom de la poignée partagent ce cadre. */
export interface PositionBloc {
  position: number
  total: number
  colonne: { position: number; total: number }
  rangee: { position: number; total: number }
}

export function localiserBloc(page: CahierPage, blocId: string): LocalisationBloc | null {
  for (const [rangeeIndex, rangee] of page.rangees.entries()) {
    for (const [colonneIndex, colonne] of rangee.colonnes.entries()) {
      const blocIndex = colonne.blocs.findIndex((bloc) => bloc.id === blocId)
      if (blocIndex >= 0) return { rangeeIndex, colonneIndex, blocIndex }
    }
  }
  return null
}

export function positionBlocDetaillee(page: CahierPage, blocId: string): PositionBloc | null {
  const localisation = localiserBloc(page, blocId)
  if (!localisation) return null
  const rangee = page.rangees[localisation.rangeeIndex]!
  const colonne = rangee.colonnes[localisation.colonneIndex]!
  return {
    position: localisation.blocIndex + 1,
    total: colonne.blocs.length,
    colonne: { position: localisation.colonneIndex + 1, total: rangee.colonnes.length },
    rangee: { position: localisation.rangeeIndex + 1, total: page.rangees.length },
  }
}

/** L'emplacement courant d'un Bloc, nommé une fois pour les destinations. */
export interface EmplacementBloc {
  rangeeId: string
  colonneIndex: number
  index: number
}

/**
 * Où lâcher un Bloc : dans une colonne existante, à un rang précis, ou à côté
 * d'une colonne, ce qui crée une colonne (une Rangée n'en porte jamais plus de
 * trois).
 */
export type DestinationBloc =
  | ({ type: 'colonne' } & EmplacementBloc)
  | { type: 'colonne-voisine'; rangeeId: string; colonneIndex: number; cote: 'gauche' | 'droite' }

function clonerPourEdition(page: CahierPage): CahierPage {
  return {
    ...page,
    rangees: page.rangees.map((rangee) => ({
      ...rangee,
      colonnes: rangee.colonnes.map((colonne) => ({ ...colonne, blocs: [...colonne.blocs] })),
    })),
  }
}

/**
 * Retire la colonne que le déplacement vient de vider, jamais une autre. Si
 * la Rangée n'a plus de colonne, elle disparaît avec elle ; les largeurs
 * survivantes repartent sur le ratio égal de leur nouveau nombre.
 */
function elaguerColonneVidee(
  page: CahierPage,
  rangeeId: string,
  colonneVidee: CahierColonne,
): CahierPage {
  if (colonneVidee.blocs.length > 0) return page
  const rangeeIndex = page.rangees.findIndex((rangee) => rangee.id === rangeeId)
  if (rangeeIndex < 0) return page
  const rangee = page.rangees[rangeeIndex]!
  const colonneIndex = rangee.colonnes.indexOf(colonneVidee)
  if (colonneIndex < 0) return page
  const colonnes = rangee.colonnes.filter((_, index) => index !== colonneIndex)
  if (colonnes.length === 0) {
    return { ...page, rangees: page.rangees.filter((_, index) => index !== rangeeIndex) }
  }
  const ratio = poidsEgaux(colonnes.length)
  return remplacerRangee(page, rangeeIndex, {
    ...rangee,
    colonnes: colonnes.map((colonne, index) => ({ ...colonne, poids: ratio[index]! })),
  })
}

export function deplacerBloc(page: CahierPage, blocId: string, destination: DestinationBloc): CahierPage {
  const source = localiserBloc(page, blocId)
  if (!source) return page
  const sourceRangee = page.rangees[source.rangeeIndex]!
  const sourceColonne = sourceRangee.colonnes[source.colonneIndex]!
  const bloc = sourceColonne.blocs[source.blocIndex]!

  if (destination.type === 'colonne') {
    const cible = page.rangees.find((rangee) => rangee.id === destination.rangeeId)
    const cibleColonne = cible?.colonnes[destination.colonneIndex]
    if (!cible || !cibleColonne) return page
    if (sourceRangee.id === cible.id && source.colonneIndex === destination.colonneIndex) {
      const blocs = deplacerElement(sourceColonne.blocs, source.blocIndex, destination.index)
      if (blocs === sourceColonne.blocs) return page
      return remplacerRangee(page, source.rangeeIndex, {
        ...sourceRangee,
        colonnes: sourceRangee.colonnes.map((colonne, index) =>
          index === source.colonneIndex ? { ...colonne, blocs: [...blocs] } : colonne),
      })
    }
    if (destination.index < 0 || destination.index > cibleColonne.blocs.length) return page

    const copie = clonerPourEdition(page)
    const sourceColonneCopie = copie.rangees[source.rangeeIndex]!.colonnes[source.colonneIndex]!
    sourceColonneCopie.blocs.splice(source.blocIndex, 1)
    const cibleCopie = copie.rangees.find((rangee) => rangee.id === destination.rangeeId)!
    const cibleColonneCopie = cibleCopie.colonnes[destination.colonneIndex]!
    cibleColonneCopie.blocs.splice(
      Math.min(destination.index, cibleColonneCopie.blocs.length), 0, bloc)
    return elaguerColonneVidee(copie, sourceRangee.id, sourceColonneCopie)
  }

  const cible = page.rangees.find((rangee) => rangee.id === destination.rangeeId)
  if (!cible || !cible.colonnes[destination.colonneIndex]) return page
  if (cible.colonnes.length >= MAX_COLONNES) return page

  const copie = clonerPourEdition(page)
  const sourceColonneCopie = copie.rangees[source.rangeeIndex]!.colonnes[source.colonneIndex]!
  sourceColonneCopie.blocs.splice(source.blocIndex, 1)
  const cibleCopie = copie.rangees.find((rangee) => rangee.id === destination.rangeeId)!
  const ratio = poidsEgaux(cibleCopie.colonnes.length + 1)
  const colonnes = [...cibleCopie.colonnes]
  colonnes.forEach((colonne, index) => { colonne.poids = ratio[index]! })
  const position = destination.colonneIndex + (destination.cote === 'droite' ? 1 : 0)
  colonnes.splice(position, 0, { poids: ratio[position]!, blocs: [bloc] })
  const indexCible = copie.rangees.findIndex((rangee) => rangee.id === cibleCopie.id)
  copie.rangees[indexCible] = { ...cibleCopie, colonnes }
  return elaguerColonneVidee(copie, sourceRangee.id, sourceColonneCopie)
}

/** Dépose un Bloc sur un autre : après en descendant, avant en montant ; dans
 * une autre colonne, avant le Bloc visé. */
export function deplacerBlocSurBloc(
  page: CahierPage,
  blocId: string,
  rangeeId: string,
  colonneIndex: number,
  cibleIndex: number,
): CahierPage {
  const source = localiserBloc(page, blocId)
  const cible = page.rangees.find((rangee) => rangee.id === rangeeId)
  if (!source || !cible?.colonnes[colonneIndex]) return page
  if (source.rangeeIndex === page.rangees.indexOf(cible)
    && source.colonneIndex === colonneIndex) {
    const colonne = cible.colonnes[colonneIndex]!
    const blocs = deplacerSurElement(colonne.blocs, source.blocIndex, cibleIndex)
    if (blocs === colonne.blocs) return page
    return remplacerRangee(page, source.rangeeIndex, {
      ...cible,
      colonnes: cible.colonnes.map((courante, index) =>
        index === colonneIndex ? { ...courante, blocs: [...blocs] } : courante),
    })
  }
  return deplacerBloc(page, blocId, {
    type: 'colonne', rangeeId, colonneIndex, index: cibleIndex,
  })
}

/** Monte ou descend un Bloc dans sa colonne, d'un cran. */
export function deplacerBlocDelta(page: CahierPage, blocId: string, delta: -1 | 1): CahierPage {
  const source = localiserBloc(page, blocId)
  if (!source) return page
  const rangee = page.rangees[source.rangeeIndex]!
  const colonne = rangee.colonnes[source.colonneIndex]!
  const blocs = deplacerElementParDelta(colonne.blocs, source.blocIndex, delta)
  if (blocs === colonne.blocs) return page
  return remplacerRangee(page, source.rangeeIndex, {
    ...rangee,
    colonnes: rangee.colonnes.map((courante, index) =>
      index === source.colonneIndex ? { ...courante, blocs: [...blocs] } : courante),
  })
}

/** Déplace un Bloc vers la colonne voisine, en l'ajoutant à sa fin. */
export function deplacerBlocVersColonne(
  page: CahierPage,
  blocId: string,
  delta: -1 | 1,
): CahierPage {
  const source = localiserBloc(page, blocId)
  if (!source) return page
  const rangee = page.rangees[source.rangeeIndex]!
  const cible = source.colonneIndex + delta
  const colonne = rangee.colonnes[cible]
  if (!colonne) return page
  return deplacerBloc(page, blocId, {
    type: 'colonne',
    rangeeId: rangee.id,
    colonneIndex: cible,
    index: colonne.blocs.length,
  })
}

/** Déplace un Bloc vers la Rangée voisine, dans la colonne la plus proche. */
export function deplacerBlocVersRangee(
  page: CahierPage,
  blocId: string,
  delta: -1 | 1,
): CahierPage {
  const source = localiserBloc(page, blocId)
  if (!source) return page
  const cible = page.rangees[source.rangeeIndex + delta]
  if (!cible) return page
  const colonneIndex = Math.min(source.colonneIndex, cible.colonnes.length - 1)
  const colonne = cible.colonnes[colonneIndex]
  if (!colonne) return page
  return deplacerBloc(page, blocId, {
    type: 'colonne',
    rangeeId: cible.id,
    colonneIndex,
    index: colonne.blocs.length,
  })
}

/** Crée une colonne voisine à celle du Bloc et l'y place. */
export function placerBlocACote(page: CahierPage, blocId: string, cote: 'gauche' | 'droite' = 'droite'): CahierPage {
  const source = localiserBloc(page, blocId)
  if (!source) return page
  const rangee = page.rangees[source.rangeeIndex]!
  return deplacerBloc(page, blocId, {
    type: 'colonne-voisine',
    rangeeId: rangee.id,
    colonneIndex: source.colonneIndex,
    cote,
  })
}
