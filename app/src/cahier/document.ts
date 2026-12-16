/**
 * The Cahier document (ADR-0052): a Page body is the editor's document JSON
 * under a closed Lusk schema. Pure module: no Tiptap import, no Vue, no I/O.
 *
 * This module owns the schema shape, validation, and conversion from v1/v2.
 * The editor builds Tiptap extensions from the same allowed names; the Aperçu
 * renderer reads the JSON without Tiptap.
 */

import { isRecord } from '@/payload/semanticRows'

import {
  FIGURE_ALIGNMENTS, FIGURE_BAR_NAME_SOURCES, FIGURE_BAR_ORIENTATIONS, FIGURE_BAR_PLACEMENTS, FIGURE_BAR_SORTS,
  FIGURE_COLOUR_SCALE_CLASSES, FIGURE_COLOUR_SCALE_KINDS,
  FIGURE_COLOUR_SCALE_MODES, FIGURE_LEVELS, FIGURE_MARKS, type FigureLevel, type FigureMark,
} from './figure/types'
import {
  IDS_PRESETS_ECHELLES, IDS_PRESETS_HISTORIQUES, MAX_ARRETS_SEQUENTIELLE,
  PRESET_CHAINE, PRESET_PERSONNALISE, presetEchelle, typeEchelleDepuisPreset,
} from './figure/echellesCouleur'
import { VALEUR_RELATIVE_TERRITOIRE, attributReference } from './figure/referencesCouleur'

export const CAHIER_SCHEMA_VERSION = 3 as const

/** The default (empty) document: one empty paragraph. */
export function emptyDocument(): CahierDocument {
  return { type: 'doc', content: [{ type: 'paragraph' }] }
}

export type CahierDocument = { type: 'doc'; content?: CahierNode[] }
export type CahierNode = { type: string; [key: string]: unknown }
export type CahierMark = { type: string; [key: string]: unknown }

/** Canonical schema names (single source for validator, renderer, editor). */
export const NOMS_NOEUDS_TEXTE_FIGURE = ['figureTitle', 'figureSubtitle', 'figureAxisX', 'figureAxisY', 'figureLegend', 'figureSource'] as const
export type NomNoeudTexteFigure = (typeof NOMS_NOEUDS_TEXTE_FIGURE)[number]
/** `auto`: vrai tant que ce texte suit les données ; faux dès que l'auteur l'édite. */
export const ATTRS_TEXTE_FIGURE = ['textAlign', 'auto'] as const
/** Une entrée de légende de Figure (#1369) : un nœud de texte du document, par clé. */
export const NOM_NOEUD_ENTREE_LEGENDE = 'figureLegendEntry' as const
export const ATTRS_ENTREE_LEGENDE_FIGURE = ['key', 'auto'] as const
export const NOMS_NOEUDS = ['doc', 'paragraph', 'heading', 'bulletList', 'orderedList', 'listItem', 'text', 'hardBreak', 'table', 'tableRow', 'tableCell', 'tableHeader', 'figure', 'image', ...NOMS_NOEUDS_TEXTE_FIGURE, NOM_NOEUD_ENTREE_LEGENDE] as const
export const NOMS_MARQUES = ['bold', 'italic', 'underline', 'textStyle', 'highlight', 'figureLegendTitle'] as const
export const NIVEAUX_TITRE = [2, 3] as const
export const PADDINGS_CELLULE = ['none', 'small', 'normal'] as const
export type PaddingCellule = (typeof PADDINGS_CELLULE)[number]
export const ALIGNEMENTS_VERTICAUX_CELLULE = ['top', 'middle', 'bottom'] as const
export type AlignementVerticalCellule = (typeof ALIGNEMENTS_VERTICAUX_CELLULE)[number]
export const ALIGNEMENTS_TEXTE = ['left', 'center', 'right', 'justify'] as const
/** L'échelle fermée des interlignes posables sur un paragraphe (#1400) ; absent = hérité. */
export const INTERLIGNES = ['1', '1.15', '1.3', '1.5', '2'] as const
export type Interligne = (typeof INTERLIGNES)[number]
export const ALIGNEMENTS_IMAGE = ['full', 'half', 'third'] as const
export const LARGEURS_FIGURE = ['full', 'two-thirds', 'half', 'third'] as const
export type LargeurFigure = (typeof LARGEURS_FIGURE)[number]
export const ALIGNEMENTS_FIGURE = ['left', 'center', 'right'] as const
export type AlignementFigure = (typeof ALIGNEMENTS_FIGURE)[number]
export const HAUTEURS_FIGURE = ['compact', 'normal', 'tall'] as const
export type HauteurFigure = (typeof HAUTEURS_FIGURE)[number]
export type AlignementImage = (typeof ALIGNEMENTS_IMAGE)[number]
export const ATTRS_IMAGE = ['src', 'alt', 'width'] as const

export const ATTRS_CELLULE = ['colspan', 'rowspan', 'colwidth', 'background', 'borderTop', 'borderRight', 'borderBottom', 'borderLeft', 'borderColor', 'borderWidth', 'padding', 'verticalAlign'] as const
export type AttrCellule = (typeof ATTRS_CELLULE)[number]

export interface CelluleAttrs {
  colspan?: number | null
  rowspan?: number | null
  colwidth?: number[] | null
  background?: string | null
  borderTop?: boolean
  borderRight?: boolean
  borderBottom?: boolean
  borderLeft?: boolean
  borderColor?: string | null
  borderWidth?: number
  padding?: PaddingCellule
  verticalAlign?: AlignementVerticalCellule
}

export const DEFAUTS_CELLULE: Required<Pick<CelluleAttrs, 'borderTop'|'borderRight'|'borderBottom'|'borderLeft'|'borderWidth'|'padding'|'verticalAlign'>> & { background: null; borderColor: null } = {
  background: null,
  borderTop: true,
  borderRight: true,
  borderBottom: true,
  borderLeft: true,
  borderColor: null,
  borderWidth: 1,
  padding: 'normal',
  verticalAlign: 'top',
}

export function styleDeCellule(attrs: Record<string, unknown>): string {
  const a = { ...DEFAUTS_CELLULE, ...attrs } as CelluleAttrs
  const parts: string[] = []
  if (a.background) parts.push(`background-color: ${String(a.background)}`)
  const bc = (a.borderColor as string) || 'var(--cahier-encadre-bordure, var(--editorial-page-border-color))'
  const bw = `${Math.min(3, Math.max(1, Number(a.borderWidth) || 1))}px`
  const side = (on: unknown) => (on ? `${bw} solid ${bc}` : 'none')
  parts.push(`border-top: ${side(a.borderTop)}`)
  parts.push(`border-right: ${side(a.borderRight)}`)
  parts.push(`border-bottom: ${side(a.borderBottom)}`)
  parts.push(`border-left: ${side(a.borderLeft)}`)
  const pad = a.padding === 'none' ? '0' : a.padding === 'small' ? 'var(--space-1, 4px)' : 'var(--space-2, 8px)'
  parts.push(`padding: ${pad}`)
  parts.push(`vertical-align: ${String(a.verticalAlign ?? 'top')}`)
  return parts.join('; ')
}

const HEADING_LEVELS = new Set<number>(NIVEAUX_TITRE)
const MARKS = new Set<string>(NOMS_MARQUES)

const hasOnlyKeys = (value: Record<string, unknown>, allowed: readonly string[]): boolean => {
  const permitted = new Set(allowed)
  return Object.keys(value).every((key) => permitted.has(key))
}

/* ------------------------------------------------------- figure validation */

let figureIdSeq = 0
export function nextFigureId(): string {
  figureIdSeq += 1
  return 'fig-' + figureIdSeq.toString(36) + '-' + Math.random().toString(36).slice(2, 8)
}

const isFigureCell = (value: unknown): boolean => {
  if (!isRecord(value) || !hasOnlyKeys(value, ['resource', 'coordinates'])) return false
  if (typeof value.resource !== 'string' || value.resource.length === 0) return false
  if (!isRecord(value.coordinates)) return false
  return Object.values(value.coordinates).every((entry) => typeof entry === 'string')
}

/** Un attribut de référence connu du registre (#1369 r17) ; inconnu refusé. */
const isColourReference = (value: unknown): boolean => {
  if (!isRecord(value) || !hasOnlyKeys(value, ['kind', 'attribute'])) return false
  return value.kind === 'reference' && typeof value.attribute === 'string' && attributReference(value.attribute) !== undefined
}

const isCssColor = (value: unknown): boolean => typeof value === 'string' && value.length > 0 && value.length <= 120

/** L'alpha d'une unité de Figure (#1489) : un pourcentage fini de 0 à 100. */
const isFigureAlpha = (value: unknown): value is number =>
  typeof value === 'number' && Number.isFinite(value) && value >= 0 && value <= 100

const isTerritorySource = (value: unknown): boolean => {
  if (!isRecord(value)) return false
  if (value.kind === 'cahier') return hasOnlyKeys(value, ['kind'])
  if (value.kind === 'fixed') {
    return hasOnlyKeys(value, ['kind', 'type', 'id']) &&
      typeof value.type === 'string' && FIGURE_LEVELS.includes(value.type as FigureLevel) &&
      typeof value.id === 'string' && value.id.length > 0
  }
  return false
}

const isTerritoryBinding = (value: unknown): boolean => {
  if (!isRecord(value)) return false
  if (value.kind === 'cahier' || value.kind === 'fixed') return isTerritorySource(value)
  if (value.kind === 'generator') {
    if (!hasOnlyKeys(value, ['kind', 'source', 'level'])) return false
    if (!isTerritorySource(value.source)) return false
    if (typeof value.level !== 'string' || !FIGURE_LEVELS.includes(value.level as FigureLevel)) return false
    // Le niveau membre est strictement sous la source quand elle est fixe.
    if ((value.source as { kind: string }).kind === 'fixed') {
      const typeSource = (value.source as { type: FigureLevel }).type
      if (FIGURE_LEVELS.indexOf(value.level as FigureLevel) >= FIGURE_LEVELS.indexOf(typeSource)) return false
    }
    return true
  }
  return false
}

/** Le repère partagé (#1369) : même forme fermée pour les Barres et le Nuage. */
const validateRepereObject = (value: unknown, path: string): string | null => {
  if (!isRecord(value) || !hasOnlyKeys(value, ['value', 'cellule', 'label', 'axis'])) return path
  // Exactement une source (#1369 r16) : valeur fixe OU Cellule variable.
  const aValeur = value.value !== undefined
  const aCellule = value.cellule !== undefined
  if (aValeur === aCellule) return path
  if (aValeur && (typeof value.value !== 'number' || !Number.isFinite(value.value))) return `${path}.value`
  if (aCellule && !isFigureCell(value.cellule)) return `${path}.cellule`
  if (value.label !== undefined && (typeof value.label !== 'string' || value.label.length > 80)) return `${path}.label`
  if (value.axis !== undefined && value.axis !== 'x' && value.axis !== 'y') return `${path}.axis`
  return null
}

/** Les repères par axe (#1369 r15) : au plus un par axe, jamais d'autre clé. */
const validateReperesObject = (value: unknown, path: string): string | null => {
  if (!isRecord(value) || !hasOnlyKeys(value, ['x', 'y'])) return path
  for (const axe of ['x', 'y'] as const) {
    if (value[axe] !== undefined) {
      const err = validateRepereObject(value[axe], `${path}.${axe}`)
      if (err) return err
    }
  }
  return null
}

/** Une sous-barre stockée (#1452, filtre par segment #1488, alpha par segment #1489) : segments ordonnés, filtres fermés ou absents. */
const figureBarInvalidPath = (value: unknown, path: string): string | null => {
  if (!isRecord(value)) return path
  // Le filtre vit sur chaque SEGMENT (#1488) : une clé `filtre` sur la barre
  // est refusée en nommant son chemin (les anciens documents la migrent via
  // `normaliserPartBarres` avant validation).
  if ('filtre' in value) return `${path}.filtre`
  if (!hasOnlyKeys(value, ['id', 'segments'])) return path
  if (value.id !== undefined && (typeof value.id !== 'string' || value.id.trim() === '' || value.id.length > 120)) return path
  if (!Array.isArray(value.segments) || value.segments.length === 0) return path
  for (const [segmentIndex, segment] of value.segments.entries()) {
    const segmentPath = `${path}.segments[${segmentIndex}]`
    if (!isRecord(segment) || !hasOnlyKeys(segment, ['cell', 'territory', 'placement', 'filtre', 'alpha'])) return path
    if (!isFigureCell(segment.cell)) return path
    if (!isTerritoryBinding(segment.territory)) return path
    if (segment.filtre !== undefined) {
      // Filtre du segment (#1488) : même forme fermée que le filtre de figure, nommé dans le chemin.
      const filtreErr = validateFiltreSpec(segment.filtre, `${segmentPath}.filtre`)
      if (filtreErr) return filtreErr
    }
    if (segment.alpha !== undefined && !isFigureAlpha(segment.alpha)) return `${segmentPath}.alpha`
    if (segment.placement !== undefined) {
      // Le placement n'a de sens que sur un segment générateur (#1487).
      if (!(FIGURE_BAR_PLACEMENTS as readonly string[]).includes(segment.placement as string)) return path
      if (!isRecord(segment.territory) || segment.territory.kind !== 'generator') return path
    }
  }
  return null
}

/**
 * La part Barres : groupes ordonnés de sous-barres ordonnées, options fermées
 * (#1369, groupes #1452). L'ancienne forme plate (une barre par créneau) reste
 * acceptée à la lecture : la couture de `barres/types.ts` la convertit en
 * groupes singletons — le validateur refuse seulement ce qu'elle ne rend pas.
 */
const figureBarsInvalidPath = (value: unknown): string | null => {
  if (!isRecord(value) ||
      !hasOnlyKeys(value, ['bars', 'orientation', 'sort', 'sortSousBarres', 'percentScale', 'nameSource', 'colourSource', 'reperes', 'labels', 'inclineLabels', 'barWidth'])) return 'bars'
  if (!Array.isArray(value.bars)) return 'bars.bars'
  const idsBarres: string[] = []
  const idsGroupes: string[] = []
  for (let indexEntree = 0; indexEntree < value.bars.length; indexEntree++) {
    const entree = value.bars[indexEntree]
    if (!isRecord(entree)) return 'bars.bars'
    if ('barres' in entree) {
      // Forme courante : un groupe (créneau) de sous-barres. Le filtre vit sur
      // la sous-barre (#1453) : une clé `filtre` au niveau du groupe est refusée,
      // en nommant son chemin.
      if ('filtre' in entree) return `bars.bars[${indexEntree}].filtre`
      if (!hasOnlyKeys(entree, ['id', 'libelle', 'barres'])) return 'bars.bars'
      if (entree.id !== undefined && (typeof entree.id !== 'string' || entree.id.trim() === '' || entree.id.length > 120)) return 'bars.bars'
      if (entree.libelle !== undefined && (typeof entree.libelle !== 'string' || entree.libelle.trim() === '' || entree.libelle.length > 120)) return 'bars.bars'
      if (!Array.isArray(entree.barres) || entree.barres.length === 0) return 'bars.bars'
      if (typeof entree.id === 'string') idsGroupes.push(entree.id)
      for (let indexBarre = 0; indexBarre < entree.barres.length; indexBarre++) {
        const barre = entree.barres[indexBarre]
        const err = figureBarInvalidPath(barre, `bars.bars[${indexEntree}].barres[${indexBarre}]`)
        if (err) return err
        const id = (barre as { id?: unknown }).id
        if (typeof id === 'string') idsBarres.push(id)
      }
    } else {
      // Ancienne forme plate : la barre elle-même est le créneau.
      const err = figureBarInvalidPath(entree, `bars.bars[${indexEntree}]`)
      if (err) return err
      const id = (entree as { id?: unknown }).id
      if (typeof id === 'string') idsBarres.push(id)
    }
  }
  if (new Set(idsBarres).size !== idsBarres.length) return 'bars.bars'
  if (new Set(idsGroupes).size !== idsGroupes.length) return 'bars.bars'
  if (idsGroupes.some((id) => idsBarres.includes(id))) return 'bars.bars'
  if (typeof value.orientation !== 'string' || !(FIGURE_BAR_ORIENTATIONS as readonly string[]).includes(value.orientation)) return 'bars.orientation'
  if (typeof value.sort !== 'string' || !(FIGURE_BAR_SORTS as readonly string[]).includes(value.sort)) return 'bars.sort'
  // Tri des sous-barres (#1490) : absent = « manuel » (ancien document à un seul tri).
  if (value.sortSousBarres !== undefined
    && (typeof value.sortSousBarres !== 'string' || !(FIGURE_BAR_SORTS as readonly string[]).includes(value.sortSousBarres))) return 'bars.sortSousBarres'
  if (typeof value.percentScale !== 'boolean') return 'bars.percentScale'
  if (typeof value.nameSource !== 'string' || !(FIGURE_BAR_NAME_SOURCES as readonly string[]).includes(value.nameSource)) return 'bars.nameSource'
  if (typeof value.colourSource !== 'string' || !(FIGURE_BAR_NAME_SOURCES as readonly string[]).includes(value.colourSource)) return 'bars.colourSource'
  if (value.reperes !== undefined) {
    const err = validateReperesObject(value.reperes, 'bars.reperes')
    if (err) return err
  }
  if (value.labels !== undefined) {
    if (!isRecord(value.labels)) return 'bars.labels'
    for (const [cle, libelle] of Object.entries(value.labels)) {
      if (!cle || typeof libelle !== 'string' || libelle.trim() === '' || libelle.length > 120) return 'bars.labels'
    }
  }
  if (value.inclineLabels !== undefined && typeof value.inclineLabels !== 'boolean') return 'bars.inclineLabels'
  if (value.barWidth !== undefined && value.barWidth !== 'fine' && value.barWidth !== 'moyenne' && value.barWidth !== 'large') return 'bars.barWidth'
  return null
}

/**
 * La part Courbe (#1471) : séries ordonnées, axe stocké par son NOM déclaré,
 * noms et couleurs par source, repère de l'axe de mesure seulement. Le
 * validateur refuse par nom ce que l'application ne sait pas rendre.
 */
const figureCourbeInvalidPath = (value: unknown): string | null => {
  if (!isRecord(value) ||
      !hasOnlyKeys(value, ['series', 'axe', 'nameSource', 'colourSource', 'labels', 'inclineLabels', 'reperes'])) return 'courbe'
  if (!Array.isArray(value.series)) return 'courbe.series'
  const ids: string[] = []
  for (let index = 0; index < value.series.length; index++) {
    const serie = value.series[index]
    const path = `courbe.series[${index}]`
    if (!isRecord(serie) || !hasOnlyKeys(serie, ['id', 'cell', 'territory', 'alpha'])) return path
    if (serie.id !== undefined) {
      if (typeof serie.id !== 'string' || serie.id.trim() === '' || serie.id.length > 120) return `${path}.id`
      ids.push(serie.id)
    }
    if (!isFigureCell(serie.cell)) return `${path}.cell`
    if (!isTerritoryBinding(serie.territory)) return `${path}.territory`
    if (serie.alpha !== undefined && !isFigureAlpha(serie.alpha)) return `${path}.alpha`
  }
  if (new Set(ids).size !== ids.length) return 'courbe.series'
  // L'axe est un NOM de coordonnée déclarée, jamais une position.
  if (value.axe !== undefined) {
    if (typeof value.axe !== 'string' || value.axe.trim() === '' || value.axe.length > 120) return 'courbe.axe'
  }
  if (typeof value.nameSource !== 'string' || !(FIGURE_BAR_NAME_SOURCES as readonly string[]).includes(value.nameSource)) return 'courbe.nameSource'
  if (typeof value.colourSource !== 'string' || !(FIGURE_BAR_NAME_SOURCES as readonly string[]).includes(value.colourSource)) return 'courbe.colourSource'
  if (value.labels !== undefined) {
    if (!isRecord(value.labels)) return 'courbe.labels'
    for (const [cle, libelle] of Object.entries(value.labels)) {
      if (!cle || typeof libelle !== 'string' || libelle.trim() === '' || libelle.length > 120) return 'courbe.labels'
    }
  }
  if (value.inclineLabels !== undefined && typeof value.inclineLabels !== 'boolean') return 'courbe.inclineLabels'
  if (value.reperes !== undefined) {
    // La Courbe n'a qu'un axe de mesure (y) : l'emplacement x est refusé par nom.
    if (!isRecord(value.reperes) || !hasOnlyKeys(value.reperes, ['y'])) return 'courbe.reperes'
    if (value.reperes.y !== undefined) {
      const err = validateRepereObject(value.reperes.y, 'courbe.reperes.y')
      if (err) return err
    }
  }
  return null
}

const isColourScaleCenter = (value: unknown): boolean => {
  if (!isRecord(value) || !hasOnlyKeys(value, ['kind', 'value'])) return false
  if (value.kind === 'milieu' || value.kind === 'zero') return value.value === undefined
  if (value.kind === 'value') return typeof value.value === 'number' && Number.isFinite(value.value)
  return false
}

const figureColourScaleInvalidPath = (value: unknown): string | null => {
  if (!isRecord(value) || !hasOnlyKeys(value, ['preset', 'kind', 'mode', 'classes', 'colors', 'center'])) return 'scale'
  if (typeof value.preset !== 'string' || !IDS_PRESETS_ECHELLES.includes(value.preset)) return 'scale.preset'
  if (typeof value.mode !== 'string' || !(FIGURE_COLOUR_SCALE_MODES as readonly string[]).includes(value.mode)) return 'scale.mode'
  if (!(FIGURE_COLOUR_SCALE_CLASSES as readonly unknown[]).includes(value.classes)) return 'scale.classes'
  const kindValide = typeof value.kind === 'string' && (FIGURE_COLOUR_SCALE_KINDS as readonly string[]).includes(value.kind)
  const chaineForme = (kind: string): boolean =>
    Array.isArray(value.colors)
    && value.colors.every(isCssColor)
    && (kind === 'divergente'
      ? value.colors.length === 3
      : value.colors.length >= 2 && value.colors.length <= MAX_ARRETS_SEQUENTIELLE)
  if ((IDS_PRESETS_HISTORIQUES as readonly string[]).includes(value.preset)) {
    // Préréglage historique (#1391 migration) : aucun arrêt stocké, kind s'il
    // est porté doit dire le kind historique — sinon refusé.
    if (value.colors !== undefined) return 'scale.colors'
    if (value.kind !== undefined && (!kindValide || value.kind !== presetEchelle(value.preset)?.kind)) return 'scale.kind'
  } else if (value.preset === PRESET_CHAINE) {
    // Chaîne explicite (#1391) : kind porté, arrêts comptés selon le kind.
    if (!kindValide) return 'scale.kind'
    if (!chaineForme(value.kind as string)) return 'scale.colors'
  } else if (value.preset === PRESET_PERSONNALISE) {
    // Forme historique des teintes libres : sans kind, 2 = séquentielle et
    // 3 = divergente (l'ancienne règle) ; avec kind, la forme de la chaîne.
    if (value.kind !== undefined) {
      if (!kindValide) return 'scale.kind'
      if (!chaineForme(value.kind as string)) return 'scale.colors'
    } else if (!Array.isArray(value.colors) || (value.colors.length !== 2 && value.colors.length !== 3) || !value.colors.every(isCssColor)) {
      return 'scale.colors'
    }
  }
  const divergente = typeEchelleDepuisPreset(
    value.preset,
    Array.isArray(value.colors) ? value.colors : undefined,
    value.kind,
  ) === 'divergente'
  if (value.center !== undefined) {
    if (!divergente || !isColourScaleCenter(value.center)) return 'scale.center'
  }
  return null
}

const figureColoursInvalidPath = (value: unknown): string | null => {
  if (!isRecord(value) || !hasOnlyKeys(value, ['mark', 'categories', 'scale'])) return 'colours'
  if (value.mark !== undefined && !isCssColor(value.mark)) return 'colours.mark'
  if (value.categories !== undefined) {
    if (!isRecord(value.categories)) return 'colours.categories'
    if (!Object.values(value.categories).every(isCssColor)) return 'colours.categories'
  }
  if (value.scale !== undefined) {
    const err = figureColourScaleInvalidPath(value.scale)
    if (err) return `colours.${err}`
  }
  return null
}

/* ------------------------------------------------- filtre de population (#1089) */

const FILTRE_CONDITION_KINDS = ['dans', 'au-moins', 'au-plus', 'entre'] as const

const validateFiltreCondition = (value: unknown, path: string): string | null => {
  if (!isRecord(value)) return path
  if (typeof value.kind !== 'string' || !(FILTRE_CONDITION_KINDS as readonly string[]).includes(value.kind)) {
    return `${path}.kind « ${String(value.kind)} »`
  }
  if (value.kind === 'dans') {
    if (!hasOnlyKeys(value, ['kind', 'valeurs'])) return path
    if (!Array.isArray(value.valeurs) || value.valeurs.length > 64
      || !value.valeurs.every((v) => typeof v === 'string')) return `${path}.valeurs`
    return null
  }
  if (value.kind === 'entre') {
    if (!hasOnlyKeys(value, ['kind', 'minimum', 'maximum'])) return path
    if (typeof value.minimum !== 'number' || !Number.isFinite(value.minimum)) return `${path}.minimum`
    if (typeof value.maximum !== 'number' || !Number.isFinite(value.maximum)) return `${path}.maximum`
    if (value.minimum > value.maximum) return `${path}.minimum`
    return null
  }
  if (!hasOnlyKeys(value, ['kind', 'valeur'])) return path
  if (typeof value.valeur !== 'number' || !Number.isFinite(value.valeur)) return `${path}.valeur`
  return null
}

const validateFiltreSource = (value: unknown, path: string): string | null => {
  if (!isRecord(value)) return `${path}.source`
  if (value.kind === 'cellule') {
    if (!hasOnlyKeys(value, ['kind', 'cellule', 'niveau'])) return `${path}.source`
    if (!isFigureCell(value.cellule)) return `${path}.source.cellule`
    if (typeof value.niveau !== 'string' || !(FIGURE_LEVELS as readonly string[]).includes(value.niveau)) {
      return `${path}.source.niveau`
    }
    return null
  }
  if (value.kind === 'reference') {
    if (!hasOnlyKeys(value, ['kind', 'attribut', 'niveau'])) return `${path}.source`
    if (typeof value.attribut !== 'string') return `${path}.source.attribut`
    const attribut = attributReference(value.attribut)
    if (!attribut) return `${path}.source.attribut « ${value.attribut} »`
    if (typeof value.niveau !== 'string' || !(FIGURE_LEVELS as readonly string[]).includes(value.niveau)) {
      return `${path}.source.niveau`
    }
    if (!(attribut.niveaux as readonly string[]).includes(value.niveau)) {
      return `${path}.source.niveau « ${value.niveau} »`
    }
    return null
  }
  return `${path}.source.kind « ${String(value.kind)} »`
}

/**
 * Le filtre de population stocké (#1089 revue) : conditions par lettre,
 * texte d'expression verbatim, drapeau auto — forme fermée. La validité de
 * l'expression tapée n'est PAS un refus de schéma : une expression invalide
 * se charge et la Figure montre son erreur, jamais des données non filtrées.
 * L'ancien arbre sérialisé (`kind: 'predicat' | 'groupe'`) est refusé ici.
 */
const validateFiltreSpec = (value: unknown, path: string): string | null => {
  if (!isRecord(value)) return path
  if (!hasOnlyKeys(value, ['conditions', 'expression', 'auto'])) return path
  if (!isRecord(value.conditions)) return `${path}.conditions`
  for (const [lettre, entree] of Object.entries(value.conditions)) {
    const p = `${path}.conditions.${lettre}`
    if (!/^[A-Z]$/.test(lettre)) return p
    if (!isRecord(entree) || !hasOnlyKeys(entree, ['source', 'condition', 'libre'])) return p
    if (entree.libre !== undefined && typeof entree.libre !== 'boolean') return `${p}.libre`
    const sourceErr = validateFiltreSource(entree.source, p)
    if (sourceErr) return sourceErr
    const conditionErr = validateFiltreCondition(entree.condition, `${p}.condition`)
    if (conditionErr) return conditionErr
    // Sentinelles relatifs (#1463) : « @territoire » seulement, et seulement en
    // condition « dans » de référence ; tout autre « @… » — ou le sentinelle
    // hors référence — est refusé par nom, avec son chemin.
    if (isRecord(entree.condition) && entree.condition.kind === 'dans' && Array.isArray(entree.condition.valeurs)) {
      const estReference = isRecord(entree.source) && entree.source.kind === 'reference'
      for (const valeur of entree.condition.valeurs) {
        if (typeof valeur !== 'string' || !valeur.startsWith('@')) continue
        if (valeur !== VALEUR_RELATIVE_TERRITOIRE || !estReference) {
          return `${p}.condition.valeurs « ${valeur} »`
        }
      }
    }
  }
  if (typeof value.expression !== 'string' || value.expression.length > 500) return `${path}.expression`
  if (typeof value.auto !== 'boolean') return `${path}.auto`
  return null
}

export function figureSpecInvalidPath(value: unknown): string | null {
  if (!isRecord(value)) return 'figure'
  if (!hasOnlyKeys(value, ['prereglage', 'mark', 'rows', 'encodings', 'display', 'texts', 'alignments', 'colours', 'bars', 'courbe', 'reperes', 'filtre'])) return 'figure'
  if (typeof value.prereglage !== 'string' || value.prereglage.length === 0) return 'figure.prereglage'
  if (typeof value.mark !== 'string' || !FIGURE_MARKS.includes(value.mark as FigureMark)) return 'figure.mark'
  const rows = value.rows
  if (!isRecord(rows)) return 'figure.rows'
  if (rows.kind !== 'level') return 'figure.rows'
  if (!hasOnlyKeys(rows, ['kind', 'level']) ||
      typeof rows.level !== 'string' || !FIGURE_LEVELS.includes(rows.level as FigureLevel)) {
    return 'figure.rows'
  }
  const encodings = value.encodings
  if (!isRecord(encodings) || !hasOnlyKeys(encodings, ['x', 'y', 'size', 'colour'])) return 'figure.encodings'
  for (const encoding of ['x', 'y', 'size'] as const) {
    const cell = encodings[encoding]
    if (cell !== undefined && !isFigureCell(cell)) return `figure.encodings.${encoding}`
  }
  // La Couleur admet aussi un attribut de référence (#1369 r17), fermé par le registre.
  if (encodings.colour !== undefined && !isFigureCell(encodings.colour) && !isColourReference(encodings.colour)) {
    return 'figure.encodings.colour'
  }
  // Une Figure est un Nuage (encodages) ou une Figure de Barres, jamais les deux.
  if (value.bars !== undefined) {
    if (value.mark !== 'bar' || Object.keys(encodings).length > 0) return 'figure.bars'
    const barErr = figureBarsInvalidPath(value.bars)
    if (barErr) return `figure.${barErr}`
  }
  // Une Courbe est un troisième type, jamais mêlé aux encodages ni aux barres.
  if (value.courbe !== undefined) {
    if (value.mark !== 'line' || Object.keys(encodings).length > 0) return 'figure.courbe'
    if (value.bars !== undefined) return 'figure.courbe'
    const courbeErr = figureCourbeInvalidPath(value.courbe)
    if (courbeErr) return `figure.${courbeErr}`
  }
  // Les repères par axe vivent au niveau de la Figure pour le Nuage ; les Barres
  // et la Courbe portent les leurs dans leur part — jamais les deux à la fois (#1369 r15, #1471).
  if (value.reperes !== undefined) {
    if (value.bars !== undefined || value.courbe !== undefined) return 'figure.reperes'
    const repErr = validateReperesObject(value.reperes, 'figure.reperes')
    if (repErr) return repErr
  }
  const display = value.display
  if (!isRecord(display) ||
      !hasOnlyKeys(display, ['title', 'subtitle', 'axisTitles', 'legend', 'sources', 'points']) ||
      !['title', 'axisTitles', 'legend', 'sources'].every((key) => typeof display[key] === 'boolean') ||
      (display.subtitle !== undefined && typeof display.subtitle !== 'boolean') ||
      (display.points !== undefined && typeof display.points !== 'boolean')) {
    return 'figure.display'
  }
  const texts = value.texts
  if (!isRecord(texts) || !hasOnlyKeys(texts, ['title', 'subtitle', 'x', 'y', 'legend']) ||
      !['title', 'subtitle', 'x', 'y', 'legend'].every((key) =>
        texts[key] === undefined || typeof texts[key] === 'string')) {
    return 'figure.texts'
  }
  const alignments = value.alignments
  if (alignments !== undefined) {
    const alignementsValides = FIGURE_ALIGNMENTS as readonly string[]
    if (!isRecord(alignments) || !hasOnlyKeys(alignments, ['title', 'subtitle']) ||
        !['title', 'subtitle'].every((key) => {
          const texte = alignments[key]
          return texte === undefined || (typeof texte === 'string' && alignementsValides.includes(texte))
        })) {
      return 'figure.alignments'
    }
  }
  if (value.colours !== undefined) {
    const err = figureColoursInvalidPath(value.colours)
    if (err) return `figure.${err}`
  }
  if (value.filtre !== undefined) {
    const err = validateFiltreSpec(value.filtre, 'figure.filtre')
    if (err) return err
  }
  return null
}

/* ------------------------------------------------------- document validation */

function invalid(path: string): string { return path }

function validateMarks(value: unknown, path: string): string | null {
  if (value === undefined) return null
  if (!Array.isArray(value)) return invalid(`${path}.marks`)
  for (let i = 0; i < value.length; i++) {
    const mark = value[i]
    if (!isRecord(mark) || typeof mark.type !== 'string') return invalid(`${path}.marks[${i}]`)
    if (!MARKS.has(mark.type)) return invalid(`${path}.marks[${i}].type`)
    if (mark.type === 'textStyle') {
      if (!hasOnlyKeys(mark, ['type', 'attrs'])) return invalid(`${path}.marks[${i}]`)
      if (mark.attrs !== undefined) {
        if (!isRecord(mark.attrs) || !hasOnlyKeys(mark.attrs, ['color', 'fontSize', 'fontFamily'])) return invalid(`${path}.marks[${i}].attrs`)
        if (mark.attrs.color !== undefined && mark.attrs.color !== null && typeof mark.attrs.color !== 'string') return invalid(`${path}.marks[${i}].attrs.color`)
        if (mark.attrs.fontSize !== undefined && mark.attrs.fontSize !== null && typeof mark.attrs.fontSize !== 'string') return invalid(`${path}.marks[${i}].attrs.fontSize`)
        if (mark.attrs.fontFamily !== undefined && mark.attrs.fontFamily !== null && typeof mark.attrs.fontFamily !== 'string') return invalid(`${path}.marks[${i}].attrs.fontFamily`)
      }
      continue
    }
    if (mark.type === 'highlight') {
      if (!hasOnlyKeys(mark, ['type', 'attrs'])) return invalid(`${path}.marks[${i}]`)
      if (mark.attrs !== undefined) {
        if (!isRecord(mark.attrs) || !hasOnlyKeys(mark.attrs, ['color'])) return invalid(`${path}.marks[${i}].attrs`)
        if (mark.attrs.color !== undefined && mark.attrs.color !== null && typeof mark.attrs.color !== 'string') return invalid(`${path}.marks[${i}].attrs.color`)
      }
      continue
    }
    if (!hasOnlyKeys(mark, ['type'])) return invalid(`${path}.marks[${i}]`)
  }
  return null
}

function validateTextNode(node: Record<string, unknown>, path: string): string | null {
  if (!hasOnlyKeys(node, ['type', 'text', 'marks'])) return invalid(path)
  if (typeof node.text !== 'string') return invalid(`${path}.text`)
  return validateMarks(node.marks, path)
}

function validateInlineNodes(nodes: unknown, path: string, allowHardBreak = true): string | null {
  if (!Array.isArray(nodes)) return invalid(path)
  for (let i = 0; i < nodes.length; i++) {
    const node = nodes[i]
    const p = `${path}[${i}]`
    if (!isRecord(node) || typeof node.type !== 'string') return invalid(p)
    if (node.type === 'text') { const err = validateTextNode(node, p); if (err) return err; continue }
    if (allowHardBreak && node.type === 'hardBreak') {
      if (!hasOnlyKeys(node, ['type', 'marks'])) return invalid(p)
      const err = validateMarks(node.marks, p); if (err) return err; continue
    }
    return invalid(`${p}.type`)
  }
  return null
}

function validateParagraph(node: Record<string, unknown>, path: string): string | null {
  if (!hasOnlyKeys(node, ['type', 'attrs', 'content'])) return invalid(path)
  if (node.attrs !== undefined) {
    if (!isRecord(node.attrs) || !hasOnlyKeys(node.attrs, ['textAlign', 'lineHeight'])) return invalid(`${path}.attrs`)
    const ta = node.attrs.textAlign
    if (ta !== undefined && ta !== null && !['left', 'center', 'right', 'justify'].includes(String(ta))) return invalid(`${path}.attrs.textAlign`)
    const lh = node.attrs.lineHeight
    if (lh !== undefined && lh !== null && (typeof lh !== 'string' || !(INTERLIGNES as readonly string[]).includes(lh))) return invalid(`${path}.attrs.lineHeight`)
  }
  if (node.content === undefined) return null
  return validateInlineNodes(node.content, `${path}.content`)
}

function validateHeading(node: Record<string, unknown>, path: string): string | null {
  if (!hasOnlyKeys(node, ['type', 'attrs', 'content'])) return invalid(path)
  if (!isRecord(node.attrs) || !hasOnlyKeys(node.attrs, ['level', 'textAlign'])) return invalid(`${path}.attrs`)
  if (!HEADING_LEVELS.has(Number(node.attrs.level))) return invalid(`${path}.attrs.level`)
  const ta = node.attrs.textAlign
  if (ta !== undefined && ta !== null && !['left', 'center', 'right', 'justify'].includes(String(ta))) return invalid(`${path}.attrs.textAlign`)
  if (node.content === undefined) return null
  return validateInlineNodes(node.content, `${path}.content`)
}

function validateListItem(node: Record<string, unknown>, path: string): string | null {
  if (!hasOnlyKeys(node, ['type', 'content'])) return invalid(path)
  if (!Array.isArray(node.content) || node.content.length === 0) return invalid(`${path}.content`)
  for (let i = 0; i < node.content.length; i++) {
    const child = node.content[i]
    const p = `${path}.content[${i}]`
    if (!isRecord(child) || typeof child.type !== 'string') return invalid(p)
    if (child.type === 'paragraph') { const err = validateParagraph(child, p); if (err) return err; continue }
    if (child.type === 'bulletList' || child.type === 'orderedList') { const err = validateList(child, p); if (err) return err; continue }
    return invalid(`${p}.type`)
  }
  return null
}

function validateList(node: Record<string, unknown>, path: string): string | null {
  if (!hasOnlyKeys(node, ['type', 'attrs', 'content'])) return invalid(path)
  if (node.type === 'orderedList') {
    if (node.attrs !== undefined) {
      if (!isRecord(node.attrs) || !hasOnlyKeys(node.attrs, ['start'])) return invalid(`${path}.attrs`)
      if (node.attrs.start !== undefined && node.attrs.start !== null && (!Number.isInteger(node.attrs.start) || (node.attrs.start as number) < 0)) return invalid(`${path}.attrs.start`)
    }
  } else {
    if (node.attrs !== undefined && node.attrs !== null && (!isRecord(node.attrs) || !hasOnlyKeys(node.attrs, []))) return invalid(`${path}.attrs`)
  }
  if (!Array.isArray(node.content) || node.content.length === 0) return invalid(`${path}.content`)
  for (let i = 0; i < node.content.length; i++) {
    const item = node.content[i]
    const p = `${path}.content[${i}]`
    if (!isRecord(item) || item.type !== 'listItem') return invalid(p)
    const err = validateListItem(item, p); if (err) return err
  }
  return null
}

const PADDINGS = new Set<string>(PADDINGS_CELLULE)
const VALIGNS = new Set<string>(ALIGNEMENTS_VERTICAUX_CELLULE)

function validateCellAttrs(attrs: unknown, path: string): string | null {
  if (attrs === undefined) return null
  if (!isRecord(attrs) || !hasOnlyKeys(attrs, [...ATTRS_CELLULE])) return invalid(`${path}.attrs`)
  const n = (v: unknown) => v === undefined || v === null || (Number.isInteger(v) && (v as number) >= 1)
  if (!n(attrs.colspan)) return invalid(`${path}.attrs.colspan`)
  if (!n(attrs.rowspan)) return invalid(`${path}.attrs.rowspan`)
  if (attrs.colwidth !== undefined && attrs.colwidth !== null) {
    if (!Array.isArray(attrs.colwidth) || !attrs.colwidth.every((v) => typeof v === 'number' && Number.isFinite(v) && v >= 0)) return invalid(`${path}.attrs.colwidth`)
  }
  if (attrs.background !== undefined && attrs.background !== null && typeof attrs.background !== 'string') return invalid(`${path}.attrs.background`)
  for (const side of ['borderTop', 'borderRight', 'borderBottom', 'borderLeft'] as const) {
    if (attrs[side] !== undefined && typeof attrs[side] !== 'boolean') return invalid(`${path}.attrs.${side}`)
  }
  if (attrs.borderColor !== undefined && attrs.borderColor !== null && typeof attrs.borderColor !== 'string') return invalid(`${path}.attrs.borderColor`)
  if (attrs.borderWidth !== undefined) {
    if (typeof attrs.borderWidth !== 'number' || !Number.isFinite(attrs.borderWidth) || attrs.borderWidth < 1 || attrs.borderWidth > 3) return invalid(`${path}.attrs.borderWidth`)
  }
  if (attrs.padding !== undefined && (typeof attrs.padding !== 'string' || !PADDINGS.has(attrs.padding))) return invalid(`${path}.attrs.padding`)
  if (attrs.verticalAlign !== undefined && (typeof attrs.verticalAlign !== 'string' || !VALIGNS.has(attrs.verticalAlign))) return invalid(`${path}.attrs.verticalAlign`)
  return null
}

function validateLegendEntryNode(node: Record<string, unknown>, path: string): string | null {
  if (!hasOnlyKeys(node, ['type', 'attrs', 'content'])) return invalid(path)
  if (!isRecord(node.attrs) || !hasOnlyKeys(node.attrs, ATTRS_ENTREE_LEGENDE_FIGURE)) return invalid(`${path}.attrs`)
  if (typeof node.attrs.key !== 'string' || node.attrs.key.trim() === '' || node.attrs.key.length > 500) return invalid(`${path}.attrs.key`)
  if (node.attrs.auto !== undefined && typeof node.attrs.auto !== 'boolean') return invalid(`${path}.attrs.auto`)
  if (node.content === undefined) return null
  return validateInlineNodes(node.content, `${path}.content`)
}

function validateFigureTextNode(node: Record<string, unknown>, path: string): string | null {
  if (!hasOnlyKeys(node, ['type', 'attrs', 'content'])) return invalid(path)
  if (node.attrs !== undefined) {
    if (!isRecord(node.attrs) || !hasOnlyKeys(node.attrs, ATTRS_TEXTE_FIGURE)) return invalid(`${path}.attrs`)
    const ta = node.attrs.textAlign
    if (ta !== undefined && ta !== null && !['left', 'center', 'right', 'justify'].includes(String(ta))) return invalid(`${path}.attrs.textAlign`)
    if (node.attrs.auto !== undefined && typeof node.attrs.auto !== 'boolean') return invalid(`${path}.attrs.auto`)
  }
  if (node.content === undefined) return null
  if (node.type === 'figureLegend') {
    // La légende porte soit du texte ordinaire (Nuage), soit une entrée par
    // clé de légende (#1369) ; les entrées n'ont de place que là, jamais imbriquées.
    if (!Array.isArray(node.content)) return invalid(`${path}.content`)
    for (let i = 0; i < node.content.length; i++) {
      const child = node.content[i]
      const p = `${path}.content[${i}]`
      if (!isRecord(child) || typeof child.type !== 'string') return invalid(p)
      if (child.type === NOM_NOEUD_ENTREE_LEGENDE) {
        const err = validateLegendEntryNode(child, p)
        if (err) return err
        continue
      }
      const err = validateInlineNodes([child], p)
      if (err) return err
    }
    return null
  }
  return validateInlineNodes(node.content, `${path}.content`)
}

const FIGURE_TEXT_SET = new Set<string>(NOMS_NOEUDS_TEXTE_FIGURE)

function validateFigureNode(node: Record<string, unknown>, path: string): string | null {
  if (!hasOnlyKeys(node, ['type', 'attrs', 'content'])) return invalid(path)
  if (!isRecord(node.attrs)) return invalid(`${path}.attrs`)
  // figure attrs: spec (the CahierFigureSpec) + optional width/align/height/id
  if (!hasOnlyKeys(node.attrs, ['spec', 'width', 'align', 'height', 'id'])) return invalid(`${path}.attrs`)
  const err = figureSpecInvalidPath(node.attrs.spec)
  if (err) return invalid(`${path}.attrs.${err}`)
  if (node.attrs.id !== undefined && (typeof node.attrs.id !== 'string' || (node.attrs.id as string).length === 0)) return invalid(`${path}.attrs.id`)
  if (node.attrs.width !== undefined && !LARGEURS_FIGURE.includes(String(node.attrs.width) as LargeurFigure)) return invalid(`${path}.attrs.width`)
  if (node.attrs.align !== undefined && !ALIGNEMENTS_FIGURE.includes(String(node.attrs.align) as AlignementFigure)) return invalid(`${path}.attrs.align`)
  if (node.attrs.height !== undefined && !HAUTEURS_FIGURE.includes(String(node.attrs.height) as HauteurFigure)) return invalid(`${path}.attrs.height`)
  // Content: either absent (legacy v3, migrated on open) or the 6 figure text nodes in order.
  if (node.content === undefined) return null
  if (!Array.isArray(node.content)) return invalid(`${path}.content`)
  if (node.content.length !== NOMS_NOEUDS_TEXTE_FIGURE.length) return invalid(`${path}.content`)
  for (let i = 0; i < node.content.length; i++) {
    const child = node.content[i]
    const p = `${path}.content[${i}]`
    if (!isRecord(child) || typeof child.type !== 'string') return invalid(p)
    const expected = NOMS_NOEUDS_TEXTE_FIGURE[i]
    if (child.type !== expected) return invalid(`${p}.type`)
    if (!FIGURE_TEXT_SET.has(child.type)) return invalid(`${p}.type`)
    const childErr = validateFigureTextNode(child, p)
    if (childErr) return childErr
  }
  return null
}


function validateImageNode(node: Record<string, unknown>, path: string): string | null {
  if (!hasOnlyKeys(node, ['type', 'attrs'])) return invalid(path)
  if (!isRecord(node.attrs) || !hasOnlyKeys(node.attrs, ['src', 'alt', 'width'])) return invalid(`${path}.attrs`)
  const src = node.attrs.src
  if (src !== null && src !== undefined && typeof src !== 'string') return invalid(`${path}.attrs.src`)
  const alt = node.attrs.alt
  if (alt !== undefined && alt !== null && typeof alt !== 'string') return invalid(`${path}.attrs.alt`)
  const width = node.attrs.width
  if (width !== undefined && width !== null && !ALIGNEMENTS_IMAGE.includes(String(width) as AlignementImage)) return invalid(`${path}.attrs.width`)
  return null
}
function isBlockInCell(node: Record<string, unknown>): boolean {
  return ['paragraph', 'heading', 'bulletList', 'orderedList', 'figure', 'image'].includes(String(node.type))
}

function validateCellBlock(node: Record<string, unknown>, path: string): string | null {
  switch (node.type) {
    case 'paragraph': return validateParagraph(node, path)
    case 'heading': return validateHeading(node, path)
    case 'bulletList':
    case 'orderedList': return validateList(node, path)
    case 'figure': return validateFigureNode(node, path)
    case 'image': return validateImageNode(node, path)
    default: return invalid(`${path}.type`)
  }
}

function validateTableCell(node: Record<string, unknown>, path: string): string | null {
  if (node.type !== 'tableCell' && node.type !== 'tableHeader') return invalid(`${path}.type`)
  if (!hasOnlyKeys(node, ['type', 'attrs', 'content'])) return invalid(path)
  const attrErr = validateCellAttrs(node.attrs, `${path}`); if (attrErr) return attrErr
  if (!Array.isArray(node.content) || node.content.length === 0) return invalid(`${path}.content`)
  for (let i = 0; i < node.content.length; i++) {
    const child = node.content[i]
    const p = `${path}.content[${i}]`
    if (!isRecord(child) || typeof child.type !== 'string') return invalid(p)
    if (!isBlockInCell(child)) return invalid(`${p}.type`)
    const err = validateCellBlock(child, p); if (err) return err
  }
  return null
}

function validateTableRow(node: Record<string, unknown>, path: string): string | null {
  if (!hasOnlyKeys(node, ['type', 'content'])) return invalid(path)
  if (!Array.isArray(node.content) || node.content.length === 0) return invalid(`${path}.content`)
  for (let i = 0; i < node.content.length; i++) {
    const cell = node.content[i]
    const p = `${path}.content[${i}]`
    if (!isRecord(cell) || (cell.type !== 'tableCell' && cell.type !== 'tableHeader')) return invalid(p)
    const err = validateTableCell(cell, p); if (err) return err
  }
  return null
}

function validateTable(node: Record<string, unknown>, path: string): string | null {
  if (!hasOnlyKeys(node, ['type', 'content'])) return invalid(path)
  if (!Array.isArray(node.content) || node.content.length === 0) return invalid(`${path}.content`)
  for (let i = 0; i < node.content.length; i++) {
    const row = node.content[i]
    const p = `${path}.content[${i}]`
    if (!isRecord(row) || row.type !== 'tableRow') return invalid(p)
    const err = validateTableRow(row, p); if (err) return err
  }
  return null
}

export function documentInvalidPath(value: unknown): string | null {
  if (!isRecord(value)) return 'document'
  if (value.type !== 'doc') return 'document.type'
  if (!hasOnlyKeys(value, ['type', 'content'])) return 'document'
  const content = value.content
  if (content === undefined) return null // empty doc is allowed
  if (!Array.isArray(content)) return 'document.content'
  for (let i = 0; i < content.length; i++) {
    const node = content[i]
    const p = `document.content[${i}]`
    if (!isRecord(node) || typeof node.type !== 'string') return invalid(p)
    switch (node.type) {
      case 'paragraph': { const err = validateParagraph(node, p); if (err) return err; break }
      case 'heading': { const err = validateHeading(node, p); if (err) return err; break }
      case 'bulletList':
      case 'orderedList': { const err = validateList(node, p); if (err) return err; break }
      case 'table': { const err = validateTable(node, p); if (err) return err; break }
      case 'figure': { const err = validateFigureNode(node, p); if (err) return err; break }
      case 'image': { const err = validateImageNode(node, p); if (err) return err; break }
      default: return invalid(`${p}.type`)
    }
  }
  return null
}

/** Walk a document and collect figure specs. */
export function documentFigures(doc: CahierDocument): unknown[] {
  const out: unknown[] = []
  const walk = (node: unknown): void => {
    if (!isRecord(node)) return
    if (node.type === 'figure' && isRecord(node.attrs)) out.push(node.attrs.spec)
    if (Array.isArray(node.content)) for (const child of node.content) walk(child)
  }
  walk(doc)
  return out
}

export function documentHasSources(doc: CahierDocument): boolean {
  let found = false
  const walk = (node: unknown): void => {
    if (found || !isRecord(node)) return
    if (node.type === 'figure') { found = true; return }
    if (Array.isArray(node.content)) for (const child of node.content) walk(child)
  }
  walk(doc)
  return found
}
