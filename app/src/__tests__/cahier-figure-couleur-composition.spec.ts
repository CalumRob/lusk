import { describe, expect, it } from 'vitest'

import { composerCouleur } from '@/cahier/figure/core/couleurComposition'
import { indexCohorts } from '@/cahier/figure/core/cohortes'
import { cellKey } from '@/atelier/state'
import type { AdmittedCohort } from '@/atelier/types'
import type { Territoire } from '@/payload/types'
import type { FigureDiscoveryResource } from '@/cahier/figure/discovery'
import type { CahierFigureSpec } from '@/cahier/figure/types'

function territoire(code: string, nom: string, extra: Partial<Territoire> = {}): Territoire {
  return { territoire: code, type: 'commune', nom, ...extra } as Territoire
}

function cohort(cell: { resource: string; coordinates: Record<string, string> }, level: string, rows: Array<{ territoire: string; value: number | null; status?: string }>): AdmittedCohort {
  const values = rows.map((r) => ({ territory: r.territoire, value: r.value, status: (r.status ?? (r.value === null ? 'missing' : 'ok')) as any }))
  return {
    key: `${cellKey(cell as any)}|${level}`,
    cell,
    level: level as any,
    availability: { status: 'available' } as any,
    values,
  } as unknown as AdmittedCohort
}

const discovery: FigureDiscoveryResource[] = [{
  resource_id: 'densite',
  label: 'Densité',
  payload_ref: 'densite',
  cellule_ref: { action: 'indicator', indicateur: 'densite' } as any,
  measures: [{ id: 'densite', label: 'Densité', unit: 'hab/km2' }],
  dimensions: [],
  schema: [],
} as any]

function specBase(overrides: Partial<CahierFigureSpec> = {}): CahierFigureSpec {
  return {
    version: 1, mark: 'point', rows: { level: 'commune' },
    encodings: {},
    ...overrides,
  } as CahierFigureSpec
}

describe('loi couleur unique (#1539 revue)', () => {

  it('numérique: valeur manquante/non numérique jamais colorée, jamais zéro', () => {
    const ref = [territoire('35001', 'Rennes'), territoire('35002', 'Bruz')]
    const cell = { resource: 'densite', coordinates: { indicateur: 'densite' } }
    const c = cohort(cell, 'commune', [{ territoire: '35001', value: 10 }, { territoire: '35002', value: null, status: 'missing' }])
    const spec = specBase({ encodings: { colour: cell as any } })
    const result = composerCouleur({
      spec,
      reference: ref,
      index: indexCohorts([c]),
      discovery,
      contexteFiltre: { reference: ref, cohorts: indexCohorts([c]), discovery, territoireFocal: null } as any,
      cibles: [
        { key: '35001', territory: ref[0]!, level: 'commune' },
        { key: '35002', territory: ref[1]!, level: 'commune' },
      ],
    })
    expect(result.fillByKey.has('35001')).toBe(true)
    expect(result.fillByKey.has('35002')).toBe(false)
    expect(result.colourValueByKey.has('35002')).toBe(false)
    expect(result.colourValueByKey.get('35001')).toBe(10)
  })

  it('numérique: cible sans valeur ne reçoit ni fill ni valeur (jamais zéro)', () => {
    const ref = [territoire('35001', 'Rennes')]
    const cell = { resource: 'densite', coordinates: { indicateur: 'densite' } }
    const c = cohort(cell, 'commune', [{ territoire: '35001', value: null, status: 'missing' }])
    const spec = specBase({ encodings: { colour: cell as any } })
    const result = composerCouleur({
      spec,
      reference: ref,
      index: indexCohorts([c]),
      discovery,
      contexteFiltre: { reference: ref, cohorts: indexCohorts([c]), discovery, territoireFocal: null } as any,
      cibles: [{ key: '35001', territory: ref[0]!, level: 'commune' }],
    })
    expect(result.fillByKey.has('35001')).toBe(false)
    expect(result.colourValueByKey.has('35001')).toBe(false)
  })
})
