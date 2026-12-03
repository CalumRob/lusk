import { THEMES_CANONIQUES } from '@/payload/types'
import type { Payload, Theme } from '@/payload/types'

import { sousGroupesFiche } from '@/fiche/content/ficheGrammar'
import { SOURCES_LABEL } from '@/cahier/content'
import {
  CAHIER_ANCHOR_URL_KEY, CAHIER_PAGE_URL_KEY, CAHIER_SECTION_PREFIX, CAHIER_SOURCES_ENTRY_ID,
} from '@/cahier/keys'
import {
  CAHIER_ANCRE_SOURCES, ancreDePage, lireFragmentCahier, pageDAncre,
} from '@/cahier/pageFragment'

/** One navigable entry in the Cahier's continuous spine. */
export interface CahierPaginationEntry {
  key: string
  label: string
  page: number | null
  anchor: string
}

/** Presentation-only pagination for a Cahier surface. */
export interface CahierPagination {
  currentPage: number
  totalPages: number
  entries: readonly CahierPaginationEntry[]
}

/** The page-sequencing fields shared by each theme's Cahier content. */
export interface CahierPaginationContent {
  theme: Theme
  units: readonly { key: string; label: string }[]
}

/**
 * Resolve the Cahier page sequence for the rendered units. The sequence is
 * deliberately kept outside ThemeContent: it is a layout concern, not a
 * semantic claim. Page order/count come from the shared app-owned fiche
 * grammar across all six themes, never from producer subgroup counts. The
 * default keeps the original isolated first-unit presentation; callers
 * rendering all units of the current theme opt in while retaining the global
 * spine's page numbers.
 */
export function cahierPaginationFor(
  _payload: Payload,
  content: CahierPaginationContent,
  renderAllUnits = false,
): CahierPagination {
  const currentTheme = content.theme
  const currentUnits = renderAllUnits
    ? [...content.units]
    : content.units[0]
      ? [content.units[0]]
      : []
  const currentSubgroups = sousGroupesFiche(currentTheme)
  const firstUnit = currentUnits[0]
  const currentIndex = firstUnit
    ? currentSubgroups.findIndex((subgroup) => subgroup.key === firstUnit.key)
    : -1

  const currentThemeIndex = THEMES_CANONIQUES.indexOf(currentTheme)
  const offset = THEMES_CANONIQUES.slice(0, currentThemeIndex).reduce(
    (total, theme) => total + sousGroupesFiche(theme).length,
    0,
  )
  const grammarPageCount = THEMES_CANONIQUES.reduce(
    (total, theme) => total + sousGroupesFiche(theme).length,
    0,
  )
  const totalPages = Math.max(grammarPageCount, currentUnits.length, 1)
  const currentPage = Math.max(1, offset + Math.max(0, currentIndex) + 1)
  const entries: CahierPaginationEntry[] = currentUnits.map((unit, index) => ({
    key: unit.key,
    label: unit.label,
    page: currentPage + index,
    anchor: ancreDePage(unit.key),
  }))

  entries.push({
    key: CAHIER_SOURCES_ENTRY_ID,
    label: SOURCES_LABEL,
    page: null,
    anchor: CAHIER_ANCRE_SOURCES,
  })

  return { currentPage, totalPages, entries }
}

/* -------------------------------------- Une Page à la fois (#1286) */

/** The rendered content of one Cahier Page (what selection resolves against). */
export interface CahierPageUnit {
  key: string
  sections: readonly { key: string }[]
}

export interface CahierPageSelection {
  /** `CahierPaginationEntry.key`, or `CAHIER_SOURCES_ENTRY_ID` for the Sources part. */
  key: string
  /** Element id to scroll to inside the Page, when the URL asks for one. */
  cible?: string
}

/** Le premier Page (jamais la partie Sources) quand rien n'est sélectionné. */
export function premierePageKey(pagination: CahierPagination, units: readonly CahierPageUnit[]): string {
  const first = pagination.entries.find((entry) => entry.key !== CAHIER_SOURCES_ENTRY_ID)?.key
  return first ?? units[0]?.key ?? pagination.entries[0]?.key ?? ''
}

/**
 * One Page at a time (#1286): resolve a URL hash to the selected Page.
 *
 * A thin projection of `lireFragmentCahier`: canonical
 * `#p=<page-key>[&a=<anchor-id>]` wins; `p=sources` selects the Sources part.
 * Without it, a bare in-page anchor names its target: a Page anchor
 * (`#<subgroup>`, `#figure-<subgroup>`, page-1 `figure-lecture`,
 * `#figure-sources`, `#sources`) selects that Page; `#section-<section>` (or a
 * bare section key) selects the Page whose content renders that section and
 * keeps the anchor as scroll target. Anything unresolvable falls back to the
 * first Page. No backward compatibility is owed to earlier URL shapes.
 */
export function resoudreSelectionPage(
  hash: string | undefined,
  pagination: CahierPagination,
  units: readonly CahierPageUnit[],
): CahierPageSelection {
  const lu = lireFragmentCahier(hash)
  const fallback = premierePageKey(pagination, units)

  const entreePour = (key: string): CahierPaginationEntry | undefined =>
    pagination.entries.find((entry) => entry.key === key)
  const sectionPour = (sectionKey: string, cible: string | null): CahierPageSelection | null => {
    const owner = units.find((unit) => unit.sections.some((section) => section.key === sectionKey))
    if (!owner || (owner.key !== CAHIER_SOURCES_ENTRY_ID && !entreePour(owner.key))) return null
    return { key: owner.key, cible: cible ?? `${CAHIER_SECTION_PREFIX}${sectionKey}` }
  }
  const sourcesPour = (cible: string | null): CahierPageSelection => ({
    key: CAHIER_SOURCES_ENTRY_ID,
    cible: cible ?? entreePour(CAHIER_SOURCES_ENTRY_ID)?.anchor,
  })

  if (lu.page !== null) {
    // Canonical `#p=sources` without `&a=` names only the part; a bare
    // `#figure-sources` also carries its scroll target.
    if (lu.page === CAHIER_SOURCES_ENTRY_ID) {
      return lu.cible ? { key: CAHIER_SOURCES_ENTRY_ID, cible: lu.cible } : { key: CAHIER_SOURCES_ENTRY_ID }
    }
    if (entreePour(lu.page)) return { key: lu.page, cible: lu.cible ?? undefined }
    // `p` may itself name an anchor or a section (canonicalised on write).
    const page = pageDAncre(lu.page)
    if (entreePour(page)) return { key: page, cible: lu.cible ?? entreePour(page)?.anchor }
    const sectionKey = lu.page.startsWith(CAHIER_SECTION_PREFIX)
      ? lu.page.slice(CAHIER_SECTION_PREFIX.length)
      : lu.page
    // An unknown `#p=` falls back to the first Page and drops `a=`: scrolling to
    // a target that does not exist in the rendered Page would scroll to nothing.
    return sectionPour(sectionKey, lu.cible) ?? { key: fallback }
  }

  if (lu.sources) return sourcesPour(lu.cible)

  if (lu.pageAncre) {
    const entree = entreePour(lu.pageAncre)
    if (entree) return { key: lu.pageAncre, cible: entree.anchor }
  }
  if (lu.sectionAncre) {
    const selection = sectionPour(lu.sectionAncre, lu.cible)
    if (selection) return selection
  }
  return { key: fallback }
}

/** The canonical `#p=…` fragment for a selection (round-trips `resoudreSelectionPage`). */
export function fragmentPageCanonique(selection: CahierPageSelection): string {
  const params = new URLSearchParams()
  params.set(CAHIER_PAGE_URL_KEY, selection.key)
  if (selection.cible) params.set(CAHIER_ANCHOR_URL_KEY, selection.cible)
  return `#${params.toString()}`
}
