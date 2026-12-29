import { FIGURE_VALEURS_CHARGEMENT_TEXT, FIGURE_COMMANDES_LABEL } from '../../content'
import { formaterEtiquetteAxe } from '../axesPresentation'
import { CAHIER_SCATTER_HEIGHTS } from '../marks/cahierScatterGeometry'
import { ecartHauteurDessinFigure } from '../espacement'
import CahierScatterCloud from '../marks/CahierScatterCloud.vue'
import type { DescripteurRenduMarque } from '../renduMarque'

/** Facette de rendu du Nuage (mark point). */
export const renduNuage: DescripteurRenduMarque = {
  mark: 'point',
  composant: CahierScatterCloud,
  peutRendre: (modele) => modele.mark === 'point',
  slotTitreY: true,
  propsEditeur(ctx) {
    const presX = ctx.modele.axes.x?.presentation
    const presY = ctx.modele.axes.y?.presentation
    return {
      class: 'cahier-figure__nuage',
      contenteditable: 'false',
      points: ctx.scatterPoints,
      title: '',
      xTitle: '',
      yTitle: ctx.axisYText,
      describe: ctx.describe,
      domainValues: [],
      xMinimum: ctx.modele.axes.x?.minimum,
      xMaximum: ctx.modele.axes.x?.maximum,
      yMinimum: ctx.modele.axes.y?.minimum,
      yMaximum: ctx.modele.axes.y?.maximum,
      // Flèches lues du compte du modèle (#1612 retour), jamais recalculées.
      horsEtendue: { x: ctx.modele.axes.x?.horsEtendue, y: ctx.modele.axes.y?.horsEtendue },
      formatXTick: (valeur: number, digits: number) => formaterEtiquetteAxe(valeur, presX?.format ?? 'auto', digits),
      formatYTick: (valeur: number, digits: number) => formaterEtiquetteAxe(valeur, presY?.format ?? 'auto', digits),
      xTicksVisible: presX?.ticksVisible !== false,
      yTicksVisible: presY?.ticksVisible !== false,
      xLabelsVisible: presX?.labelsVisible !== false,
      yLabelsVisible: presY?.labelsVisible !== false,
      domainKey: ctx.domainKey,
      regionId: `${ctx.uid}-nuage`,
      uid: ctx.uid,
      plotHeight: CAHIER_SCATTER_HEIGHTS[ctx.height] + ecartHauteurDessinFigure(ctx.espacement),
      plotLabel: ctx.plotLabel,
      emptyText: ctx.modele.emptyText ?? '',
      loading: ctx.loading && ctx.scatterPoints.length === 0,
      loadingText: FIGURE_VALEURS_CHARGEMENT_TEXT,
      errorText: ctx.scatterPoints.length === 0 ? (ctx.erreur ?? '') : '',
      onReessayer: ctx.surReessayer,
      controlsLabel: FIGURE_COMMANDES_LABEL,
      reperes: ctx.modele.reperes ?? null,
      focalText: ctx.modele.points.find((point) => point.isFocal)?.territory.nom ?? null,
      onGeometry: ctx.onGeometry,
    }
  },
  propsLecteur(ctx) {
    const presX = ctx.modele.axes.x?.presentation
    const presY = ctx.modele.axes.y?.presentation
    return {
      class: 'cahier-figure__nuage',
      points: ctx.scatterPoints,
      title: '',
      xTitle: '',
      yTitle: ctx.axisYText,
      describe: ctx.describe,
      domainValues: [],
      xMinimum: ctx.modele.axes.x?.minimum,
      xMaximum: ctx.modele.axes.x?.maximum,
      yMinimum: ctx.modele.axes.y?.minimum,
      yMaximum: ctx.modele.axes.y?.maximum,
      // Flèches lues du compte du modèle (#1612 retour), jamais recalculées.
      horsEtendue: { x: ctx.modele.axes.x?.horsEtendue, y: ctx.modele.axes.y?.horsEtendue },
      formatXTick: (valeur: number, digits: number) => formaterEtiquetteAxe(valeur, presX?.format ?? 'auto', digits),
      formatYTick: (valeur: number, digits: number) => formaterEtiquetteAxe(valeur, presY?.format ?? 'auto', digits),
      xTicksVisible: presX?.ticksVisible !== false,
      yTicksVisible: presY?.ticksVisible !== false,
      xLabelsVisible: presX?.labelsVisible !== false,
      yLabelsVisible: presY?.labelsVisible !== false,
      domainKey: ctx.domainKey,
      regionId: `${ctx.uid}-nuage`,
      uid: ctx.uid,
      plotHeight: CAHIER_SCATTER_HEIGHTS[ctx.height] + ecartHauteurDessinFigure(ctx.espacement),
      plotLabel: ctx.plotLabel,
      emptyText: ctx.modele.emptyText ?? '',
      loading: ctx.loading,
      loadingText: FIGURE_VALEURS_CHARGEMENT_TEXT,
      errorText: ctx.erreur ?? '',
      onReessayer: ctx.surReessayer,
      controlsLabel: FIGURE_COMMANDES_LABEL,
      reperes: ctx.modele.reperes ?? null,
      focalText: ctx.modele.points.find((pt) => pt.isFocal)?.territory.nom ?? null,
      onGeometry: ctx.onGeometry,
    }
  },
  legendeDocumentaire(spec, modele) {
    const source = spec.encodings.colour
    if (!source || !('kind' in source)) return null
    const entrees = modele.legend.entries.filter((entree) => entree.key !== 'series')
    return {
      entrees,
      formeGlyphe: 'square',
      repli: entrees,
      sourceCouleur: null,
    }
  },
}
