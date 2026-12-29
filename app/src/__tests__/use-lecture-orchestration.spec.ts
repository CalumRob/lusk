import { describe, expect, it, vi } from 'vitest'
import { ref } from 'vue'

vi.mock('@/cellules', () => ({
  acquireCelluleRefs: vi.fn(),
}))

import { acquireCelluleRefs } from '@/cellules'
import { useLectureOrchestration } from '@/atelier/useLectureOrchestration'
import type { AdmittedCohort } from '@/atelier/types'

const refRead = { cell: { resource: 'pop', coordinates: {} }, level: 'commune' as const }

describe('useLectureOrchestration (#1632)', () => {
  it("échec critique: ne reboucle pas (un seul appel), pas de bump versionLecture; tentative suivante explicite possible", async () => {
    const cohorts = ref<AdmittedCohort[]>([])
    const { lancerLectures, voieCritique, versionLecture } = useLectureOrchestration({
      cohorts,
      detruit: () => false,
    })

    const acquire = vi.mocked(acquireCelluleRefs)
    acquire.mockReset()
    acquire.mockRejectedValueOnce(new Error('boom'))

    const p = lancerLectures(voieCritique, [refRead], true)
    await p

    expect(acquire).toHaveBeenCalledTimes(1)
    expect(versionLecture.value).toBe(0)
    expect(cohorts.value).toEqual([])

    // flush a few ticks — no automatic retry
    await Promise.resolve()
    await Promise.resolve()
    await new Promise((r) => setTimeout(r, 0))
    expect(acquire).toHaveBeenCalledTimes(1)
    expect(versionLecture.value).toBe(0)

    // tentative suivante explicite (action utilisateur) : autorisée
    const cohorte: AdmittedCohort = {
      key: 'pop::{}|commune',
      cell: { resource: 'pop', coordinates: {} },
      level: 'commune',
      availability: { status: 'available' } as any,
      values: [],
    } as any
    acquire.mockResolvedValueOnce([cohorte])
    await lancerLectures(voieCritique, [refRead], true)
    expect(acquire).toHaveBeenCalledTimes(2)
    expect(versionLecture.value).toBe(1)
    expect(cohorts.value).toHaveLength(1)
  })

  it('annulerTout pendant le vol (changement d’identité du Cahier publié) rend la résolution tardive périmée : rien ne fusionne (#1632 item 6)', async () => {
    const cohorts = ref<AdmittedCohort[]>([])
    const { lancerLectures, voieCritique, annulerTout } = useLectureOrchestration({
      cohorts,
      detruit: () => false,
    })
    const acquire = vi.mocked(acquireCelluleRefs)
    acquire.mockReset()
    const cohorte = { key: 'pop::{}|commune', cell: { resource: 'pop', coordinates: {} }, level: 'commune', availability: { status: 'available' }, values: [] } as any
    let resoudre!: (valeur: AdmittedCohort[]) => void
    acquire.mockReturnValueOnce(new Promise<AdmittedCohort[]>((resolve) => { resoudre = resolve }))
    const promesse = lancerLectures(voieCritique, [refRead], true)
    // Le gain ignore le signal d’abort : seule la séquence peut la périmer.
    annulerTout()
    resoudre([cohorte])
    await expect(promesse).resolves.toBe('perimee')
    expect(cohorts.value).toEqual([])
  })

  it('voie brouillon: succès ne bump pas versionLecture (pas de replan critique)', async () => {
    const cohorts = ref<AdmittedCohort[]>([])
    const { lancerLectures, voieBrouillon, versionLecture } = useLectureOrchestration({
      cohorts,
      detruit: () => false,
    })
    const acquire = vi.mocked(acquireCelluleRefs)
    acquire.mockReset()
    const cohorte = { key: 'k', cell: { resource: 'r', coordinates: {} }, level: 'commune', availability: { status: 'available' }, values: [] } as any
    acquire.mockResolvedValueOnce([cohorte])

    await lancerLectures(voieBrouillon, [refRead], false)

    expect(acquire).toHaveBeenCalledTimes(1)
    expect(versionLecture.value).toBe(0) // no critical replan trigger
    expect(cohorts.value).toHaveLength(1) // cohorts still merged
  })

  it('merge sans nouvelle clé ne bump pas (remplacement) — pas de boucle de replan', async () => {
    const cohorts = ref<AdmittedCohort[]>([])
    const { lancerLectures, voieCritique, versionLecture } = useLectureOrchestration({
      cohorts,
      detruit: () => false,
    })
    const acquire = vi.mocked(acquireCelluleRefs)
    acquire.mockReset()
    const cohorte = { key: 'pop::{}|commune', cell: { resource: 'pop', coordinates: {} }, level: 'commune', availability: { status: 'available' }, values: [] } as any
    acquire.mockResolvedValueOnce([cohorte])
    await lancerLectures(voieCritique, [refRead], true)
    expect(versionLecture.value).toBe(1)
    expect(acquire).toHaveBeenCalledTimes(1)

    // même clé re-lue avec succès : merge remplace mais n'ajoute pas => pas de bump
    acquire.mockResolvedValueOnce([{ ...cohorte, values: [1] } as any])
    await lancerLectures(voieCritique, [refRead], true)
    expect(acquire).toHaveBeenCalledTimes(2) // l'appel a eu lieu (tentative explicite)
    expect(versionLecture.value).toBe(1) // pas de bump => pas de boucle
  })
})
