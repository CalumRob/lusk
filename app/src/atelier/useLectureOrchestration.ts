import type { Ref } from 'vue'

import { acquireCelluleRefs } from '@/cellules'
import type { CelluleRefRead } from '@/cellules'
import { cleIndexCohorte } from '@/cahier/figure/core/cohortes'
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
 *
 * Replan réactif (#1632 item 3, revue C3) : plus aucun compteur impératif.
 * Les vues calculent la SIGNATURE du plan (section utilisateur : mode,
 * territoire, page, document projeté ; clés requises du plan courant ;
 * identité du tableau de cohortes) et replanifient quand elle change. Ici ne
 * vivent que les trois filtres du plan, en un seul endroit :
 * - `lecturesEligibles` : ni chargées, ni en vol, ni déjà tentées dans la
 *   section utilisateur courante ;
 * - les tentatives critiques sont marquées au lancement (`suivreEnVol`) et
 *   remises à zéro par `reinitialiserTentatives` quand la section utilisateur
 *   change (mode, territoire, page, document, identité) — une clé en échec
 *   attend donc la charge utilisateur suivante, comme sur main ;
 * - `identifiantCohortes` : un numéro stable par tableau de cohortes (la
 *   fusion en crée toujours un neuf) — ingrédient de signature, jamais un
 *   déclencheur à lui seul.
 * Convergence par construction : l’ensemble des clés requises est fini, une
 * tentative réussie charge (la clé sort du plan), une tentative échouée est
 * filtrée jusqu’à la section suivante — aucun aller-retour possible.
 */
export function useLectureOrchestration(opts: {
  cohorts: Ref<AdmittedCohort[]>
  detruit: () => boolean
}) {
  const lecturesEnVol = useLecturesEnVol()
  const voieCritique = creerVoieLecture()
  const voieBrouillon = creerVoieLecture()
  /** Clés (`cohortKey`) déjà tentées en critique dans la section courante. */
  const tentatives = new Set<string>()
  const idsCohortes = new WeakMap<readonly AdmittedCohort[], number>()
  let compteurIds = 0

  function identifiantCohortes(cohorts: readonly AdmittedCohort[]): number {
    let id = idsCohortes.get(cohorts)
    if (id === undefined) {
      id = ++compteurIds
      idsCohortes.set(cohorts, id)
    }
    return id
  }

  function reinitialiserTentatives(): void {
    tentatives.clear()
  }

  /** Les manquantes du plan qu’une passe peut réellement lancer maintenant. */
  function lecturesEligibles(manquantes: readonly CelluleRefRead[]): CelluleRefRead[] {
    const chargees = new Set(opts.cohorts.value.map((c) => cohortKey(c.cell, c.level)))
    const enVol = lecturesEnVol.cles.value
    return manquantes.filter((read) => {
      const cle = cohortKey(read.cell, read.level)
      if (chargees.has(cle) || tentatives.has(cle)) return false
      return !enVol.has(cleIndexCohorte(read.cell, read.level))
    })
  }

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
    // Marquage synchrone, avant le premier await : une passe concurrente
    // (watcher de signature, catalogue chargé…) voit la clé comme tentée/en
    // vol et ne relance jamais la même lecture.
    if (suivreEnVol) {
      for (const read of manquantes) tentatives.add(cohortKey(read.cell, read.level))
    }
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
      }
    }
  }

  /**
   * Annulation complète (#1632 item 6) : abort PLUS incrément des deux
   * séquences. L’abort seul ne suffit pas — une acquisition qui ignore le
   * signal et se résout quand même fusionnerait ses cohortes dans l’état
   * suivant (nouvelle identité du Cahier publié) ; la séquence est la garde
   * qui périme cette résolution tardive.
   */
  function annulerTout(): void {
    voieCritique.controleur?.abort()
    voieCritique.controleur = null
    voieCritique.sequence += 1
    voieBrouillon.controleur?.abort()
    voieBrouillon.controleur = null
    voieBrouillon.sequence += 1
    lecturesEnVol.reinitialiser()
  }

  return { lecturesEnVol, voieCritique, voieBrouillon, lancerLectures, fusionnerCohorts, annulerTout, lecturesEligibles, reinitialiserTentatives, identifiantCohortes }
}
