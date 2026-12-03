/**
 * La mise en page d'une Page de Cahier (#1273, ADR-0051) : largeurs de
 * colonnes, alignement, Encadrés et déplacements de Rangées et de Blocs.
 *
 * Module pur : il ne connaît ni Vue ni le DOM. Il réutilise l'unique
 * déplacement de liste (`deplacement.ts`, code du #1074) pour les Rangées et
 * les Blocs, comme les Pages. Toute opération qui ne change rien renvoie la
 * Page reçue, afin que la vue puisse annoncer « déjà en première position »
 * sans comparer des copies.
 */

import {
  MAX_COLONNES, RATIOS_COLONNES, newCahierId, ratioSensible,
  type AlignementRangee, type CahierBloc, type CahierPage, type CahierRangee,
} from './cahier'
import { deplacerElement, deplacerElementParDelta } from './deplacement'

export { MAX_COLONNES, RATIOS_COLONNES }

/**
 * Ramène des largeurs désirées (parts quelconques) sur le ratio sensible le
 * plus proche pour ce nombre de colonnes. Une seule colonne reste entière.
 */
export function poidsArrondis(demande: readonly number[]): number[] {
  const ratios = RATIOS_COLONNES[demande.length]
  if (!ratios) return demande.map(() => 1)
  const parts = demande.map((valeur) => (Number.isFinite(valeur) && valeur > 0 ? valeur : 0))
  const total = parts.reduce((somme, part) => somme + part, 0)
  if (total <= 0) return [...ratios[0]!]
  const part = parts.map((valeur) => valeur / total)
  let meilleur = ratios[0]!
  let distance = Number.POSITIVE_INFINITY
  for (const ratio of ratios) {
    const somme = ratio.reduce((totalRatio, valeur) => totalRatio + valeur, 0)
    const ecart = ratio.reduce((acc, valeur, index) => acc + Math.abs(valeur / somme - part[index]!), 0)
    if (ecart < distance) {
      distance = ecart
      meilleur = ratio
    }
  }
  return [...meilleur]
}

/** Une Rangée neuve : une colonne vide, ou le ratio égal du nombre demandé. */
export function nouvelleRangee(nbColonnes = 1): CahierRangee {
  const ratio = (RATIOS_COLONNES[nbColonnes] ?? RATIOS_COLONNES[1]!)[0]!
  return {
    id: newCahierId('rangee'),
    alignement: 'haut',
    colonnes: ratio.map((poids) => ({ poids, blocs: [] })),
  }
}

/** Ajoute une colonne vide à droite, en repartant sur des largeurs égales. */
export function ajouterColonne(rangee: CahierRangee): CahierRangee | null {
  if (rangee.colonnes.length >= MAX_COLONNES) return null
  const ratio = RATIOS_COLONNES[rangee.colonnes.length + 1]![0]!
  return {
    ...rangee,
    id: rangee.id,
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

/** Change la répartition des largeurs sans toucher aux Blocs, en ramenant
 * toute demande sur un ratio sensible de la même largeur. */
export function changerRepartition(rangee: CahierRangee, demande: readonly number[]): CahierRangee {
  if (demande.length !== rangee.colonnes.length) return rangee
  const poids = poidsArrondis(demande)
  if (!ratioSensible(poids)) return rangee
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
 * Une identité d'Encadré ne décrit qu'une suite contiguë : si un déplacement
 * sépare deux tronçons qui la partagent, le second reçoit une nouvelle
 * identité. L'Encadré ne porte que son identité, jamais un titre ou un contenu.
 */
function normaliserEncadres(rangees: readonly CahierRangee[]): CahierRangee[] {
  const vus = new Set<string>()
  let precedent: string | undefined
  return rangees.map((rangee) => {
    const encadre = rangee.encadre
    if (!encadre) {
      precedent = undefined
      return rangee
    }
    if (encadre === precedent) return rangee
    if (vus.has(encadre)) {
      const neuve = newCahierId('encadre')
      vus.add(neuve)
      precedent = neuve
      return { ...rangee, encadre: neuve }
    }
    vus.add(encadre)
    precedent = encadre
    return rangee
  })
}

function sansEncadre(rangee: CahierRangee): CahierRangee {
  if (rangee.encadre === undefined) return rangee
  const copie = { ...rangee }
  delete copie.encadre
  return copie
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

function remplacerRangee(page: CahierPage, index: number, rangee: CahierRangee): CahierPage {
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

interface LocalisationBloc {
  rangeeIndex: number
  colonneIndex: number
  blocIndex: number
}

function localiserBloc(page: CahierPage, blocId: string): LocalisationBloc | null {
  for (const [rangeeIndex, rangee] of page.rangees.entries()) {
    for (const [colonneIndex, colonne] of rangee.colonnes.entries()) {
      const blocIndex = colonne.blocs.findIndex((bloc) => bloc.id === blocId)
      if (blocIndex >= 0) return { rangeeIndex, colonneIndex, blocIndex }
    }
  }
  return null
}

/**
 * Où lâcher un Bloc : dans une colonne existante, à un rang précis, ou à côté
 * d'une colonne, ce qui crée une colonne (une Rangée n'en porte jamais plus de
 * trois).
 */
export type DestinationBloc =
  | { type: 'colonne'; rangeeId: string; colonneIndex: number; index: number }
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

function elaguer(page: CahierPage): CahierPage {
  return {
    ...page,
    rangees: page.rangees
      .map((rangee) => ({
        ...rangee,
        colonnes: rangee.colonnes.filter((colonne) => colonne.blocs.length > 0),
      }))
      .filter((rangee) => rangee.colonnes.length > 0),
  }
}

export function deplacerBloc(page: CahierPage, blocId: string, destination: DestinationBloc): CahierPage {
  const source = localiserBloc(page, blocId)
  if (!source) return page
  const sourceRangee = page.rangees[source.rangeeIndex]!
  const sourceColonne = sourceRangee.colonnes[source.colonneIndex]!
  const bloc = sourceColonne.blocs[source.blocIndex]!

  if (destination.type === 'colonne') {
    const cible = page.rangees.find((rangee) => rangee.id === destination.rangeeId)
    if (!cible || !cible.colonnes[destination.colonneIndex]) return page
    if (destination.index < 0 || destination.index > cible.colonnes[destination.colonneIndex]!.blocs.length
      + (sourceRangee.id === cible.id && source.colonneIndex === destination.colonneIndex ? 1 : 0)) {
      return page
    }

    if (sourceRangee.id === cible.id && source.colonneIndex === destination.colonneIndex) {
      const blocs = deplacerElement(sourceColonne.blocs, source.blocIndex, destination.index)
      if (blocs === sourceColonne.blocs) return page
      return remplacerRangee(page, source.rangeeIndex, {
        ...sourceRangee,
        colonnes: sourceRangee.colonnes.map((colonne, index) =>
          index === source.colonneIndex ? { ...colonne, blocs: [...blocs] } : colonne),
      })
    }

    const copie = clonerPourEdition(page)
    copie.rangees[source.rangeeIndex]!.colonnes[source.colonneIndex]!.blocs.splice(source.blocIndex, 1)
    const cibleCopie = copie.rangees.find((rangee) => rangee.id === destination.rangeeId)
    if (!cibleCopie) return page
    const colonneCopie = cibleCopie.colonnes[destination.colonneIndex]
    if (!colonneCopie) return page
    colonneCopie.blocs.splice(Math.min(destination.index, colonneCopie.blocs.length), 0, bloc)
    return elaguer(copie)
  }

  const cible = page.rangees.find((rangee) => rangee.id === destination.rangeeId)
  if (!cible || !cible.colonnes[destination.colonneIndex]) return page
  if (cible.colonnes.length >= MAX_COLONNES) return page

  const copie = clonerPourEdition(page)
  copie.rangees[source.rangeeIndex]!.colonnes[source.colonneIndex]!.blocs.splice(source.blocIndex, 1)
  const cibleCopie = copie.rangees.find((rangee) => rangee.id === destination.rangeeId)
  if (!cibleCopie) return page
  const ratio = RATIOS_COLONNES[cibleCopie.colonnes.length + 1]![0]!
  const colonnes = cibleCopie.colonnes.map((colonne, index) => ({ ...colonne, poids: ratio[index]! }))
  const position = destination.colonneIndex + (destination.cote === 'droite' ? 1 : 0)
  colonnes.splice(position, 0, { poids: ratio[position]!, blocs: [bloc] })
  const rangee = { ...cibleCopie, colonnes }
  const indexCible = copie.rangees.findIndex((courante) => courante.id === rangee.id)
  copie.rangees[indexCible] = rangee
  return elaguer(copie)
}

/** Monte ou descend un Bloc dans sa colonne, d'un cran. */
export function deplacerBlocDelta(page: CahierPage, blocId: string, delta: -1 | 1): CahierPage {
  const source = localiserBloc(page, blocId)
  if (!source) return page
  const rangee = page.rangees[source.rangeeIndex]!
  const colonne = rangee.colonnes[source.colonneIndex]!
  const cible = source.blocIndex + delta
  if (cible < 0 || cible >= colonne.blocs.length) return page
  return deplacerBloc(page, blocId, {
    type: 'colonne',
    rangeeId: rangee.id,
    colonneIndex: source.colonneIndex,
    index: delta < 0 ? cible : cible + 1,
  })
}
