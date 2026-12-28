import { ref, type Ref } from 'vue'

import { cleIndexCohorte } from '@/cahier/figure/core/cohortes'
import type { FigureCell, FigureLevel } from '@/cahier/figure/types'

/**
 * Le suivi des lectures en vol (revue #1636/#1638) : UNE implémentation du
 * motif « en vol = en attente » pour l'Atelier et le Cahier publié — jeu de
 * clés au format de l'index des cohortes (`cleIndexCohorte`, jamais à la
 * main), début de lot, clôture par jeton gardée par la séquence de
 * l'appelant : un chargement périmé ne vide jamais le suivi de celui qui l'a
 * remplacé. Une lecture terminée — réussie ou en échec — quitte le suivi :
 * la Page est alors évaluée sur les données (ou leur absence). Module de
 * cycle de vie des lectures, pas de logique de Règle (`useReglesPages`
 * consomme ce suivi via sa source `lecturesEnVol`).
 */

/** Un jeton de chargement en vol : seul le jeton courant peut clore le suivi. */
export type JetonLectureEnVol = object

export interface LecturesEnVol {
  /** Les clés d'index (`cleIndexCohorte`) des lectures encore en vol. */
  cles: Ref<ReadonlySet<string>>
  /** Déclare un lot de lectures en vol (remplace le lot précédent) ; rend son jeton. */
  debuter: (lectures: readonly Array<{ cell: FigureCell; level: FigureLevel }>) => JetonLectureEnVol
  /** Termine le lot du jeton — sans effet si un chargement plus récent l'a remplacé. */
  terminer: (jeton: JetonLectureEnVol) => void
  /** Vide le suivi (changement de Cahier, fin sans chargement). */
  reinitialiser: () => void
}

export function useLecturesEnVol(): LecturesEnVol {
  const cles = ref<ReadonlySet<string>>(new Set())
  let courant: JetonLectureEnVol | null = null
  return {
    cles,
    debuter: (lectures) => {
      const jeton: JetonLectureEnVol = {}
      courant = jeton
      cles.value = new Set(lectures.map(({ cell, level }) => cleIndexCohorte(cell, level)))
      return jeton
    },
    terminer: (jeton) => {
      if (courant !== jeton) return
      courant = null
      cles.value = new Set()
    },
    reinitialiser: () => {
      courant = null
      cles.value = new Set()
    },
  }
}
