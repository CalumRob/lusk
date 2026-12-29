import { describe, expect, it, vi } from 'vitest'
import { ref } from 'vue'

vi.mock('@/cellules', () => ({
  acquireCelluleRefs: vi.fn(),
}))

import { acquireCelluleRefs } from '@/cellules'
import { useLectureOrchestration } from '@/atelier/useLectureOrchestration'
import type { AdmittedCohort } from '@/atelier/types'

const refRead = { cell: { resource: 'pop', coordinates: {} }, level: 'commune' as const }
const cohortePop = (values: unknown[] = []) => ({
  key: 'pop::{}|commune', cell: { resource: 'pop', coordinates: {} }, level: 'commune',
  availability: { status: 'available' }, values,
}) as any

describe('useLectureOrchestration (#1632)', () => {
  it("échec critique : un seul appel, clé filtrée tant que la section utilisateur ne change pas, reprise explicite ensuite", async () => {
    const cohorts = ref<AdmittedCohort[]>([])
    const { lancerLectures, voieCritique, lecturesEligibles, reinitialiserTentatives } = useLectureOrchestration({
      cohorts,
      detruit: () => false,
    })

    const acquire = vi.mocked(acquireCelluleRefs)
    acquire.mockReset()
    acquire.mockRejectedValueOnce(new Error('boom'))

    await lancerLectures(voieCritique, [refRead], true)

    expect(acquire).toHaveBeenCalledTimes(1)
    expect(cohorts.value).toEqual([])
    // La clé échouée est tentée : plus éligible dans cette section (item 3).
    expect(lecturesEligibles([refRead])).toEqual([])

    // flush a few ticks — no automatic retry
    await Promise.resolve()
    await Promise.resolve()
    await new Promise((r) => setTimeout(r, 0))
    expect(acquire).toHaveBeenCalledTimes(1)

    // Section utilisateur suivante (mode/territoire/page/document) : la
    // reprise redevient éligible et l’appel explicite réussit.
    reinitialiserTentatives()
    expect(lecturesEligibles([refRead])).toEqual([refRead])
    acquire.mockResolvedValueOnce([cohortePop()])
    await lancerLectures(voieCritique, [refRead], true)
    expect(acquire).toHaveBeenCalledTimes(2)
    expect(cohorts.value).toHaveLength(1)
    // Chargée désormais : toujours inéligible.
    expect(lecturesEligibles([refRead])).toEqual([])
  })

  it('annulerTout pendant le vol (changement d’identité du Cahier publié) rend la résolution tardive périmée : rien ne fusionne (#1632 item 6)', async () => {
    const cohorts = ref<AdmittedCohort[]>([])
    const { lancerLectures, voieCritique, annulerTout } = useLectureOrchestration({
      cohorts,
      detruit: () => false,
    })
    const acquire = vi.mocked(acquireCelluleRefs)
    acquire.mockReset()
    let resoudre!: (valeur: AdmittedCohort[]) => void
    acquire.mockReturnValueOnce(new Promise<AdmittedCohort[]>((resolve) => { resoudre = resolve }))
    const promesse = lancerLectures(voieCritique, [refRead], true)
    // Le gain ignore le signal d’abort : seule la séquence peut la périmer.
    annulerTout()
    resoudre([cohortePop()])
    await expect(promesse).resolves.toBe('perimee')
    expect(cohorts.value).toEqual([])
  })

  it('voie brouillon : fusion sans tentative critique (les clés du brouillon ne polluent pas le plan critique)', async () => {
    const cohorts = ref<AdmittedCohort[]>([])
    const { lancerLectures, voieBrouillon, lecturesEligibles } = useLectureOrchestration({
      cohorts,
      detruit: () => false,
    })
    const acquire = vi.mocked(acquireCelluleRefs)
    acquire.mockReset()
    acquire.mockResolvedValueOnce([cohortePop()])

    await lancerLectures(voieBrouillon, [refRead], false)

    expect(acquire).toHaveBeenCalledTimes(1)
    expect(cohorts.value).toHaveLength(1)
    // Chargée par le brouillon : inéligible au plan critique (déjà acquise)…
    expect(lecturesEligibles([refRead])).toEqual([])
    // …mais une autre clé reste éligible : le brouillon n’a rien tenté.
    const autre = { cell: { resource: 'densite', coordinates: {} }, level: 'commune' as const }
    expect(lecturesEligibles([autre])).toEqual([autre])
  })

  it('chargerPlanCritique (H2) : une lecture périmée ne touche ni le chargement ni l’erreur — le plus récent reste propriétaire', async () => {
    const cohorts = ref<AdmittedCohort[]>([])
    const { chargerPlanCritique } = useLectureOrchestration({ cohorts, detruit: () => false })
    const acquire = vi.mocked(acquireCelluleRefs)
    acquire.mockReset()
    const autre = { cell: { resource: 'densite', coordinates: {} }, level: 'commune' as const }
    const cohorteDensite = { key: 'densite', cell: autre.cell, level: 'commune', availability: { status: 'available' }, values: [] } as any
    let resoudre1!: (v: AdmittedCohort[]) => void
    let resoudre2!: (v: AdmittedCohort[]) => void
    acquire
      .mockReturnValueOnce(new Promise<AdmittedCohort[]>((r) => { resoudre1 = r }))
      .mockReturnValueOnce(new Promise<AdmittedCohort[]>((r) => { resoudre2 = r }))
    const chargements: boolean[] = []
    const erreurs: Array<string | null> = []
    const args = (manquantes: Array<typeof refRead | typeof autre>) => ({
      manquantes,
      mettreChargement: (v: boolean) => { chargements.push(v) },
      mettreErreur: (v: string | null) => { erreurs.push(v) },
      texteErreur: 'boom',
    })
    const p1 = chargerPlanCritique(args([refRead]))
    const p2 = chargerPlanCritique(args([autre]))
    // La seconde passe périme la première (même voie) ; sa résolution tardive
    // ne doit pas éteindre le chargement de la seconde.
    resoudre1([cohortePop()])
    await expect(p1).resolves.toBe('perimee')
    expect(chargements).not.toContain(false)
    resoudre2([cohorteDensite])
    await expect(p2).resolves.toBe('appliquee')
    expect(chargements).toEqual([true, true, false])
    expect(erreurs).toEqual([null, null])
    expect(cohorts.value).toHaveLength(1)
  })

  it('remplacement d’une même clé : la fusion remplace, la signature bouge par identité de tableau, jamais de boucle', async () => {
    const cohorts = ref<AdmittedCohort[]>([])
    const { lancerLectures, voieCritique, lecturesEligibles, identifiantCohortes } = useLectureOrchestration({
      cohorts,
      detruit: () => false,
    })
    const acquire = vi.mocked(acquireCelluleRefs)
    acquire.mockReset()
    acquire.mockResolvedValueOnce([cohortePop()])
    await lancerLectures(voieCritique, [refRead], true)
    expect(acquire).toHaveBeenCalledTimes(1)
    const avant = identifiantCohortes(cohorts.value)
    expect(identifiantCohortes(cohorts.value)).toBe(avant)

    // Même clé re-lue explicitement : remplacement, nouvel identifiant de
    // signature (les vues replanifient une passe, le plan filtré s’arrête).
    acquire.mockResolvedValueOnce([cohortePop([1])])
    await lancerLectures(voieCritique, [refRead], true)
    expect(acquire).toHaveBeenCalledTimes(2)
    expect(identifiantCohortes(cohorts.value)).not.toBe(avant)
    expect(lecturesEligibles([refRead])).toEqual([])
  })
})
