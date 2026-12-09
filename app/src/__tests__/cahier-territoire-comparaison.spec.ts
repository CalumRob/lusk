import { describe, expect, it } from 'vitest'

import { CAHIER_SCHEMA_VERSION, parseCahier, type Cahier } from '../cahier/cahier'
import { documentInvalidPath, emptyDocument } from '../cahier/document'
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

  it('round-trips a members selection through the same serialiser as the URL', () => {
    const cahier: Cahier = {
      ...cahierBase(),
      comparaison: { etat: 'membres', membres: [
        { territory_type: 'commune', territory_id: '35238' },
        { territory_type: 'epci', territory_id: '243500139' },
      ] },
    }
    const relu = parseCahier(JSON.parse(JSON.stringify(cahier)))
    expect(relu.ok).toBe(true)
    if (!relu.ok) return
    expect(relu.cahier.comparaison).toEqual(cahier.comparaison)
  })

  it('resets an invalid comparaison to the default context', () => {
    for (const comparaison of [
      null,
      'epci',
      { etat: 'preset', preset: 'inconnu' },
      { etat: 'membres', membres: [] },
      { etat: 'membres', membres: [{ territory_type: 'inconnu', territory_id: '1' }] },
      { etat: 'membres', membres: 'pas-une-liste' },
      { etat: 'autre' },
    ]) {
      const relu = parseCahier({ ...cahierBase(), comparaison })
      expect(relu.ok, JSON.stringify(comparaison)).toBe(true)
      if (!relu.ok) continue
      expect(relu.cahier.comparaison).toEqual({ etat: 'defaut' })
    }
  })

  it('keeps an explicit empty comparaison', () => {
    const relu = parseCahier({ ...cahierBase(), comparaison: { etat: 'vide' } })
    expect(relu.ok).toBe(true)
    if (!relu.ok) return
    expect(relu.cahier.comparaison).toEqual({ etat: 'vide' })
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

describe('Rows « territoire » retirées (#1274)', () => {
  const figure = {
    prereglage: 'nuage',
    mark: 'point',
    rows: { kind: 'territoire' },
    encodings: {},
    display: { title: true, axisTitles: true, legend: true, sources: true },
    texts: {},
  }

  it('le schéma courant refuse rows.kind=territoire', () => {
    const doc = { type: 'doc', content: [{ type: 'figure', attrs: { spec: figure } }] }
    expect(documentInvalidPath(doc)).toBe('document.content[0].attrs.figure.rows')
  })

  it('la conversion legacy refuse rows.kind=territoire : même verdict', () => {
    const legacy = {
      schemaVersion: 2, id: 'c1', title: 'T',
      pages: [{ id: 'p1', title: 'P', rangees: [{ id: 'r1', alignement: 'haut',
        colonnes: [{ poids: 1, blocs: [{ kind: 'figure', id: 'b1', figure }] }] }] }],
    }
    const relu = parseCahier(legacy)
    expect(relu.ok).toBe(false)
    if (!relu.ok) expect(relu.detail).toContain('figure.rows')
  })
})

describe('Options de barres (#1369)', () => {
  const figure = {
    prereglage: 'barres',
    mark: 'bar',
    rows: { kind: 'level', level: 'commune' },
    encodings: { y: { resource: 'structure_age', coordinates: { sex: 'F' } } },
    display: { title: true, axisTitles: true, legend: true, sources: true },
    texts: {},
  }
  const doc = (bars: unknown) => ({ type: 'doc', content: [{ type: 'figure', attrs: { spec: { ...figure, bars } } }] })

  it('accepte les options connues, toutes facultatives', () => {
    expect(documentInvalidPath(doc({ orientation: 'horizontale', series: 'empilees', track: true, reference: 12 }))).toBeNull()
    expect(documentInvalidPath(doc({}))).toBeNull()
  })

  it('refuse une option inconnue ou mal typée', () => {
    for (const [bars, chemin] of [
      [{ orientation: 'diagonale' }, 'bars.orientation'],
      [{ series: 'superposees' }, 'bars.series'],
      [{ track: 'oui' }, 'bars.track'],
      [{ reference: 'douze' }, 'bars.reference'],
      [{ reference: Number.NaN }, 'bars.reference'],
      [{ extra: 1 }, 'bars'],
    ] as const) {
      expect(documentInvalidPath(doc(bars))).toBe(`document.content[0].attrs.figure.${chemin}`)
    }
  })
})

describe('Rows par étapes d’un axe (#1368)', () => {
  const etapes = { kind: 'steps', resource: 'structure_age', coordinate: 'detail' }
  const figure = {
    prereglage: 'barres',
    mark: 'bar',
    rows: etapes,
    encodings: { y: { resource: 'structure_age', coordinates: { sex: 'F' } } },
    display: { title: true, axisTitles: true, legend: true, sources: true },
    texts: {},
  }
  const doc = (rows: unknown) => ({ type: 'doc', content: [{ type: 'figure', attrs: { spec: { ...figure, rows } } }] })
  const legacy = (rows: unknown) => ({
    schemaVersion: 2, id: 'c1', title: 'T',
    pages: [{ id: 'p1', title: 'P', rangees: [{ id: 'r1', alignement: 'haut',
      colonnes: [{ poids: 1, blocs: [{ kind: 'figure', id: 'b1', figure: { ...figure, rows } }] }] }] }],
  })

  it('accepte une figure dont les lignes sont les étapes d’un axe déclaré', () => {
    expect(documentInvalidPath(doc(etapes))).toBeNull()
    const cahier = { schemaVersion: CAHIER_SCHEMA_VERSION, id: 'c1', title: 'T',
      pages: [{ id: 'p1', title: 'P', document: doc(etapes) }] }
    expect(parseCahier(cahier).ok).toBe(true)
  })

  it('refuse une étape sans ressource, sans coordonnée, ou une clé inconnue', () => {
    for (const rows of [
      { kind: 'steps', coordinate: 'detail' },
      { kind: 'steps', resource: 'structure_age' },
      { kind: 'steps', resource: '', coordinate: 'detail' },
      { kind: 'steps', resource: 'structure_age', coordinate: 'detail', extra: 1 },
      { kind: 'steps', resource: 42, coordinate: 'detail' },
    ]) {
      expect(documentInvalidPath(doc(rows))).toBe('document.content[0].attrs.figure.rows')
    }
  })

  it('la conversion legacy rend le même verdict pour chaque forme', () => {
    for (const rows of [etapes, { kind: 'steps', resource: 'structure_age' }, { kind: 'steps', coordinate: 'detail' }]) {
      const courant = documentInvalidPath(doc(rows))
      const relu = parseCahier(legacy(rows))
      if (courant === null) expect(relu.ok).toBe(true)
      else {
        expect(relu.ok).toBe(false)
        if (!relu.ok) expect(relu.detail).toContain('figure.rows')
      }
    }
  })
})
