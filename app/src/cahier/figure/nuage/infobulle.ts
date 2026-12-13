/**
 * Les rangées d'infobulle d'un point de Nuage (#1391 retour), module Nuage
 * (#1375) : un seul constructeur pour l'éditeur et l'Aperçu.
 */

import {
  FIGURE_ENCODING_COURT_LABELS, FIGURE_REASON_ABSENT, FIGURE_X_LABEL, FIGURE_Y_LABEL,
} from '../../content'
import type { FigureModel } from '../core/types'

/** Une rangée d'infobulle de Nuage, partagée Modifier/Aperçu (#1391 retour). */
export interface LigneInfobulleNuage {
  label: string
  ariaLabel?: string
  value: string
  tone: 'neutral'
  marker?: 'dot' | 'slash'
  markerColor?: string
  markerRing?: string
}

const nombreInfobulle = new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 1 })

/**
 * Les rangées d'infobulle d'un point de Nuage : X et Y compacts (nom complet
 * en aria), plus la valeur de Couleur quand un encodage Couleur est présent —
 * glyphe rempli de la couleur réelle du point (anneau focal conservé), sinon
 * l'absence honnête au glyphe non rempli. Un seul constructeur pour
 * l'éditeur et l'Aperçu.
 */
export function lignesInfobulleNuage(
  modele: FigureModel,
  avecCouleur: boolean,
  point: { key: string; x: number; y: number; fill: string; isFocal: boolean },
): LigneInfobulleNuage[] {
  const formater = (value: number, unite: string | null | undefined): string => {
    const texte = nombreInfobulle.format(value)
    return unite ? `${texte} ${unite}` : texte
  }
  const xTexte = formater(point.x, modele.axes.x?.unit)
  const yTexte = formater(point.y, modele.axes.y?.unit)
  const rows: LigneInfobulleNuage[] = [
    { label: FIGURE_ENCODING_COURT_LABELS.x, ariaLabel: `${FIGURE_X_LABEL} : ${xTexte}`, value: xTexte, tone: 'neutral' },
    { label: FIGURE_ENCODING_COURT_LABELS.y, ariaLabel: `${FIGURE_Y_LABEL} : ${yTexte}`, value: yTexte, tone: 'neutral' },
  ]
  if (!avecCouleur) return rows
  const mp = modele.points.find((p) => p.key === point.key)
  const legende = modele.colourLegend
  const titreCouleur = legende?.title ?? FIGURE_ENCODING_COURT_LABELS.colour
  const anneau = mp?.isFocal ? { markerRing: 'var(--accent-primary)' } : {}
  if (mp?.colourValue !== undefined && Number.isFinite(mp.colourValue)) {
    const texte = formater(mp.colourValue, legende?.unit)
    rows.push({
      label: '', ariaLabel: `${titreCouleur} : ${texte}`, value: texte, tone: 'neutral',
      marker: 'dot', markerColor: mp.fill ?? point.fill, ...anneau,
    })
  } else if (mp?.colourKey) {
    const entree = modele.legend.entries.find((e) => e.key === mp.colourKey)
    const libelle = entree?.label ?? mp.colourKey
    rows.push({
      label: '', ariaLabel: libelle, value: libelle, tone: 'neutral',
      marker: 'dot', markerColor: mp.fill ?? entree?.color ?? point.fill, ...anneau,
    })
  } else {
    rows.push({
      label: '', ariaLabel: `${titreCouleur} : ${FIGURE_REASON_ABSENT}`, value: FIGURE_REASON_ABSENT,
      tone: 'neutral', marker: 'slash',
    })
  }
  return rows
}
