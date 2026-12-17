import { readFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

import { THEMES_CONSTRUITS } from '../../methodes/indicateurs'
import type { ThemeConstruit } from '../../methodes/indicateurs'

const pagesFixture = JSON.parse(readFileSync(resolve(
  dirname(fileURLToPath(import.meta.url)), '../../../../pipeline/inst/extdata/theme-indicator-pages.json'), 'utf8')) as Record<string, unknown>

/**
 * The one app-owned copy of the full producer theme declarations (#1374).
 * The served projection under public/data stays frozen and untouched; tests
 * read this canonical copy instead of the former pipeline extdata mirror.
 */
// API v1 test input only; deleted with API v1 in #1367.
export const THEME_METADATA_DIR = resolve(
  dirname(fileURLToPath(import.meta.url)), '../../../../api/tests/fixtures/theme-metadata')

export function readThemeMetadata(theme: string): any {
  const metadata = JSON.parse(readFileSync(resolve(THEME_METADATA_DIR, `theme_${theme}.json`), 'utf8'))
  // Legacy v1 producer fixture harness only (#1507): the app-owned bundle no
  // longer ships retired indicator_pages; semanticApiFixtures still needs
  // them to synthesize v1 read fixtures for the legacy verification scripts.
  if (theme in pagesFixture) metadata.indicator_pages = structuredClone((pagesFixture as Record<string, unknown>)[theme])
  return metadata
}

/** Producer-owned contracts read directly from the shipped theme metadata. */
export const PRODUCER_THEME_METADATA = Object.fromEntries(THEMES_CONSTRUITS.map((theme) => [theme,
  readThemeMetadata(theme),
])) as Record<ThemeConstruit, Record<string, any>>
