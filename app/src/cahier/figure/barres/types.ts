/**
 * Les types de la Figure de Barres (#1369) : sa part dans la spec du document
 * et le modèle rendu.
 *
 * Une barre est une Cellule ou une pile de Cellules ; chaque Cellule se lit au
 * territoire qu'elle déclare. Le rattachement territorial est une union fermée,
 * extensible par un troisième cas (« Groupe comparé », ADR-0053) sans toucher
 * au reste.
 */

import type { FigureLevel, FigureAxisPresentationResolue } from '../types'
import { expressionAutomatique, type FiltreSpecData } from '../core/filtreNotions'
import { FIGURE_ALPHA_DEMI_TEINTE_MIGRATION } from '../core/alpha'
import type { FigureSegment } from '../core/segment'
import type { FigureRepereAxis, FigureReperes } from '../repere/types'
import { FIGURE_SORTS, type FigureSort } from '../core/tri'

// Le rattachement et le segment sont partagés avec l'Anneau (#1575) : une seule
// définition, jamais deux.
export type { FigureTerritoryBinding, FigureTerritorySource } from '../core/segment'

/** Placement des membres d'un segment générateur de Barres (#1487). */
export const FIGURE_BAR_PLACEMENTS = ['dans-groupe', 'nouveaux-groupes'] as const
export type FigureBarPlacement = (typeof FIGURE_BAR_PLACEMENTS)[number]
export const FIGURE_BAR_PLACEMENT_DEFAUT: FigureBarPlacement = 'dans-groupe'

export const FIGURE_BAR_ORIENTATIONS = ['colonnes', 'lignes'] as const
export type FigureBarOrientation = (typeof FIGURE_BAR_ORIENTATIONS)[number]

export const FIGURE_BAR_SORTS = FIGURE_SORTS
export type FigureBarSort = FigureSort

/** La largeur des barres dans leur créneau (#1369) : fine, moyenne (défaut), large. */
export const FIGURE_BAR_WIDTHS = ['fine', 'moyenne', 'large'] as const
export type FigureBarWidth = (typeof FIGURE_BAR_WIDTHS)[number]
export const FIGURE_BAR_WIDTH_DEFAUT: FigureBarWidth = 'moyenne'

/** Ce qui donne aux barres leur nom et leur couleur (essai #1369). */
export const FIGURE_BAR_NAME_SOURCES = ['cellule', 'territoire'] as const
export type FigureBarNameSource = (typeof FIGURE_BAR_NAME_SOURCES)[number]

/** Un segment : une Cellule et le territoire où elle se lit ; le placement est propre aux Barres. */
export interface FigureBarSegment extends FigureSegment {
  /**
   * Placement d'un segment GÉNÉRATEUR (#1487) : dans le créneau d'origine ou
   * en créneaux membres à sa place. Absent pour les autres rattachements.
   */
  placement?: FigureBarPlacement
}

/** La forme résolue d'un segment de Barres pour le moteur (filtre résolu sur la liste du Cahier). */
export type FigureBarSegmentResolu = Omit<FigureBarSegment, 'filtre'> & { filtre?: FiltreSpecData }

/** Une barre : une Cellule, ou une pile de segments. */
export interface FigureBar {
  /**
   * L'identité stable de la barre (#1369, retour du propriétaire) : la sélection,
   * l'édition et le glisser la nomment par cet id, jamais par sa place dessinée
   * (le tri peut la déplacer). Absent dans les anciens documents : dérivé.
   */
  id?: string
  /**
   * Le nom de la barre est-il affiché sur le dessin ? Absent = suit le défaut
   * de la figure (`display.names`) ; prime sur ce défaut (#1564).
   */
  showName?: boolean
  segments: FigureBarSegment[]
}

/**
 * Un groupe de barres (#1452) : un créneau de l'axe des catégories portant une
 * ou plusieurs sous-barres côte à côte. Les anciens documents (une barre par
 * créneau) sont le cas dégénéré : un groupe par barre.
 */
export interface FigureBarGroup {
  /** L'identité stable du groupe : le libellé du créneau et le glisser le nomment par cet id. */
  id?: string
  /**
   * Le libellé du créneau écrit par l'auteur (#1452) : distinct des noms de
   * sous-barres (`labels`, par id de barre) pour ne jamais les confondre.
   * Absent = le nom automatique de la première sous-barre.
   */
  libelle?: string
  /**
   * Le libellé du créneau est-il affiché sur le dessin ? Absent = suit le
   * défaut de la figure (`display.names`) ; prime sur ce défaut (#1564).
   */
  showName?: boolean
  barres: FigureBar[]
}

/** L'id d'une sous-barre de la spec : le sien, sinon sa place écrite (anciens documents). */
export function idBarre(barre: { id?: string }, index: number): string {
  return barre.id?.trim() ? barre.id : `barre-${index}`
}

/** L'id d'un groupe de la spec : le sien, sinon sa place écrite (anciens documents). */
export function idGroupe(groupe: { id?: string }, index: number): string {
  return groupe.id?.trim() ? groupe.id : `groupe-${index}`
}

/** La clé d'un segment écrit d'une sous-barre (#1488) : `barId::rang`. */
export function cleCibleSegment(barId: string, segmentIndex: number): string {
  return `${barId}::${segmentIndex}`
}

export function parserCibleSegment(cle: string): { barId: string; segmentIndex: number; key: string } | null {
  const separateur = cle.lastIndexOf('::')
  if (separateur < 0) return null
  const barId = cle.slice(0, separateur)
  const index = Number(cle.slice(separateur + 2))
  if (!Number.isInteger(index) || index < 0) return null
  return { barId, segmentIndex: index, key: cleCibleSegment(barId, index) }
}

/* --------------------------------------------------- couture de lecture (#1452)
 * LE seul endroit qui connaît les deux formes stockées : la forme groupée
 * courante (`bars` = groupes) et l'ancienne forme plate (une barre par
 * créneau, documents d'avant #1452). Tout consommateur passe par
 * `groupesDesBarres` / `sousBarres` / `normaliserPartBarres` — aucune branche
 * de forme ailleurs.
 */

/** Une part Barres brute : les groupes courants, ou les barres plates d'un ancien document. */
export type FigureBarsSpecBrute = Omit<FigureBarsSpec, 'bars'> & {
  bars: readonly (FigureBar | FigureBarGroup)[]
}

/**
 * Une barre quelconque (stockée ou résolue) : seule la forme du segment
 * change entre les deux mondes (#1654) — les groupes les traversent en
 * générique, jamais en double implémentation.
 */
export type FigureBarLike<S> = Omit<FigureBar, 'segments'> & { segments: S[] }

/** Un groupe de barres quelconque, au segment près (voir `FigureBarLike`). */
export type FigureBarGroupLike<S> = Omit<FigureBarGroup, 'barres'> & { barres: Array<FigureBarLike<S>> }

function estGroupeBarre<S>(valeur: unknown): valeur is FigureBarGroupLike<S> {
  return typeof valeur === 'object' && valeur !== null
    && 'barres' in valeur && Array.isArray((valeur as { barres?: unknown }).barres)
}

/**
 * Les groupes d'une part Barres, quelle que soit sa forme stockée : une barre
 * plate devient un groupe singleton (sans id écrit — `idGroupe` le dérive de
 * sa place, qui est alors sa place plate d'origine).
 */
export function groupesDesBarres<S>(
  spec: { bars: readonly (FigureBarLike<S> | FigureBarGroupLike<S>)[] },
): FigureBarGroupLike<S>[] {
  return spec.bars.map((entree) => (estGroupeBarre<S>(entree)
    ? entree
    : { barres: [entree as FigureBarLike<S>] }))
}

/** Une sous-barre aplatie : son groupe, sa place dans le groupe, sa place écrite globale. */
interface FigureSousBarre<S> {
  groupe: FigureBarGroupLike<S>
  indexGroupe: number
  barre: FigureBarLike<S>
  indexBarre: number
  /** La place écrite globale (en parcourant les groupes dans l'ordre) : celle des anciens documents. */
  indexPlat: number
}

/** Toutes les sous-barres d'une part Barres, dans l'ordre écrit. */
export function sousBarres<S>(
  spec: { bars: readonly (FigureBarLike<S> | FigureBarGroupLike<S>)[] },
): FigureSousBarre<S>[] {
  const out: FigureSousBarre<S>[] = []
  groupesDesBarres(spec).forEach((groupe, indexGroupe) => {
    groupe.barres.forEach((barre, indexBarre) => {
      out.push({ groupe, indexGroupe, barre, indexBarre, indexPlat: out.length })
    })
  })
  return out
}

/**
 * La conversion (#1452) : une part Barres quelconque devient la forme groupée
 * courante, avec des id ÉCRITS partout (sous-barres d'abord — un id dérivé
 * `barre-<place plate>` est matérialisé tel quel, pour que les `labels` des
 * anciens documents continuent de nommer la même barre ; puis les groupes,
 * uniques parmi tous les id). Idempotente : une part déjà groupée et idée
 * ressort à l'identique (mêmes objets quand rien ne manque).
 */
export function normaliserPartBarres(spec: FigureBarsSpecBrute): FigureBarsSpec {
  type BarreAvecMigration = FigureBar & { filtre?: FiltreSpecData; demiTeinte?: boolean }
  const plats = sousBarres(spec)
  const pris = new Set<string>()
  const idParPlat = new Map<number, string>()
  let change = false
  // Migration (#1490) : un ancien document (un seul `sort`, celui des créneaux)
  // reçoit le tri des sous-barres en « manuel » — rendu identique.
  let complet: FigureBarsSpecBrute = spec
  if (spec.sortSousBarres === undefined) {
    change = true
    complet = { ...spec, sortSousBarres: FIGURE_BAR_SORT_SOUS_BARRES_MIGRATION }
  }
  for (const sous of plats) {
    const ecrit = sous.barre.id?.trim() ? sous.barre.id : null
    if (ecrit && !pris.has(ecrit)) {
      pris.add(ecrit)
      idParPlat.set(sous.indexPlat, ecrit)
    } else {
      change = true
      const derive = idBarre(sous.barre, sous.indexPlat)
      let candidat = derive
      let suffixe = 2
      while (pris.has(candidat)) candidat = `${derive}-${suffixe++}`
      pris.add(candidat)
      idParPlat.set(sous.indexPlat, candidat)
    }
  }
  const groupes = groupesDesBarres(complet).map((groupe, indexGroupe) => {
    const ecrit = groupe.id?.trim() ? groupe.id : null
    let idGroupeMat: string
    if (ecrit && !pris.has(ecrit)) {
      idGroupeMat = ecrit
    } else {
      change = true
      const derive = idGroupe(groupe, indexGroupe)
      let candidat = derive
      let suffixe = 2
      while (pris.has(candidat)) candidat = `${derive}-${suffixe++}`
      idGroupeMat = candidat
    }
    pris.add(idGroupeMat)
    let groupeChange = idGroupeMat !== groupe.id
    const barres = groupe.barres.map((barre) => {
      const indexPlat = plats.findIndex((s) => s.barre === barre)
      const idMat = idParPlat.get(indexPlat)!
      const ancienne = barre as BarreAvecMigration
      const filtreAncien = ancienne.filtre
      const demiTeinteAncienne = ancienne.demiTeinte
      let suivante: FigureBar = barre
      if (filtreAncien !== undefined || demiTeinteAncienne !== undefined) {
        // Migrations (#1488, #1489) : le filtre de barre est copié sur CHAQUE
        // segment (copies indépendantes) ; l'ancienne demi-teinte devient
        // alpha 45 sur CHAQUE segment de la sous-barre. Idempotentes.
        groupeChange = true
        change = true
        const { filtre: _ancien, demiTeinte: _ancienneTeinte, ...sansLegacy } = ancienne
        let segments = barre.segments
        if (filtreAncien !== undefined) {
          // Ancienne forme en mémoire seulement (le stockage refuse cette
          // clé depuis #1654) : l'héritage devient l'expression suivie.
          const expressionHeritee = filtreAncien.auto
            ? expressionAutomatique(filtreAncien.conditions)
            : filtreAncien.expression
          segments = segments.map((segment) => ({
            ...segment,
            filtre: segment.filtre ?? expressionHeritee,
          }))
        }
        if (demiTeinteAncienne === true) {
          segments = segments.map((segment) => ({ ...segment, alpha: FIGURE_ALPHA_DEMI_TEINTE_MIGRATION }))
        }
        suivante = { ...sansLegacy, segments }
      }
      if (idMat !== barre.id) {
        groupeChange = true
        return { ...suivante, id: idMat }
      }
      return suivante
    })
    return groupeChange ? { ...groupe, id: idGroupeMat, barres } : groupe
  })
  if (!change && groupes.every((groupe, i) => groupe === groupesDesBarres(spec)[i])) {
    return spec as FigureBarsSpec
  }
  return { ...complet, bars: groupes } as FigureBarsSpec
}

/** Le tri des sous-barres d'un ancien document (un seul `sort`) : « manuel » (#1490). */
const FIGURE_BAR_SORT_SOUS_BARRES_MIGRATION: FigureBarSort = 'manuel'

/** Le tri effectif des sous-barres dans chaque créneau : lu, absent = « manuel » (#1490). */
export function sortSousBarresDe(spec: { sortSousBarres?: FigureBarSort }): FigureBarSort {
  return spec.sortSousBarres ?? FIGURE_BAR_SORT_SOUS_BARRES_MIGRATION
}

/** La part Barres d'une Figure : les groupes (créneaux) et les options qui les décrivent (#1452). */
export interface FigureBarsSpec {
  bars: FigureBarGroup[]
  orientation: FigureBarOrientation
  /** Le tri des CRÉNEAUX entre eux (#1369) : clé = total de la première sous-barre écrite (#1490). */
  sort: FigureBarSort
  /**
   * Le tri des SOUS-BARRES dans chaque créneau (#1490), indépendant du tri des
   * créneaux : clé = total de la sous-barre. Absent = « manuel » (migration :
   * l'ancien document n'avait qu'un tri, celui des créneaux).
   */
  sortSousBarres?: FigureBarSort
  /** Échelle fixée 0–100 %, offerte seulement pour une unité « % ». */
  percentScale: boolean
  nameSource: FigureBarNameSource
  /**
   * Les noms écrits par l'auteur, par id de barre (#1369) : absent tant qu'une
   * barre n'a pas été nommée à la main — elle reste alors en « auto ».
   */
  labels?: Record<string, string>
  /** Étiquettes des catégories inclinées à 45° (Colonnes seulement). */
  inclineLabels?: boolean
  /** La largeur des barres dans leur créneau ; absente = moyenne. */
  barWidth?: FigureBarWidth
  /** Repères par axe (#1369 r15) : les Barres n'en écrivent que celui de l'axe de mesure. */
  reperes?: FigureReperes
}

/** La forme résolue de la part Barres pour le moteur : segments au filtre résolu. */
export interface FigureBarResolu extends Omit<FigureBar, 'segments'> {
  segments: FigureBarSegmentResolu[]
}

/** La forme résolue d'un groupe de barres pour le moteur. */
export interface FigureBarGroupResolu extends Omit<FigureBarGroup, 'barres'> {
  barres: FigureBarResolu[]
}

/** La part Barres résolue pour le moteur (aucune écriture ne part de cette forme). */
export type FigureBarsSpecResolu = Omit<FigureBarsSpec, 'bars'> & { bars: FigureBarGroupResolu[] }

/** L'identité d'un territoire dans le modèle rendu. */
export interface FigureBarTerritory {
  id: string
  type: string
  nom: string
}

/** Un segment rendu : sa valeur publiée, ou sa raison d'absence. */
export interface FigureBarSegmentModel {
  key: string
  cellLabel: string
  value: number | null
  reason: string | null
  unit: string | null
  fill: string
  /** Alpha de l'unité (#1489) : absent quand la couleur est pleine (100). */
  alpha?: number
  /** Part du total de la barre (0–1), pour dessiner la pile. */
  fraction: number
  /** Filtre de population (#1089) : membres réellement utilisés par le recalcul, quand il a lieu. */
  passingMembers?: number
  memberTotal?: number
  memberLevel?: FigureLevel
  /** Membres retenus par le filtre (passants), distincts des éligibles au recalcul. */
  membresRetenus?: number
  membresTotal?: number
}

/** Une barre rendue : garde sa place même sans valeur. */
export interface FigureBarModel {
  /** L'identité stable de la barre (celle de la spec, dérivée sinon) : jamais sa place dessinée. */
  id: string
  key: string
  name: string
  /** Le nom automatique (avant surcharge par l'auteur) : le « reset » y revient. */
  defaultName?: string
  /** Vrai quand l'auteur a écrit le nom de cette barre. */
  customLabel?: boolean
  /** Nom affiché sur le dessin ? Absent = suit le défaut de la figure (#1564). */
  showName?: boolean
  territory: FigureBarTerritory | null
  segments: FigureBarSegmentModel[]
  /** Somme des segments disponibles ; null quand rien ne l'est. */
  total: number | null
  missing: boolean
  /** L'index écrit par l'auteur : le tri ne perd jamais la barre d'origine. */
  sourceIndex: number
  /** Le groupe (créneau) de cette sous-barre, par son id stable (#1452). */
  groupeId?: string
  /** L'id de la sous-barre parente quand cette sous-barre est générée (#1487). */
  generatedBy?: string
  /**
   * Le total tombe hors du domaine dessiné, décidé par le modèle (#1612
   * retour, même loi que le compte `horsEtendue`) : la barre entière — pile
   * comprise — n'est pas dessinée, jamais tronquée au bord.
   */
  horsEtendue?: boolean
}

/**
 * Un créneau rendu (#1452) : ses sous-barres côte à côte, dans l'ordre dessiné.
 * Le nom du créneau est le libellé écrit de son groupe, sinon le nom de sa
 * première sous-barre.
 */
export interface FigureBarGroupModel {
  id: string
  name: string
  /** Le nom automatique du créneau (celui de la première sous-barre) : le « reset » y revient. */
  defaultName?: string
  /** Vrai quand l'auteur a écrit le libellé de ce créneau. */
  customLabel?: boolean
  /** Libellé du créneau affiché sur le dessin ? Absent = suit le défaut de la figure (#1564). */
  showName?: boolean
  barres: FigureBarModel[]
  /** L'index écrit du groupe : le tri ne le perd jamais. */
  sourceIndex: number
  /** Vrai quand la première sous-barre (clé du tri) est sans valeur. */
  missing: boolean
}

export interface FigureBarLegendEntry {
  /** La clé de l'entrée : sa clé de couleur, dans l'ordre dessiné des sous-barres (#1452). */
  key: string
  /** La clé de couleur (Cellule ou territoire, selon la source) : celle des couleurs enregistrées. */
  categoryKey?: string
  /** Alpha de l'unité (#1489) : la valeur fait partie de l'identité de l'entrée ; absent = pleine couleur. */
  alpha?: number
  label: string
  color: string
  missing: boolean
}

/** Le geste d'un glisser déposé dans la toile (#1452) : aucune règle ici, la géométrie seule parle. */
export interface FigureBarDropGesture {
  /** La sous-barre glissée, par son id stable. */
  barId: string
  /** Le créneau visé, par son id stable ; null hors des créneaux. */
  groupeCibleId: string | null
  /** La sous-barre visée (centre du sien créneau seulement), par son id stable. */
  barreCibleId: string | null
  /** Centre d'un créneau, bord d'un créneau (avant/après), ou hors de la figure (avant/après). */
  zone: 'centre' | 'avant' | 'apres' | 'hors-avant' | 'hors-apres'
  /** Dans le créneau même (≥ 2 sous-barres) : avant ou après la sous-barre visée. */
  cote: 'avant' | 'apres' | null
}

/** Le modèle rendu d'une Figure de Barres. */
export interface FigureBarsModel {
  orientation: FigureBarOrientation
  /** Le tri des créneaux (#1369, #1490). */
  sort: FigureBarSort
  /** Le tri des sous-barres dans chaque créneau (#1490), résolu (absent = manuel). */
  sortSousBarres: FigureBarSort
  percentScale: boolean
  inclineLabels: boolean
  barWidth: FigureBarWidth
  repere: { value: number; label?: string; axis: FigureRepereAxis } | null
  nameSource: FigureBarNameSource
  /** Source de la couleur : par territoire/indicateur, ou null quand une variable de Couleur pilote la couleur (#1539). */
  colourSource?: FigureBarNameSource | null
  /** La part commune des noms, portée par le titre de l'axe des catégories. */
  sharedName: string
  /** Les noms de barres sont-ils affichés par défaut ? Absent = oui (#1564). */
  namesVisible?: boolean
  unit: string | null
  /** Domaine dessiné de l'axe des valeurs (naturel borné par l'Étendue #1612). */
  minimum: number
  maximum: number
  /** Barres hors de l'Étendue dessinée, par côté (#1612) ; absent = aucune. */
  horsEtendue?: { bas: number; haut: number }
  /** L'Étendue écrite ne laisse aucun domaine dessiné (#1612 retour) ; absent = appliquée ou aucune. */
  etendueIgnoree?: boolean
  ticks: number[]
  /** Présentation résolue de l'axe des valeurs (#1611) : graduations, étiquettes, format. */
  valueAxisPresentation?: FigureAxisPresentationResolue
  /** Présentation résolue de l'axe des catégories (#1611) : étiquettes, inclinaison. */
  categoryAxisPresentation?: FigureAxisPresentationResolue
  /** Les sous-barres dans l'ordre DESSINÉ (créneaux triés, sous-barres dans le leur). */
  bars: FigureBarModel[]
  /** Les créneaux dans l'ordre DESSINÉ (#1452) — toujours ceux de la composition, jamais synthétisés au rendu. */
  groupes: FigureBarGroupModel[]
  legend: FigureBarLegendEntry[]
  emptyText: string | null
  toutesIndisponibles: boolean
}
