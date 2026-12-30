import { computed, type ComputedRef } from 'vue'

import type { Territoire } from '@/payload/types'

import type { CahierPage } from '../cahier'
import { regleAppliqueSiLabel } from '../content'
import type { ContexteFiltre } from './registreConditions'
import type { ListeConditionsCahier } from '../conditions/listeCahier'
import {
  evaluerReglesPages, pageMasqueeParRegle, verbaliserRegle,
  type ResultatRegle,
} from './visibilitePage'

export type { ResultatRegle }

/**
 * L'état de visibilité des Pages par leur Règle (#1631) : la projection vit
 * ici, une fois, et les vues (Atelier, Cahier publié) ne font que la
 * consommer — contexte d'évaluation, Pages masquées (attente de lecture
 * comprise), Pages du Format et verbalisation pour « Modifier ».
 * Les getters sont évalués paresseusement : la vue peut instancier le
 * composable avant les refs qu'ils lisent.
 *
 * UNE seule évaluation par changement (revue round 3) : `resultats` est
 * calculé une fois ; masquées et visibles en dérivent. `pageEnAttente` est
 * LA définition de « en attente » de l'Évaluation du Cahier (#1653) : une
 * Page en attente n'est jamais masquée ; un fait réglé — lu ou en échec —
 * rend la Page à l'évaluation.
 */
export interface SourcesReglesPages {
  pages: () => readonly CahierPage[]
  territoire: () => Territoire | null | undefined
  contexte: () => ContexteFiltre
  /** La liste des Conditions du Cahier (#1654) : les Règles s'y lisent. */
  conditions: () => ListeConditionsCahier
  pageEnAttente?: (page: CahierPage) => boolean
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
  /** La Règle verbalisée en « S’applique si : … » pour « Modifier » ; null sans Règle lisible. */
  regleTexte: (page: CahierPage) => string | null
}

export function useReglesPages(sources: SourcesReglesPages): ReglesPages {
  const contexte = computed(() => sources.contexte())
  const resultats = computed(() => evaluerReglesPages(sources.pages(), sources.territoire(), contexte.value, sources.conditions()))
  const pagesMasquees = computed<ReadonlySet<string>>(() => {
    const res = resultats.value
    return new Set(
      sources.pages()
        .filter((page) => pageMasqueeParRegle(page, res.get(page.id), sources.pageEnAttente?.(page) ?? false))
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
      return page ? (sources.pageEnAttente?.(page) ?? false) : false
    },
    regleTexte: (page) => {
      if (!page.regle) return null
      const texte = verbaliserRegle(page.regle, sources.conditions(), contexte.value)
      // L’étiquette « S’applique si : … » (#1655) remplace « Règle de la page : … ».
      return texte ? regleAppliqueSiLabel(texte) : null
    },
  }
}

/** Réexport du verdict simple, pour les consommateurs qui ont déjà un résultat. */
export { pageMasqueeParRegle }
