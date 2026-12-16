import type { DescripteurMarque } from '../operations/descripteurMarque'
import { displayedByDefault } from '../types'
import type { FigureReperes } from '../types'

/** Descripteur de la marque point (Nuage). */
export const descripteurNuage: DescripteurMarque = {
  mark: 'point',
  panneau: 'nuage',
  brouillonVide(prereglageId, level) {
    return {
      prereglage: prereglageId,
      mark: 'point',
      rows: { kind: 'level', level },
      encodings: {},
      display: displayedByDefault(),
      texts: {},
    }
  },
  estComplet(spec, options) {
    const requis = (options?.encodagesRequis ?? []) as readonly string[]
    const valide = options?.celluleValide ?? ((cell: unknown) => Boolean(cell))
    return requis.every((enc) => valide((spec.encodings as Record<string, unknown>)[enc] as never))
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
    else delete next.reperes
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
