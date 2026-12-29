/**
 * Le type d'une Couleur de Figure et ses catégories réelles (#1336).
 *
 * Une Couleur est numérique quand la grammaire a pu calculer une échelle sur ses
 * valeurs ; elle est catégorielle quand le modèle ne porte que des catégories
 * nommées. Jamais de catégorie inventée depuis la légende de série.
 *
 * Les deux écritures de `colours` (échelle, catégories) et le retrait d'un
 * encodage vivent ici, pures, pour que la boîte à outils et ses tests lisent la
 * même règle.
 */

import { alphaEffectif } from './core/alpha'
import type { FigureModel } from './core/types'
import { descripteurMarqueOptionnel } from './operations/registreMarques'
import { paletteCategorielleParDefaut } from './echellesCouleur'
import { memeSourceFigure } from './core/source'
import type { CahierFigureSpec, CahierFigureSpecResolu, FigureColours, FigureEncoding } from './types'

type TypeCouleurFigure = 'numerique' | 'categoriel'

export interface CategorieFigureCouleur {
  key: string
  label: string
  color: string
}

/** La palette catégorielle par défaut : Pale10 alterné (#1391), partagée. */
export function paletteCategorielleFigure(): readonly string[] {
  return paletteCategorielleParDefaut().colors
}

/**
 * Les catégories réelles d'une Couleur : celles que l'auteur a nommées, sinon
 * les entrées catégorielles du modèle composé (jamais l'entrée de série).
 */
export function categoriesFigure(spec: CahierFigureSpec | CahierFigureSpecResolu | null, modele: FigureModel | null): CategorieFigureCouleur[] {
  if (!spec) return []
  const descripteur = descripteurMarqueOptionnel(spec.mark)
  const estModelePropre = descripteur?.legendeDepuisModelePropre ?? false
  if (!spec.encodings.colour && !estModelePropre) return []
  if (estModelePropre) {
    // Marques à légende-modèle-propre (Barres, Courbe) : catégories = clés de
    // couleur de la source COURANTE, dans l'ordre de la légende du modèle.
    // Une légende de couleur numérique (bandes d'échelle) n'est pas une liste de catégories.
    if (modele?.colourLegend) return []
    const stored = spec.colours?.categories ?? {}
    const entrees = descripteur?.categoriesModele(spec, modele) ?? []
    const choisies = new Map<string, { key: string; categoryKey?: string; label: string; color: string; alpha?: number }>()
    const ordreCles: string[] = []
    for (const entree of entrees) {
      const cle = entree.categoryKey ?? entree.key
      const courante = choisies.get(cle)
      if (!courante) {
        choisies.set(cle, entree)
        ordreCles.push(cle)
      } else if (alphaEffectif(courante.alpha) < alphaEffectif(entree.alpha)) {
        // L'échantillon retenu est celui de la couleur la plus pleine (#1489).
        choisies.set(cle, entree)
      }
    }
    return ordreCles.map((cle) => {
      const entree = choisies.get(cle)!
      return { key: cle, label: entree.label, color: stored[cle] ?? entree.color }
    })
  }
  const stored = spec.colours?.categories
  const entreesNuage = (modele?.legend.entries ?? []).filter((entry) => entry.key !== 'series')
  const palette = paletteCategorielleFigure()
  const couleurPalette = (index: number): string => palette[index % Math.max(1, palette.length)] ?? 'currentColor'
  if (stored && Object.keys(stored).length) {
    // Règle Cohérence de figure (ADR-0058 amendement 2026-12-16) : seules les clés
    // qui correspondent aux catégories propres du Nuage sont utilisées ; les autres
    // restent dormantes (jamais listées brutes, jamais interprétées comme catégorielles).
    // Un modèle numérique porte des bandes dans legend.entries : ce ne sont pas des
    // catégories (la Couleur reste numérique) => rien à lister.
    if (modele?.colourLegend) return []
    if (entreesNuage.length) {
      return entreesNuage.map((entry, index) => ({
        key: entry.key,
        label: entry.label,
        color: stored[entry.key] ?? entry.color ?? couleurPalette(index),
      }))
    }
    return []
  }
  if (spec.colours?.scale || modele?.colourLegend) return []
  return entreesNuage
    .map((entry, index) => ({
      key: entry.key,
      label: entry.label,
      color: entry.color ?? couleurPalette(index),
    }))
}

/** Numérique si la Couleur porte des valeurs ou une échelle ; catégorielle sinon.
 * Des catégories stockées ne comptent que pour la variable courante : toute
 * édition qui change la Cellule de Couleur purge `colours` (#1369 r15). */
export function typeCouleurFigure(spec: CahierFigureSpec | CahierFigureSpecResolu | null, modele: FigureModel | null): TypeCouleurFigure | null {
  const descripteur = spec ? descripteurMarqueOptionnel(spec.mark) : undefined
  const natureCouleur = descripteur?.natureCouleur
  const toujoursCategoriel = natureCouleur === 'toujours-categorielle'
  if (!spec || (!spec.encodings.colour && !toujoursCategoriel && natureCouleur !== 'variable')) return null
  if (toujoursCategoriel) return 'categoriel'
  // #1539: Barres/Courbe = variable. Sans encodage explicite, défaut = source cellule (catégoriel).
  const sourceCouleur = spec.encodings.colour
  if (!sourceCouleur) return natureCouleur === 'variable' ? 'categoriel' : null
  // Une source référence ou un choix de source (territoire/indicateur) est catégoriel.
  if ('kind' in sourceCouleur) return 'categoriel'
  // Cellule : numérique si échelle/valeurs, sinon catégoriel si catégories, sinon numérique.
  if (spec.colours?.scale) return 'numerique'
  if (modele?.colourLegend) return 'numerique'
  if (categoriesFigure(spec, modele).length) return 'categoriel'
  return 'numerique'
}

/**
 * L'étendue des valeurs de Couleur montrées dans la barre et la boîte à outils
 * (les mêmes bornes que celles de la légende) : valeurs du modèle, sinon les
 * bandes ou les graduations de l'échelle.
 */
export function domaineCouleurFigure(
  spec: CahierFigureSpec | CahierFigureSpecResolu | null,
  modele: FigureModel | null,
): { min: number; max: number } | null {
  if (!spec?.encodings?.colour) return null
  const values = (modele?.points ?? [])
    .map((point) => point.colourValue)
    .filter((value): value is number => value !== undefined && Number.isFinite(value))
  if (values.length) return { min: Math.min(...values), max: Math.max(...values) }
  const legend = modele?.colourLegend
  const bands = legend?.bands
  if (bands?.length) {
    const nums = bands.flatMap((band) => [band.from, band.to]).filter((value) => Number.isFinite(value))
    if (nums.length) return { min: Math.min(...nums), max: Math.max(...nums) }
  }
  const ticks = legend?.ticks
  if (ticks?.length) {
    const nums = ticks.filter((value): value is number => Number.isFinite(value))
    if (nums.length) return { min: Math.min(...nums), max: Math.max(...nums) }
  }
  return null
}

/** Écrit (ou retire) l'échelle et les catégories d'une Couleur. */
export function specAvecCouleurs(
  spec: CahierFigureSpec,
  change: { scale?: FigureColours['scale'] | null; categories?: Record<string, string> | null },
): CahierFigureSpec {
  const colours: FigureColours = { ...(spec.colours ?? {}) }
  if (change.scale !== undefined) {
    if (change.scale) colours.scale = change.scale
    else delete colours.scale
  }
  if (change.categories !== undefined) {
    if (change.categories && Object.keys(change.categories).length) colours.categories = change.categories
    else delete colours.categories
  }
  const next: CahierFigureSpec = { ...spec }
  if (Object.keys(colours).length) next.colours = colours
  else delete next.colours
  return next
}

/** Retire une variable ; pour Couleur, l'échelle ET les catégories qui la décrivent partent avec elle (#1369 r15). */
export function specSansEncodage(spec: CahierFigureSpec, encoding: FigureEncoding): CahierFigureSpec {
  const encodings = { ...spec.encodings }
  delete encodings[encoding]
  const next: CahierFigureSpec = { ...spec, encodings }
  if (encoding === 'colour' && next.colours) {
    const colours: FigureColours = { ...next.colours }
    delete colours.scale
    delete colours.categories
    if (Object.keys(colours).length) next.colours = colours
    else delete next.colours
  }
  return next
}

/**
 * Une édition (« Valider » du dialogue de données) ou un retrait de la
 * Cellule de Couleur purge les couleurs liées à l’ancienne variable :
 * l’échelle et les catégories décrivent cette variable, pas la nouvelle.
 * La couleur du repère (mark) est indépendante de la Cellule de Couleur :
 * elle est conservée (règle Cohérence de figure, ADR-0058 amendement 2026-12-16).
 * Même Cellule révalidée : tout est conservé.
 */
export function specApresEditionFigure(avant: CahierFigureSpec | null, apres: CahierFigureSpec): CahierFigureSpec {
  if (memeSourceFigure(avant?.encodings.colour ?? null, apres.encodings.colour ?? null) || !apres.colours) return apres
  const colours: FigureColours = { ...apres.colours }
  delete colours.scale
  delete colours.categories
  const next: CahierFigureSpec = { ...apres }
  if (Object.keys(colours).length) next.colours = colours
  else delete next.colours
  return next
}
