import { ref, type Ref } from 'vue'

import { acquireCelluleRefs } from '@/cellules'
import type { CelluleRefRead } from '@/cellules'
import { cohortKey } from './figureReadPlan'
import type { AdmittedCohort } from './types'
import { useLecturesEnVol, type JetonLectureEnVol } from './useLecturesEnVol'

export interface VoieLecture { controleur: AbortController | null; sequence: number }

export function creerVoieLecture(): VoieLecture {
  return { controleur: null, sequence: 0 }
}

/**
 * Orchestration unique des lectures (#1632) : voies (critique/brouillon),
 * sǸquence/abort, jeton en vol, fusion des cohortes. ConsommǸe par
 * AtelierView et CahierPublieView (aucun second chemin).
 */
export function useLectureOrchestration(opts: {
  cohorts: Ref<AdmittedCohort[]>
  detruit: () => boolean
}) {
  const lecturesEnVol = useLecturesEnVol()
  const voieCritique = creerVoieLecture()
  const voieBrouillon = creerVoieLecture()
  /** Incrémente seulement quand la voie critique a ajouté des cohortes nouvelles (clés absentes). Jamais sur échec/abort/brouillon/remplacement. */
  const versionLecture = ref(0)
  /** Clés déjà demandées sur la voie critique (chargées ou tentées en échec) — pas de re-demande automatique dans la même génération. */
  const clesTenteesCritiques = new Set<string>()

  function fusionnerCohorts(nouveaux: readonly AdmittedCohort[]): boolean {
    let ajoute = false
    const merged = [...opts.cohorts.value]
    for (const c of nouveaux) {
      const k = cohortKey(c.cell, c.level)
      const idx = merged.findIndex((m) => cohortKey(m.cell, m.level) === k)
      if (idx >= 0) {
        merged[idx] = c
      } else {
        merged.push(c)
        ajoute = true
      }
    }
    opts.cohorts.value = merged
    return ajoute
  }

  async function lancerLectures(
    voie: VoieLecture,
    manquantes: readonly CelluleRefRead[],
    suivreEnVol: boolean,
  ): Promise<'appliquee' | 'echec' | 'perimee'> {
    if (!manquantes.length) return 'appliquee'
    voie.controleur?.abort()
    const controleur = new AbortController()
    voie.controleur = controleur
    const sequence = ++voie.sequence
    const jetonVol: JetonLectureEnVol | null = suivreEnVol ? lecturesEnVol.debuter(manquantes) : null
    let issue: 'appliquee' | 'echec' | 'perimee' = 'echec'
    let aAjoute = false
    try {
      const nouveaux = await acquireCelluleRefs(manquantes, { signal: controleur.signal })
      if (opts.detruit() || sequence !== voie.sequence) { issue = 'perimee'; return issue }
      aAjoute = fusionnerCohorts(nouveaux)
      issue = 'appliquee'
      return issue
    } catch {
      if (opts.detruit() || sequence !== voie.sequence || controleur.signal.aborted) { issue = 'perimee'; return issue }
      issue = 'echec'
      return issue
    } finally {
      if (!opts.detruit() && sequence === voie.sequence) {
        if (jetonVol) lecturesEnVol.terminer(jetonVol)
        // Replan uniquement si la voie critique a ajouté de nouvelles clés (convergence).
        // Pas de bump sur échec/abort/brouillon/remplacement : évite la boucle, garde la
        // politique main (« reprise à la tentative suivante » = action utilisateur, pas auto).
        if (suivreEnVol && issue === 'appliquee' && aAjoute) versionLecture.value += 1
      }
    }
  }

  function annulerTout(): void {
    voieCritique.controleur?.abort()
    voieCritique.controleur = null
    voieBrouillon.controleur?.abort()
    voieBrouillon.controleur = null
  }

  function reinitialiserTentatives(): void {
    clesTenteesCritiques.clear()
  }

  return { lecturesEnVol, voieCritique, voieBrouillon, versionLecture, lancerLectures, fusionnerCohorts, annulerTout, reinitialiserTentatives }
}
