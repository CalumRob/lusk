import type { FigureMark } from '../types'
import type { CahierFigureSpec } from '../types'

import type { DescripteurCompositionMarque } from './descripteurCompositionMarque'
import { compositionNuage } from '../nuage/composition'
import { compositionBarres } from '../barres/composition'
import { compositionCourbe } from '../courbe/composition'
import { compositionAnneau } from '../anneau/composition'

const COMPOSITIONS: Record<FigureMark, DescripteurCompositionMarque | undefined> = {
  point: compositionNuage,
  bar: compositionBarres,
  line: compositionCourbe,
  area: undefined,
  arc: compositionAnneau,
  cell: undefined,
  number: undefined,
  map: undefined,
}

const MODE_VERS_MARK = { nuage: 'point', barres: 'bar', courbe: 'line', anneau: 'arc' } as const satisfies Record<string, FigureMark>

export function compositionMarqueOptionnelle(mark: FigureMark): DescripteurCompositionMarque | undefined {
  return COMPOSITIONS[mark]
}

/** Résout la facette de composition pour une marque — lève si aucune n'est enregistrée. */
export function compositionMarque(mark: FigureMark): DescripteurCompositionMarque {
  const c = COMPOSITIONS[mark]
  if (!c) {
    throw new Error(`Aucune facette de composition pour la marque « ${mark} ».`)
  }
  return c
}

/** Résout la facette de composition à partir d'un mode de filtre/territoire. */
export function markPourModeFiltre(mode: 'nuage' | 'barres' | 'courbe' | 'anneau'): FigureMark {
  return MODE_VERS_MARK[mode]
}

/**
 * Facette de composition pour une spec.
 *
 * Garde l'ancien routage : une spec `mark: 'bar'` sans `bars` (ou `mark: 'line'`
 * sans `courbe`) retombe sur la composition Nuage au lieu de déréférencer la part
 * absente. C'est le seul point qui connaît ce repli.
 */
export function compositionMarquePourSpec(spec: CahierFigureSpec): DescripteurCompositionMarque {
  if (spec.mark === 'bar' && !spec.bars) return compositionMarque('point')
  if (spec.mark === 'line' && !spec.courbe) return compositionMarque('point')
  if (spec.mark === 'arc' && !spec.anneau) return compositionMarque('point')
  return compositionMarqueOuNuage(spec.mark)
}

/** Repli non-throwing sur la composition Nuage (production / défaut sûr). */
export function compositionMarqueOuNuage(mark: FigureMark): DescripteurCompositionMarque {
  return COMPOSITIONS[mark] ?? compositionNuage
}
