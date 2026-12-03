import { THEMES_CANONIQUES } from '@/payload/types'
import type { Payload, Theme } from '@/payload/types'

import { sousGroupesFiche } from '@/fiche/content/ficheGrammar'
import { CAHIER_PAGE_URL_KEY, CAHIER_SOURCES_ENTRY_ID } from '@/cahier/keys'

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

function anchorFor(key: string): string {
  return key === 'acces-aux-services' ? 'figure-lecture' : `figure-${key}`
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
    anchor: anchorFor(unit.key),
  }))

  entries.push({
    key: 'sources',
    label: 'Carnet des sources',
    page: null,
    anchor: 'figure-sources',
  })

  return { currentPage, totalPages, entries }
}

/* -------------------------------------- Une Page à la fois (#1286) */

/** Clé du fragment pour la cible à atteindre dans la Page affichée. */
export const CAHIER_ANCHOR_URL_KEY = 'a'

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

function estPageSources(key: string): boolean {
  return key === CAHIER_SOURCES_ENTRY_ID
}

function paginationEntryFor(pagination: CahierPagination, key: string): CahierPaginationEntry | undefined {
  return pagination.entries.find((entry) => entry.key === key)
}

/** Le premier Page (jamais la partie Sources) quand rien n'est sélectionné. */
export function premierePageKey(pagination: CahierPagination, units: readonly CahierPageUnit[]): string {
  const first = pagination.entries.find((entry) => !estPageSources(entry.key))?.key
  return first ?? units[0]?.key ?? pagination.entries[0]?.key ?? ''
}

/**
 * One Page at a time (#1286): resolve a URL hash to the selected Page.
 *
 * Canonical `#p=<page-key>[&a=<anchor-id>]` wins; `p=sources` selects the
 * Sources part. Without it, a bare in-page anchor names its target: a Page
 * anchor (`#<subgroup>`, `#figure-<subgroup>`, page-1 `figure-lecture`,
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
  const raw = (hash ?? '').replace(/^#/, '')
  const fallback = premierePageKey(pagination, units)
  if (!raw) return { key: fallback }

  const isKnown = (key: string | null | undefined): key is string =>
    key != null && (estPageSources(key) || paginationEntryFor(pagination, key) !== undefined)

  // In-page scroll target for a section rendered inside one Page.
  const pagePourSection = (sectionKey: string): CahierPageSelection | null => {
    const owner = units.find((unit) => unit.sections.some((section) => section.key === sectionKey))
    if (!owner || !isKnown(owner.key)) return null
    return { key: owner.key, cible: `section-${sectionKey}` }
  }
  // Bare Page anchor (`#X`, `#figure-X`, `#figure-lecture`, `#figure-sources`, `#sources`).
  const pagePourAncre = (anchor: string): CahierPageSelection | null => {
    if (anchor === 'figure-sources' || estPageSources(anchor)) {
      return { key: CAHIER_SOURCES_ENTRY_ID, cible: paginationEntryFor(pagination, CAHIER_SOURCES_ENTRY_ID)?.anchor }
    }
    let key = anchor
    if (anchor === 'figure-lecture') key = 'acces-aux-services'
    else if (anchor.startsWith('figure-')) key = anchor.slice('figure-'.length)
    if (isKnown(key)) {
      return { key, cible: paginationEntryFor(pagination, key)?.anchor }
    }
    return null
  }

  // Canonical hash-param form `#p=…[&a=…]`.
  if (raw.includes('=')) {
    const params = new URLSearchParams(raw)
    const p = params.get(CAHIER_PAGE_URL_KEY)
    const a = params.get(CAHIER_ANCHOR_URL_KEY) ?? undefined
    if (p !== null) {
      if (estPageSources(p) || paginationEntryFor(pagination, p) !== undefined) return { key: p, cible: a }
      // `p` itself may name an anchor/section; resolve then canonicalize.
      return pagePourAncre(p) ?? pagePourSection(p.startsWith('section-') ? p.slice('section-'.length) : p)
        ?? { key: fallback, cible: a }
    }
  }

  const anchor = raw
  const section = anchor.startsWith('section-') ? anchor.slice('section-'.length) : anchor
  return pagePourAncre(anchor) ?? pagePourSection(section) ?? { key: fallback }
}

/** The canonical `#p=…` fragment for a selection (round-trips `resoudreSelectionPage`). */
export function fragmentPageCanonique(selection: CahierPageSelection): string {
  const params = new URLSearchParams()
  params.set(CAHIER_PAGE_URL_KEY, selection.key)
  if (selection.cible) params.set(CAHIER_ANCHOR_URL_KEY, selection.cible)
  return `#${params.toString()}`
}
