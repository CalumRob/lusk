import { describe, expect, it } from 'vitest'

import { CAHIER_SCHEMA_VERSION, parseCahier, type Cahier } from '../cahier/cahier'
import { emptyDocument } from '../cahier/document'
import {
  comparaisonTerritorialeEligible,
  contextesDepuisReference,
  presetsDisponibles,
  resoudreSelectionComparaison,
  serialiserSelection,
} from '../fiche/comparisonContext'
import type { Territoire } from '../payload/types'

function cahierBase(): Cahier {
  return {
    schemaVersion: CAHIER_SCHEMA_VERSION,
    id: 'cahier-1',
    title: 'T',
    pages: [{ id: 'page-1', title: 'P', document: emptyDocument() }],
  }
}

const ref: Territoire[] = [
  { territoire: '35238', type: 'commune', nom: 'Rennes', epci: '243500139' } as Territoire,
  { territoire: '243500139', type: 'epci', nom: 'Rennes Métropole' } as Territoire,
  { territoire: '35', type: 'departement', nom: 'Ille-et-Vilaine' } as Territoire,
  { territoire: '53', type: 'region', nom: 'Bretagne' } as Territoire,
]

describe('Cahier territoire + comparaison (#1274)', () => {
  it('round-trips territoire and comparaison in the envelope', () => {
    const cahier: Cahier = {
      ...cahierBase(),
      territoire: { type: 'commune', id: '35238', nom: 'Rennes' },
      comparaison: { etat: 'preset', preset: 'epci' },
    }
    const relu = parseCahier(JSON.parse(JSON.stringify(cahier)))
    expect(relu).toEqual({ ok: true, cahier })
  })

  it('accepts an open Cahier with null territoire', () => {
    const relu = parseCahier({ ...cahierBase(), territoire: null })
    expect(relu.ok).toBe(true)
    if (!relu.ok) return
    expect(relu.cahier.territoire).toBeNull()
  })

  it('derives the default comparison from the territory (commune => epci)', () => {
    const commune = ref[0]!
    const contextes = contextesDepuisReference(commune, ref)
    const res = resoudreSelectionComparaison({ territoire: commune, demande: undefined, contextes, territoires: ref })
    expect(res.selection.etat).toBe('defaut')
    expect(res.preset).toBe('epci')
    expect(serialiserSelection(res.selection)).toBeUndefined()
    const presets = presetsDisponibles({ territoire: commune, contextes, territoires: ref })
    expect(presets.some((p) => p.preset === 'epci')).toBe(true)
  })

  it('gives no territorial comparison for a region (Région => none)', () => {
    const region = ref[3]!
    expect(comparaisonTerritorialeEligible(region)).toBe(false)
    const contextes = contextesDepuisReference(region, ref)
    const res = resoudreSelectionComparaison({ territoire: region, demande: undefined, contextes, territoires: ref })
    expect(res.membres).toBeNull()
    expect(res.preset).toBeNull()
  })
})
