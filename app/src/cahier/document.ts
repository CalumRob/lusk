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
  FIGURE_ALIGNMENTS,
  FIGURE_COLOUR_SCALE_CLASSES, FIGURE_COLOUR_SCALE_KINDS,
  FIGURE_COLOUR_SCALE_MODES, FIGURE_LEVELS, FIGURE_MARKS, type FigureLevel, type FigureMark,
} from './figure/types'
import { descripteurPersistancePourValidation } from './figure/persistanceMarque'
import { axesPresentationInvalidPath } from './figure/axesPresentation'
import { espacementInvalidPath } from './figure/espacement'
import {
  IDS_PRESETS_ECHELLES, IDS_PRESETS_HISTORIQUES, MAX_ARRETS_SEQUENTIELLE,
  PRESET_CHAINE, PRESET_PERSONNALISE, presetEchelle, typeEchelleDepuisPreset,
} from './figure/echellesCouleur'
import { attributReference } from './figure/referencesCouleur'

export const CAHIER_SCHEMA_VERSION = 3 as const

/** The default (empty) document: one empty paragraph. */
export function emptyDocument(): CahierDocument {
  return { type: 'doc', content: [{ type: 'paragraph' }] }
}

export type CahierDocument = { type: 'doc'; content?: CahierNode[] }
export type CahierNode = { type: string; [key: string]: unknown }
export type CahierMark = { type: string; [key: string]: unknown }

/** `auto`: vrai tant que ce texte suit les données ; faux dès que l'auteur l'édite. */
export const ATTRS_TEXTE_FIGURE = ['textAlign', 'auto'] as const
/** Une entrée de légende de Figure (#1369) : un nœud de texte du document, par clé. */
const NOM_NOEUD_ENTREE_LEGENDE = 'figureLegendEntry' as const
const ATTRS_ENTREE_LEGENDE_FIGURE = ['key', 'auto'] as const
/** Le nom d'un groupe d'Anneau (#1600) : un texte du document, dans son conteneur. */
export const NOM_NOEUD_GROUPES_NOM_FIGURE = 'figureGroupNames' as const
export const NOM_NOEUD_NOM_GROUPE_FIGURE = 'figureGroupName' as const
const NOEUDS_FIGURE_AVANT_GROUPES = ['figureTitle', 'figureSubtitle', 'figureAxisX', 'figureAxisY'] as const
const NOEUDS_FIGURE_APRES_GROUPES = ['figureLegend', 'figureSource'] as const
/** Canonical schema names (single source for validator, renderer, editor). */
export const NOMS_NOEUDS_TEXTE_FIGURE = [
  ...NOEUDS_FIGURE_AVANT_GROUPES,
  ...NOEUDS_FIGURE_APRES_GROUPES,
] as const
/**
 * L'ordre canonique du contenu d'une Figure (#1607) : chaque nœud est
 * facultatif, mais leur ordre relatif est fixe. Un sous-ensemble ordonné
 * quelconque (même vide) est valide. Toute liste ordonnée de contenu de
 * Figure (schéma, validation, conversion, insertion, rendu) dérive d'ici.
 */
export const ORDRE_NOEUDS_CONTENU_FIGURE = [
  ...NOEUDS_FIGURE_AVANT_GROUPES,
  NOM_NOEUD_GROUPES_NOM_FIGURE,
  ...NOEUDS_FIGURE_APRES_GROUPES,
] as const
export type NoeudContenuFigure = (typeof ORDRE_NOEUDS_CONTENU_FIGURE)[number]

/** Index où insérer un type de contenu dans une séquence de types de Figure, selon l'ordre canonique. */
export function positionInsertionContenuFigure(types: readonly string[], type: string): number {
  const ordre = ORDRE_NOEUDS_CONTENU_FIGURE as readonly string[]
  const rang = ordre.indexOf(type)
  for (let i = 0; i < types.length; i += 1) {
    if (ordre.indexOf(types[i] ?? '') > rang) return i
  }
  return types.length
}

/**
 * Le contenu texte initial d'une Figure : tous ses éléments texte dans
 * l'ordre canonique, `auto: true`, avec le conteneur de noms de groupe s'il en
 * est fourni (Anneau). Les insertions de Figure et le repli de rendu passent
 * tous par cette liste.
 */
export function contenuTexteFigureInitialJson(
  options: { avecNomsGroupes?: CahierNode | null; elements?: readonly NoeudContenuFigure[] } = {},
): CahierNode[] {
  const conteneur = options.avecNomsGroupes ?? null
  const demandes = new Set<string>(options.elements ?? ORDRE_NOEUDS_CONTENU_FIGURE)
  const out: CahierNode[] = []
  for (const type of ORDRE_NOEUDS_CONTENU_FIGURE) {
    if (!demandes.has(type)) continue
    if (type === NOM_NOEUD_GROUPES_NOM_FIGURE) {
      if (conteneur) out.push(conteneur)
    } else {
      out.push({ type, attrs: { auto: true } })
    }
  }
  return out
}
const ATTRS_NOM_GROUPE_FIGURE = ['groupeId', 'auto'] as const
export const NOM_NOEUD_CHOIX = 'choix' as const
export const NOM_NOEUD_BRANCHE = 'branche' as const
/** Le nom d'une Branche de Choix (#1657) : borne partagée validateur, schéma éditeur et boîte à outils. */
export const BRANCHE_NOM_LONGUEUR_MAX = 120
/** L'expression d'une Branche de Choix (#1657) : même borne que les autres expressions de Règle/Filtre. */
export const BRANCHE_EXPRESSION_LONGUEUR_MAX = 500
/**
 * Les conteneurs qu'un Choix ne traverse jamais (#1657) : l'unique donnée du
 * prédicat ci-dessous — validateur, garde de schéma, insertion, boîte et
 * collage passent tous par `choixPeutVivreIci`, jamais une seconde copie.
 */
const CONTENEURS_SANS_CHOIX: ReadonlySet<string> = new Set(['choix', 'branche', 'tableCell', 'tableHeader', 'listItem'])

/** La vraie raison d'un refus de destination pour un Choix (#1657 revue). */
export type RaisonRefusChoix = 'tableau' | 'liste' | 'figure' | 'imbrique'

/**
 * La raison pour laquelle les ancêtres (de la racine au point considéré)
 * refusent un Choix, ou null s'ils le laissent passer côté conteneurs : le
 * conteneur fermé le plus proche du point nomme la raison.
 */
export function raisonRefusChoix(ancetres: readonly string[]): RaisonRefusChoix | null {
  for (let i = ancetres.length - 1; i >= 0; i -= 1) {
    const type = ancetres[i]
    if (!type) continue
    if (type === 'table') return 'tableau'
    if (CONTENEURS_SANS_CHOIX.has(type)) {
      return type === 'tableCell' || type === 'tableHeader'
        ? 'tableau'
        : type === 'listItem'
          ? 'liste'
          : 'imbrique'
    }
    if (type === 'figure' || type.startsWith('figure')) return 'figure'
  }
  return null
}

/**
 * LA destination d'un Choix (#1657) : `ancetres` = les types des nœuds
 * ancêtres, de la racine (`doc`) au parent du point considéré. Un Choix vit
 * sous le document, ou sous un bloc de texte de premier niveau (l'insertion
 * le scinde jusqu'au document) ; tout conteneur fermé entre le point et la
 * racine interdit — Branche, cellule, item de liste, Figure, liste…
 */
export function choixPeutVivreIci(ancetres: readonly string[]): boolean {
  return !raisonRefusChoix(ancetres)
    && ancetres.every((type) => type === 'doc' || type === 'paragraph' || type === 'heading')
}
export const NOMS_NOEUDS = ['doc', 'paragraph', 'heading', 'bulletList', 'orderedList', 'listItem', 'text', 'hardBreak', 'table', 'tableRow', 'tableCell', 'tableHeader', 'figure', 'image', NOM_NOEUD_CHOIX, NOM_NOEUD_BRANCHE, ...NOMS_NOEUDS_TEXTE_FIGURE, NOM_NOEUD_ENTREE_LEGENDE, NOM_NOEUD_GROUPES_NOM_FIGURE, NOM_NOEUD_NOM_GROUPE_FIGURE] as const
export const NOMS_MARQUES = ['bold', 'italic', 'underline', 'textStyle', 'highlight', 'figureLegendTitle', 'link'] as const
export const NIVEAUX_TITRE = [2, 3] as const
export const PADDINGS_CELLULE = ['none', 'small', 'normal'] as const
type PaddingCellule = (typeof PADDINGS_CELLULE)[number]
export const ALIGNEMENTS_VERTICAUX_CELLULE = ['top', 'middle', 'bottom'] as const
type AlignementVerticalCellule = (typeof ALIGNEMENTS_VERTICAUX_CELLULE)[number]
export const ALIGNEMENTS_TEXTE = ['left', 'center', 'right', 'justify'] as const
/** L'échelle fermée des interlignes posables sur un paragraphe (#1400) ; absent = hérité. */
export const INTERLIGNES = ['1', '1.15', '1.3', '1.5', '2'] as const
export const ALIGNEMENTS_IMAGE = ['full', 'half', 'third'] as const
export const LARGEURS_FIGURE = ['full', 'two-thirds', 'half', 'third'] as const
export type LargeurFigure = (typeof LARGEURS_FIGURE)[number]
/**
 * La fraction de la colonne que chaque catégorie de largeur de Figure occupe
 * dans son Format — UNE seule loi, dérivée de `LARGEURS_FIGURE` (même ordre) :
 * la page (`FigureNodeView`, lecteur `DocumentRenderer`) et la toile de
 * l'Éditeur (`dialogue/toile.ts`) la lisent, jamais une copie locale.
 */
const FRACTIONS_LARGEUR_PAR_POSITION: readonly number[] = [1, 2 / 3, 1 / 2, 1 / 3]
export const FRACTIONS_LARGEUR_FIGURE: Readonly<Record<LargeurFigure, number>> =
  Object.fromEntries(LARGEURS_FIGURE.map((largeur, index) => [largeur, FRACTIONS_LARGEUR_PAR_POSITION[index] ?? 1])) as Record<LargeurFigure, number>
/** La fraction de colonne d'une catégorie de largeur de Figure. */
export function fractionLargeurFigure(largeur: LargeurFigure): number {
  return FRACTIONS_LARGEUR_FIGURE[largeur]
}
/**
 * La largeur d'une Figure en pourcentage de sa colonne (la page et le
 * lecteur), aux VALEURS HISTORIQUES exactes (`33%`, `66.666%`) : le partage
 * de la loi (revue round 6) ne doit pas changer la mise en page rendue.
 * Dérivée de `LARGEURS_FIGURE`, même ordre que les fractions.
 */
const POURCENTAGES_LARGEUR_PAR_POSITION: readonly string[] = ['100%', '66.666%', '50%', '33%']
export const POURCENTAGES_LARGEUR_FIGURE: Readonly<Record<LargeurFigure, string>> =
  Object.fromEntries(LARGEURS_FIGURE.map((largeur, index) => [largeur, POURCENTAGES_LARGEUR_PAR_POSITION[index] ?? '100%'])) as Record<LargeurFigure, string>
/** Le pourcentage de colonne d'une catégorie de largeur de Figure, tel que rendu en page. */
export function pourcentageLargeurFigure(largeur: LargeurFigure): string {
  return POURCENTAGES_LARGEUR_FIGURE[largeur]
}
export const ALIGNEMENTS_FIGURE = ['left', 'center', 'right'] as const
export type AlignementFigure = (typeof ALIGNEMENTS_FIGURE)[number]
export const HAUTEURS_FIGURE = ['compact', 'normal', 'tall'] as const
export type HauteurFigure = (typeof HAUTEURS_FIGURE)[number]
/** Les valeurs d'un attribut de Figure neuf, propriétaire unique (#1608). */
export const LARGEUR_FIGURE_DEFAUT: LargeurFigure = 'full'
export const ALIGNEMENT_FIGURE_DEFAUT: AlignementFigure = 'left'
export const HAUTEUR_FIGURE_DEFAUT: HauteurFigure = 'normal'
type AlignementImage = (typeof ALIGNEMENTS_IMAGE)[number]

export const ATTRS_CELLULE = ['colspan', 'rowspan', 'colwidth', 'background', 'borderTop', 'borderRight', 'borderBottom', 'borderLeft', 'borderColor', 'borderWidth', 'padding', 'verticalAlign'] as const

interface CelluleAttrs {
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

/** Bornes partagées par la sérialisation, le parsing HTML et la validation des cellules. */
export const BORDURE_CELLULE_MIN = 1
export const BORDURE_CELLULE_MAX = 3
export const GROUPE_ID_LONGUEUR_MAX = 120
export const CLE_LEGENDE_LONGUEUR_MAX = 500

/** Style de padding sérialisé (`styleDeCellule`) relu en valeur du schéma : inverse de l'écriture. */
export function paddingCelluleDepuisStyle(valeur: string): PaddingCellule {
  const v = valeur.trim()
  if (v === '0' || v === '0px') return 'none'
  if (v.includes('--space-1') || v === '4px') return 'small'
  return 'normal'
}

export function styleDeCellule(attrs: Record<string, unknown>): string {
  const a = { ...DEFAUTS_CELLULE, ...attrs } as CelluleAttrs
  const parts: string[] = []
  if (a.background) parts.push(`background-color: ${String(a.background)}`)
  const bc = (a.borderColor as string) || 'var(--cahier-encadre-bordure, var(--editorial-page-border-color))'
  const bw = `${Math.min(BORDURE_CELLULE_MAX, Math.max(BORDURE_CELLULE_MIN, Number(a.borderWidth) || BORDURE_CELLULE_MIN))}px`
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

/** Le choix de source par territoire / par indicateur (#1539). */
const isColourSourceChoice = (value: unknown): boolean => {
  if (!isRecord(value) || !hasOnlyKeys(value, ['kind', 'par'])) return false
  return value.kind === 'source' && (value.par === 'territoire' || value.par === 'cellule')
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

/* ------------------------------------------------- filtre de population (#1654) */

/**
 * Le filtre de population stocké (#1654, ADR-0060 décision 2) : une
 * expression sur les lettres de la liste des Conditions du Cahier — forme
 * fermée, texte seul. La validité de l'expression tapée n'est PAS un refus
 * de schéma : une expression invalide se charge et la Figure montre son
 * erreur, jamais des données non filtrées. L'ancien format (conditions
 * par lettre dans la figure) est refusé ici, sans conversion (décision 9) ;
 * les Conditions elles-mêmes sont validées au niveau du Cahier
 * (`regles/validation.ts`, `listeConditionsInvalidePath`).
 */
const validateFiltreExpression = (value: unknown, path: string): string | null => {
  if (typeof value !== 'string' || value.length > 500) return path
  return null
}

export function figureSpecInvalidPath(value: unknown): string | null {
  if (!isRecord(value)) return 'figure'
  if (!hasOnlyKeys(value, ['prereglage', 'mark', 'rows', 'encodings', 'display', 'texts', 'alignments', 'colours', 'axes', 'spacing', 'bars', 'courbe', 'anneau', 'reperes', 'filtre'])) return 'figure'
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
  if (encodings.colour !== undefined && !isFigureCell(encodings.colour) && !isColourReference(encodings.colour) && !isColourSourceChoice(encodings.colour)) {
    return 'figure.encodings.colour'
  }
  // Contraintes propres à la marque (part, encodages, repères) : délégation à la facette de persistance.
  const facetPersistance = descripteurPersistancePourValidation(value.mark as FigureMark)
  const errMarque = facetPersistance.validerSpec(value, encodings, {
    isRecord,
    hasOnlyKeys,
    isFigureCell,
    isTerritoryBinding,
    isFigureAlpha,
    validateFiltreExpression,
    validateRepereObject,
    validateReperesObject,
  })
  if (errMarque) return errMarque
  // Les drapeaux de texte ont disparu (#1607) : la présence des nœuds fait foi.
  // Il ne reste que les drapeaux de dessin (points, names).
  const display = value.display
  if (!isRecord(display) ||
      !hasOnlyKeys(display, ['points', 'names']) ||
      (display.points !== undefined && typeof display.points !== 'boolean') ||
      (display.names !== undefined && typeof display.names !== 'boolean')) {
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
  if (value.axes !== undefined) {
    const err = axesPresentationInvalidPath(value.axes)
    if (err) return `figure.${err}`
  }
  if (value.spacing !== undefined) {
    const err = espacementInvalidPath(value.spacing)
    if (err) return `figure.${err}`
  }
  if (value.filtre !== undefined) {
    const err = validateFiltreExpression(value.filtre, 'figure.filtre')
    if (err) return err
  }
  return null
}

/* ------------------------------------------------------- document validation */

function invalid(path: string): string { return path }

/**
 * Un href de lien ordinaire (#1279) : interne absolu, ancre, http(s) ou
 * mailto — jamais de schéma exécutable, jamais de relatif ambigu. Le rendu
 * décide ensuite si le contexte a le droit de le montrer.
 */
const isLinkHref = (value: unknown): boolean => {
  if (typeof value !== 'string' || value.length === 0 || value.length > 2048) return false
  if (/[\s\u0000-\u001F\u007F]/.test(value)) return false
  if (value.startsWith('/')) return !value.startsWith('//')
  if (value.startsWith('#')) return value.length > 1
  return /^(https?|mailto):/i.test(value)
}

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
    if (mark.type === 'link') {
      if (!hasOnlyKeys(mark, ['type', 'attrs'])) return invalid(`${path}.marks[${i}]`)
      if (!isRecord(mark.attrs) || !hasOnlyKeys(mark.attrs, ['href'])) return invalid(`${path}.marks[${i}].attrs`)
      if (!isLinkHref(mark.attrs.href)) return invalid(`${path}.marks[${i}].attrs.href`)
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
    if (typeof attrs.borderWidth !== 'number' || !Number.isFinite(attrs.borderWidth) || attrs.borderWidth < BORDURE_CELLULE_MIN || attrs.borderWidth > BORDURE_CELLULE_MAX) return invalid(`${path}.attrs.borderWidth`)
  }
  if (attrs.padding !== undefined && (typeof attrs.padding !== 'string' || !PADDINGS.has(attrs.padding))) return invalid(`${path}.attrs.padding`)
  if (attrs.verticalAlign !== undefined && (typeof attrs.verticalAlign !== 'string' || !VALIGNS.has(attrs.verticalAlign))) return invalid(`${path}.attrs.verticalAlign`)
  return null
}

function validateLegendEntryNode(node: Record<string, unknown>, path: string): string | null {
  if (!hasOnlyKeys(node, ['type', 'attrs', 'content'])) return invalid(path)
  if (!isRecord(node.attrs) || !hasOnlyKeys(node.attrs, ATTRS_ENTREE_LEGENDE_FIGURE)) return invalid(`${path}.attrs`)
  if (typeof node.attrs.key !== 'string' || node.attrs.key.trim() === '' || node.attrs.key.length > CLE_LEGENDE_LONGUEUR_MAX) return invalid(`${path}.attrs.key`)
  if (node.attrs.auto !== undefined && typeof node.attrs.auto !== 'boolean') return invalid(`${path}.attrs.auto`)
  if (node.content === undefined) return null
  return validateInlineNodes(node.content, `${path}.content`)
}

function validateGroupNameNode(node: Record<string, unknown>, path: string): string | null {
  if (!hasOnlyKeys(node, ['type', 'attrs', 'content'])) return invalid(path)
  if (!isRecord(node.attrs) || !hasOnlyKeys(node.attrs, ATTRS_NOM_GROUPE_FIGURE)) return invalid(`${path}.attrs`)
  if (typeof node.attrs.groupeId !== 'string' || node.attrs.groupeId.trim() === '' || node.attrs.groupeId.length > GROUPE_ID_LONGUEUR_MAX) {
    return invalid(`${path}.attrs.groupeId`)
  }
  if (node.attrs.auto !== undefined && typeof node.attrs.auto !== 'boolean') return invalid(`${path}.attrs.auto`)
  if (node.content === undefined) return null
  return validateInlineNodes(node.content, `${path}.content`)
}

function validateGroupNamesNode(node: Record<string, unknown>, path: string): string | null {
  if (!hasOnlyKeys(node, ['type', 'attrs', 'content'])) return invalid(path)
  if (node.attrs !== undefined && node.attrs !== null && (!isRecord(node.attrs) || !hasOnlyKeys(node.attrs, []))) {
    return invalid(`${path}.attrs`)
  }
  if (node.content === undefined) return null
  if (!Array.isArray(node.content)) return invalid(`${path}.content`)
  const ids = new Set<string>()
  for (let i = 0; i < node.content.length; i++) {
    const child = node.content[i]
    const p = `${path}.content[${i}]`
    if (!isRecord(child) || child.type !== NOM_NOEUD_NOM_GROUPE_FIGURE) return invalid(`${p}.type`)
    const err = validateGroupNameNode(child, p)
    if (err) return err
    const id = String((child.attrs as Record<string, unknown>).groupeId)
    if (ids.has(id)) return invalid(`${p}.attrs.groupeId`)
    ids.add(id)
  }
  return null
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
  // Content: absent (legacy v3, migrated on open) or any ordered subset of
  // the figure content nodes (#1607) — figureTitle, figureSubtitle,
  // figureAxisX, figureAxisY, figureGroupNames, figureLegend, figureSource —
  // each at most once, in that order. An empty content is valid (Figure nue).
  if (node.content === undefined) return null
  if (!Array.isArray(node.content)) return invalid(`${path}.content`)
  const ordre = ORDRE_NOEUDS_CONTENU_FIGURE as readonly string[]
  let dernierRang = -1
  for (const child of node.content) {
    const type = isRecord(child) && typeof child.type === 'string' ? child.type : null
    const rang = type === null ? -1 : ordre.indexOf(type)
    if (rang <= dernierRang) return invalid(`${path}.content`)
    dernierRang = rang
  }
  for (let i = 0; i < node.content.length; i++) {
    const child = node.content[i]
    const p = `${path}.content[${i}]`
    if (!isRecord(child) || typeof child.type !== 'string') return invalid(p)
    if (child.type === NOM_NOEUD_GROUPES_NOM_FIGURE) {
      const childErr = validateGroupNamesNode(child, p)
      if (childErr) return childErr
      continue
    }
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

/**
 * Un bloc du document (#1657) : `allowChoix` n'est vrai qu'au niveau racine
 * d'une Page — un Choix ne vit jamais dans une Branche (un niveau), ni dans
 * une cellule de tableau (`validateCellBlock` ne le connaît pas), ni dans un
 * item de liste (`validateListItem` ne connaît que paragraphes et listes).
 */
function validateDocBlock(node: Record<string, unknown>, path: string, ancetres: readonly string[]): string | null {
  switch (node.type) {
    case 'paragraph': return validateParagraph(node, path)
    case 'heading': return validateHeading(node, path)
    case 'bulletList':
    case 'orderedList': return validateList(node, path)
    case 'table': return validateTable(node, path)
    case 'figure': return validateFigureNode(node, path)
    case 'image': return validateImageNode(node, path)
    case NOM_NOEUD_CHOIX: return choixPeutVivreIci(ancetres) ? validateChoixNode(node, path, ancetres) : invalid(`${path}.type`)
    default: return invalid(`${path}.type`)
  }
}

/**
 * Une Branche de Choix (#1657, ADR-0059 décision 5, ADR-0060 décisions 1–2) :
 * attributs fermés `nom` (optionnel) et `expression` sur les lettres de la
 * liste du Cahier — absent ≡ `null` (l'éditeur matérialise les défauts).
 * Hors « Sinon », expression absente ou vide = Branche incomplète, jamais
 * Oui (licite ici ; `parseCahier` la lit sur la liste). « Sinon » (dernière)
 * ne porte aucune expression, même vide. Le contenu peut être vide — toute
 * Branche peut l'être — ou absent ; sinon, des blocs de Page sans Choix.
 * La lisibilité de l'expression sur la liste se juge au niveau du Cahier
 * (`regles/validation.ts`, même loi que la Règle de Page).
 */
function validateBrancheNode(
  node: Record<string, unknown>,
  path: string,
  options: { sinon: boolean; ancetres: readonly string[] },
): string | null {
  if (!hasOnlyKeys(node, ['type', 'attrs', 'content'])) return invalid(path)
  if (node.attrs !== undefined) {
    if (!isRecord(node.attrs) || !hasOnlyKeys(node.attrs, ['nom', 'expression'])) return invalid(`${path}.attrs`)
    const nom = node.attrs.nom
    if (nom !== undefined && nom !== null && (typeof nom !== 'string' || nom.length > BRANCHE_NOM_LONGUEUR_MAX)) {
      return invalid(`${path}.attrs.nom`)
    }
    const expression = node.attrs.expression
    if (options.sinon) {
      if (expression !== undefined && expression !== null) return invalid(`${path}.attrs.expression`)
    } else if (expression !== undefined && expression !== null
      && (typeof expression !== 'string' || expression.length > BRANCHE_EXPRESSION_LONGUEUR_MAX)) {
      return invalid(`${path}.attrs.expression`)
    }
  }
  if (node.content === undefined) return null
  if (!Array.isArray(node.content)) return invalid(`${path}.content`)
  for (let i = 0; i < node.content.length; i++) {
    const child = node.content[i]
    const p = `${path}.content[${i}]`
    if (!isRecord(child) || typeof child.type !== 'string') return invalid(p)
    const err = validateDocBlock(child, p, [...options.ancetres, NOM_NOEUD_BRANCHE])
    if (err) return err
  }
  return null
}

/**
 * Un Choix (#1657) : Branches ordonnées, au moins deux (la dernière est
 * « Sinon »). Aucun attribut stocké ne voyage sur le nœud : les expressions
 * se lisent sur la liste des Conditions du Cahier, et la référence de
 * presse-papiers (`conditionsRef`) n'existe que sur le fragment sérialisé
 * au presse-papiers, jamais dans le document stocké (retirée à l'émission).
 */
function validateChoixNode(node: Record<string, unknown>, path: string, ancetres: readonly string[]): string | null {
  if (!hasOnlyKeys(node, ['type', 'attrs', 'content'])) return invalid(path)
  if (node.attrs !== undefined) {
    if (!isRecord(node.attrs) || !hasOnlyKeys(node.attrs, [])) return invalid(`${path}.attrs`)
  }
  if (!Array.isArray(node.content) || node.content.length < 2) return invalid(`${path}.content`)
  for (let i = 0; i < node.content.length; i++) {
    const child = node.content[i]
    const p = `${path}.content[${i}]`
    if (!isRecord(child) || child.type !== NOM_NOEUD_BRANCHE) return invalid(p)
    const err = validateBrancheNode(child, p, { sinon: i === node.content.length - 1, ancetres: [...ancetres, NOM_NOEUD_CHOIX] })
    if (err) return err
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
    const err = validateDocBlock(node, p, ['doc'])
    if (err) return err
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
