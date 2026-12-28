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
 * séquence/abort, jeton en vol, fusion des cohortes. Consommée par
 * AtelierView et CahierPublieView (aucun second chemin).
 */
export function useLectureOrchestration(opts: {
  cohorts: Ref<AdmittedCohort[]>
  detruit: () => boolean
}) {
  const lecturesEnVol = useLecturesEnVol()
  const voieCritique = creerVoieLecture()
  const voieBrouillon = creerVoieLecture()
  /** Incrémente à chaque settle non périmé : les vues replanifient (Choix #1632). */
  const versionLecture = ref(0)

  function fusionnerCohorts(nouveaux: readonly AdmittedCohort[]): void {
    const merged = [...opts.cohorts.value]
    for (const c of nouveaux) {
      const k = cohortKey(c.cell, c.level)
      const idx = merged.findIndex((m) => cohortKey(m.cell, m.level) === k)
      if (idx >= 0) merged[idx] = c
      else merged.push(c)
    }
    opts.cohorts.value = merged
  }

  async function lancerLectures(
    voie: VoieLecture,
    manquantes: readonly CelluleRefRead[],
    suivreEnVol: boolean,
  ): Promise<'appliquee' | 'echec' | 'perimee'> {
    voie.controleur?.abort()
    const controleur = new AbortController()
    voie.controleur = controleur
    const sequence = ++voie.sequence
    const jetonVol: JetonLectureEnVol | null = suivreEnVol ? lecturesEnVol.debuter(manquantes) : null
    let issue: 'appliquee' | 'echec' | 'perimee' = 'echec'
    try {
      const nouveaux = await acquireCelluleRefs(manquantes, { signal: controleur.signal })
      if (opts.detruit() || sequence !== voie.sequence) { issue = 'perimee'; return issue }
      fusionnerCohorts(nouveaux)
      issue = 'appliquee'
      return issue
    } catch {
      if (opts.detruit() || sequence !== voie.sequence || controleur.signal.aborted) { issue = 'perimee'; return issue }
      issue = 'echec'
      return issue
    } finally {
      if (!opts.detruit() && sequence === voie.sequence) {
        if (jetonVol) lecturesEnVol.terminer(jetonVol)
        if (suivreEnVol && issue === 'appliquee') versionLecture.value += 1
      }
    }
  }

  function annulerTout(): void {
    voieCritique.controleur?.abort()
    voieCritique.controleur = null
    voieBrouillon.controleur?.abort()
    voieBrouillon.controleur = null
  }

  return { lecturesEnVol, voieCritique, voieBrouillon, versionLecture, lancerLectures, fusionnerCohorts, annulerTout }
}
