/**
 * Le brouillon de l'Anneau (#1575, groupes #1581) : les opérations pures qui
 * changent sa part dans la spec (ajouter des parts à un anneau ou un anneau
 * dans un groupe, retirer, régler territoire, filtre, alpha, cercle complet,
 * échelle, tri, libellés). L'état de session de la toile (sélection,
 * brouillons de filtre) vit dans son panneau.
 *
 * Le modèle de cible est celui des Barres : aucune cible = un nouveau groupe
 * (côte à côte) ; un anneau choisi = les prochains indicateurs s'empilent en
 * parts de cet anneau ; un groupe choisi = les prochains indicateurs font un
 * nouvel anneau dans ce groupe.
 */
import { alphaStockee } from '../core/alpha'
import { cellKey } from '@/atelier/state'
import {
  copieBinding, copierSource, memeTerritoireBinding, segmentDe as segmentPartage, sourceDeBinding,
  type FigureSegment, type FigureTerritoryBinding,
} from '../core/segment'
import { unitePremierSegment, uniteSegment } from '../core/unite'
import { figureAnneauGroupeLabel } from '../../content'
import type { DiscoveryResource } from '@/atelier/types'
import type { FigureSort } from '../core/tri'
import type { FigureCell, FigureLevel } from '../types'
import {
  FIGURE_ANNEAU_ECHELLE_DEFAUT, FIGURE_ANNEAU_MAX_CONCENTRIQUES,
  type FigureAnneauEchelle, type FigureAnneauGroupe, type FigureAnneauGroupeLike, type FigureAnneauPart,
  type FigureAnneauRing, type FigureAnneauRingLike, type FigureAnneauSpec, type FigureAnneauSpecLike,
  type FigureAnneauTourComplet,
} from './types'

/**
 * La cible d'un prochain choix de Cellule : aucune (nouveau groupe), un anneau
 * (empiler en parts), ou un groupe (nouvel anneau dans le groupe) — même
 * modèle que `CibleBarre`.
 */
export type CibleAnneau =
  | { kind: 'nouvelle' }
  | { kind: 'anneau'; anneauId: string }
  | { kind: 'groupe'; groupeId: string }

/** La part Anneau par défaut d'une Cellule : le segment partagé, territoire du Cahier. */
export function partAnneauDe(cell: FigureCell): FigureAnneauPart {
  return segmentPartage(cell)
}

/** L'Anneau d'une nouvelle Figure : un seul Préréglage, sans groupe tant qu'aucune part n'entre. */
export function anneauVide(): FigureAnneauSpec {
  return {
    groupes: [],
    echelle: FIGURE_ANNEAU_ECHELLE_DEFAUT,
    tri: 'manuel',
  }
}

/** L'id stable d'un anneau : le sien, sinon sa place écrite (à plat, tous groupes confondus). */
export function idAnneau(anneau: { id?: string }, index: number): string {
  return anneau.id?.trim() ? anneau.id : `anneau-${index + 1}`
}

/** L'id stable d'un groupe d'anneaux : le sien, sinon sa place écrite. */
export function idGroupeAnneau(groupe: { id?: string }, index: number): string {
  return groupe.id?.trim() ? groupe.id : `groupe-${index + 1}`
}

/**
 * Le nom automatique d'un groupe d'anneaux, une seule loi pour le modèle, la
 * toile et l'onglet Territoire(s) (#1581, #1600) : le nom de son premier
 * anneau (territoire / libellé d'anneau), sinon « Groupe N ». Un nom écrit
 * vit dans le nœud `figureGroupName` du document, jamais dans la spec.
 */
export function nomGroupeAnneau(
  indexGroupe: number,
  nomPremierAnneau?: string | null,
): string {
  const premier = nomPremierAnneau?.trim()
  if (premier) return premier
  return figureAnneauGroupeLabel(indexGroupe + 1)
}

/** La clé d'occurrence d'une part dans un anneau : `anneauId::rang`. */
export function clePartAnneau(anneauId: string, partIndex: number): string {
  return `${anneauId}::${partIndex}`
}

export function parserClePartAnneau(cle: string): { anneauId: string; partIndex: number; key: string } | null {
  const separateur = cle.lastIndexOf('::')
  if (separateur < 0) return null
  const anneauId = cle.slice(0, separateur)
  const index = Number(cle.slice(separateur + 2))
  if (!anneauId || !Number.isInteger(index) || index < 0) return null
  return { anneauId, partIndex: index, key: clePartAnneau(anneauId, index) }
}

/** Un anneau situé : son groupe, ses places dans le groupe et à plat. */
export interface AnneauLocalise<Part = FigureAnneauPart> {
  groupe: FigureAnneauGroupeLike<Part>
  indexGroupe: number
  groupeId: string
  anneau: FigureAnneauRingLike<Part>
  indexAnneau: number
  anneauId: string
  indexPlat: number
}

/** Tous les anneaux de la spec, à plat, dans l'ordre écrit (groupes puis anneaux). */
export function anneauxPlats<Part>(spec: FigureAnneauSpecLike<Part>): AnneauLocalise<Part>[] {
  const out: AnneauLocalise<Part>[] = []
  spec.groupes.forEach((groupe, indexGroupe) => {
    const groupeId = idGroupeAnneau(groupe, indexGroupe)
    groupe.rings.forEach((anneau, indexAnneau) => {
      out.push({
        groupe, indexGroupe, groupeId, anneau, indexAnneau,
        anneauId: idAnneau(anneau, out.length), indexPlat: out.length,
      })
    })
  })
  return out
}

/** Les groupes d'une spec, avec leur id stable et leur place écrite. */
export function groupesAnneau<Part>(spec: FigureAnneauSpecLike<Part>): Array<{ groupe: FigureAnneauGroupeLike<Part>; index: number; id: string }> {
  return spec.groupes.map((groupe, index) => ({ groupe, index, id: idGroupeAnneau(groupe, index) }))
}

/**
 * Le tour complet effectif d'un anneau : « 100 % » n'a de sens que sur une
 * unité en pourcentage ; un `pour-cent` resté sur une autre unité retombe sur
 * la somme des parts (règle honnête, jamais un 100 inventé).
 */
export function tourCompletEffectif(
  tour: FigureAnneauTourComplet,
  unite: string | null,
): FigureAnneauTourComplet {
  if (tour.kind === 'pour-cent' && unite !== '%') return { kind: 'somme' }
  return tour
}

/**
 * Donne un id écrit à chaque groupe et chaque anneau qui n'en a pas, stable et
 * unique : la sélection, l'édition et les opérations nomment un anneau ou un
 * groupe par cet id, jamais par sa place dessinée.
 */
export function assurerIdsAnneau<Part>(spec: FigureAnneauSpecLike<Part>): FigureAnneauSpecLike<Part> {
  const pris = new Set<string>()
  // Les ids écrits valides d'abord, pour qu'un élément sans id ne prenne jamais le leur.
  let indexPlat = 0
  const anneauxEcrits: Array<{ groupeIndex: number; anneauIndex: number; indexPlat: number; id: string | null }> = []
  spec.groupes.forEach((groupe, groupeIndex) => {
    groupe.rings.forEach((anneau, anneauIndex) => {
      const ecrit = anneau.id?.trim()
      let id: string | null = null
      if (ecrit && !pris.has(ecrit)) { pris.add(ecrit); id = ecrit }
      anneauxEcrits.push({ groupeIndex, anneauIndex, indexPlat, id })
      indexPlat++
    })
  })
  const idsGroupes: Array<string | null> = spec.groupes.map((groupe) => {
    const ecrit = groupe.id?.trim()
    if (ecrit && !pris.has(ecrit)) { pris.add(ecrit); return ecrit }
    return null
  })
  let change = false
  let curseur = 0
  const groupes = spec.groupes.map((groupe, groupeIndex) => {
    const anneaux = groupe.rings.map((anneau) => {
      const entree = anneauxEcrits[curseur++]!
      if (entree.id) return anneau
      change = true
      const derive = idAnneau(anneau, entree.indexPlat)
      let candidat = derive
      let suffixe = 2
      while (pris.has(candidat)) candidat = `${derive}-${suffixe++}`
      pris.add(candidat)
      return { ...anneau, id: candidat }
    })
    const idGroupe = idsGroupes[groupeIndex]
    const anneauxChanges = anneaux.some((anneau, index) => anneau !== groupe.rings[index])
    if (idGroupe) return anneauxChanges ? { ...groupe, rings: anneaux } : groupe
    change = true
    const derive = idGroupeAnneau(groupe, groupeIndex)
    let candidat = derive
    let suffixe = 2
    while (pris.has(candidat)) candidat = `${derive}-${suffixe++}`
    pris.add(candidat)
    return { ...groupe, id: candidat, rings: anneaux }
  })
  return change ? { ...spec, groupes } : spec
}

function idsEcrits(spec: FigureAnneauSpec): Set<string> {
  const pris = new Set<string>()
  spec.groupes.forEach((groupe, indexGroupe) => {
    pris.add(idGroupeAnneau(groupe, indexGroupe))
  })
  for (const entree of anneauxPlats(spec)) pris.add(entree.anneauId)
  return pris
}

function nouvelId(spec: FigureAnneauSpec, prefixe: string): string {
  const pris = idsEcrits(spec)
  let candidat = `${prefixe}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`
  while (pris.has(candidat)) candidat = `${candidat}-x`
  return candidat
}

function nouvelIdAnneau(spec: FigureAnneauSpec): string {
  return nouvelId(spec, 'anneau')
}

function nouvelIdGroupe(spec: FigureAnneauSpec): string {
  return nouvelId(spec, 'groupe')
}

function copiePart(part: FigureAnneauPart): FigureAnneauPart {
  return {
    cell: part.cell,
    territory: copieBinding(part.territory),
    ...(part.filtre ? { filtre: part.filtre } : {}),
    ...(part.alpha !== undefined ? { alpha: part.alpha } : {}),
  }
}

function localiserAnneau(spec: FigureAnneauSpec, anneauId: string): AnneauLocalise | null {
  return anneauxPlats(spec).find((entree) => entree.anneauId === anneauId) ?? null
}

function avecAnneau(
  spec: FigureAnneauSpec,
  anneauId: string,
  changer: (anneau: FigureAnneauRing) => FigureAnneauRing,
): FigureAnneauSpec {
  const base = assurerIdsAnneau(spec)
  const lieu = localiserAnneau(base, anneauId)
  if (!lieu) return spec
  const suivant = changer(lieu.anneau)
  if (suivant === lieu.anneau) return spec
  const groupes = base.groupes.map((groupe, indexGroupe) => (indexGroupe !== lieu.indexGroupe
    ? groupe
    : {
      ...groupe,
      rings: groupe.rings.map((anneau, indexAnneau) => (indexAnneau === lieu.indexAnneau ? suivant : anneau)),
    }))
  return { ...base, groupes }
}

/**
 * Ajoute les Cellules/parts à la cible visée — un seul changement de la part
 * Anneau. Aucune cible : un nouveau groupe d'un anneau ; un groupe : un nouvel
 * anneau dans ce groupe (3 au plus) ; un anneau : les parts s'empilent dedans.
 */
export function ajouterAnneauParts(
  spec: FigureAnneauSpec,
  cible: CibleAnneau,
  parts: readonly FigureAnneauPart[],
  discovery: readonly DiscoveryResource[],
): FigureAnneauSpec {
  if (!parts.length) return spec
  const base = assurerIdsAnneau(spec)
  const copies = parts.map(copiePart)
  let resultat: FigureAnneauSpec
  if (cible.kind === 'nouvelle') {
    const groupeId = nouvelIdGroupe(base)
    const anneauId = nouvelIdAnneau({ ...base, groupes: [...base.groupes, { id: groupeId, rings: [] }] })
    resultat = {
      ...base,
      groupes: [...base.groupes, {
        id: groupeId,
        rings: [{ id: anneauId, parts: copies, tourComplet: { kind: 'somme' } }],
      }],
    }
  } else if (cible.kind === 'groupe') {
    const index = base.groupes.findIndex((groupe, i) => idGroupeAnneau(groupe, i) === cible.groupeId)
    if (index < 0) return spec
    const groupe = base.groupes[index]!
    if (groupe.rings.length >= FIGURE_ANNEAU_MAX_CONCENTRIQUES) return spec
    const anneauId = nouvelIdAnneau(base)
    resultat = {
      ...base,
      groupes: base.groupes.map((courant, i) => (i === index
        ? { ...courant, rings: [...courant.rings, { id: anneauId, parts: copies, tourComplet: { kind: 'somme' } }] }
        : courant)),
    }
  } else {
    const lieu = localiserAnneau(base, cible.anneauId)
    if (!lieu) return spec
    resultat = avecAnneau(base, cible.anneauId, (anneau) => ({ ...anneau, parts: [...anneau.parts, ...copies] }))
  }
  return coherencerAnneau(resultat, discovery)
}

/** Ajoute une seule part à l'anneau visé (ou crée un anneau neuf). */
export function ajouterAnneauPart(
  spec: FigureAnneauSpec,
  cible: CibleAnneau,
  part: FigureAnneauPart,
  discovery: readonly DiscoveryResource[],
): FigureAnneauSpec {
  return ajouterAnneauParts(spec, cible, [part], discovery)
}

/** Retire une part d'un anneau ; un anneau qui perd sa dernière part part avec lui, et un groupe vidé aussi. */
export function retirerPartAnneau(
  spec: FigureAnneauSpec,
  anneauId: string,
  partIndex: number,
  discovery: readonly DiscoveryResource[],
): FigureAnneauSpec {
  const base = assurerIdsAnneau(spec)
  const lieu = localiserAnneau(base, anneauId)
  if (!lieu) return spec
  if (!lieu.anneau.parts[partIndex]) return spec
  const parts = lieu.anneau.parts.filter((_, i) => i !== partIndex)
  const groupes = base.groupes
    .map((groupe, indexGroupe) => {
      if (indexGroupe !== lieu.indexGroupe) return groupe
      const rings = parts.length
        ? groupe.rings.map((courant, i) => (i === lieu.indexAnneau ? { ...courant, parts } : courant))
        : groupe.rings.filter((_, i) => i !== lieu.indexAnneau)
      return { ...groupe, rings }
    })
    .filter((groupe) => groupe.rings.length > 0)
  return coherencerAnneau({ ...base, groupes }, discovery)
}

/** Retire un anneau entier ; son groupe vide part avec lui. */
export function retirerAnneau(
  spec: FigureAnneauSpec,
  anneauId: string,
  discovery: readonly DiscoveryResource[],
): FigureAnneauSpec {
  const base = assurerIdsAnneau(spec)
  const lieu = localiserAnneau(base, anneauId)
  if (!lieu) return spec
  const groupes = base.groupes
    .map((groupe, indexGroupe) => (indexGroupe !== lieu.indexGroupe
      ? groupe
      : { ...groupe, rings: groupe.rings.filter((_, i) => i !== lieu.indexAnneau) }))
    .filter((groupe) => groupe.rings.length > 0)
  return coherencerAnneau({ ...base, groupes }, discovery)
}

/** Développe une part en générateur de son territoire source au niveau demandé. */
export function developperPartAnneau(
  spec: FigureAnneauSpec,
  anneauId: string,
  partIndex: number,
  level: FigureLevel,
): FigureAnneauSpec {
  return avecAnneau(spec, anneauId, (anneau) => {
    const part = anneau.parts[partIndex]
    if (!part) return anneau
    const territory: FigureTerritoryBinding = {
      kind: 'generator',
      source: copierSource(sourceDeBinding(part.territory)),
      level,
    }
    return {
      ...anneau,
      parts: anneau.parts.map((courante, i) => (i === partIndex ? { ...courante, territory } : courante)),
    }
  })
}

/** Replie une part génératrice sur son rattachement source unique. */
export function replierPartAnneau(
  spec: FigureAnneauSpec,
  anneauId: string,
  partIndex: number,
): FigureAnneauSpec {
  return avecAnneau(spec, anneauId, (anneau) => {
    const part = anneau.parts[partIndex]
    if (!part || part.territory.kind !== 'generator') return anneau
    const suivant: FigureAnneauPart = { ...part, territory: copieBinding(part.territory.source) }
    return {
      ...anneau,
      parts: anneau.parts.map((courante, i) => (i === partIndex ? suivant : courante)),
    }
  })
}

/** Deux tours complets portent-ils la même valeur ? */
function memeTourComplet(a: FigureAnneauTourComplet, b: FigureAnneauTourComplet): boolean {
  if (a.kind !== b.kind) return false
  if (a.kind === 'nombre' && b.kind === 'nombre') return a.valeur === b.valeur
  if (a.kind === 'cellule' && b.kind === 'cellule') {
    return cellKey(a.cell) === cellKey(b.cell) && memeTerritoireBinding(a.territory, b.territory)
  }
  return true
}

/**
 * Fixe le cercle complet d'un anneau (somme, 100 %, total d'un indicateur,
 * nombre). « 100 % » n'est écrit que sur une unité en pourcentage ; sur toute
 * autre unité, l'opération retombe sur la somme des parts.
 */
export function definirTourComplet(
  spec: FigureAnneauSpec,
  anneauId: string,
  tourComplet: FigureAnneauTourComplet,
  discovery: readonly DiscoveryResource[],
): FigureAnneauSpec {
  return avecAnneau(spec, anneauId, (anneau) => {
    const unit = unitePremierSegment(anneau.parts, discovery)
    const effectif = tourCompletEffectif(tourComplet, unit)
    if (memeTourComplet(anneau.tourComplet, effectif)) return anneau
    return { ...anneau, tourComplet: effectif }
  })
}

/** Fixe le territoire d'une part (Cahier, fixe ou générateur). */
export function definirTerritoirePart(
  spec: FigureAnneauSpec,
  anneauId: string,
  partIndex: number,
  territory: FigureTerritoryBinding,
  discovery: readonly DiscoveryResource[],
): FigureAnneauSpec {
  const base = avecAnneau(spec, anneauId, (anneau) => {
    const part = anneau.parts[partIndex]
    if (!part || memeTerritoireBinding(part.territory, territory)) return anneau
    return {
      ...anneau,
      parts: anneau.parts.map((courante, i) => (i === partIndex ? { ...courante, territory: copieBinding(territory) } : courante)),
    }
  })
  return base !== spec ? coherencerAnneau(base, discovery) : base
}

/** Écrit l'alpha (%) d'une part ; 100 s'écrit absent (pleine couleur), comme aux Barres. */
export function definirAlphaPart(
  spec: FigureAnneauSpec,
  anneauId: string,
  partIndex: number,
  alpha: number,
): FigureAnneauSpec {
  return avecAnneau(spec, anneauId, (anneau) => {
    const part = anneau.parts[partIndex]
    if (!part) return anneau
    const valeur = alphaStockee(alpha)
    if ((part.alpha ?? undefined) === valeur) return anneau
    return {
      ...anneau,
      parts: anneau.parts.map((courante, i) => {
        if (i !== partIndex) return courante
        const suivant: FigureAnneauPart = { ...courante }
        if (valeur === undefined) delete suivant.alpha
        else suivant.alpha = valeur
        return suivant
      }),
    }
  })
}

/**
 * Applique un brouillon de filtre de population aux parts désignées par leur
 * clé d'occurrence `anneauId::rang` : un filtre sans condition retire le filtre
 * des parts choisies (même règle que la figure et les segments de Barres).
 */
export function appliquerFiltrePartsAnneau(
  spec: FigureAnneauSpec,
  cles: readonly string[],
  filtre: string,
): FigureAnneauSpec {
  const base = assurerIdsAnneau(spec)
  if (!cles.length) return spec
  const parAnneau = new Map<string, Set<number>>()
  for (const cle of cles) {
    const cible = parserClePartAnneau(cle)
    if (!cible) continue
    const ensemble = parAnneau.get(cible.anneauId) ?? new Set<number>()
    ensemble.add(cible.partIndex)
    parAnneau.set(cible.anneauId, ensemble)
  }
  if (!parAnneau.size) return spec
  const avecCondition = filtre.trim().length > 0
  let plat = 0
  let change = false
  const groupes = base.groupes.map((groupe) => {
    let groupeChange = false
    const rings = groupe.rings.map((anneau) => {
      const indices = parAnneau.get(idAnneau(anneau, plat++))
      if (!indices) return anneau
      let anneauChange = false
      const parts = anneau.parts.map((part, partIndex) => {
        if (!indices.has(partIndex)) return part
        if (avecCondition) {
          anneauChange = true
          return { ...part, filtre }
        }
        if (part.filtre === undefined) return part
        anneauChange = true
        const suivant: FigureAnneauPart = { ...part }
        delete suivant.filtre
        return suivant
      })
      if (!anneauChange) return anneau
      groupeChange = true
      return { ...anneau, parts }
    })
    if (!groupeChange) return groupe
    change = true
    return { ...groupe, rings }
  })
  return change ? { ...base, groupes } : spec
}

/** Retire le filtre d'une seule part, désignée par sa clé d'occurrence. */
export function retirerFiltrePart(spec: FigureAnneauSpec, cle: string): FigureAnneauSpec {
  const base = assurerIdsAnneau(spec)
  const cible = parserClePartAnneau(cle)
  if (!cible) return spec
  return avecAnneau(base, cible.anneauId, (anneau) => {
    const part = anneau.parts[cible.partIndex]
    if (!part || part.filtre === undefined) return anneau
    const suivant: FigureAnneauPart = { ...part }
    delete suivant.filtre
    return { ...anneau, parts: anneau.parts.map((courante, i) => (i === cible.partIndex ? suivant : courante)) }
  })
}

/** Fixe l'échelle de la figure (chacun le sien ou commun). */
export function definirEchelleAnneau(
  spec: FigureAnneauSpec,
  echelle: FigureAnneauEchelle,
  discovery: readonly DiscoveryResource[],
): FigureAnneauSpec {
  if (echelle === 'commun' && !unitesPartageesAnneau(spec, discovery).partage) {
    // Refus d'une échelle commune sans unité partagée ; une échelle commune
    // déjà stockée en dépit de l'invariant est éteinte (jamais silencieuse).
    return spec.echelle === 'commun' ? { ...spec, echelle: 'chacun-le-sien' } : spec
  }
  if (spec.echelle === echelle) return spec
  return { ...spec, echelle }
}

/**
 * Cohérence des tours complets de l'Anneau : chaque `pour-cent` n'existe que
 * sur une unité en pourcentage ; ailleurs il retombe sur la somme des parts.
 */
export function coherencerToursAnneau(
  spec: FigureAnneauSpec,
  discovery: readonly DiscoveryResource[],
): FigureAnneauSpec {
  let change = false
  let plat = 0
  const groupes = spec.groupes.map((groupe) => {
    let groupeChange = false
    const rings = groupe.rings.map((anneau) => {
      void plat++
      const tour = tourCompletEffectif(anneau.tourComplet, unitePremierSegment(anneau.parts, discovery))
      if (tour === anneau.tourComplet) return anneau
      groupeChange = true
      return { ...anneau, tourComplet: tour }
    })
    if (!groupeChange) return groupe
    change = true
    return { ...groupe, rings }
  })
  return change ? { ...spec, groupes } : spec
}

/**
 * Cohérence de figure de l'Anneau (S4) : en échelle « commun », toutes les
 * parts de tous les anneaux partagent une unité. Une opération qui laisse des
 * unités mélangées éteint l'échelle commune, pour que l'échelle rapportée soit
 * toujours celle qui est dessinée. Les anneaux vides et les groupes vides sont
 * retirés (jamais d'orphelin).
 */
export function coherencerEchelleAnneau(
  spec: FigureAnneauSpec,
  discovery: readonly DiscoveryResource[],
): FigureAnneauSpec {
  if (spec.echelle !== 'commun') return spec
  if (!spec.groupes.some((groupe) => groupe.rings.some((anneau) => anneau.parts.length > 0))) return spec
  return unitesPartageesAnneau(spec, discovery).partage ? spec : { ...spec, echelle: 'chacun-le-sien' }
}

/** Retire les anneaux sans part et les groupes sans anneau (aucun orphelin). */
export function nettoyerAnneauxVides(spec: FigureAnneauSpec): FigureAnneauSpec {
  let change = false
  const groupes = spec.groupes
    .map((groupe) => {
      const rings = groupe.rings.filter((anneau) => anneau.parts.length > 0)
      if (rings.length === groupe.rings.length) return groupe
      change = true
      return { ...groupe, rings }
    })
    .filter((groupe) => {
      if (groupe.rings.length > 0) return true
      change = true
      return false
    })
  return change ? { ...spec, groupes } : spec
}

/** La cohérence complète d'une écriture Anneau : groupes vides retirés, tours complets puis échelle. */
export function coherencerAnneau(
  spec: FigureAnneauSpec,
  discovery: readonly DiscoveryResource[],
): FigureAnneauSpec {
  return coherencerEchelleAnneau(coherencerToursAnneau(nettoyerAnneauxVides(spec), discovery), discovery)
}

/** Fixe l'ordre affiché des parts dans les anneaux. */
export function definirTriAnneau(spec: FigureAnneauSpec, tri: FigureSort): FigureAnneauSpec {
  if (spec.tri === tri) return spec
  return { ...spec, tri }
}

/** Écrit (ou efface) le nom d'un anneau ; blanc = nom automatique. */
export function definirLibelleAnneau(
  spec: FigureAnneauSpec,
  anneauId: string,
  libelle: string | null,
): FigureAnneauSpec {
  return avecAnneau(spec, anneauId, (anneau) => {
    const texte = libelle?.trim()
    if ((anneau.label ?? '').trim() === (texte ?? '')) return anneau
    const suivant: FigureAnneauRing = { ...anneau }
    if (texte) suivant.label = texte
    else delete suivant.label
    return suivant
  })
}

/**
 * Écrit (ou efface) le libellé transitoire d'un groupe dans la spec de
 * dialogue (le champ « Nom du groupe ») ; jamais persisté dans la spec d'une
 * Figure — le nœud `figureGroupName` du document est la source écrite.
 */
export function definirLibelleGroupeAnneau(
  spec: FigureAnneauSpec,
  groupeId: string,
  libelle: string | null,
): FigureAnneauSpec {
  const base = assurerIdsAnneau(spec)
  const index = base.groupes.findIndex((groupe, i) => idGroupeAnneau(groupe, i) === groupeId)
  if (index < 0) return spec
  const texte = libelle?.trim()
  const actuel = base.groupes[index]!
  if ((actuel.libelle ?? '').trim() === (texte ?? '')) return spec
  return {
    ...base,
    groupes: base.groupes.map((groupe, i) => {
      if (i !== index) return groupe
      const suivant: FigureAnneauGroupe = { ...groupe }
      if (texte) suivant.libelle = texte
      else delete suivant.libelle
      return suivant
    }),
  }
}

/** L'unité verrouillée d'un anneau : celle de sa première part, lue dans la découverte. */
export function uniteVerrouilleeAnneau(
  spec: FigureAnneauSpec | null | undefined,
  anneauId: string | null | undefined,
  discovery: readonly DiscoveryResource[],
): string | null {
  if (!spec || !anneauId) return null
  const lieu = localiserAnneau(spec, anneauId)
  if (!lieu) return null
  return unitePremierSegment(lieu.anneau.parts, discovery)
}

/** Toutes les unités des parts écrites de la figure, dans l'ordre écrit. */
function unitesAnneau<Part extends { cell: FigureCell }>(
  spec: FigureAnneauSpecLike<Part> | null | undefined,
  discovery: readonly DiscoveryResource[],
): Array<string | null> {
  if (!spec) return []
  return spec.groupes.flatMap((groupe) => groupe.rings.flatMap((anneau) =>
    anneau.parts.map((part) => uniteSegment(part, discovery))))
}

/**
 * Toutes les parts de tous les anneaux partagent-elles une seule unité ? Vrai
 * seulement quand au moins une part existe et que chaque part porte la même
 * unité (« sans unité » comprise comme sa propre classe, comme aux Barres).
 */
export function unitesPartageesAnneau<Part extends { cell: FigureCell }>(
  spec: FigureAnneauSpecLike<Part> | null | undefined,
  discovery: readonly DiscoveryResource[],
): { partage: boolean; unite: string | null } {
  const unites = unitesAnneau(spec, discovery)
  if (!unites.length) return { partage: false, unite: null }
  const premier = unites[0]!
  return { partage: unites.every((unite) => unite === premier), unite: premier }
}

/**
 * L'unité qui verrouille une part qui entre : celle de l'anneau visé quand on
 * empile dedans, ou l'unité commune de la figure quand l'échelle « commun »
 * est active. Un nouvel anneau (nouveau groupe ou dans un groupe) est libre en
 * échelle « chacun le sien » : chaque anneau a son unité.
 */
export function uniteEffectiveAnneau(
  spec: FigureAnneauSpec,
  cible: CibleAnneau,
  discovery: readonly DiscoveryResource[],
): string | null {
  if (spec.echelle === 'commun') {
    const partage = unitesPartageesAnneau(spec, discovery)
    return partage.partage ? partage.unite : null
  }
  return cible.kind === 'anneau' ? uniteVerrouilleeAnneau(spec, cible.anneauId, discovery) : null
}

export type { FigureSegment }
