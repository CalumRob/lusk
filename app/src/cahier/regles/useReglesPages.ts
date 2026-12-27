import { computed, type ComputedRef } from 'vue'

import type { Territoire } from '@/payload/types'

import type { CahierPage } from '../cahier'
import { reglePageVerbaliseeLabel } from '../content'
import type { ContexteFiltre } from './registreConditions'
import {
  evaluerReglesPages, pageMasqueeParRegle, pageRegleEnAttente, pagesMasqueesParRegle, pagesPourFormat, verbaliserRegle,
  type ResultatRegle,
} from './visibilitePage'

export type { ResultatRegle }

/**
 * L'état de visibilité des Pages par leur Règle (#1631, revue #1636) : la
 * projection vit ici, une fois, et les vues (Atelier, Cahier publié) ne font
 * que la consommer — contexte d'évaluation, Pages masquées (attente de
 * lecture comprise), Pages du Format et verbalisation pour « Modifier ».
 * Les getters sont évalués paresseusement : la vue peut instancier le
 * composable avant les refs qu'ils lisent.
 */
export interface SourcesReglesPages {
  pages: () => readonly CahierPage[]
  territoire: () => Territoire | null | undefined
  contexte: () => ContexteFiltre
}

export interface ReglesPages {
  /** Le résultat d'évaluation par id de Page (seules les Pages à Règle). */
  resultats: ComputedRef<Map<string, ResultatRegle>>
  /** Les Page masquées sur le territoire courant, lecture des Conditions terminée. */
  pagesMasquees: ComputedRef<ReadonlySet<string>>
  /** Les Pages d'un Format pour le territoire courant (attente de lecture comprise). */
  pagesVisibles: ComputedRef<CahierPage[]>
  estMasquee: (pageId: string) => boolean
  /** Vrai tant que les Cellules des Conditions de la Page ne sont pas acquises. */
  estEnAttente: (pageId: string) => boolean
  /** La Règle verbalisée et préfixée pour « Modifier » ; null sans Règle lisible. */
  regleTexte: (page: CahierPage) => string | null
}

export function useReglesPages(sources: SourcesReglesPages): ReglesPages {
  const resultats = computed(() => evaluerReglesPages(sources.pages(), sources.territoire(), sources.contexte()))
  const pagesMasquees = computed<ReadonlySet<string>>(
    () => pagesMasqueesParRegle(sources.pages(), sources.territoire(), sources.contexte()),
  )
  const pagesVisibles = computed<CahierPage[]>(
    () => pagesPourFormat(sources.pages(), sources.territoire(), sources.contexte()),
  )
  const pageParId = (pageId: string): CahierPage | undefined =>
    sources.pages().find((page) => page.id === pageId)

  return {
    resultats,
    pagesMasquees,
    pagesVisibles,
    estMasquee: (pageId) => pagesMasquees.value.has(pageId),
    estEnAttente: (pageId) => {
      const page = pageParId(pageId)
      return page ? pageRegleEnAttente(page, sources.contexte()) : false
    },
    regleTexte: (page) => {
      if (!page.regle) return null
      const texte = verbaliserRegle(page.regle, sources.contexte())
      return texte ? reglePageVerbaliseeLabel(texte) : null
    },
  }
}

/** Réexport du verdict simple, pour les consommateurs qui ont déjà un résultat. */
export { pageMasqueeParRegle }
