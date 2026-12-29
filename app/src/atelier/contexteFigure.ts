import type { InjectionKey } from 'vue'

import type { CelluleRefRead } from '@/cellules'
import type { AdmittedCohort } from '@/atelier/types'
import type { FigureDiscoveryResource } from '@/cahier/figure/discovery'
import type { Territoire } from '@/payload/types'

/**
 * LE contexte de Figure du Cahier (#1632 revue item 7) : un seul mécanisme
 * pour toutes les vues de nœud et l’éditeur — `inject(cleContexteFigureCahier)`.
 * Tiptap rend les vues de nœud avec les `provides` de l’`EditorContent`
 * (`editor.appContext.provides` hérite de l’arbre Vue), donc une vue de nœud
 * PEUT injecter directement : aucun repli par `editor.storage`, aucune clé
 * chaîne séparée pour le territoire. `territoire` et `clesEnVol` font partie
 * de ce contexte (optionnels : les montages de test sans territoire les
 * omettent, les vues lisent alors `null`/aucune clé en vol).
 */
export interface FigureContext {
  reference: { value: readonly Territoire[] | null }
  cohorts: { value: readonly AdmittedCohort[] }
  discovery: { value: readonly FigureDiscoveryResource[] | null }
  loading: { value: boolean }
  erreur: { value: string | null }
  editable: { value: boolean }
  /**
   * Lecture de Cellules hors plan critique courant (brouillons du panneau des
   * Conditions), par le MEME planificateur et la meme acquisition que la vue
   * (revue round 9) ; absente = l'appelant garde ses cohortes courantes.
   */
  demanderLectures?: (reads: readonly CelluleRefRead[]) => Promise<void>
  /** Chargement propre aux lectures de brouillon du panneau - jamais celui de la Page (round 10). */
  loadingBrouillon?: { value: boolean }
  /** Erreur propre aux lectures de brouillon, montree dans le panneau seulement. */
  erreurBrouillon?: { value: string | null }
  /** Territoire courant du Cahier (pour le marquage des Choix #1632). */
  territoire?: { value: Territoire | null }
  /** Cles de cohortes en vol (lecture en cours) pour les Choix #1632. */
  clesEnVol?: { value: ReadonlySet<string> }
}

export const cleContexteFigureCahier: InjectionKey<FigureContext | null> = Symbol('cahierFigureContext')
