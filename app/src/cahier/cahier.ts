/**
 * Le Cahier (ADR-0051, #1271, #1273) — Pages → Rangées → Blocs.
 *
 * Module pur : aucun Vue, aucune I/O, aucune valeur dérivée. Il possède la
 * forme que toutes les tranches suivantes étendent (figures, Sélecteurs,
 * Images, Formats) et sert au stockage sur l'appareil, au fragment d'URL et,
 * plus tard, aux fichiers du dépôt. Une version inconnue est refusée par son
 * nom ; un Cahier invalide nomme le champ fautif, jamais un demi-Cahier.
 *
 * Une Rangée porte une à trois colonnes de largeurs relatives sensibles
 * (`RATIOS_COLONNES`), alignées en haut ou centrées ; un Encadré n'est qu'une
 * identité partagée par des Rangées contiguës, sans titre ni contenu propre.
 * La version 1 (Pages de Blocs de texte à une colonne) est migrée à la
 * lecture : un Cahier enregistré sur un appareil garde son contenu.
 *
 * Depuis #1272, un Bloc peut être une Figure : la grammaire de `./figure`
 * possède sa forme, ce module ne fait que la valider et la ranger.
 *
 * La page Sources ne fait pas partie du Cahier : elle est rendue après lui et
 * ne peut donc pas être retirée.
 */

import { isRecord } from '@/payload/semanticRows'

import { DEFAULT_CAHIER_TITLE, DEFAULT_PAGE_TITLE } from './content'
import {
  FIGURE_ALIGNMENTS, FIGURE_LEVELS, FIGURE_MARKS,
  type FigureLevel, type FigureMark, type CahierFigureSpec,
} from './figure/types'

export const CAHIER_SCHEMA_VERSION = 2 as const

export const MAX_COLONNES = 3

/**
 * Les seules largeurs relatives offertes pour une Rangée : des ratios
 * entiers sensibles, jamais une mesure arbitraire. Une à trois colonnes.
 */
export const RATIOS_COLONNES: Readonly<Record<number, readonly (readonly number[])[]>> = {
  1: [[1]],
  2: [[1, 1], [2, 1], [1, 2]],
  3: [[1, 1, 1], [2, 1, 1], [1, 2, 1], [1, 1, 2]],
}

export function ratioSensible(poids: readonly number[]): boolean {
  if (poids.some((part) => !Number.isInteger(part) || part < 1)) return false
  return (RATIOS_COLONNES[poids.length] ?? []).some((ratio) =>
    ratio.every((part, index) => part === poids[index]))
}

/** Un Bloc de texte : le sous-ensemble Markdown sûr de l'Atelier. */
export interface TextBloc {
  kind: 'text'
  id: string
  markdown: string
}

/** Un Bloc Figure : une Figure décrite par la grammaire, jamais un type codé. */
export interface FigureBloc {
  kind: 'figure'
  id: string
  figure: CahierFigureSpec
}

/** Tous les Blocs de cette version. */
export type CahierBloc = TextBloc | FigureBloc

export interface CahierColonne {
  /** Poids relatif, entier : l'un des ratios de `RATIOS_COLONNES`. */
  poids: number
  blocs: CahierBloc[]
}

export type AlignementRangee = 'haut' | 'centre'

export const ALIGNEMENT_PAR_DEFAUT: AlignementRangee = 'haut'

/** Une colonne neuve : une largeur relative et une pile de Blocs. */
export function colonneInitiale(blocs: CahierBloc[] = [], poids = 1): CahierColonne {
  return { poids, blocs }
}

/** Une Rangée neuve dans sa forme par défaut : une colonne, alignée en haut. */
export function rangeeInitiale(
  blocs: CahierBloc[] = [],
  id: string = newCahierId('rangee'),
): CahierRangee {
  return { id, alignement: ALIGNEMENT_PAR_DEFAUT, colonnes: [colonneInitiale(blocs)] }
}

/** Une Rangée : une à trois colonnes empilant des Blocs. */
export interface CahierRangee {
  id: string
  alignement: AlignementRangee
  colonnes: CahierColonne[]
  /**
   * L'identité de l'Encadré quand la Rangée est dans un. L'Encadré ne porte
   * rien d'autre : des Rangées contiguës qui partagent cette identité sont
   * cadrées ensemble. Absent hors Encadré.
   */
  encadre?: string
}

export interface CahierPage {
  id: string
  title: string
  rangees: CahierRangee[]
}

export interface Cahier {
  schemaVersion: typeof CAHIER_SCHEMA_VERSION
  id: string
  title: string
  pages: CahierPage[]
}

export type CahierRejection = 'unknown-version' | 'invalid'

export type CahierValidation =
  | { ok: true; cahier: Cahier }
  | { ok: false; rejection: CahierRejection; detail: string }

/** Identité opaque d'une entité du Cahier ; le préfixe la rend lisible. */
export function newCahierId(prefix: 'cahier' | 'page' | 'rangee' | 'colonne' | 'bloc' | 'encadre'): string {
  return `${prefix}-${crypto.randomUUID()}`
}

export function emptyPage(
  id: string = newCahierId('page'),
  title: string = DEFAULT_PAGE_TITLE,
): CahierPage {
  return { id, title, rangees: [] }
}

export function emptyCahier(
  id: string = newCahierId('cahier'),
  title: string = DEFAULT_CAHIER_TITLE,
  pageTitle: string = DEFAULT_PAGE_TITLE,
): Cahier {
  return {
    schemaVersion: CAHIER_SCHEMA_VERSION,
    id,
    title,
    pages: [emptyPage(undefined, pageTitle)],
  }
}

const hasOnlyKeys = (value: Record<string, unknown>, allowed: readonly string[]): boolean => {
  const permitted = new Set(allowed)
  return Object.keys(value).every((key) => permitted.has(key))
}

const invalid = (detail: string): CahierValidation => ({ ok: false, rejection: 'invalid', detail })

const isId = (value: unknown): value is string => typeof value === 'string' && value.length > 0

const isFigureCell = (value: unknown): boolean => {
  if (!isRecord(value) || !hasOnlyKeys(value, ['resource', 'coordinates'])) return false
  if (typeof value.resource !== 'string' || value.resource.length === 0) return false
  if (!isRecord(value.coordinates)) return false
  return Object.values(value.coordinates).every((entry) => typeof entry === 'string')
}

/** Le chemin fautif d'une Figure, ou null : jamais de démi-Figure acceptée. */
function figureInvalidPath(value: unknown): string | null {
  if (!isRecord(value)) return 'figure'
  if (!hasOnlyKeys(value, ['prereglage', 'mark', 'rows', 'encodings', 'display', 'texts', 'alignments'])) return 'figure'
  if (typeof value.prereglage !== 'string' || value.prereglage.length === 0) return 'figure.prereglage'
  if (typeof value.mark !== 'string' || !FIGURE_MARKS.includes(value.mark as FigureMark)) return 'figure.mark'

  const rows = value.rows
  if (!isRecord(rows) || !hasOnlyKeys(rows, ['kind', 'level']) || rows.kind !== 'level' ||
      typeof rows.level !== 'string' || !FIGURE_LEVELS.includes(rows.level as FigureLevel)) {
    return 'figure.rows'
  }

  const encodings = value.encodings
  if (!isRecord(encodings) || !hasOnlyKeys(encodings, ['x', 'y', 'size', 'colour'])) return 'figure.encodings'
  for (const encoding of ['x', 'y', 'size', 'colour'] as const) {
    const cell = encodings[encoding]
    if (cell !== undefined && !isFigureCell(cell)) return `figure.encodings.${encoding}`
  }

  const display = value.display
  if (!isRecord(display) ||
      !hasOnlyKeys(display, ['title', 'subtitle', 'axisTitles', 'legend', 'sources']) ||
      !['title', 'axisTitles', 'legend', 'sources'].every((key) => typeof display[key] === 'boolean') ||
      (display.subtitle !== undefined && typeof display.subtitle !== 'boolean')) {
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
  return null
}

/**
 * La version 1 rangeait des Blocs de texte sous une colonne sans largeur. La
 * migration ne devine rien : elle ajoute le poids et l'alignement par défaut.
 * La validation commune refuse ensuite tout le reste.
 */
function migrerDepuisV1(value: Record<string, unknown>): Record<string, unknown> {
  if (!Array.isArray(value.pages)) return value
  const pages = value.pages.map((rawPage) => {
    if (!isRecord(rawPage) || !Array.isArray(rawPage.rangees)) return rawPage
    const rangees = rawPage.rangees.map((rawRangee) => {
      if (!isRecord(rawRangee)) return rawRangee
      const colonnes = Array.isArray(rawRangee.colonnes)
        ? rawRangee.colonnes.map((rawColonne) => (isRecord(rawColonne)
          ? colonneInitiale(rawColonne.blocs as CahierBloc[])
          : rawColonne))
        : rawRangee.colonnes
      return {
        id: rawRangee.id,
        alignement: ALIGNEMENT_PAR_DEFAUT,
        colonnes,
        ...(typeof rawRangee.encadre === 'string' ? { encadre: rawRangee.encadre } : {}),
      }
    })
    return { ...rawPage, rangees }
  })
  return { ...value, schemaVersion: CAHIER_SCHEMA_VERSION, pages }
}

/**
 * Valide un Cahier venu de l'appareil, d'un fragment ou d'un fichier.
 *
 * - La version 1 est migrée vers la forme courante avant validation ; toute
 *   autre version différente de `CAHIER_SCHEMA_VERSION` est refusée en tant
 *   que `unknown-version` (le champ `schemaVersion` est nommé).
 * - Toute autre erreur est `invalid` et `detail` porte le chemin du champ
 *   fautif (`pages[0].rangees[0].colonnes[0].blocs[0].markdown`, …).
 * - Les identifiants sont uniques par famille (une Page, une Rangée, un Bloc).
 * - Une identité d'Encadré ne désigne qu'une suite contiguë de Rangées.
 */
export function parseCahier(valeur: unknown): CahierValidation {
  if (!isRecord(valeur)) return invalid('cahier')
  if (!('schemaVersion' in valeur)) return invalid('schemaVersion')
  if (valeur.schemaVersion !== CAHIER_SCHEMA_VERSION && valeur.schemaVersion !== 1) {
    return { ok: false, rejection: 'unknown-version', detail: 'schemaVersion' }
  }
  const value = valeur.schemaVersion === 1 ? migrerDepuisV1(valeur) : valeur
  if (!hasOnlyKeys(value, ['schemaVersion', 'id', 'title', 'pages'])) return invalid('cahier')
  if (!isId(value.id)) return invalid('id')
  if (typeof value.title !== 'string') return invalid('title')
  if (!Array.isArray(value.pages)) return invalid('pages')
  if (value.pages.length === 0) return invalid('pages')

  const pageIds = new Set<string>()
  const rangeeIds = new Set<string>()
  const blocIds = new Set<string>()

  for (const [pageIndex, rawPage] of value.pages.entries()) {
    const pagePath = `pages[${pageIndex}]`
    if (!isRecord(rawPage) || !hasOnlyKeys(rawPage, ['id', 'title', 'rangees'])) return invalid(pagePath)
    if (!isId(rawPage.id)) return invalid(`${pagePath}.id`)
    if (pageIds.has(rawPage.id)) return invalid(`${pagePath}.id`)
    pageIds.add(rawPage.id)
    if (typeof rawPage.title !== 'string') return invalid(`${pagePath}.title`)
    if (!Array.isArray(rawPage.rangees)) return invalid(`${pagePath}.rangees`)

    const encadresVus = new Set<string>()
    let encadrePrecedent: string | undefined

    for (const [rangeeIndex, rawRangee] of rawPage.rangees.entries()) {
      const rangeePath = `${pagePath}.rangees[${rangeeIndex}]`
      if (!isRecord(rawRangee) || !hasOnlyKeys(rawRangee, ['id', 'alignement', 'colonnes', 'encadre'])) {
        return invalid(rangeePath)
      }
      if (!isId(rawRangee.id)) return invalid(`${rangeePath}.id`)
      if (rangeeIds.has(rawRangee.id)) return invalid(`${rangeePath}.id`)
      rangeeIds.add(rawRangee.id)
      if (rawRangee.alignement !== 'haut' && rawRangee.alignement !== 'centre') {
        return invalid(`${rangeePath}.alignement`)
      }
      if (rawRangee.encadre !== undefined) {
        if (!isId(rawRangee.encadre)) return invalid(`${rangeePath}.encadre`)
        if (rawRangee.encadre !== encadrePrecedent) {
          if (encadresVus.has(rawRangee.encadre)) return invalid(`${rangeePath}.encadre`)
          encadresVus.add(rawRangee.encadre)
        }
        encadrePrecedent = rawRangee.encadre
      } else {
        encadrePrecedent = undefined
      }
      if (!Array.isArray(rawRangee.colonnes)) return invalid(`${rangeePath}.colonnes`)
      if (rawRangee.colonnes.length === 0 || rawRangee.colonnes.length > MAX_COLONNES) {
        return invalid(`${rangeePath}.colonnes`)
      }
      const poidsColonnes: number[] = []

      for (const [colonneIndex, rawColonne] of rawRangee.colonnes.entries()) {
        const colonnePath = `${rangeePath}.colonnes[${colonneIndex}]`
        if (!isRecord(rawColonne) || !hasOnlyKeys(rawColonne, ['poids', 'blocs'])) return invalid(colonnePath)
        if (!Number.isInteger(rawColonne.poids) || (rawColonne.poids as number) < 1) {
          return invalid(`${colonnePath}.poids`)
        }
        poidsColonnes.push(rawColonne.poids as number)
        if (!Array.isArray(rawColonne.blocs)) return invalid(`${colonnePath}.blocs`)

        for (const [blocIndex, rawBloc] of rawColonne.blocs.entries()) {
          const blocPath = `${colonnePath}.blocs[${blocIndex}]`
          if (!isRecord(rawBloc)) return invalid(blocPath)
          if (rawBloc.kind === 'text') {
            if (!hasOnlyKeys(rawBloc, ['kind', 'id', 'markdown'])) return invalid(blocPath)
          } else if (rawBloc.kind === 'figure') {
            if (!hasOnlyKeys(rawBloc, ['kind', 'id', 'figure'])) return invalid(blocPath)
            const cheminFigure = figureInvalidPath(rawBloc.figure)
            if (cheminFigure) return invalid(`${blocPath}.${cheminFigure}`)
          } else {
            return invalid(`${blocPath}.kind`)
          }
          if (!isId(rawBloc.id)) return invalid(`${blocPath}.id`)
          if (blocIds.has(rawBloc.id)) return invalid(`${blocPath}.id`)
          blocIds.add(rawBloc.id)
          if (rawBloc.kind === 'text' && typeof rawBloc.markdown !== 'string') {
            return invalid(`${blocPath}.markdown`)
          }
        }
      }

      if (!ratioSensible(poidsColonnes)) return invalid(`${rangeePath}.colonnes`)
    }
  }

  return { ok: true, cahier: value as unknown as Cahier }
}

export function pageHasBlocs(page: CahierPage): boolean {
  return page.rangees.some((rangee) => rangee.colonnes.some((colonne) => colonne.blocs.length > 0))
}

/** Les Figures d'une Page, dans l'ordre de lecture. */
export function pageFigures(page: CahierPage): CahierFigureSpec[] {
  return page.rangees.flatMap((rangee) => rangee.colonnes.flatMap((colonne) =>
    colonne.blocs.flatMap((bloc) => (bloc.kind === 'figure' ? [bloc.figure] : []))))
}

/** Les Figures d'un Cahier, toutes Pages confondues. */
export function cahierFigures(cahier: Cahier): CahierFigureSpec[] {
  return cahier.pages.flatMap(pageFigures)
}

/** Le nombre de Blocs d'une Page, pour la confirmation de suppression. */
export function pageBlocCount(page: CahierPage): number {
  return page.rangees.reduce(
    (total, rangee) => total + rangee.colonnes.reduce((n, colonne) => n + colonne.blocs.length, 0),
    0,
  )
}

/** Les Blocs qui portent des Cellules, donc une provenance à citer. */
const BLOCS_AVEC_SOURCES = new Set(['figure', 'image'])

/**
 * Les Sources d'un Cahier n'existent que s'il montre au moins une Figure ou
 * une Image ; un Cahier vide ou de textes seulement n'en a pas. La visibilité
 * se dérive des Blocs, jamais d'un drapeau : #1272 ajoute le type de Bloc et
 * cette règle suit sans autre branche.
 */
export function cahierMontreSources(cahier: Cahier): boolean {
  return cahier.pages.some((page) => page.rangees.some((rangee) => rangee.colonnes.some((colonne) =>
    colonne.blocs.some((bloc) => BLOCS_AVEC_SOURCES.has((bloc as { kind: string }).kind)))))
}

/* ------------------------------------------------------- édition des Blocs */

/**
 * L'unique mise à jour immuable d'une Page → Rangée → Colonne → Bloc.
 *
 * Chaque niveau est recopié avec `...` : un champ futur (largeur de colonne,
 * alignement de Rangée, Encadré) survit à l'édition d'un Bloc. Ajouter place
 * le Bloc dans la dernière colonne de la dernière Rangée (ou crée la Rangée) ;
 * remplacer et retirer travaillent par identifiant et élaguent les conteneurs
 * devenus vides.
 */
export type ModificationBlocs =
  | { operation: 'ajouter'; bloc: CahierBloc }
  | { operation: 'remplacer'; bloc: CahierBloc }
  | { operation: 'retirer'; blocId: string }

export function modifierBlocs(cahier: Cahier, pageId: string, modification: ModificationBlocs): Cahier {
  return {
    ...cahier,
    pages: cahier.pages.map((page) =>
      page.id === pageId ? modifierPage(page, modification) : page),
  }
}

function modifierPage(page: CahierPage, modification: ModificationBlocs): CahierPage {
  if (modification.operation === 'ajouter') {
    if (page.rangees.length === 0) {
      return {
        ...page,
        rangees: [rangeeInitiale([modification.bloc])],
      }
    }
    const rangees = page.rangees.map((rangee, index) => {
      if (index !== page.rangees.length - 1) return rangee
      const colonnes = [...rangee.colonnes]
      const derniere = colonnes[colonnes.length - 1] ?? colonneInitiale()
      colonnes[colonnes.length - 1] = { ...derniere, blocs: [...derniere.blocs, modification.bloc] }
      return { ...rangee, colonnes }
    })
    return { ...page, rangees }
  }

  if (modification.operation === 'remplacer') {
    return {
      ...page,
      rangees: page.rangees.map((rangee) => ({
        ...rangee,
        colonnes: rangee.colonnes.map((colonne) => ({
          ...colonne,
          blocs: colonne.blocs.map((bloc) =>
            bloc.id === modification.bloc.id ? modification.bloc : bloc),
        })),
      })),
    }
  }

  return {
    ...page,
    rangees: page.rangees
      .map((rangee) => ({
        ...rangee,
        colonnes: rangee.colonnes
          .map((colonne) => ({
            ...colonne,
            blocs: colonne.blocs.filter((bloc) => bloc.id !== modification.blocId),
          }))
          .filter((colonne) => colonne.blocs.length > 0),
      }))
      .filter((rangee) => rangee.colonnes.length > 0),
  }
}
