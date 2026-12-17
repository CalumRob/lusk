/**
 * The app-owned canonical theme metadata (#1374), validated through the one
 * TypeScript validator and bundled into the app. The former served
 * `public/data/theme_*.json` copies retired with the v1 static payload
 * (#1507); Sources and any surviving metadata reader consume this copy.
 */
import demographie from './theme-metadata/theme_demographie.json?raw'
import economie from './theme-metadata/theme_economie.json?raw'
import habitat from './theme-metadata/theme_habitat.json?raw'
import milieux from './theme-metadata/theme_milieux.json?raw'
import mobilite from './theme-metadata/theme_mobilite.json?raw'
import programmes from './theme-metadata/theme_programmes.json?raw'
import type { Theme, ThemeMetadata } from './types'
import { validerThemeMetadata } from './validate'

const BRUTS: Readonly<Record<Theme, string>> = {
  demographie,
  economie,
  habitat,
  milieux,
  mobilite,
  programmes,
}

const cache = new Map<Theme, ThemeMetadata>()

/** One validated canonical theme metadata projection, read from app content. */
export function metadonneesThemeCanoniques(theme: Theme): ThemeMetadata {
  const connu = cache.get(theme)
  if (connu) return connu
  const valide = validerThemeMetadata(
    JSON.parse(BRUTS[theme]) as unknown,
    `theme-metadata/theme_${theme}.json`,
  )
  cache.set(theme, valide)
  return valide
}
