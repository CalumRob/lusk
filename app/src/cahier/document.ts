/**
 * Le document Cahier (ADR-0051, #1271) — Pages → Rangées → Blocs.
 *
 * Module pur : aucun Vue, aucune I/O, aucune valeur dérivée. Il possède la
 * forme que toutes les tranches suivantes étendent (figures, Sélecteurs,
 * Images, Encadrés, Formats) et sert au stockage sur l'appareil, au fragment
 * d'URL et, plus tard, aux fichiers du dépôt. Une version inconnue est
 * refusée par son nom ; un document invalide nomme le champ fautif, jamais
 * un demi-document.
 *
 * Une Rangée porte une à trois colonnes (le passage à plusieurs colonnes est
 * #1273) ; cette tranche n'en crée qu'une. La page Sources ne fait pas partie
 * du document : elle est rendue après lui et ne peut donc pas être retirée.
 */

export const CAHIER_SCHEMA_VERSION = 1 as const

export const DEFAULT_CAHIER_TITLE = 'Cahier sans titre'
export const DEFAULT_PAGE_TITLE = 'Page sans titre'

/** Un Bloc de texte : le sous-ensemble Markdown sûr de l'Atelier. */
export interface TextBloc {
  kind: 'text'
  id: string
  markdown: string
}

/** Tous les Blocs de cette version. La grammaire Figure arrive en #1272. */
export type CahierBloc = TextBloc

export interface CahierColonne {
  blocs: CahierBloc[]
}

/** Une Rangée : une à trois colonnes empilant des Blocs. */
export interface CahierRangee {
  id: string
  colonnes: CahierColonne[]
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

const MAX_COLONNES = 3

/** Identité opaque d'une entité du document ; le préfixe la rend lisible. */
export function newCahierId(prefix: 'cahier' | 'page' | 'rangee' | 'bloc'): string {
  return `${prefix}-${crypto.randomUUID()}`
}

export function emptyPage(id: string = newCahierId('page'), title: string = DEFAULT_PAGE_TITLE): CahierPage {
  return { id, title, rangees: [] }
}

export function emptyCahier(id: string = newCahierId('cahier'), title: string = DEFAULT_CAHIER_TITLE): Cahier {
  return {
    schemaVersion: CAHIER_SCHEMA_VERSION,
    id,
    title,
    pages: [emptyPage()],
  }
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

const hasOnlyKeys = (value: Record<string, unknown>, allowed: readonly string[]): boolean => {
  const permitted = new Set(allowed)
  return Object.keys(value).every((key) => permitted.has(key))
}

const invalid = (detail: string): CahierValidation => ({ ok: false, rejection: 'invalid', detail })

const isId = (value: unknown): value is string => typeof value === 'string' && value.length > 0

/**
 * Valide un document venu de l'appareil, d'un fragment ou d'un fichier.
 *
 * - Une version différente de `CAHIER_SCHEMA_VERSION` est refusée en tant que
 *   `unknown-version` (le champ `schemaVersion` est nommé).
 * - Toute autre erreur est `invalid` et `detail` porte le chemin du champ
 *   fautif (`pages[0].rangees[0].colonnes[0].blocs[0].markdown`, …).
 * - Les identifiants sont uniques par famille (une Page, une Rangée, un Bloc).
 */
export function parseCahier(value: unknown): CahierValidation {
  if (!isRecord(value)) return invalid('cahier')
  if (!('schemaVersion' in value)) return invalid('schemaVersion')
  if (value.schemaVersion !== CAHIER_SCHEMA_VERSION) {
    return { ok: false, rejection: 'unknown-version', detail: 'schemaVersion' }
  }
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

    for (const [rangeeIndex, rawRangee] of rawPage.rangees.entries()) {
      const rangeePath = `${pagePath}.rangees[${rangeeIndex}]`
      if (!isRecord(rawRangee) || !hasOnlyKeys(rawRangee, ['id', 'colonnes'])) return invalid(rangeePath)
      if (!isId(rawRangee.id)) return invalid(`${rangeePath}.id`)
      if (rangeeIds.has(rawRangee.id)) return invalid(`${rangeePath}.id`)
      rangeeIds.add(rawRangee.id)
      if (!Array.isArray(rawRangee.colonnes)) return invalid(`${rangeePath}.colonnes`)
      if (rawRangee.colonnes.length === 0 || rawRangee.colonnes.length > MAX_COLONNES) {
        return invalid(`${rangeePath}.colonnes`)
      }

      for (const [colonneIndex, rawColonne] of rawRangee.colonnes.entries()) {
        const colonnePath = `${rangeePath}.colonnes[${colonneIndex}]`
        if (!isRecord(rawColonne) || !hasOnlyKeys(rawColonne, ['blocs'])) return invalid(colonnePath)
        if (!Array.isArray(rawColonne.blocs)) return invalid(`${colonnePath}.blocs`)

        for (const [blocIndex, rawBloc] of rawColonne.blocs.entries()) {
          const blocPath = `${colonnePath}.blocs[${blocIndex}]`
          if (!isRecord(rawBloc) || !hasOnlyKeys(rawBloc, ['kind', 'id', 'markdown'])) return invalid(blocPath)
          if (rawBloc.kind !== 'text') return invalid(`${blocPath}.kind`)
          if (!isId(rawBloc.id)) return invalid(`${blocPath}.id`)
          if (blocIds.has(rawBloc.id)) return invalid(`${blocPath}.id`)
          blocIds.add(rawBloc.id)
          if (typeof rawBloc.markdown !== 'string') return invalid(`${blocPath}.markdown`)
        }
      }
    }
  }

  return { ok: true, cahier: value as unknown as Cahier }
}

export function pageHasBlocs(page: CahierPage): boolean {
  return page.rangees.some((rangee) => rangee.colonnes.some((colonne) => colonne.blocs.length > 0))
}
