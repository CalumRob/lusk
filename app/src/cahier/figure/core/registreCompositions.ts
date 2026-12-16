import type { FigureMark } from '../types'
import type { DescripteurCompositionMarque } from './descripteurCompositionMarque'
import { compositionNuage } from '../nuage/composition'
import { compositionBarres } from '../barres/composition'
import { compositionCourbe } from '../courbe/composition'
import { enregistrerResolveurCompositionFiltre } from './registreCompositionHook'

/** Registre des facettes de composition, cle = mark. */
export const REGISTRE_COMPOSITIONS: Partial<Record<FigureMark, DescripteurCompositionMarque>> = {
  point: compositionNuage,
  bar: compositionBarres,
  line: compositionCourbe,
}

/** La facette d'une marque, ou undefined si la marque n'en a pas. */
export function compositionMarqueOptionnelle(mark: FigureMark): DescripteurCompositionMarque | undefined {
  return REGISTRE_COMPOSITIONS[mark]
}

/** La facette d'une marque ; erreur explicite si absente. Reserve au contrat ; la prod utilise compositionMarqueOptionnelle. */
export function compositionMarque(mark: FigureMark): DescripteurCompositionMarque {
  const descripteur = compositionMarqueOptionnelle(mark)
  if (!descripteur) throw new Error(`Aucune facette de composition pour la marque « ${mark} ». `)
  return descripteur
}

/** La facette d'une marque, avec repli Nuage (comportement historique des inconnus). */
export function compositionMarqueOuNuage(mark: FigureMark): DescripteurCompositionMarque {
  return compositionMarqueOptionnelle(mark) ?? compositionNuage
}

const MODE_VERS_MARK: Record<string, FigureMark> = {
  nuage: 'point',
  barres: 'bar',
  courbe: 'line',
}

/** Resolution par mode de filtre historique (compat tests). */
export function compositionParModeFiltre(mode: 'nuage' | 'barres' | 'courbe'): DescripteurCompositionMarque {
  return compositionMarqueOuNuage(MODE_VERS_MARK[mode])
}

// Enregistre le resolveur pour que core/filtre.ts puisse dispatcher sans cycle.
enregistrerResolveurCompositionFiltre((mark) => compositionMarqueOuNuage(mark))
