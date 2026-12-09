import { readFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

import { THEMES_CONSTRUITS } from '../../methodes/indicateurs'
import type { ThemeConstruit } from '../../methodes/indicateurs'

/**
 * The one app-owned copy of the full producer theme declarations (#1374).
 * The served projection under public/data stays frozen and untouched; tests
 * read this canonical copy instead of the former pipeline extdata mirror.
 */
export const THEME_METADATA_DIR = resolve(
  dirname(fileURLToPath(import.meta.url)), '../../payload/theme-metadata')

export function readThemeMetadata(theme: string): any {
  return JSON.parse(readFileSync(resolve(THEME_METADATA_DIR, `theme_${theme}.json`), 'utf8'))
}

/** Producer-owned contracts read directly from the shipped theme metadata. */
export const PRODUCER_THEME_METADATA = Object.fromEntries(THEMES_CONSTRUITS.map((theme) => [theme,
  readThemeMetadata(theme),
])) as Record<ThemeConstruit, Record<string, any>>
