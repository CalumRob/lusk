import { LISTE_CONDITIONS_VIDE, resoudrePartBarres, resoudreSpecFigure } from '@/cahier/conditions/listeCahier'
/**
 * Alpha par unité (#1489) : remplace le booléen « Demi-teinte » (~45 %) par un
 * éclaircissement en pourcentage stocké par segment de Barres ou par série de
 * Courbe, absent = 100 (pleine couleur).
 */
import { readFileSync, readdirSync, statSync } from 'node:fs'
import { join, relative, resolve } from 'node:path'

import { describe, expect, it } from 'vitest'

import { cellKey } from '@/atelier/state'
import type { AdmittedCohort } from '@/atelier/types'
import { upgradeV3FigureNodes } from '@/cahier/conversion'
import { documentFigures, documentInvalidPath } from '@/cahier/document'
import { categoriesFigure } from '@/cahier/figure/couleurFigure'
import { composeFigure } from '@/cahier/figure/grammar'
import { normaliserPartBarres } from '@/cahier/figure/barres/types'
import { normaliserPartCourbe } from '@/cahier/figure/courbe/types'
import type { FigureBarsSpec, FigureCourbeSpec } from '@/cahier/figure/types'
import { displayedByDefault } from '@/cahier/figure/types'
import type { FigureDiscoveryResource } from '@/cahier/figure/discovery'
import { atelierReferenceFixture } from './helpers/atelierFixtures'

const voiture = { resource: 'acces_voiture', coordinates: { mode: 'voiture' } }
const velo = { resource: 'acces_velo', coordinates: { mode: 'velo' } }

const discovery: FigureDiscoveryResource[] = [
  {
    resource_id: 'acces_voiture', label: 'Accès en voiture', unit: '%', theme_id: 'mobilite',
    allowed_levels: ['commune', 'epci', 'departement', 'region'],
    cellule: { coordinates: [{ name: 'mode', values: [{ value: 'voiture', label: 'Voiture', unit: '%' }] }], default_point: { mode: 'voiture' } },
  },
  {
    resource_id: 'acces_velo', label: 'Accès à vélo', unit: '%', theme_id: 'mobilite',
    allowed_levels: ['commune', 'epci', 'departement', 'region'],
    cellule: { coordinates: [{ name: 'mode', values: [{ value: 'velo', label: 'Vélo', unit: '%' }] }], default_point: { mode: 'velo' } },
  },
  {
    resource_id: 'indicateur', label: 'Indicateur', unit: '%', theme_id: 'demographie',
    allowed_levels: ['commune', 'epci', 'departement', 'region'],
    cellule: { coordinates: [], default_point: {} },
  },
]

function cohorte(cell: { resource: string; coordinates: Record<string, string> }, level: string, rows: Array<[string, number | null]>): AdmittedCohort {
  return {
    key: `${cellKey(cell)}|${level}`,
    cell,
    level: level as AdmittedCohort['level'],
    availability: { status: 'available' },
    values: rows.map(([territory, value]) => ({
      territory, type: level, nom: territory, value,
      status: value === null ? 'not_available' : 'measured',
      sources: [{ sourceId: 'src', name: 'Source de test', vintageId: '2026-v1' }],
    })),
  }
}

const cohorts: AdmittedCohort[] = [
  cohorte(voiture, 'commune', [['22001', 0.5], ['22002', 0.25]]),
  cohorte(velo, 'commune', [['22001', 0.2], ['22002', 0.1]]),
  cohorte(voiture, 'epci', [['200000001', 0.4], ['200000002', 0.3]]),
]

const CELL = { resource: 'indicateur', coordinates: {} }

function docFigure(spec: unknown): Record<string, unknown> {
  return {
    type: 'doc',
    content: [{
      type: 'figure',
      attrs: { spec, id: 'f1' },
      content: [
        { type: 'figureTitle', attrs: { auto: true } },
        { type: 'figureSubtitle', attrs: { auto: true } },
        { type: 'figureAxisX', attrs: { auto: true } },
        { type: 'figureAxisY', attrs: { auto: true } },
        { type: 'figureLegend', attrs: { auto: true } },
        { type: 'figureSource', attrs: { auto: true } },
      ],
    }],
  }
}

function barsDoc(bars: unknown): Record<string, unknown> {
  return docFigure({
    prereglage: 'barres', mark: 'bar', rows: { kind: 'level', level: 'commune' }, encodings: {},
    display: displayedByDefault(), texts: {},
    bars: {
      bars,
      orientation: 'colonnes', sort: 'manuel', sortSousBarres: 'manuel', percentScale: false,
      nameSource: 'cellule',
    },
  })
}

function courbeDoc(series: unknown[]): Record<string, unknown> {
  return docFigure({
    prereglage: 'courbe', mark: 'line', rows: { kind: 'level', level: 'commune' }, encodings: {},
    display: displayedByDefault(), texts: {},
    courbe: { series, axe: 'horizon', nameSource: 'cellule' },
  })
}

function barsSpec(groupes: FigureBarsSpec['bars']): FigureBarsSpec {
  return {
    bars: groupes, orientation: 'colonnes', sort: 'manuel', sortSousBarres: 'manuel', percentScale: false,
    nameSource: 'cellule',
  }
}

function docDe(spec: FigureBarsSpec) {
  return {
    prereglage: 'barres', mark: 'bar' as const, rows: { kind: 'level' as const, level: 'commune' as const }, encodings: {},
    display: displayedByDefault(), texts: {}, bars: spec,
  }
}

function compose(spec: ReturnType<typeof docDe>) {
  const model = composeFigure({
    spec: resoudreSpecFigure(spec, LISTE_CONDITIONS_VIDE), reference: atelierReferenceFixture, cohorts, discovery,
    cahierTerritory: atelierReferenceFixture.find((t) => t.territoire === '22001')!,
  })
  expect(model.bars).toBeTruthy()
  return model.bars!
}

describe('alpha — migration des anciens documents (#1489)', () => {
  it('Barres : sous-barre demiTeinte true -> alpha 45 sur TOUS ses segments, false/absent -> absent, sans perte', () => {
    const legende = {
      conditions: { A: { source: { kind: 'reference', attribut: 'littoral', niveau: 'commune' }, condition: { kind: 'dans', valeurs: ['C'] } } },
      expression: 'A', auto: true,
    }
    const ancien: Record<string, unknown> = {
      bars: [
        {
          id: 'g1',
          barres: [
            {
              id: 'empilee', demiTeinte: true,
              segments: [
                { cell: voiture, territory: { kind: 'cahier' }, filtre: legende },
                { cell: velo, territory: { kind: 'fixed', type: 'region', id: '53' }, alpha: undefined },
              ],
            },
            { id: 'claire', demiTeinte: false, segments: [{ cell: voiture, territory: { kind: 'cahier' } }] },
            { id: 'neuve', segments: [{ cell: velo, territory: { kind: 'cahier' } }] },
          ],
        },
      ],
      orientation: 'colonnes', sort: 'manuel', percentScale: false,
      nameSource: 'cellule',
    }
    const migre = normaliserPartBarres(ancien as never)
    const [empilee, claire, neuve] = migre.bars[0]!.barres
    expect(empilee!.segments.map((s) => s.alpha)).toEqual([45, 45])
    expect(empilee!.segments[0]!.filtre).toEqual(legende)
    expect(empilee!.segments[1]!.territory).toEqual({ kind: 'fixed', type: 'region', id: '53' })
    expect('demiTeinte' in empilee!).toBe(false)
    expect(claire!.segments[0]!.alpha).toBeUndefined()
    expect('demiTeinte' in claire!).toBe(false)
    expect(neuve!.segments[0]!.alpha).toBeUndefined()

    // Idempotente : une seconde passe rend la spec à l'identique (même objet).
    const encore = normaliserPartBarres(migre)
    expect(encore).toBe(migre)
    expect(encore.bars[0]!.barres[0]!.segments.map((s) => s.alpha)).toEqual([45, 45])
  })

  it('Barres : un ancien document enregistré se recharge migré et redevient un schéma courant valide', () => {
    const ancien = {
      type: 'doc',
      content: [{
        type: 'figure',
        attrs: {
          id: 'f1',
          spec: {
            prereglage: 'barres', mark: 'bar', rows: { kind: 'level', level: 'commune' }, encodings: {},
            display: displayedByDefault(), texts: {},
            bars: {
              bars: [{ id: 'b', demiTeinte: true, segments: [{ cell: CELL, territory: { kind: 'cahier' } }] }],
              orientation: 'colonnes', sort: 'manuel', percentScale: false,
              nameSource: 'cellule',
            },
          },
        },
        content: [
          { type: 'figureTitle', attrs: { auto: true } },
          { type: 'figureSubtitle', attrs: { auto: true } },
          { type: 'figureAxisX', attrs: { auto: true } },
          { type: 'figureAxisY', attrs: { auto: true } },
          { type: 'figureLegend', attrs: { auto: true } },
          { type: 'figureSource', attrs: { auto: true } },
        ],
      }],
    }
    const recharge = upgradeV3FigureNodes(JSON.parse(JSON.stringify(ancien)))
    expect(documentInvalidPath(recharge)).toBeNull()
    const [figure] = documentFigures(recharge) as Array<{ bars?: FigureBarsSpec }>
    expect(figure!.bars!.bars[0]!.barres[0]!.segments[0]!.alpha).toBe(45)
    expect('demiTeinte' in (figure!.bars!.bars[0]!.barres[0] as object)).toBe(false)
    // Le document courant, lui, refuse encore la clé historique.
    expect(documentInvalidPath(recharge)).toBeNull()
    const encoreLegacy = JSON.parse(JSON.stringify(ancien))
    expect(documentInvalidPath(encoreLegacy)).not.toBeNull()
  })

  it('Courbe : série demiTeinte true -> alpha 45, false/absent -> absent, idempotente et rechargeable', () => {
    const ancienne: Record<string, unknown> = {
      series: [
        { id: 's1', cell: CELL, territory: { kind: 'cahier' }, demiTeinte: true },
        { id: 's2', cell: CELL, territory: { kind: 'fixed', type: 'region', id: '53' }, demiTeinte: false },
        { id: 's3', cell: CELL, territory: { kind: 'cahier' } },
      ],
      axe: 'horizon', nameSource: 'cellule',
      labels: { s2: 'Ma série' },
    }
    const migre = normaliserPartCourbe(ancienne as never)
    expect(migre.series.map((s) => s.alpha)).toEqual([45, undefined, undefined])
    expect(migre.series[0]).toMatchObject({ id: 's1', cell: CELL, territory: { kind: 'cahier' }, alpha: 45 })
    expect(migre.series[1]).toMatchObject({ id: 's2', territory: { kind: 'fixed', type: 'region', id: '53' } })
    expect('demiTeinte' in migre.series[0]!).toBe(false)
    expect('demiTeinte' in migre.series[1]!).toBe(false)
    expect(migre.labels).toEqual({ s2: 'Ma série' })
    expect(normaliserPartCourbe(migre)).toBe(migre)

    const ancienDoc = courbeDoc([
      { id: 's1', cell: CELL, territory: { kind: 'cahier' }, demiTeinte: true },
    ])
    const recharge = upgradeV3FigureNodes(JSON.parse(JSON.stringify(ancienDoc)))
    expect(documentInvalidPath(recharge)).toBeNull()
    const [figure] = documentFigures(recharge) as Array<{ courbe?: FigureCourbeSpec }>
    expect(figure!.courbe!.series[0]!.alpha).toBe(45)
    expect(documentInvalidPath(courbeDoc([{ id: 's1', cell: CELL, territory: { kind: 'cahier' }, demiTeinte: true }]))).not.toBeNull()
  })
})

describe('alpha — schéma courant (#1489)', () => {
  it('accepte alpha 0, 45 et 100 par segment et par série ; refuse hors bornes, non numérique et demiTeinte', () => {
    const avecSegment = (segment: unknown) => barsDoc([{ id: 'g1', barres: [{ id: 'b1', segments: [segment] }] }])
    const groupe = (segment: unknown) => documentInvalidPath(avecSegment(segment))
    expect(groupe({ cell: CELL, territory: { kind: 'cahier' }, alpha: 0 })).toBeNull()
    expect(groupe({ cell: CELL, territory: { kind: 'cahier' }, alpha: 45 })).toBeNull()
    expect(groupe({ cell: CELL, territory: { kind: 'cahier' }, alpha: 100 })).toBeNull()
    expect(groupe({ cell: CELL, territory: { kind: 'cahier' }, alpha: 101 })).toBeTruthy()
    expect(groupe({ cell: CELL, territory: { kind: 'cahier' }, alpha: -1 })).toBeTruthy()
    expect(groupe({ cell: CELL, territory: { kind: 'cahier' }, alpha: '45' })).toBeTruthy()
    // La clé historique reste refusée sur la forme courante.
    const legacy = documentInvalidPath(barsDoc([{ id: 'g1', barres: [{ id: 'b1', demiTeinte: true, segments: [{ cell: CELL, territory: { kind: 'cahier' } }] }] }]))
    expect(legacy).toBeTruthy()

    const courbe = (serie: unknown) => courbeDoc([serie])
    expect(documentInvalidPath(courbe({ id: 's1', cell: CELL, territory: { kind: 'cahier' }, alpha: 45 }))).toBeNull()
    expect(documentInvalidPath(courbe({ id: 's1', cell: CELL, territory: { kind: 'cahier' }, alpha: 100 }))).toBeNull()
    expect(documentInvalidPath(courbe({ id: 's1', cell: CELL, territory: { kind: 'cahier' }, alpha: 101 }))).toBeTruthy()
    expect(documentInvalidPath(courbe({ id: 's1', cell: CELL, territory: { kind: 'cahier' }, alpha: '45' }))).toBeTruthy()
    expect(documentInvalidPath(courbe({ id: 's1', cell: CELL, territory: { kind: 'cahier' }, demiTeinte: true }))).toBeTruthy()
  })
})

describe('alpha — modèle, fill, légende (#1489)', () => {
  it('Barres : alpha 45 reproduit exactement la teinte de l’ancienne demi-teinte ; 100 = pleine couleur', () => {
    const legace = barsSpec([{ id: 'g1', barres: [{ id: 'b1', segments: [{ cell: voiture, territory: { kind: 'cahier' } }] }] }])
    const pleine = compose(docDe(legace)).bars[0]!.segments[0]!.fill
    const attenuée = compose(docDe(barsSpec([
      { id: 'g1', barres: [{ id: 'b1', segments: [{ cell: voiture, territory: { kind: 'cahier' }, alpha: 45 }] }] },
    ]))).bars[0]!.segments[0]!.fill
    expect(pleine).not.toContain('color-mix')
    expect(attenuée).toBe(`color-mix(in srgb, ${pleine} 45%, transparent)`)
    // Parité migration : l'ancien document migré dessine exactement la même teinte.
    const migre = normaliserPartBarres({
      bars: [{ id: 'b1', demiTeinte: true, segments: [{ cell: voiture, territory: { kind: 'cahier' } }] }],
      orientation: 'colonnes', sort: 'manuel', percentScale: false, nameSource: 'cellule',
    } as never)
    expect(compose(docDe(migre)).bars[0]!.segments[0]!.fill).toBe(attenuée)
    // Alpha explicite 100 = rendu pleine couleur.
    const cent = compose(docDe(barsSpec([
      { id: 'g1', barres: [{ id: 'b1', segments: [{ cell: voiture, territory: { kind: 'cahier' }, alpha: 100 }] }] },
    ]))).bars[0]!.segments[0]!.fill
    expect(cent).toBe(pleine)

    // Segments d'une même barre : alphas différents, chacun sa teinte.
    const mixte = compose(docDe(barsSpec([{
      id: 'g1',
      barres: [{
        id: 'b1',
        segments: [
          { cell: voiture, territory: { kind: 'cahier' } },
          { cell: velo, territory: { kind: 'cahier' }, alpha: 70 },
        ],
      }],
    }]))).bars[0]!
    expect(mixte.segments[0]!.fill).not.toContain('color-mix')
    expect(mixte.segments[1]!.fill).toContain(' 70%, transparent)')
  })

  it('Barres : l’identité de légende porte la valeur d’alpha, et la catégorie garde l’échantillon le plus plein', () => {
    const spec = barsSpec([
      {
        id: 'g1',
        barres: [
          { id: 'a', segments: [{ cell: voiture, territory: { kind: 'cahier' } }] },
          { id: 'b', segments: [{ cell: voiture, territory: { kind: 'cahier' }, alpha: 45 }] },
          { id: 'c', segments: [{ cell: voiture, territory: { kind: 'cahier' }, alpha: 70 }] },
        ],
      },
    ])
    const docSpec = docDe(spec)
    const model = compose(docSpec)
    const ck = cellKey(voiture)
    expect(model.legend.map((e) => e.key)).toEqual([ck, `${ck}#alpha-45`, `${ck}#alpha-70`])
    expect(model.legend.map((e) => e.alpha)).toEqual([undefined, 45, 70])
    expect(model.legend.map((e) => e.categoryKey)).toEqual([ck, ck, ck])
    expect(model.legend[1]!.color).toContain(' 45%, transparent)')
    expect(model.legend[2]!.color).toContain(' 70%, transparent)')
    // L'échantillon de la catégorie (Couleur des barres) est la pleine couleur, jamais une teinte.
    const categories = categoriesFigure(docSpec as never, { bars: model } as never)
    expect(categories).toHaveLength(1)
    expect(categories[0]!.color).not.toContain('color-mix')
  })

  it('Courbe : alpha de série applique le fill, 100 = pleine couleur, légende identifiée par la valeur', () => {
    const spec: FigureCourbeSpec = {
      axe: 'horizon',
      series: [
        { id: 's1', cell: { resource: 'indicateur', coordinates: {} }, territory: { kind: 'cahier' } },
        { id: 's2', cell: { resource: 'indicateur', coordinates: {} }, territory: { kind: 'cahier' }, alpha: 45 },
        { id: 's3', cell: { resource: 'indicateur', coordinates: {} }, territory: { kind: 'cahier' }, alpha: 100 },
      ],
      nameSource: 'cellule',
    }
    const doc = {
      prereglage: 'courbe', mark: 'line' as const, rows: { kind: 'level' as const, level: 'commune' as const }, encodings: {},
      display: displayedByDefault(), texts: {}, courbe: spec,
    }
    const model = composeFigure({
      spec: doc, reference: atelierReferenceFixture, cohorts: [], discovery,
      cahierTerritory: atelierReferenceFixture.find((t) => t.territoire === '22001')!,
    }).courbe!
    expect(model.series[0]!.color).not.toContain('color-mix')
    expect(model.series[1]!.alpha).toBe(45)
    expect(model.series[1]!.color).toBe(`color-mix(in srgb, ${model.series[0]!.color} 45%, transparent)`)
    expect(model.series[2]!.alpha).toBeUndefined()
    expect(model.series[2]!.color).toBe(model.series[0]!.color)
    expect(model.legend[1]!.alpha).toBe(45)
    expect(model.legend[1]!.color).toBe(model.series[1]!.color)
    expect(model.legend[0]!.alpha).toBeUndefined()
  })
})

describe('alpha — générateurs (#1489)', () => {
  it('Barres : un segment générateur porte son alpha à tous ses membres ; la réplication de pile garde l’alpha de chaque segment source', () => {
    const gen = { kind: 'generator' as const, source: { kind: 'fixed' as const, type: 'epci' as const, id: '200000001' }, level: 'commune' as const }
    const spec = barsSpec([
      {
        id: 'g1',
        barres: [{
          id: 'b1',
          segments: [
            { cell: voiture, territory: gen, alpha: 45 },
            { cell: velo, territory: gen, alpha: 70 },
          ],
        }],
      },
    ])
    const model = compose(docDe(spec))
    const membres = model.bars.filter((b) => b.generatedBy === 'b1')
    expect(membres.length).toBe(2)
    for (const membre of membres) {
      expect(membre.segments.map((s) => s.alpha)).toEqual([45, 70])
      expect(membre.segments[0]!.fill).toContain(' 45%, transparent)')
      expect(membre.segments[1]!.fill).toContain(' 70%, transparent)')
    }
  })

  it('Courbe : une série génératrice applique son alpha à toutes ses lignes membres', () => {
    const spec: FigureCourbeSpec = {
      axe: 'horizon',
      series: [{
        id: 'gen', cell: { resource: 'indicateur', coordinates: {} },
        territory: { kind: 'generator', source: { kind: 'fixed', type: 'epci', id: '200000001' }, level: 'commune' },
        alpha: 45,
      }],
      nameSource: 'cellule',
    }
    const model = composeFigure({
      spec: {
        prereglage: 'courbe', mark: 'line', rows: { kind: 'level', level: 'commune' }, encodings: {},
        display: displayedByDefault(), texts: {}, courbe: spec,
      },
      reference: atelierReferenceFixture, cohorts: [], discovery,
      cahierTerritory: atelierReferenceFixture.find((t) => t.territoire === '22001')!,
    }).courbe!
    expect(model.series.length).toBe(2)
    expect(model.series.every((s) => s.alpha === 45)).toBe(true)
    expect(model.series.every((s) => s.color.includes(' 45%, transparent)'))).toBe(true)
  })
})

describe('alpha — légende dédupliquée (#1489 ronde 2)', () => {
  const reference43 = [
    ...atelierReferenceFixture,
    ...Array.from({ length: 41 }, (_, i) => ({
      territoire: String(41001 + i), type: 'commune' as const, nom: `Commune fusionnée ${i + 1}`,
      departement: '22', epci: '200000001', classe_densite_code: null, littoral_code: null,
    })),
  ]

  it('Courbe génératrice : 43 membres au même nom, même couleur et même alpha = UNE entrée de légende (modèle détaillé et modèle rendu, donc écran et impression)', () => {
    const spec: FigureCourbeSpec = {
      axe: 'horizon',
      series: [
        {
          id: 'gen', cell: { resource: 'indicateur', coordinates: {} },
          territory: { kind: 'generator', source: { kind: 'fixed', type: 'epci', id: '200000001' }, level: 'commune' },
          alpha: 45,
        },
        {
          id: 'total', cell: { resource: 'indicateur', coordinates: {} },
          territory: { kind: 'fixed', type: 'epci', id: '200000001' },
        },
      ],
      nameSource: 'cellule',
      labels: { gen: 'Hommes', total: 'Ensemble' },
    }
    const model = composeFigure({
      spec: {
        prereglage: 'courbe', mark: 'line' as const, rows: { kind: 'level' as const, level: 'commune' as const },
        encodings: {}, display: displayedByDefault(), texts: {}, courbe: spec,
      },
      reference: reference43, cohorts: [], discovery,
      cahierTerritory: reference43.find((t) => t.territoire === '22001')!,
    })
    const membres = model.courbe!.series.filter((s) => s.generatedBy === 'gen')
    expect(membres).toHaveLength(43)
    expect(membres.every((s) => s.name === 'Hommes' && s.alpha === 45)).toBe(true)
    expect(new Set(membres.map((s) => s.color)).size).toBe(1)
    // La construction de la légende du modèle partage le même effondrement :
    // une entrée pour les 43 membres, l'agrégat distinct conservé.
    expect(model.courbe!.legend.map((e) => e.label)).toEqual(['Hommes', 'Ensemble'])
    expect(model.courbe!.legend.filter((e) => e.label === 'Hommes')).toHaveLength(1)
    // Le modèle rendu (écran ET impression/PDF, qui héritent de ces entrées) est dédupliqué aussi.
    expect(model.legend.entries).toHaveLength(2)
    expect(model.legend.entries.map((e) => e.label)).toEqual(['Hommes (non disponible)', 'Ensemble (non disponible)'])
    expect(model.legend.entries[0]!.color).not.toBe(model.legend.entries[1]!.color)
  })

  it('Courbe explicite : même nom écrit mais couleurs différentes = deux entrées distinctes', () => {
    const spec: FigureCourbeSpec = {
      axe: 'horizon',
      series: [
        { id: 's1', cell: voiture, territory: { kind: 'fixed', type: 'commune', id: '22001' } },
        { id: 's2', cell: velo, territory: { kind: 'fixed', type: 'commune', id: '22002' } },
      ],
      nameSource: 'territoire',
      labels: { s1: 'Hommes', s2: 'Hommes' },
    }
    const model = composeFigure({
      spec: {
        prereglage: 'courbe', mark: 'line' as const, rows: { kind: 'level' as const, level: 'commune' as const },
        encodings: { colour: { kind: 'source', par: 'territoire' } }, display: displayedByDefault(), texts: {},
        colours: { categories: { '22001': '#101010', '22002': '#202020' } }, courbe: spec,
      },
      reference: atelierReferenceFixture, cohorts: [], discovery,
      cahierTerritory: atelierReferenceFixture.find((t) => t.territoire === '22001')!,
    })
    expect(model.courbe!.legend).toHaveLength(2)
    expect(model.courbe!.legend.map((e) => [e.label, e.color])).toEqual([['Hommes', '#101010'], ['Hommes', '#202020']])
    expect(model.legend.entries).toHaveLength(2)
  })

  it('Barres : même libellé, même couleur enregistrée et même alpha sur deux clés de territoire distinctes = une seule entrée', () => {
    const reference = [
      ...atelierReferenceFixture,
      { territoire: '41001', type: 'commune' as const, nom: 'Même nom', departement: '29', epci: '200000002', classe_densite_code: null, littoral_code: null },
      { territoire: '41002', type: 'commune' as const, nom: 'Même nom', departement: '29', epci: '200000002', classe_densite_code: null, littoral_code: null },
    ]
    const spec: FigureBarsSpec = {
      bars: [{
        id: 'g1',
        barres: [
          { id: 'a', segments: [{ cell: voiture, territory: { kind: 'fixed', type: 'commune', id: '41001' }, alpha: 45 }] },
          { id: 'b', segments: [{ cell: voiture, territory: { kind: 'fixed', type: 'commune', id: '41002' }, alpha: 45 }] },
        ],
      }],
      orientation: 'colonnes', sort: 'manuel', sortSousBarres: 'manuel', percentScale: false,
      nameSource: 'territoire',
    }
    const model = composeFigure({
      spec: {
        prereglage: 'barres', mark: 'bar' as const, rows: { kind: 'level' as const, level: 'commune' as const },
        encodings: { colour: { kind: 'source', par: 'territoire' } }, display: displayedByDefault(), texts: {},
        colours: { categories: { '41001': '#123456', '41002': '#123456' } }, bars: resoudrePartBarres(spec, LISTE_CONDITIONS_VIDE),
      },
      reference, cohorts: [], discovery,
      cahierTerritory: reference.find((t) => t.territoire === '22001')!,
    })
    expect(model.bars!.legend).toHaveLength(1)
    expect(model.bars!.legend[0]).toMatchObject({ label: 'Même nom', alpha: 45 })
    expect(model.legend.entries).toHaveLength(1)
    expect(model.legend.entries[0]!.label).toBe('Même nom (non disponible)')
  })
})


describe('alpha — légende générateur structurelle (#1489 ronde 5)', () => {
  const reference43 = [
    ...atelierReferenceFixture,
    ...Array.from({ length: 41 }, (_, i) => ({
      territoire: String(41001 + i), type: 'commune' as const, nom: `Commune ${i + 1}`,
      departement: '22', epci: '200000001', classe_densite_code: null, littoral_code: null,
    })),
  ]
  const cohorts43 = [
    cohorte(CELL, 'commune', reference43.filter((r) => r.epci === '200000001').map((r, i) => [r.territoire, i === 0 ? null : i * 10])),
    cohorte(CELL, 'epci', [['200000001', 42]]),
  ]

  it('Courbe Variable (cellule) : générateur 43 membres + série explicite → 2 entrées d’auteur, sans suffixe territoire de membre (cas capture)', () => {
    const cell = { resource: 'acces_voiture', coordinates: {} }
    const spec: FigureCourbeSpec = {
      axe: 'mode',
      series: [
        { id: 'gen', cell, territory: { kind: 'generator', source: { kind: 'fixed', type: 'epci', id: '200000001' }, level: 'commune' } },
        { id: 'total', cell, territory: { kind: 'fixed', type: 'epci', id: '200000001' } },
      ],
      nameSource: 'cellule',
      labels: { gen: 'Femmes', total: 'Ensemble' },
    }
    const membres43 = reference43.filter((r) => r.epci === '200000001')
    const cohorts = [
      cohorte(voiture, 'commune', membres43.map((r, i) => [r.territoire, i === 0 ? null : i * 10])),
      // pas de cohorte EPCI => la série explicite "Ensemble" reste indisponible
    ]
    const model = composeFigure({
      spec: { prereglage: 'courbe', mark: 'line' as const, rows: { kind: 'level' as const, level: 'commune' as const }, encodings: {}, display: displayedByDefault(), texts: {}, courbe: spec },
      reference: reference43, cohorts, discovery,
      cahierTerritory: reference43.find((t) => t.territoire === '22001')!,
    })
    const membres = model.courbe!.series.filter((s) => s.generatedBy === 'gen')
    expect(membres).toHaveLength(43)
    // Les membres gardent un nom (identification plot/tooltip) ; la légende n'énumère pas les membres.
    expect(membres.every((s) => s.name === 'Femmes')).toBe(true)
    // Légende = unités d'auteur uniquement : le parent générateur + la série explicite.
    expect(model.courbe!.legend.map((e) => e.label)).toEqual(['Femmes', 'Ensemble'])
    expect(model.courbe!.legend).toHaveLength(2)
    // Aucun libellé de membre (suffixe territoire) ne fuit dans la légende.
    expect(model.courbe!.legend.some((e) => /·s*(Acigné|Bêcherel|Commune)/.test(e.label))).toBe(false)
    // Parent générateur non manquant car au moins un membre a une valeur.
    expect(model.courbe!.legend[0]!.missing).toBe(false)
    // Écran/PDF héritent du même modèle (entrées rendues).
    expect(model.legend.entries.map((e) => e.label)).toEqual(['Femmes', 'Ensemble (non disponible)'])
  })

  it('Courbe Variable (cellule) : parent manquant seulement si TOUS les membres sont manquants', () => {
    const cell = { resource: 'acces_voiture', coordinates: {} }
    const spec: FigureCourbeSpec = {
      axe: 'mode',
      series: [
        { id: 'gen', cell, territory: { kind: 'generator', source: { kind: 'fixed', type: 'epci', id: '200000001' }, level: 'commune' } },
      ],
      nameSource: 'cellule', labels: { gen: 'Femmes' },
    }
    const membres43 = reference43.filter((r) => r.epci === '200000001')
    const emptyCohorts = [cohorte(voiture, 'commune', membres43.map((r) => [r.territoire, null]))]
    const model = composeFigure({
      spec: { prereglage: 'courbe', mark: 'line' as const, rows: { kind: 'level' as const, level: 'commune' as const }, encodings: {}, display: displayedByDefault(), texts: {}, courbe: spec },
      reference: reference43, cohorts: emptyCohorts, discovery,
      cahierTerritory: reference43.find((t) => t.territoire === '22001')!,
    })
    expect(model.courbe!.legend).toHaveLength(1)
    expect(model.courbe!.legend[0]).toMatchObject({ label: 'Femmes', missing: true })

    // Un seul membre avec valeur => parent non manquant.
    const partial = [cohorte(voiture, 'commune', membres43.map((r, i) => [r.territoire, i === 2 ? 5 : null]))]
    const model2 = composeFigure({
      spec: { prereglage: 'courbe', mark: 'line' as const, rows: { kind: 'level' as const, level: 'commune' as const }, encodings: {}, display: displayedByDefault(), texts: {}, courbe: spec },
      reference: reference43, cohorts: partial, discovery,
      cahierTerritory: reference43.find((t) => t.territoire === '22001')!,
    })
    expect(model2.courbe!.legend[0]).toMatchObject({ label: 'Femmes', missing: false })
  })

  it('Courbe Territoire : générateur 43 membres garde une entrée par membre (couleurs/territoires distincts), pas de collapse', () => {
    const spec: FigureCourbeSpec = {
      axe: 'horizon',
      series: [
        { id: 'gen', cell: CELL, territory: { kind: 'generator', source: { kind: 'fixed', type: 'epci', id: '200000001' }, level: 'commune' } },
        { id: 'total', cell: CELL, territory: { kind: 'fixed', type: 'epci', id: '200000001' } },
      ],
      nameSource: 'territoire',
    }
    const model = composeFigure({
      spec: { prereglage: 'courbe', mark: 'line' as const, rows: { kind: 'level' as const, level: 'commune' as const }, encodings: { colour: { kind: 'source', par: 'territoire' } }, display: displayedByDefault(), texts: {}, courbe: spec },
      reference: reference43, cohorts: cohorts43, discovery,
      cahierTerritory: reference43.find((t) => t.territoire === '22001')!,
    })
    const membres = model.courbe!.series.filter((s) => s.generatedBy === 'gen')
    expect(membres).toHaveLength(43)
    // 43 membres + 1 série explicite = 44 entrées (pas de collapse en mode Territoire).
    expect(model.courbe!.legend).toHaveLength(44)
    // Couleurs distinctes par territoire (au moins plusieurs).
    expect(new Set(model.courbe!.legend.map((e) => e.color)).size).toBeGreaterThanOrEqual(10)
    // Les labels des membres sont des noms de territoire (pas le label variable générique unique).
    expect(model.courbe!.legend.filter((e) => e.key === 'total')).toHaveLength(1)
  })

  it('Barres Variable (cellule) : générateur entier répliqué sur 43 membres → 1 entrée de légende (pas N)', () => {
    const gen = { kind: 'generator' as const, source: { kind: 'fixed' as const, type: 'epci' as const, id: '200000001' }, level: 'commune' as const }
    const spec = barsSpec([{ id: 'g1', barres: [{ id: 'b1', segments: [{ cell: CELL, territory: gen }] }] }])
    const model = composeFigure({
      spec: { prereglage: 'barres', mark: 'bar' as const, rows: { kind: 'level' as const, level: 'commune' as const }, encodings: {}, display: displayedByDefault(), texts: {}, bars: resoudrePartBarres(spec, LISTE_CONDITIONS_VIDE) },
      reference: reference43, cohorts: cohorts43, discovery,
      cahierTerritory: reference43.find((t) => t.territoire === '22001')!,
    })
    const membres = model.bars!.bars.filter((b) => b.generatedBy === 'b1')
    expect(membres).toHaveLength(43)
    // Une seule entrée (unité d'auteur) malgré 43 membres.
    expect(model.bars!.legend).toHaveLength(1)
    expect(model.bars!.legend[0]!.label).not.toContain('·')
    // Parent non manquant car au moins un membre a une valeur.
    expect(model.bars!.legend[0]!.missing).toBe(false)
    expect(model.legend.entries).toHaveLength(1)
  })

  it('Barres Territoire : générateur 43 membres garde une entrée par membre territoire (pas de collapse)', () => {
    const gen = { kind: 'generator' as const, source: { kind: 'fixed' as const, type: 'epci' as const, id: '200000001' }, level: 'commune' as const }
    const spec: FigureBarsSpec = {
      bars: [{ id: 'g1', barres: [{ id: 'b1', segments: [{ cell: CELL, territory: gen }] }] }],
      orientation: 'colonnes', sort: 'manuel', sortSousBarres: 'manuel', percentScale: false,
      nameSource: 'territoire',
    }
    const model = composeFigure({
      spec: { prereglage: 'barres', mark: 'bar' as const, rows: { kind: 'level' as const, level: 'commune' as const }, encodings: { colour: { kind: 'source', par: 'territoire' } }, display: displayedByDefault(), texts: {}, bars: resoudrePartBarres(spec, LISTE_CONDITIONS_VIDE) },
      reference: reference43, cohorts: cohorts43, discovery,
      cahierTerritory: reference43.find((t) => t.territoire === '22001')!,
    })
    const membres = model.bars!.bars.filter((b) => b.generatedBy === 'b1')
    expect(membres).toHaveLength(43)
    // Mode Territoire : une entrée par membre territoire distinct, pas de collapse.
    expect(model.bars!.legend.length).toBe(43)
    expect(new Set(model.bars!.legend.map((e) => e.categoryKey)).size).toBe(43)
  })
})

describe('alpha — aucun demiTeinte de production hors couture de migration (#1489)', () => {
  it('grep propre hors seam de migration et tests', () => {
    const racine = resolve(process.cwd(), 'src')
    const seam = new Set([
      'src/cahier/figure/barres/types.ts',
      'src/cahier/figure/courbe/types.ts',
    ])
    const fichiers: string[] = []
    const parcourir = (dossier: string): void => {
      for (const entree of readdirSync(dossier)) {
        const chemin = join(dossier, entree)
        if (statSync(chemin).isDirectory()) {
          if (entree === '__tests__') continue
          parcourir(chemin)
        } else if (/\.(ts|vue|css|mjs)$/.test(entree)) {
          fichiers.push(chemin)
        }
      }
    }
    parcourir(racine)
    const restants = fichiers
      .filter((chemin) => !seam.has(relative(process.cwd(), chemin).replace(/\\/g, '/')))
      .filter((chemin) => /demiTeinte/.test(readFileSync(chemin, 'utf8')))
      .map((chemin) => relative(process.cwd(), chemin))
    expect(restants).toEqual([])
  })
})
