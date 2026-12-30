import CahierBarChart from '../marks/CahierBarChart.vue'
import { hauteurDessinFigurePx } from '../marks/cahierScatterGeometry'
import type { DescripteurRenduMarque } from '../renduMarque'
import { entreesLegendeBarres } from './modele'

/** Facette de rendu des Barres (mark bar). */
export const renduBarres: DescripteurRenduMarque = {
  mark: 'bar',
  composant: CahierBarChart,
  peutRendre: (modele) => Boolean(modele.bars),
  slotTitreY: false,
  propsEditeur(ctx) {
    return {
      class: 'cahier-figure__barres',
      contenteditable: 'false',
      bars: ctx.modele.bars,
      title: ctx.modele.title,
      height: ctx.height,
      heightPx: hauteurDessinFigurePx(ctx.height, ctx.espacement),
      mode: 'modele',
      editableLabels: ctx.editable,
      loading: ctx.loading,
      errorText: ctx.erreur ?? '',
      onReessayer: ctx.surReessayer,
      yTitle: ctx.axisYText,
      onGeometry: ctx.onGeometry,
      onEditBarLabel: ctx.onEditBarLabel,
      onEditGroupLabel: ctx.onEditGroupLabel,
    }
  },
  propsLecteur(ctx) {
    return {
      class: 'cahier-figure__barres',
      bars: ctx.modele.bars,
      title: ctx.modele.title,
      height: ctx.height,
      heightPx: hauteurDessinFigurePx(ctx.height, ctx.espacement),
      mode: 'lecteur',
      loading: ctx.loading,
      errorText: ctx.erreur ?? '',
      onReessayer: ctx.surReessayer,
      yTitle: ctx.axisYText,
      onGeometry: ctx.onGeometry,
    }
  },
  legendeDocumentaire(_spec, modele) {
    if (!modele.bars) return null
    return {
      entrees: modele.bars.legend,
      formeGlyphe: 'square',
      repli: entreesLegendeBarres(modele.bars.legend),
      sourceCouleur: modele.bars.colourSource ?? null,
    }
  },
}
