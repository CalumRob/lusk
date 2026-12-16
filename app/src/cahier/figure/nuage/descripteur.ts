import type { DescripteurMarque } from '../operations/descripteurMarque'
import type { FigureReperes } from '../types'

/** Descripteur de la marque point (Nuage). */
export const descripteurNuage: DescripteurMarque = {
  mark: 'point',
  repereDe(spec, axe) {
    return spec.reperes?.[axe]
  },
  definirRepere(spec, axe, repere) {
    const reperes: FigureReperes = { ...(spec.reperes ?? {}) }
    if (repere) reperes[axe] = repere
    else delete reperes[axe]
    const next = { ...spec }
    if (Object.keys(reperes).length) next.reperes = reperes
    else {
      // Objet vide (et non propriété absente) : marque un retrait explicite.
      // La propriété absente, elle, signifie que la source (dialogue) n'a pas porté les repères.
      next.reperes = {} as FigureReperes
    }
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
