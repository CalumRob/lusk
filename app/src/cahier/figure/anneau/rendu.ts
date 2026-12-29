import { figureLegendeNonDisponibleLabel } from '@/cahier/content'
import type { DescripteurRenduMarque } from '../renduMarque'
import CahierAnneauChart from './CahierAnneauChart.vue'

/** Facette de rendu de l'Anneau (mark arc) : le dessin en anneaux, partagé Modifier / Aperçu. */
export const renduAnneau: DescripteurRenduMarque = {
  mark: 'arc',
  composant: CahierAnneauChart,
  peutRendre: (modele) => Boolean(modele.anneau),
  slotTitreY: false,
  propsEditeur(ctx) {
    return {
      class: 'cahier-figure__anneau',
      contenteditable: 'false',
      anneau: ctx.modele.anneau,
      title: ctx.modele.title,
      height: ctx.height,
      espacement: ctx.espacement,
      loading: ctx.loading,
      errorText: ctx.erreur ?? '',
      onReessayer: ctx.surReessayer,
    }
  },
  propsLecteur(ctx) {
    return {
      class: 'cahier-figure__anneau',
      anneau: ctx.modele.anneau,
      title: ctx.modele.title,
      height: ctx.height,
      espacement: ctx.espacement,
      loading: ctx.loading,
      errorText: ctx.erreur ?? '',
      onReessayer: ctx.surReessayer,
    }
  },
  legendeDocumentaire(_spec, modele) {
    if (!modele.anneau) return null
    return {
      entrees: modele.anneau.legend,
      formeGlyphe: 'square',
      repli: modele.anneau.legend.map((entree) => ({
        key: entree.key,
        label: entree.missing ? figureLegendeNonDisponibleLabel(entree.label) : entree.label,
      })),
      sourceCouleur: modele.anneau.colourSource ?? null,
    }
  },
}
