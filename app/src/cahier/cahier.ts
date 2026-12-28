/**
 * Le Cahier (ADR-0051, ADR-0052) — Pages, chacune un document.
 *
 * Module pur : aucun Vue, aucune I/O, aucune valeur dérivée. Le corps d'une
 * Page est le JSON du document de l'éditeur, sous le schéma Lusk fermé
 * (`document.ts`). L'enveloppe (version, id, titre, Pages) appartient à ce
 * module ; le contenu appartient au schéma du document.
 *
 * Une version inconnue est refusée par son nom ; un Cahier invalide nomme le
 * champ fautif, jamais un demi-Cahier. Les versions 1 et 2 (Pages → Rangées →
 * Blocs) sont converties une fois, à l'ouverture, par `conversion.ts`.
 */

import { isRecord } from '@/payload/semanticRows'
import { lireSelectionCanonique, type SelectionComparaison } from '@/fiche/comparisonContext'
import { randomUuid } from '@/uuid'

import { DEFAULT_CAHIER_TITLE, DEFAULT_PAGE_TITLE } from './content'
import { CAHIER_SCHEMA_VERSION, documentHasSources, documentFigures, documentInvalidPath, emptyDocument, type CahierDocument } from './document'
import { convertLegacyCahier, parseLegacyV1V2, upgradeV3FigureNodes } from './conversion'
import type { CahierFigureSpec } from './figure/types'
import { regleSpecInvalidePath } from './regles/validation'
import type { RegleSpecData } from './regles/types'

export { CAHIER_SCHEMA_VERSION }
export type { CahierDocument }

export interface CahierPage {
  id: string
  title: string
  document: CahierDocument
  /**
   * La Règle de Page (#1631, ADR-0059 §6) : absente = la Page paraît partout ;
   * présente, la Page est absente — sommaire, pagination, Aperçu, chaque
   * Format — là où elle n'est pas Oui pour le territoire. Forme fermée
   * ADR-0052 (`regles/validation.ts`), même enveloppe que le Filtre.
   */
  regle?: RegleSpecData
}

export interface CahierTerritoire {
  type: 'commune' | 'epci' | 'departement' | 'region'
  id: string
  nom?: string
}

/**
 * La forme de référence d'une copie ouverte depuis le dépôt (#1279) :
 * l'identité de contenu du fichier publié, jamais son contenu copié.
 * Un Cahier en référence n'a pas de Pages ; la première édition le
 * matérialise (voir `publication.ts`).
 */
export interface ReferencePubliee {
  identite: string
}

export interface Cahier {
  schemaVersion: typeof CAHIER_SCHEMA_VERSION
  id: string
  title: string
  pages: CahierPage[]
  /** Le territoire auquel ce Cahier s'applique ; absent = ouvert. */
  territoire?: CahierTerritoire | null
  /** La sélection de comparaison (état URL), portée par l'en-tête. */
  comparaison?: SelectionComparaison
  /** La référence au fichier publié dont ce Cahier est la copie (#1279). */
  reference?: ReferencePubliee
}

type CahierRejection = 'unknown-version' | 'invalid'

type CahierValidation =
  | { ok: true; cahier: Cahier }
  | { ok: false; rejection: CahierRejection; detail: string }

function newCahierId(prefix: 'cahier' | 'page' | 'rangee' | 'colonne' | 'bloc' | 'encadre'): string {
  return `${prefix}-${randomUuid()}`
}

export function emptyPage(
  id: string = newCahierId('page'),
  title: string = DEFAULT_PAGE_TITLE,
): CahierPage {
  return { id, title, document: emptyDocument() }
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
    territoire: null,
    comparaison: { etat: 'defaut' },
  }
}

const hasOnlyKeys = (value: Record<string, unknown>, allowed: readonly string[]): boolean => {
  const permitted = new Set(allowed)
  return Object.keys(value).every((key) => permitted.has(key))
}
const invalid = (detail: string): CahierValidation => ({ ok: false, rejection: 'invalid', detail })
const isId = (value: unknown): value is string => typeof value === 'string' && value.length > 0

/**
 * Valide un Cahier venu de l'appareil, d'un fragment ou d'un fichier.
 *
 * - Les versions 1 et 2 sont converties vers la forme courante (v3) avant
 *   validation du document ; toute autre version est refusée en `unknown-version`.
 * - Toute autre erreur est `invalid` et `detail` porte le chemin du champ fautif.
 * - Les identifiants sont uniques par famille (Pages).
 */
export function parseCahier(valeur: unknown): CahierValidation {
  if (!isRecord(valeur)) return invalid('cahier')
  if (!('schemaVersion' in valeur)) return invalid('schemaVersion')
  if (valeur.schemaVersion === 1 || valeur.schemaVersion === 2) {
    const legacy = parseLegacyV1V2(valeur)
    if (!legacy.ok) return { ok: false, rejection: 'invalid', detail: legacy.detail }
    const converted = convertLegacyCahier(legacy.cahier)
    return parseCahier({ schemaVersion: CAHIER_SCHEMA_VERSION, ...converted })
  }
  if (valeur.schemaVersion !== CAHIER_SCHEMA_VERSION) {
    return { ok: false, rejection: 'unknown-version', detail: 'schemaVersion' }
  }
  if (!hasOnlyKeys(valeur, ['schemaVersion', 'id', 'title', 'pages', 'territoire', 'comparaison', 'reference'])) return invalid('cahier')
  if (!isId(valeur.id)) return invalid('id')
  if (typeof valeur.title !== 'string') return invalid('title')
  if (!Array.isArray(valeur.pages)) return invalid('pages')
  // La référence au dépôt (#1279) : identité non vide, forme fermée. Sans
  // Pages, seul un Cahier en référence est lisible ; avec des Pages, la
  // référence n'a pas de sens (le contenu est déjà là).
  let reference: ReferencePubliee | undefined
  if ('reference' in valeur && valeur.reference !== undefined) {
    const r = valeur.reference
    if (!isRecord(r) || !hasOnlyKeys(r, ['identite'])) return invalid('reference')
    if (!isId(r.identite)) return invalid('reference.identite')
    reference = { identite: r.identite }
  }
  if (valeur.pages.length === 0 && !reference) return invalid('pages')
  if (valeur.pages.length > 0 && reference) return invalid('reference')

  const pageIds = new Set<string>()
  const pages: CahierPage[] = []
  for (const [pageIndex, rawPage] of valeur.pages.entries()) {
    const pagePath = `pages[${pageIndex}]`
    if (!isRecord(rawPage) || !hasOnlyKeys(rawPage, ['id', 'title', 'document', 'regle'])) return invalid(pagePath)
    if (!isId(rawPage.id)) return invalid(`${pagePath}.id`)
    if (pageIds.has(rawPage.id)) return invalid(`${pagePath}.id`)
    pageIds.add(rawPage.id)
    if (typeof rawPage.title !== 'string') return invalid(`${pagePath}.title`)
    const migratedDoc = upgradeV3FigureNodes(rawPage.document as CahierDocument)
    const docErr = documentInvalidPath(migratedDoc)
    if (docErr) return invalid(`${pagePath}.${docErr}`)
    let regle: RegleSpecData | undefined
    if (rawPage.regle !== undefined) {
      const regleErr = regleSpecInvalidePath(rawPage.regle, `${pagePath}.regle`)
      if (regleErr) return invalid(regleErr)
      regle = rawPage.regle as RegleSpecData
    }
    pages.push({ id: rawPage.id, title: rawPage.title, document: migratedDoc as CahierDocument, ...(regle ? { regle } : {}) })
  }
  const cahier: Cahier = { schemaVersion: CAHIER_SCHEMA_VERSION, id: valeur.id, title: valeur.title, pages }
  if (reference) cahier.reference = reference
  if ('territoire' in valeur && valeur.territoire !== undefined && valeur.territoire !== null) {
    const t = valeur.territoire
    if (!isRecord(t) || !hasOnlyKeys(t, ['type', 'id', 'nom'])) return invalid('territoire')
    if (typeof t.type !== 'string' || !['commune','epci','departement','region'].includes(t.type)) return invalid('territoire.type')
    if (!isId(t.id)) return invalid('territoire.id')
    if (t.nom !== undefined && typeof t.nom !== 'string') return invalid('territoire.nom')
    cahier.territoire = { type: t.type as CahierTerritoire['type'], id: t.id, ...(typeof t.nom === 'string' ? { nom: t.nom } : {}) }
  } else if ('territoire' in valeur && valeur.territoire === null) {
    cahier.territoire = null
  }
  if ('comparaison' in valeur && valeur.comparaison !== undefined) {
    // Une valeur invalide retombe sur le contexte par défaut, jamais un demi-état.
    cahier.comparaison = lireSelectionCanonique(valeur.comparaison) ?? { etat: 'defaut' }
  }
  return { ok: true, cahier }
}

export function pageHasContent(page: CahierPage): boolean {
  const doc = page.document
  const content = doc.content
  if (!Array.isArray(content) || content.length === 0) return false
  // A single empty paragraph counts as empty.
  if (content.length === 1) {
    const n = content[0] as Record<string, unknown>
    if (n.type === 'paragraph' && (!Array.isArray(n.content) || n.content.length === 0)) return false
  }
  return true
}

/** Les Figures d'une Page, dans l'ordre de lecture. */
export function pageFigures(page: CahierPage): CahierFigureSpec[] {
  return documentFigures(page.document) as CahierFigureSpec[]
}

/** Les Figures d'un Cahier, toutes Pages confondues. */
export function cahierFigures(cahier: Cahier): CahierFigureSpec[] {
  return cahier.pages.flatMap(pageFigures)
}

/**
 * Les Sources d'un Cahier n'existent que s'il montre au moins une Figure.
 * (Les Images en montreront aussi quand elles existeront.)
 */
export function cahierMontreSources(cahier: Cahier): boolean {
  return cahier.pages.some((page) => documentHasSources(page.document))
}
