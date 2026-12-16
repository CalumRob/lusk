import { FIGURE_BARRES_NON_DISPONIBLE_LABEL } from '@/cahier/content'
import { changerCourbe } from './brouillon'
import type { DescripteurMarque } from '../operations/descripteurMarque'

/** Descripteur de la marque line (Courbe). */
export const descripteurCourbe: DescripteurMarque = {
  mark: 'line',
  repereDe(spec, axe) {
    return spec.courbe?.reperes?.[axe]
  },
  definirRepere(spec, axe, repere) {
    if (!spec.courbe) return spec
    return { ...spec, courbe: changerCourbe(spec.courbe, { reperes: { [axe]: repere } }) }
  },
  natureCouleur: 'toujours-categorielle',
  legendeDepuisModelePropre: true,
  legendeDocument(spec, model) {
    if (!spec.courbe || !model.courbe) return null
    return {
      sourceCouleur: spec.courbe.colourSource,
      entrees: model.courbe.legend.map((entree) => ({
        key: entree.key,
        categoryKey: entree.categoryKey,
        label: entree.missing ? `${entree.label} (${FIGURE_BARRES_NON_DISPONIBLE_LABEL})` : entree.label,
      })),
    }
  },
  categoriesModele(spec, model) {
    if (!spec.courbe) return null
    const entries = model?.courbe?.legend ?? []
    return entries.map((entree) => ({
      key: entree.key,
      categoryKey: entree.categoryKey,
      label: entree.label,
      color: entree.color,
      alpha: entree.alpha,
      missing: entree.missing,
    }))
  },
}
