/**
 * The map's color system — DESIGN.md §2: one anchor hex per theme, the ramp
 * derives from it (the same one-hex-change-follows rule as the CSS tokens).
 * MapLibre paints cannot read CSS custom properties, so the theme ramp roles
 * are computed here from the anchors — the app-side mirror of tokens.css.
 *
 * Since #1391 the anchors and the OKLab mixing live in the accepted-atoms
 * module (`@/couleurs/atomes`, ADR-0055), this file's single owner; the map
 * keeps its own wash/soft bases because its light end sits on the basemap,
 * not on cahier paper — the paper pale recipe must not be blind-applied here.
 *
 * The ramp roles are the tokens.css §2 recipes, verbatim (color-mix in OKLab):
 * wash = 8 % anchor over surface-secondary, soft = 16 % anchor over
 * surface-primary, line = the anchor, strong = 62 % anchor over #0C1B19. The
 * fiche reads those roles; the choropleth must read the same ramp (audit #208
 * item 56): `echelleChoroplethe` samples the role path wash → soft → line →
 * strong, so the map's darkest class IS the theme's strong, its lightest IS
 * the theme's wash.
 *
 * A11y (DESIGN.md §8): the ramp is the fill, never the sole carrier — every
 * territory also carries its formatted value (popup, legend buckets), so the
 * reading never depends on color perception alone.
 */

import {
  ANCRE_CORAIL_VOITURE,
  ANCRE_MARQUE,
  ANCRAGES_THEMES_ATOMES,
  COULEUR_ZERO_CLAIR,
  atomeForte,
  melangerOklab,
} from '@/couleurs/atomes'
import type { Theme } from '../payload/types'

export { melangerOklab }

/** The theme anchors — the accepted atoms' mirror of tokens.css (§2). */
export const ANCRAGES_THEMES: Record<Theme, string> = ANCRAGES_THEMES_ATOMES

/** The programmes tab's anchor — the brand anchor
 *  (tokens.css --brand-500) : the cross-theme tab runs on the general brand
 *  ramp, like the fiche's Aperçu. */
export const ANCRAGE_PROGRAMMES = ANCRE_MARQUE

/** The neutral fill: territory masks in Aperçu + no-data territories.
 *  Un vert-gris clair — lightened (issue #68) so it sits back against the
 *  light positron basemap (ADR-0018) while still reading at commune level. */
export const COULEUR_NEUTRE = '#D8E6E2'

/** The diverging ramp's shared counter-hue — mirror of the --mode-car token
 *  (tokens.css §2), owned by the accepted atoms since #1391. The map keeps
 *  it as its negative pole; the cahier superseded the shared-pole rule
 *  (ADR-0055 superseding ADR-0019) without changing this map ramp. */
export const COULEUR_CORAL = ANCRE_CORAIL_VOITURE

/** The light neutral at zero of the diverging ramp — deliberately
 *  distinct from COULEUR_NEUTRE: a territory at zero must not read as a
 *  no-data territory. */
export const COULEUR_NEUTRE_ZERO = COULEUR_ZERO_CLAIR

/** The outline of the territory masks (reads on both basemap and fills). */
export const COULEUR_CONTOUR = '#4E6E68'

/** The mask outline width in px — tightened to a hairline (issue #68) that
 *  stays visible at commune level. */
export const LARGEUR_CONTOUR = 0.75

/** The ramp poles — tokens.css §2: the surfaces the roles mix over. The
 *  dark pole is the atoms' strong recipe, shared verbatim. */
const SURFACE_SECONDAIRE = '#F8FBFB' // the wash base (page background)
const SURFACE_PRIMAIRE = '#FFFFFF' // the soft base (cards, header)

/** The membership highlight (in/out categorical, #282) — the covered
 *  territories light up in the programmes anchor's strong role, the same pole
 *  the subventions ramp tops at. */
export const COULEUR_MEMBRE = atomeForte(ANCRAGE_PROGRAMMES)

/** The theme ramp's four roles (tokens.css §2, computed for the map — the
 *  exact recipes the CSS tokens declare: the fiche and the map now read the
 *  same ramp). `line` is the anchor itself. */
export interface RolesRampesTheme {
  wash: string
  soft: string
  line: string
  strong: string
}

export function rolesRampesTheme(ancrage: string): RolesRampesTheme {
  return {
    wash: melangerOklab(ancrage, SURFACE_SECONDAIRE, 0.08), // 8 % sur surface-secondary
    soft: melangerOklab(ancrage, SURFACE_PRIMAIRE, 0.16), // 16 % sur surface-primary
    line: ancrage,
    strong: atomeForte(ancrage), // 62 % sur #0C1B19 — la recette des atomes
  }
}

/**
 * The choropleth ramp for a theme anchor: `nombreEtapes` steps sampled along
 * the theme's role path wash → soft → line → strong (in OKLab, the tokens.css
 * space), lightest to darkest. The map's extremes are literally the theme's
 * wash and strong — the same two poles the fiche reads. Throws on an invalid
 * hex or fewer than 2 steps (a drift guard).
 */
export function echelleChoroplethe(ancrage: string, nombreEtapes: number): string[] {
  if (nombreEtapes < 2) throw new RangeError('La rampe demande au moins 2 étapes')
  return rampePole(ancrage, nombreEtapes)
}

/**
 * One pole of the diverging ramp: `nombreEtapes` steps of the anchor's role
 * path wash → soft → line → strong, lightest to darkest — the same sampling
 * as `echelleChoroplethe`, generalised to any step count so a 3-bucket side
 * still spans wash → strong (its pole keeps its darkest class).
 */
function rampePole(ancrage: string, nombreEtapes: number): string[] {
  if (nombreEtapes <= 1) {
    rolesRampesTheme(ancrage) // le garde-fou de dérive : l'ancre est validée même pour une étape unique
    return [ancrage]
  }
  const { wash, soft, line, strong } = rolesRampesTheme(ancrage)
  const chemin: string[] = [wash, soft, line, strong]
  const etapes: string[] = []
  for (let i = 0; i < nombreEtapes; i++) {
    const position = (i / (nombreEtapes - 1)) * (chemin.length - 1)
    const segment = Math.min(Math.floor(position), chemin.length - 2)
    const fraction = position - segment
    etapes.push(melangerOklab(chemin[segment], chemin[segment + 1], 1 - fraction))
  }
  return etapes
}

/**
 * The diverging ramp: one colour per class over the diverging
 * breaks — the coral counter-hue at the negative pole (darkest first, the
 * most negative class), the light neutral at zero, the theme anchor at the
 * positive pole (lightest first, the most positive class). `seuils` must
 * straddle zero (both sides present) — otherwise the ramp has no two poles.
 * Throws on an invalid hex or unbalanced breaks (a drift guard).
 * Unchanged by #1391: the map ramp keeps its appearance (ADR-0055).
 */
export function rampeDivergente(ancrage: string, seuils: readonly number[]): string[] {
  const nbNegatifs = seuils.filter((s) => s < 0).length
  const nbPositifs = seuils.filter((s) => s > 0).length
  if (nbNegatifs === 0 || nbPositifs === 0) {
    throw new RangeError('Une rampe divergente demande des seuils de part et d’autre de zéro')
  }
  const poleNegatif = rampePole(COULEUR_CORAL, nbNegatifs).reverse() // foncé → clair
  const polePositif = rampePole(ancrage, nbPositifs) // clair → foncé
  return [...poleNegatif, COULEUR_NEUTRE_ZERO, ...polePositif]
}
