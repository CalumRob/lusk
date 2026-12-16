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

import type { FigureBarLegendEntry } from './barres/types'
import { alphaEffectif } from './core/alpha'
import type { FigureModel } from './core/types'
import { paletteCategorielleParDefaut } from './echellesCouleur'
import type { CahierFigureSpec, FigureColours, FigureEncoding } from './types'

export type TypeCouleurFigure = 'numerique' | 'categoriel'

export interface CategorieCouleur {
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
export function categoriesFigure(spec: CahierFigureSpec | null, modele: FigureModel | null): CategorieCouleur[] {
  if (!spec) return []
  const estBarres = Boolean(spec.bars) || Boolean(spec.courbe)
  if (!spec.encodings.colour && !estBarres) return []
  if (estBarres) {
    // Barres (#1369) et Courbes (#1471) : les catégories sont les clés de couleur de la source
    // COURANTE (« Couleur des barres »), dans l'ordre de sa légende. Une
    // couleur enregistrée pour une clé s'applique ; celles des clés d'une
    // autre source restent dans la spec mais ne sont pas listées — jamais
    // affichées en code brut.
    const stored = spec.colours?.categories ?? {}
    // Une entrée de couleur par catégorie (#1452) : la légende en porte une par
    // teinte, la couleur enregistrée reste nommée par sa clé de catégorie —
    // l'échantillon retenu est celui de la pleine couleur quand elle existe.
    const choisies = new Map<string, FigureBarLegendEntry>()
    const ordreCles: string[] = []
    for (const entree of modele?.bars?.legend ?? modele?.courbe?.legend ?? []) {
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
  if (stored && Object.keys(stored).length) {
    return Object.entries(stored).map(([key, color]) => ({ key, label: key, color }))
  }
  if (spec.colours?.scale || modele?.colourLegend) return []
  const palette = paletteCategorielleFigure()
  return (modele?.legend.entries ?? [])
    .filter((entry) => entry.key !== 'series')
    .map((entry, index) => ({
      key: entry.key,
      label: entry.label,
      color: entry.color ?? palette[index % Math.max(1, palette.length)] ?? 'currentColor',
    }))
}

/** Numérique si la Couleur porte des valeurs ou une échelle ; catégorielle sinon.
 * Des catégories stockées ne comptent que pour la variable courante : toute
 * édition qui change la Cellule de Couleur purge `colours` (#1369 r15). */
export function typeCouleurFigure(spec: CahierFigureSpec | null, modele: FigureModel | null): TypeCouleurFigure | null {
  if (!spec || (!spec.encodings.colour && !spec.bars && !spec.courbe)) return null
  // Une Figure de Barres ou de Courbe n'a que des catégories de couleur (#1369, #1471).
  if (spec.bars || spec.courbe) return 'categoriel'
  // Une source référence est catégorielle par construction (#1369 r17).
  const sourceCouleur = spec.encodings.colour
  if (sourceCouleur && 'kind' in sourceCouleur) return 'categoriel'
  if (spec.colours?.scale) return 'numerique'
  if (modele?.colourLegend) return 'numerique'
  if (categoriesFigure(spec, modele).length) return 'categoriel'
  return 'numerique'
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
 * Une édition (« Valider » du dialogue de données) qui change la Cellule de
 * Couleur purge les couleurs héritées (#1369 r15) : échelle et catégories
 * décrivent l'ancienne variable, jamais la nouvelle — sinon une palette
 * catégorielle choisie avant empoisonne une variable numérique ensuite
 * (aucune échelle, aucun Continu). Même Cellule révalidée : choix conservé.
 * C'est ce purge qui rend « catégories stockées » = « palette catégorielle
 * explicite pour CETTE variable » dans `typeCouleurFigure`.
 */
export function specApresEditionFigure(avant: CahierFigureSpec | null, apres: CahierFigureSpec): CahierFigureSpec {
  const celluleAvant = JSON.stringify(avant?.encodings.colour ?? null)
  const celluleApres = JSON.stringify(apres.encodings.colour ?? null)
  if (celluleAvant === celluleApres || !apres.colours) return apres
  const next: CahierFigureSpec = { ...apres }
  delete next.colours
  return next
}
