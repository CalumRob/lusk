import { FIGURE_BARRES_NON_DISPONIBLE_LABEL, FIGURE_BARRES_VIDE_TEXT } from '@/cahier/content'
import { barresVides, changerBarres } from './brouillon'
import { estChoixSourceCouleur } from '../core/source'
import { displayedByDefault } from '../types'
import type { DescripteurMarque } from '../operations/descripteurMarque'

/** Descripteur de la marque bar (Barres). */
export const descripteurBarres: DescripteurMarque = {
  mark: 'bar',
  panel: 'barres',
  aTerritoire: true,
  sections: ['toile', 'filtre', 'territoire', 'colour', 'axes', 'repere', 'elements', 'mise-en-page', 'style'],
  brouillonVide(prereglage, level) {
    return {
      prereglage: prereglage.id,
      mark: 'bar',
      rows: { kind: 'level', level },
      encodings: { colour: { kind: 'source', par: 'cellule' } },
      display: displayedByDefault(),
      texts: {},
      bars: barresVides(),
    }
  },
  estComplet(spec, _options) {
    return (spec.bars?.bars.length ?? 0) > 0
  },
  raisonVide(spec) {
    return (spec.bars?.bars.length ?? 0) === 0 ? FIGURE_BARRES_VIDE_TEXT : null
  },
  raisonRessourceIneligible() {
    return null
  },
  repereDe(spec, axe) {
    return spec.bars?.reperes?.[axe]
  },
  definirRepere(spec, axe, repere) {
    if (!spec.bars) return spec
    return { ...spec, bars: changerBarres(spec.bars, { reperes: { [axe]: repere } }) }
  },
  natureCouleur: 'variable',
  legendeDepuisModelePropre: true,
  legendeDocument(spec, model) {
    if (!spec.bars || !model.bars) return null
    const source = spec.encodings.colour
    return {
      sourceCouleur: estChoixSourceCouleur(source) ? source.par : undefined,
      entrees: model.bars.legend.map((entree) => ({
        key: entree.key,
        categoryKey: entree.categoryKey,
        label: entree.missing ? `${entree.label} (${FIGURE_BARRES_NON_DISPONIBLE_LABEL})` : entree.label,
      })),
    }
  },
  categoriesModele(spec, model) {
    if (!spec.bars) return null
    const entries = model?.bars?.legend ?? []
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
