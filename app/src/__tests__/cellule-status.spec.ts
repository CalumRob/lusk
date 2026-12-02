import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

import {
  CELLULE_STATUSES, absentMemberReading, celluleStatusReason, isCelluleStatus, readAbsenceRule, readCelluleStatus,
} from '@/payload/celluleStatus'

describe('Statut de Cellule - the one status set the app reads (#1229)', () => {
  it('lists exactly the five words of ADR-0050 decision 7', () => {
    expect([...CELLULE_STATUSES]).toEqual(['measured', 'suppressed', 'not_available', 'unsupported', 'not_published'])
  })

  it('refuses every word outside the set, including the retired storage and outcome words', () => {
    for (const word of ['missing', 'unavailable', 'available', 'no_record', 'observed', '', null, undefined, 1]) {
      expect(isCelluleStatus(word)).toBe(false)
      expect(() => readCelluleStatus(word, 'spec')).toThrow(/Statut de Cellule invalide : spec/)
    }
    for (const word of CELLULE_STATUSES) expect(readCelluleStatus(word, 'spec')).toBe(word)
  })

  it('words the reason a value is absent once, for the fiche and the Atelier alike', () => {
    expect(CELLULE_STATUSES.map((status) => celluleStatusReason(status))).toEqual([
      null,
      'Valeur masquée selon les règles de diffusion.',
      'Valeur non disponible.',
      'Valeur non prise en charge pour ce territoire.',
      'Valeur non publiée à ce niveau.',
    ])
  })

  it('reads the Règle d\'absence from the descriptor and never invents one', () => {
    // An undeclared rule stays undeclared: the app does not default it to a claim.
    expect(readAbsenceRule({}, 'spec')).toBeUndefined()
    expect(readAbsenceRule(undefined, 'spec')).toBeUndefined()
    expect(readAbsenceRule({ absence_rule: 'missing' }, 'spec')).toBe('missing')
    expect(readAbsenceRule({ absence_rule: 'no' }, 'spec')).toBe('no')
    expect(() => readAbsenceRule({ absence_rule: 'no_record' }, 'spec')).toThrow(/Règle d'absence invalide/)
    // Only a declared « non » reads false; missing or undeclared makes no claim.
    expect(absentMemberReading('missing')).toBeNull()
    expect(absentMemberReading(undefined)).toBeNull()
    expect(absentMemberReading('no')).toBe(false)
  })

  it('keeps one status list in the app: no adapter re-declares the five words', () => {
    const root = join(__dirname, '..')
    const adapters = ['payload/scalarCohort.ts', 'payload/profileAcquisition.ts', 'payload/orderedSeriesAdapter.ts',
      'payload/themeFactsAdapter.ts', 'payload/seriesSemanticAcquisition.ts', 'atelier/acquisition.ts', 'atelier/join.ts']
    for (const file of adapters) {
      const source = readFileSync(join(root, file), 'utf8')
      expect(source, file).not.toMatch(/'not_published'\s*,|,\s*'not_published'/)
      expect(source, file).not.toMatch(/Valeur non disponible|Valeur masquée/)
    }
  })
})
