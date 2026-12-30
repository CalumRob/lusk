import type { DescripteurMarque } from '../operations/descripteurMarque'
import { displayedByDefault } from '../types'
import type { FigureReperes } from '../types'

/** Marqueur « tous les repères retirés explicitement » (propriété définie, vide) ; normalisé en absence par `commettreFigure`. */
const REPERES_EXPLICITES_VIDES: FigureReperes = {}

/** Descripteur de la marque point (Nuage). */
export const descripteurNuage: DescripteurMarque = {
  mark: 'point',
  panel: 'nuage',
  aTerritoire: false,
  // Nuage (#1666) : pas de Style (aucun réglage propre à la marque).
  sections: ['x', 'y', 'size', 'filtre', 'colour', 'axes', 'repere', 'elements', 'mise-en-page'],
  brouillonVide(prereglage, level) {
    return {
      prereglage: prereglage.id,
      mark: 'point',
      rows: { kind: 'level', level },
      encodings: {},
      display: displayedByDefault(),
      texts: {},
    }
  },
  estComplet(spec, { requis, estValide }) {
    return requis.every((enc) => {
      const cell = spec.encodings[enc]
      return cell != null && estValide(cell)
    })
  },
  raisonVide() {
    return null
  },
  raisonRessourceIneligible() {
    return null
  },
  repereDe(spec, axe) {
    return spec.reperes?.[axe]
  },
  definirRepere(spec, axe, repere) {
    const reperes: FigureReperes = { ...(spec.reperes ?? {}) }
    if (repere) reperes[axe] = repere
    else delete reperes[axe]
    const next = { ...spec }
    if (Object.keys(reperes).length) next.reperes = reperes
    else next.reperes = REPERES_EXPLICITES_VIDES
    return next
  },
  natureCouleur: 'variable',
  legendeDepuisModelePropre: false,
  legendeDocument(spec, model) {
    const source = spec.encodings.colour
    if (!source || !('kind' in source)) return null
    // Nuage en couleur référence (#1369 r17) : les entrées catégorielles du
    // modèle de grammaire (hors série géométrique).
    return {
      entrees: model.legend.entries
        .filter((entree) => entree.key !== 'series')
        .map((entree) => ({ key: entree.key, label: entree.label })),
    }
  },
  categoriesModele(_spec, model) {
    // Nuage : les catégories viennent des entrées de légende du modèle de grammaire.
    const entries = (model?.legend.entries ?? []).filter((entry) => entry.key !== 'series')
    if (!entries.length) return null
    return entries.map((entry) => ({ key: entry.key, label: entry.label, color: entry.color ?? 'currentColor' }))
  },
}
