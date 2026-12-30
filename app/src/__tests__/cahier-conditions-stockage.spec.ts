import { describe, expect, it } from 'vitest'

import { CAHIER_SCHEMA_VERSION, cahierFigures, parseCahier, type Cahier } from '../cahier/cahier'
import { emptyDocument } from '../cahier/document'
import type { CahierFigureSpec } from '../cahier/figure/types'

const figureAvecFiltre = (filtre: unknown): CahierFigureSpec => ({
  prereglage: 'nuage',
  mark: 'point',
  rows: { kind: 'level', level: 'commune' },
  encodings: {
    x: { resource: 'prix_m2', coordinates: { year: '2022' } },
    y: { resource: 'prix_m2', coordinates: { year: '2021' } },
  },
  display: {},
  texts: {},
  filtre: filtre as CahierFigureSpec['filtre'],
})

const conditionsStockees = {
  entrees: {
    A: {
      nom: 'Densité forte',
      condition: {
        kind: 'valeur',
        cellule: { resource: 'densite', coordinates: {} },
        niveauMesure: 'commune',
        condition: { kind: 'au-moins', valeur: 500 },
      },
    },
    B: {
      condition: { kind: 'attribut', attribut: 'classe-densite', niveauMesure: 'commune', valeurs: ['2'] },
    },
  },
  allouees: 3,
}

function cahierStocke(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    schemaVersion: CAHIER_SCHEMA_VERSION,
    id: 'cahier-1',
    title: 'Habitat',
    conditions: conditionsStockees,
    pages: [{
      id: 'page-1',
      title: 'Données',
      document: {
        type: 'doc',
        content: [{ type: 'figure', attrs: { spec: figureAvecFiltre('A ET NON B') } }],
      },
    }],
    ...overrides,
  }
}

describe('stockage des Conditions du Cahier (#1654)', () => {
  it('fait un aller-retour : liste au Cahier, expressions dans les figures', () => {
    const relu = parseCahier(cahierStocke())
    expect(relu.ok).toBe(true)
    if (!relu.ok) return
    expect(relu.cahier.conditions).toEqual(conditionsStockees)
    // Stocké : l'expression seule dans la spec de la Page ; résolu (moteur) :
    // les deux Conditions converties, nommées par l'expression.
    const specStockee = (relu.cahier.pages[0]!.document.content?.[0]!.attrs as { spec: CahierFigureSpec }).spec
    expect(specStockee.filtre).toBe('A ET NON B')
    expect(Object.keys(cahierFigures(relu.cahier)[0]?.filtre?.conditions ?? {}).sort()).toEqual(['A', 'B'])
    // Aller-retour éditeur ⇔ stockage : le JSON relu est identique au JSON écrit.
    expect(parseCahier(JSON.parse(JSON.stringify(relu.cahier)))).toEqual(relu)
  })

  it('refuse l’ancien format de filtre (objet conditions) sans le convertir', () => {
    const ancien = {
      conditions: { A: { source: { kind: 'cellule', cellule: { resource: 'densite', coordinates: {} }, niveau: 'commune' }, condition: { kind: 'au-moins', valeur: 500 } } },
      expression: 'A',
      auto: true,
    }
    const cahier = cahierStocke()
    cahier.pages = [{
      id: 'page-1', title: 'Données',
      document: { type: 'doc', content: [{ type: 'figure', attrs: { spec: figureAvecFiltre(ancien) } }] },
    }]
    const relu = parseCahier(cahier)
    expect(relu.ok).toBe(false)
    if (relu.ok) return
    expect(relu.detail).toContain('filtre')
  })

  it('refuse une liste dont le compteur réattribuerait une lettre présente', () => {
    const relu = parseCahier(cahierStocke({
      conditions: { entrees: conditionsStockees.entrees, allouees: 1 },
    }))
    expect(relu.ok).toBe(false)
  })

  it('refuse une Condition de kind inconnu et les clés en trop', () => {
    const mauvaisKind = parseCahier(cahierStocke({
      conditions: {
        entrees: { A: { condition: { kind: 'teleportation' } } },
        allouees: 1,
      },
    }))
    expect(mauvaisKind.ok).toBe(false)
    const cleEnTrop = parseCahier(cahierStocke({
      conditions: { ...conditionsStockees, surprise: true },
    }))
    expect(cleEnTrop.ok).toBe(false)
    const lettreInvalide = parseCahier(cahierStocke({
      conditions: { entrees: { '1': conditionsStockees.entrees.A }, allouees: 2 },
    }))
    expect(lettreInvalide.ok).toBe(false)
  })

  it('accepte un Cahier sans le champ conditions (liste vide implicite)', () => {
    const cahier: Cahier = {
      schemaVersion: CAHIER_SCHEMA_VERSION,
      id: 'cahier-2',
      title: 'Vide',
      pages: [{ id: 'p', title: 'T', document: emptyDocument() }],
    }
    expect(parseCahier(JSON.parse(JSON.stringify(cahier)))).toEqual({ ok: true, cahier })
  })
})
