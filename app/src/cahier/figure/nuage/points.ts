/**
 * Le constructeur UNIQUE des points du Nuage et de leur infobulle
 * (#1663 revue round 5) : la page éditée (`FigureNodeView`), l'Aperçu
 * (`CahierFigure`, `DocumentRenderer`) et la toile de l'Éditeur
 * (`PanneauNuage`) lisent les mêmes points et les mêmes rangées — jamais une
 * copie locale du mapping ni du `describe`. La carte des territoires est
 * construite une fois, pas cherchée à chaque infobulle.
 */
import { NOMS_TYPES } from '@/fiche/onglets'
import type { FigureModel } from '../core/types'
import type { CahierScatterPoint, CahierScatterTooltipContent } from '../marks/cahierScatterGeometry'
import { lignesInfobulleNuage } from './infobulle'

/** Le minimum de spec que le constructeur lit : la couleur du repère et la présence d'un encodage Couleur. */
export interface SpecNuageMinimale {
  colours?: { mark?: string | null } | null
  encodings?: { colour?: unknown } | null
}

export interface NuageConstruit {
  points: CahierScatterPoint[]
  describe: (point: CahierScatterPoint) => CahierScatterTooltipContent
}

/**
 * Les points du nuage (teinte du repère quand le modèle n'en porte pas) et le
 * `describe` de leur infobulle (titre = nom du territoire, sous-titre = niveau,
 * rangées du constructeur partagé `lignesInfobulleNuage`).
 */
export function construireNuage(
  modele: FigureModel | null | undefined,
  spec: SpecNuageMinimale | null | undefined,
): NuageConstruit {
  const markColor = spec?.colours?.mark ?? 'var(--cahier-theme-strong)'
  const points: CahierScatterPoint[] = (modele?.points ?? []).map((point) => ({
    key: point.key,
    x: point.x,
    y: point.y,
    isFocal: Boolean(point.isFocal),
    fill: point.fill ?? markColor,
    // Décidé par le modèle (#1612 retour) : propagé tel quel au tracé.
    horsEtendue: point.horsEtendue,
  }))
  const territoires = new Map((modele?.points ?? []).map((point) => [point.key, point.territory]))
  const avecCouleur = Boolean(spec?.encodings?.colour)
  return {
    points,
    describe: (point: CahierScatterPoint): CahierScatterTooltipContent => ({
      title: territoires.get(point.key)?.nom ?? point.key,
      subtitle: modele ? NOMS_TYPES[modele.level] ?? '' : '',
      rows: modele ? lignesInfobulleNuage(modele, avecCouleur, point) : [],
    }),
  }
}
