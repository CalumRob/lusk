import CahierLineChart from '../marks/CahierLineChart.vue'
import { CAHIER_SCATTER_HEIGHTS } from '../marks/cahierScatterGeometry'
import { ecartHauteurDessinFigure } from '../espacement'
import type { DescripteurRenduMarque } from '../renduMarque'
import { entreesLegendeCourbes } from './modele'

/** Facette de rendu de la Courbe (mark line). */
export const renduCourbe: DescripteurRenduMarque = {
  mark: 'line',
  composant: CahierLineChart,
  peutRendre: (modele) => Boolean(modele.courbe),
  slotTitreY: false,
  propsEditeur(ctx) {
    return {
      class: 'cahier-figure__courbe',
      contenteditable: 'false',
      courbe: ctx.modele.courbe,
      title: ctx.modele.title,
      height: ctx.height,
      heightPx: CAHIER_SCATTER_HEIGHTS[ctx.height] + ecartHauteurDessinFigure(ctx.espacement),
      mode: 'modele',
      loading: ctx.loading,
      errorText: ctx.erreur ?? '',
      onReessayer: ctx.surReessayer,
      yTitle: ctx.axisYText,
      onGeometry: ctx.onGeometry,
    }
  },
  propsLecteur(ctx) {
    return {
      class: 'cahier-figure__courbe',
      courbe: ctx.modele.courbe,
      title: ctx.modele.title,
      height: ctx.height,
      heightPx: CAHIER_SCATTER_HEIGHTS[ctx.height] + ecartHauteurDessinFigure(ctx.espacement),
      mode: 'lecteur',
      loading: ctx.loading,
      errorText: ctx.erreur ?? '',
      onReessayer: ctx.surReessayer,
      yTitle: ctx.axisYText,
      onGeometry: ctx.onGeometry,
    }
  },
  legendeDocumentaire(_spec, modele) {
    if (!modele.courbe) return null
    return {
      entrees: modele.courbe.legend,
      formeGlyphe: 'line',
      repli: entreesLegendeCourbes(modele.courbe.legend),
      sourceCouleur: modele.courbe.colourSource ?? null,
    }
  },
}
