/**
 * Le brouillon de l'Anneau (#1575) : les opérations pures qui changent sa part
 * dans la spec (ajouter des parts à un anneau, retirer, régler territoire,
 * filtre, alpha, tour complet, arrangement, échelle, tri). L'état de session
 * de la toile (sélection, brouillons de filtre) vit dans son panneau.
 */
import { alphaStockee } from '../core/alpha'
import { cellKey } from '@/atelier/state'
import type { FiltreSpecData } from '../core/filtreNotions'
import {
  copieBinding, copierSource, memeTerritoireBinding, segmentDe as segmentPartage, sourceDeBinding,
  type FigureSegment, type FigureTerritoryBinding,
} from '../core/segment'
import { unitePremierSegment, uniteSegment } from '../core/unite'
import type { DiscoveryResource } from '@/atelier/types'
import type { FigureSort } from '../core/tri'
import type { FigureCell, FigureLevel } from '../types'
import {
  FIGURE_ANNEAU_DISPOSITION_DEFAUT, FIGURE_ANNEAU_ECHELLE_DEFAUT,
  type FigureAnneauDisposition, type FigureAnneauEchelle, type FigureAnneauPart,
  type FigureAnneauRing, type FigureAnneauSpec, type FigureAnneauTourComplet,
} from './types'

export type CibleAnneau = { kind: 'nouvelle' } | { kind: 'anneau'; anneauId: string }

/** La part Anneau par défaut d'une Cellule : le segment partagé, territoire du Cahier. */
export function partAnneauDe(cell: FigureCell): FigureAnneauPart {
  return segmentPartage(cell)
}

/** L'Anneau d'une nouvelle Figure : un seul Préréglage, sans anneau tant qu'aucune part n'entre. */
export function anneauVide(): FigureAnneauSpec {
  return {
    rings: [],
    disposition: FIGURE_ANNEAU_DISPOSITION_DEFAUT,
    echelle: FIGURE_ANNEAU_ECHELLE_DEFAUT,
    tri: 'manuel',
  }
}

/** L'id stable d'un anneau : le sien, sinon sa place écrite. */
export function idAnneau(anneau: FigureAnneauRing, index: number): string {
  return anneau.id?.trim() ? anneau.id : `anneau-${index + 1}`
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
 * Donne un id écrit à chaque anneau qui n'en a pas, stable et unique : la
 * sélection, l'édition et les opérations nomment un anneau par cet id, jamais
 * par sa place dessinée.
 */
export function assurerIdsAnneau(spec: FigureAnneauSpec): FigureAnneauSpec {
  const pris = new Set<string>()
  // Les ids écrits valides d'abord, pour qu'un anneau sans id ne prenne jamais le leur.
  const ids: Array<string | null> = spec.rings.map((anneau) => {
    const ecrit = anneau.id?.trim()
    if (ecrit && !pris.has(ecrit)) {
      pris.add(ecrit)
      return ecrit
    }
    return null
  })
  let change = false
  const rings = spec.rings.map((anneau, index) => {
    if (ids[index]) return anneau
    change = true
    const derive = idAnneau(anneau, index)
    let candidat = derive
    let suffixe = 2
    while (pris.has(candidat)) candidat = `${derive}-${suffixe++}`
    pris.add(candidat)
    return { ...anneau, id: candidat }
  })
  return change ? { ...spec, rings } : spec
}

function nouvelIdAnneau(spec: FigureAnneauSpec): string {
  const pris = new Set(spec.rings.map((anneau, index) => idAnneau(anneau, index)))
  let candidat = `anneau-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`
  while (pris.has(candidat)) candidat = `${candidat}-x`
  return candidat
}

function copieFiltre(filtre: FiltreSpecData): FiltreSpecData {
  return JSON.parse(JSON.stringify(filtre)) as FiltreSpecData
}

function copiePart(part: FigureAnneauPart): FigureAnneauPart {
  return {
    cell: part.cell,
    territory: copieBinding(part.territory),
    ...(part.filtre ? { filtre: copieFiltre(part.filtre) } : {}),
    ...(part.alpha !== undefined ? { alpha: part.alpha } : {}),
  }
}

function indexAnneau(spec: FigureAnneauSpec, anneauId: string): number {
  return spec.rings.findIndex((anneau, index) => idAnneau(anneau, index) === anneauId)
}

function avecAnneau(
  spec: FigureAnneauSpec,
  anneauId: string,
  changer: (anneau: FigureAnneauRing) => FigureAnneauRing,
): FigureAnneauSpec {
  const base = assurerIdsAnneau(spec)
  const index = indexAnneau(base, anneauId)
  if (index < 0) return spec
  const suivant = changer(base.rings[index]!)
  if (suivant === base.rings[index]) return spec
  const rings = base.rings.map((anneau, i) => (i === index ? suivant : anneau))
  return { ...base, rings }
}

/**
 * Ajoute les Cellules/parts à l'anneau visé ou crée un anneau neuf — un seul
 * changement de la part Anneau. L'anneau neuf reçoit un id stable et prend
 * toutes les parts dans l'ordre reçu.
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
    const id = nouvelIdAnneau(base)
    resultat = {
      ...base,
      rings: [...base.rings, { id, parts: copies, tourComplet: { kind: 'somme' } }],
    }
  } else {
    const index = indexAnneau(base, cible.anneauId)
    if (index < 0) return spec
    resultat = {
      ...base,
      rings: base.rings.map((anneau, i) => (i === index ? { ...anneau, parts: [...anneau.parts, ...copies] } : anneau)),
    }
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

/** Retire une part d'un anneau ; un anneau qui perd sa dernière part part avec elle. */
export function retirerPartAnneau(
  spec: FigureAnneauSpec,
  anneauId: string,
  partIndex: number,
  discovery: readonly DiscoveryResource[],
): FigureAnneauSpec {
  const base = assurerIdsAnneau(spec)
  const index = indexAnneau(base, anneauId)
  if (index < 0) return spec
  const anneau = base.rings[index]!
  if (!anneau.parts[partIndex]) return spec
  const parts = anneau.parts.filter((_, i) => i !== partIndex)
  const rings = parts.length
    ? base.rings.map((courant, i) => (i === index ? { ...courant, parts } : courant))
    : base.rings.filter((_, i) => i !== index)
  const resultat = { ...base, rings }
  return coherencerAnneau(resultat, discovery)
}

/** Retire un anneau entier (ses parts restent hors du document avec lui). */
export function retirerAnneau(
  spec: FigureAnneauSpec,
  anneauId: string,
  discovery: readonly DiscoveryResource[],
): FigureAnneauSpec {
  const base = assurerIdsAnneau(spec)
  const index = indexAnneau(base, anneauId)
  if (index < 0) return spec
  const resultat = { ...base, rings: base.rings.filter((_, i) => i !== index) }
  return coherencerAnneau(resultat, discovery)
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
 * Fixe le tour complet d'un anneau (somme, 100 %, tout un indicateur, nombre).
 * « 100 % » n'est écrit que sur une unité en pourcentage ; sur toute autre
 * unité, l'opération retombe sur la somme des parts.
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
  filtre: FiltreSpecData,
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
  const avecCondition = Object.keys(filtre.conditions ?? {}).length > 0
  const anneaux = parAnneau
  const rings = base.rings.map((anneau, index) => {
    const indices = anneaux.get(idAnneau(anneau, index))
    if (!indices) return anneau
    let change = false
    const parts = anneau.parts.map((part, partIndex) => {
      if (!indices.has(partIndex)) return part
      if (avecCondition) {
        change = true
        return { ...part, filtre: copieFiltre(filtre) }
      }
      if (part.filtre === undefined) return part
      change = true
      const suivant: FigureAnneauPart = { ...part }
      delete suivant.filtre
      return suivant
    })
    return change ? { ...anneau, parts } : anneau
  })
  return rings.some((anneau, i) => anneau !== base.rings[i]) ? { ...base, rings } : spec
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

/** Fixe l'arrangement de la figure (concentriques ou côte à côte). */
export function definirDispositionAnneau(
  spec: FigureAnneauSpec,
  disposition: FigureAnneauDisposition,
): FigureAnneauSpec {
  if (spec.disposition === disposition) return spec
  return { ...spec, disposition }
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
  const rings = spec.rings.map((anneau) => {
    const tour = tourCompletEffectif(anneau.tourComplet, unitePremierSegment(anneau.parts, discovery))
    if (tour === anneau.tourComplet) return anneau
    change = true
    return { ...anneau, tourComplet: tour }
  })
  return change ? { ...spec, rings } : spec
}

/**
 * Cohérence de figure de l'Anneau (S4) : en échelle « commun », toutes les
 * parts de tous les anneaux partagent une unité. Une opération qui laisse des
 * unités mélangées éteint l'échelle commune, pour que l'échelle rapportée soit
 * toujours celle qui est dessinée.
 */
export function coherencerEchelleAnneau(
  spec: FigureAnneauSpec,
  discovery: readonly DiscoveryResource[],
): FigureAnneauSpec {
  if (spec.echelle !== 'commun') return spec
  if (!spec.rings.some((anneau) => anneau.parts.length > 0)) return spec
  return unitesPartageesAnneau(spec, discovery).partage ? spec : { ...spec, echelle: 'chacun-le-sien' }
}

/** La cohérence complète d'une écriture Anneau : tours complets puis échelle. */
export function coherencerAnneau(
  spec: FigureAnneauSpec,
  discovery: readonly DiscoveryResource[],
): FigureAnneauSpec {
  return coherencerEchelleAnneau(coherencerToursAnneau(spec, discovery), discovery)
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

/** L'unité verrouillée d'un anneau : celle de sa première part, lue dans la découverte. */
export function uniteVerrouilleeAnneau(
  spec: FigureAnneauSpec | null | undefined,
  anneauId: string | null | undefined,
  discovery: readonly DiscoveryResource[],
): string | null {
  if (!spec || !anneauId) return null
  const index = indexAnneau(spec, anneauId)
  if (index < 0) return null
  return unitePremierSegment(spec.rings[index]!.parts, discovery)
}

/** Toutes les unités des parts écrites de la figure, dans l'ordre écrit. */
function unitesAnneau(
  spec: FigureAnneauSpec | null | undefined,
  discovery: readonly DiscoveryResource[],
): Array<string | null> {
  if (!spec) return []
  return spec.rings.flatMap((anneau) => anneau.parts.map((part) => uniteSegment(part, discovery)))
}

/**
 * Toutes les parts de tous les anneaux partagent-elles une seule unité ? Vrai
 * seulement quand au moins une part existe et que chaque part porte la même
 * unité (« sans unité » comprise comme sa propre classe, comme aux Barres).
 */
export function unitesPartageesAnneau(
  spec: FigureAnneauSpec | null | undefined,
  discovery: readonly DiscoveryResource[],
): { partage: boolean; unite: string | null } {
  const unites = unitesAnneau(spec, discovery)
  if (!unites.length) return { partage: false, unite: null }
  const premier = unites[0]!
  return { partage: unites.every((unite) => unite === premier), unite: premier }
}

/**
 * L'unité qui verrouille une part qui entre : celle de l'anneau visé, ou
 * l'unité commune de la figure quand l'échelle « commun » est active.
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
