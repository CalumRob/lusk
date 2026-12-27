import { computed, ref, type ComputedRef, type Ref } from 'vue'

import type { Territoire } from '@/payload/types'

import type { CahierPage } from '../cahier'
import { reglePageVerbaliseeLabel } from '../content'
import { cleIndexCohorte } from '../figure/core/cohortes'
import type { FigureCell, FigureLevel } from '../figure/types'
import type { ContexteFiltre } from './registreConditions'
import {
  evaluerReglesPages, pageMasqueeParRegle, pageRegleEnAttente, verbaliserRegle,
  type ResultatRegle,
} from './visibilitePage'

export type { ResultatRegle }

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

/**
 * Le suivi des lectures en vol (revue r4) : UNE implémentation du motif
 * « en vol = en attente » pour l'Atelier et le Cahier publié — jeu de clés
 * au format de l'index des cohortes (`cleIndexCohorte`, jamais à la main),
 * début de lot, clôture par jeton gardée par la séquence de l'appelant :
 * un chargement périmé ne vide jamais le suivi de celui qui l'a remplacé.
 * Une lecture terminée — réussie ou en échec — quitte le suivi : la Page
 * est alors évaluée sur les données (ou leur absence).
 */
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

/**
 * L'état de visibilité des Pages par leur Règle (#1631) : la projection vit
 * ici, une fois, et les vues (Atelier, Cahier publié) ne font que la
 * consommer — contexte d'évaluation, Pages masquées (attente de lecture
 * comprise), Pages du Format et verbalisation pour « Modifier ».
 * Les getters sont évalués paresseusement : la vue peut instancier le
 * composable avant les refs qu'ils lisent.
 *
 * UNE seule évaluation par changement (revue round 3) : `resultats` est
 * calculé une fois ; masquées et visibles en dérivent. `lecturesEnVol`
 * déclare les clés (Cellule|niveau) des lectures de Conditions encore en
 * cours dans la surface — une Page dont la lecture est en vol n'est jamais
 * masquée ; une lecture terminée, même en échec, est évaluée normalement.
 */
export interface SourcesReglesPages {
  pages: () => readonly CahierPage[]
  territoire: () => Territoire | null | undefined
  contexte: () => ContexteFiltre
  lecturesEnVol?: () => ReadonlySet<string>
}

export interface ReglesPages {
  /** Le résultat d'évaluation par id de Page (seules les Pages à Règle). */
  resultats: ComputedRef<Map<string, ResultatRegle>>
  /** Les Page masquées sur le territoire courant, lecture des Conditions terminée. */
  pagesMasquees: ComputedRef<ReadonlySet<string>>
  /** Les Pages d'un Format pour le territoire courant (attente de lecture comprise). */
  pagesVisibles: ComputedRef<CahierPage[]>
  estMasquee: (pageId: string) => boolean
  /** Vrai tant qu'une lecture des Conditions de la Page est en vol. */
  estEnAttente: (pageId: string) => boolean
  /** La Règle verbalisée et préfixée pour « Modifier » ; null sans Règle lisible. */
  regleTexte: (page: CahierPage) => string | null
}

export function useReglesPages(sources: SourcesReglesPages): ReglesPages {
  const contexte = computed(() => sources.contexte())
  const resultats = computed(() => evaluerReglesPages(sources.pages(), sources.territoire(), contexte.value))
  const pagesMasquees = computed<ReadonlySet<string>>(() => {
    const ctx = contexte.value
    const enVol = sources.lecturesEnVol?.()
    const res = resultats.value
    return new Set(
      sources.pages()
        .filter((page) => pageMasqueeParRegle(page, res.get(page.id), ctx, enVol))
        .map((page) => page.id),
    )
  })
  const pagesVisibles = computed<CahierPage[]>(() => {
    const toutes = sources.pages()
    if (!sources.territoire()) return [...toutes]
    const masquees = pagesMasquees.value
    return toutes.filter((page) => !masquees.has(page.id))
  })
  const pageParId = (pageId: string): CahierPage | undefined =>
    sources.pages().find((page) => page.id === pageId)

  return {
    resultats,
    pagesMasquees,
    pagesVisibles,
    estMasquee: (pageId) => pagesMasquees.value.has(pageId),
    estEnAttente: (pageId) => {
      const page = pageParId(pageId)
      return page ? pageRegleEnAttente(page, contexte.value, sources.lecturesEnVol?.()) : false
    },
    regleTexte: (page) => {
      if (!page.regle) return null
      const texte = verbaliserRegle(page.regle, contexte.value)
      return texte ? reglePageVerbaliseeLabel(texte) : null
    },
  }
}

/** Réexport du verdict simple, pour les consommateurs qui ont déjà un résultat. */
export { pageMasqueeParRegle }
