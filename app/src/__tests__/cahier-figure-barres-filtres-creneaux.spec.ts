/**
 * Filtres par barre (#1453) : un filtre de population par sous-barre des
 * Barres, cumulé avec le filtre de figure — jamais en remplacement.
 *
 * L'effectif d'un segment = filtre de figure ET filtre de sa sous-barre,
 * évalué par le même moteur Kleene/neutre (#1089) : un filtre de barre libre ou
 * absent laisse le filtre de figure seul ; un inconnu dans une couche rend le
 * sommet inconnu (exclu des retenus), jamais inclus.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { DOMWrapper, flushPromises, mount } from '@vue/test-utils'
import { defineComponent, nextTick, ref } from 'vue'

import { cellKey } from '@/atelier/state'
import type { AdmittedCohort } from '@/atelier/types'
import DocumentEditor from '@/atelier/DocumentEditor.vue'
import { parseCahier } from '@/cahier/cahier'
import { documentInvalidPath } from '@/cahier/document'
import DataChooser from '@/cahier/figure/DataChooser.vue'
import { composeFigure, cellulesLiees } from '@/cahier/figure/grammar'
import { figureReads } from '@/cahier/figure/read'
import { FIGURE_PREREGLAGES } from '@/cahier/figure/prereglages'
import { displayedByDefault } from '@/cahier/figure/types'
import {
  texteAppercuFiltre, type FiltreSpecData,
} from '@/cahier/figure/core/filtre'
import BarresCanvas from '@/cahier/figure/barres/BarresCanvas.vue'
import FiltreEditor from '@/cahier/figure/filtre/FiltreEditor.vue'
import {
  appliquerFiltreSegments, definirTerritoireBarres, retirerFiltreSegment,
} from '@/cahier/figure/barres/brouillon'
import { cleCibleSegment, normaliserPartBarres } from '@/cahier/figure/barres/types'
import type { FigureBarModel, FigureBarGroupModel, FigureBarsModel } from '@/cahier/figure/barres/types'
import type {
  CahierFigureSpec, CahierFigureSpecResolu, FigureBarGroupResolu, FigureBarResolu, FigureBarsSpec, FigureBarsSpecResolu,
} from '@/cahier/figure/types'
import { resoudreSpecFigure, specStockeeAvecListeDepuisResolue } from '@/cahier/conditions/listeCahier'
import type { Territoire } from '@/payload/types'
import { apiV2DepuisDecouverte, type FakeFetchV2 } from './helpers/v2ApiFixture'

/* ------------------------------------------------------------------ fixtures */

const reference: Territoire[] = [
  { territoire: '22001', type: 'commune', nom: 'Commune A', epci: '200000001', departement: '22', classe_densite_code: '7', classe_densite_libelle_public: 'Rural dispersé', littoral_code: 'NC' },
  { territoire: '22002', type: 'commune', nom: 'Commune B', epci: '200000001', departement: '22', classe_densite_code: '1', classe_densite_libelle_public: 'Grande ville', littoral_code: 'C' },
  { territoire: '29001', type: 'commune', nom: 'Commune C', epci: '200000002', departement: '29', classe_densite_code: '7', classe_densite_libelle_public: 'Rural dispersé', littoral_code: 'NC' },
  { territoire: '35001', type: 'commune', nom: 'Commune D', epci: '200000003', departement: '35', classe_densite_code: '7', classe_densite_libelle_public: 'Rural dispersé', littoral_code: 'C' },
  { territoire: '56001', type: 'commune', nom: 'Commune E', epci: '200000004', departement: '56', classe_densite_code: '7', classe_densite_libelle_public: 'Rural dispersé', littoral_code: 'C' },
  { territoire: '200000001', type: 'epci', nom: 'EPCI X', epci: null, departement: '22' },
  { territoire: '200000002', type: 'epci', nom: 'EPCI Y', epci: null, departement: '29' },
  { territoire: '200000003', type: 'epci', nom: 'EPCI Z', epci: null, departement: '35' },
  { territoire: '200000004', type: 'epci', nom: 'EPCI W', epci: null, departement: '56' },
  { territoire: '22', type: 'departement', nom: 'Département 22', epci: null, departement: null },
  { territoire: '29', type: 'departement', nom: 'Département 29', epci: null, departement: null },
  { territoire: '35', type: 'departement', nom: 'Département 35', epci: null, departement: null },
  { territoire: '56', type: 'departement', nom: 'Département 56', epci: null, departement: null },
  { territoire: '53', type: 'region', nom: 'Bretagne', epci: null, departement: null },
] as Territoire[]

const voiture = { resource: 'acces_voiture', coordinates: { mode: 'voiture' } }
const popCellule = { resource: 'population', coordinates: {} }

const discovery: any[] = [
  {
    resource_id: 'acces_voiture', label: 'Accès en voiture', unit: '%', theme_id: 'mobilite',
    allowed_levels: ['commune', 'region'],
    cellule: { coordinates: [{ name: 'mode', values: [{ value: 'voiture', label: 'Voiture', unit: '%' }] }], default_point: { mode: 'voiture' } },
  },
  {
    resource_id: 'population', label: 'Population', unit: 'hab.', theme_id: 'demographie',
    allowed_levels: ['commune', 'epci', 'region'],
    cellule: { coordinates: [], default_point: {} },
  },
  {
    resource_id: 'ind_x', label: 'Indicateur X', unit: '', theme_id: 'economie',
    allowed_levels: ['commune', 'epci'],
    cellule: { coordinates: [], default_point: {} },
  },
]

function cohorte(
  cell: { resource: string; coordinates: Record<string, string> },
  level: string,
  rows: Array<[string, number | null]>,
  extra?: (id: string) => Record<string, unknown>,
): AdmittedCohort {
  return {
    key: `${cellKey(cell)}|${level}`, cell, level: level as AdmittedCohort['level'],
    availability: { status: 'available' },
    values: rows.map(([territory, value]) => ({
      territory, type: level, nom: territory, value,
      status: value === null ? 'not_available' : 'measured',
      sources: [{ sourceId: 'src-test', name: 'Source de test', vintageId: '2026-v1' }],
      ...(extra?.(territory) ?? {}),
    })),
  } as AdmittedCohort
}

const composantes: Record<string, [number, number]> = {
  '22001': [1, 10], '22002': [10, 50], '29001': [30, 50], '35001': [20, 50], '56001': [5, 10],
}
const cohorts: AdmittedCohort[] = [
  {
    ...cohorte(voiture, 'commune', [['22001', 10], ['22002', 20], ['29001', 60], ['35001', 30], ['56001', 50]],
      (id) => ({ numerateur: composantes[id]![0], denominateur: composantes[id]![1] })),
    echelle: 100,
  },
  cohorte(voiture, 'region', [['53', 99]]),
  cohorte(popCellule, 'commune', [['22001', 5_000], ['22002', 30_000], ['29001', 25_000], ['35001', 20_000], ['56001', null]]),
  cohorte(popCellule, 'region', [['53', 100_000]]),
]

const rural: FiltreSpecData = {
  conditions: {
    A: { source: { kind: 'reference', attribut: 'classe-densite', niveau: 'commune' }, condition: { kind: 'dans', valeurs: ['7'] } },
  },
  expression: 'A', auto: true,
}
const littoralC: FiltreSpecData = {
  conditions: {
    A: { source: { kind: 'reference', attribut: 'littoral', niveau: 'commune' }, condition: { kind: 'dans', valeurs: ['C'] } },
  },
  expression: 'A', auto: true,
}
const nonLittoral: FiltreSpecData = {
  conditions: {
    A: { source: { kind: 'reference', attribut: 'littoral', niveau: 'commune' }, condition: { kind: 'dans', valeurs: ['C'] } },
  },
  expression: 'NON A', auto: false,
}
const pop10k: FiltreSpecData = {
  conditions: {
    A: { source: { kind: 'cellule', cellule: popCellule, niveau: 'commune' }, condition: { kind: 'au-moins', valeur: 10_000 } },
  },
  expression: 'A', auto: true,
}
const nonPop10k: FiltreSpecData = {
  conditions: {
    A: { source: { kind: 'cellule', cellule: popCellule, niveau: 'commune' }, condition: { kind: 'au-moins', valeur: 10_000 } },
  },
  expression: 'NON A', auto: false,
}
const memeEpci: FiltreSpecData = {
  conditions: {
    A: { source: { kind: 'reference', attribut: 'epci', niveau: 'commune' }, condition: { kind: 'dans', valeurs: ['@territoire'] } },
  },
  expression: 'A', auto: true,
}
const libre: FiltreSpecData = {
  conditions: {
    A: { source: { kind: 'cellule', cellule: popCellule, niveau: 'commune' }, condition: { kind: 'au-moins', valeur: 0 }, libre: true },
  },
  expression: '', auto: true,
}

function barre(
  id: string,
  filtre?: FiltreSpecData,
  territory: FigureBarResolu['segments'][number]['territory'] = { kind: 'fixed', type: 'region', id: '53' },
): FigureBarResolu {
  return {
    id,
    segments: [{ cell: voiture, territory, ...(filtre ? { filtre } : {}) }],
  }
}

function groupe(id: string, barres: FigureBarResolu | FigureBarResolu[], extra: Partial<FigureBarGroupResolu> = {}): FigureBarGroupResolu {
  return { id, barres: Array.isArray(barres) ? barres : [barres], ...extra }
}

function barsSpec(groupes: FigureBarGroupResolu[]): FigureBarsSpecResolu {
  return {
    bars: groupes, orientation: 'colonnes', sort: 'manuel', sortSousBarres: 'manuel', percentScale: false,
    nameSource: 'territoire',
  }
}

function specBarres(filtre: FiltreSpecData | undefined, groupes: FigureBarGroupResolu[]): CahierFigureSpecResolu {
  return {
    prereglage: 'barres', mark: 'bar', rows: { kind: 'level', level: 'region' },
    encodings: {}, display: displayedByDefault(), texts: {},
    ...(filtre ? { filtre } : {}),
    bars: barsSpec(groupes),
  }
}

/** La part Barres stockée des groupes résolus, pour les ops pures du brouillon. */
const barsStockees = (groupes: FigureBarGroupResolu[]) =>
  specStockeeAvecListeDepuisResolue(specBarres(undefined, groupes)).spec.bars!

function composer(spec: CahierFigureSpecResolu) {
  const cahier = reference.find((t) => t.territoire === '22001')!
  const model = composeFigure({ spec, reference, cohorts, discovery, cahierTerritory: cahier })
  expect(model.bars).toBeTruthy()
  return model.bars!
}

/* ------------------------------------------------------- cumul (composition) */

describe('filtres par barre — cumul figure ∧ barre (#1453)', () => {
  it('relatif « même EPCI » en portée barre puis en portée figure (#1463) : mêmes retenus, valeur recalculée', () => {
    // Le territoire du Cahier des fixtures est 22001 (EPCI X : 22001, 22002).
    // Portée barre : le filtre relatif vit sur la sous-barre seule.
    const parBarre = composer(specBarres(undefined, [
      groupe('g1', barre('b1', memeEpci)),
    ]))
    const segBarre = parBarre.bars[0]!.segments[0]!
    expect(segBarre.membresRetenus).toBe(2)
    expect(segBarre.membresTotal).toBe(5)
    // Valeur recalculée sur les passantes (poolée 11/60), jamais la publiée région 0,99.
    expect(segBarre.value).not.toBeNull()
    expect(segBarre.value).not.toBe(0.99)
    // Portée figure : le même filtre sur la figure entière retient les mêmes communes.
    const parFigure = composer(specBarres(memeEpci, [
      groupe('g1', barre('b1')),
    ]))
    const segFigure = parFigure.bars[0]!.segments[0]!
    expect(segFigure.membresRetenus).toBe(2)
    expect(segFigure.membresTotal).toBe(5)
    expect(segFigure.value).toBe(segBarre.value)
    // Sans territoire de Cahier : relatif inconnu — aucun retenu.
    const ouvert = composeFigure({
      spec: specBarres(memeEpci, [groupe('g1', barre('b1'))]),
      reference, cohorts, discovery, cahierTerritory: null,
    })
    const segOuvert = ouvert.bars!.bars[0]!.segments[0]!
    expect(segOuvert.membresRetenus).toBe(0)
  })

  it('figure rurale × barres littoral / NON littoral / aucune : intersections à la main, jamais le remplacement', () => {
    const model = composer(specBarres(rural, [
      groupe('g-littoral', barre('b-littoral', littoralC)),
      groupe('g-non-littoral', barre('b-non-littoral', nonLittoral)),
      groupe('g-sans-filtre', barre('b-sans-filtre')),
    ]))
    const [littoral, nonLittoralBarre, sansFiltre] = model.groupes!
    // Littoral seul donnerait {B, D, E} ; rural ∧ littoral = {D, E} : poolée (20+5)/(50+10).
    expect(littoral!.barres[0]!.segments[0]).toMatchObject({ membresRetenus: 2, membresTotal: 5 })
    expect(littoral!.barres[0]!.segments[0]!.value).toBeCloseTo((20 + 5) / (50 + 10) * 100)
    // Rural ∧ NON littoral (NOT C) = {A, C} : poolée (1+30)/(10+50).
    expect(nonLittoralBarre!.barres[0]!.segments[0]).toMatchObject({ membresRetenus: 2, membresTotal: 5 })
    expect(nonLittoralBarre!.barres[0]!.segments[0]!.value).toBeCloseTo((1 + 30) / (10 + 50) * 100)
    // Sans filtre de barre : la figure seule, rural = {A, C, D, E}.
    expect(sansFiltre!.barres[0]!.segments[0]).toMatchObject({ membresRetenus: 4, membresTotal: 5 })
    expect(sansFiltre!.barres[0]!.segments[0]!.value).toBeCloseTo((1 + 30 + 20 + 5) / (10 + 50 + 50 + 10) * 100)
  })

  it('deux sous-barres d’UN même groupe portent des filtres indépendants (littoral / NON littoral / aucune)', () => {
    const model = composer(specBarres(rural, [
      groupe('g-mix', [
        barre('b-littoral', littoralC),
        barre('b-non-littoral', nonLittoral),
        barre('b-sans-filtre'),
      ]),
    ]))
    const [bLittoral, bNonLittoral, bSans] = model.groupes![0]!.barres
    expect(bLittoral!.segments[0]).toMatchObject({ membresRetenus: 2, membresTotal: 5 })
    expect(bLittoral!.segments[0]!.value).toBeCloseTo((20 + 5) / (50 + 10) * 100)
    expect(bNonLittoral!.segments[0]).toMatchObject({ membresRetenus: 2, membresTotal: 5 })
    expect(bNonLittoral!.segments[0]!.value).toBeCloseTo((1 + 30) / (10 + 50) * 100)
    expect(bSans!.segments[0]).toMatchObject({ membresRetenus: 4, membresTotal: 5 })
    expect(bSans!.segments[0]!.value).toBeCloseTo((1 + 30 + 20 + 5) / (10 + 50 + 50 + 10) * 100)
  })

  it('filtre de barre libre (inerte) ou vide = filtre de figure seul', () => {
    const model = composer(specBarres(rural, [
      groupe('g-libre', barre('b-libre', libre)),
      groupe('g-vide', barre('b-vide', { conditions: {}, expression: '', auto: true })),
    ]))
    for (const groupeModel of model.groupes!) {
      expect(groupeModel.barres[0]!.segments[0]).toMatchObject({ membresRetenus: 4, membresTotal: 5 })
      expect(groupeModel.barres[0]!.segments[0]!.value).toBeCloseTo((1 + 30 + 20 + 5) / 120 * 100)
    }
  })

  it('inconnu dans une couche ⇒ inconnu au sommet, exclu des retenus (aussi sous NON dans l’autre couche)', () => {
    const model = composer(specBarres(pop10k, [
      groupe('g-littoral', barre('b-littoral', littoralC)),
    ]))
    // pop ≥ 10 000 ∧ littoral : {B, D}. E : pop inconnue ∧ littoral oui = inconnu, exclu.
    expect(model.groupes![0]!.barres[0]!.segments[0]).toMatchObject({ membresRetenus: 2, membresTotal: 5 })
    expect(model.groupes![0]!.barres[0]!.segments[0]!.value).toBeCloseTo((10 + 20) / (50 + 50) * 100)

    const modelNon = composer(specBarres(littoralC, [
      groupe('g-non-pop', barre('b-non-pop', nonPop10k)),
    ]))
    // littoral ∧ NON(pop ≥ 10 000) : B/D échouent au NON, E : oui ∧ NOT(inconnu)=inconnu.
    // Personne ne passe définitivement : 0 retenu, segment absent.
    const segment = modelNon.groupes![0]!.barres[0]!.segments[0]!
    expect(segment).toMatchObject({ membresRetenus: 0, membresTotal: 5, value: null })
    expect(segment.reason).toContain('Aucun membre')
  })

  it('niveau propre aux deux couches : valeur publiée intacte, aucun compte de membres', () => {
    const model = composer(specBarres(pop10k, [
      groupe('g-commune', barre('b-commune', littoralC, { kind: 'cahier' })),
    ]))
    // Le segment se lit sur la commune A (5 000 hab., non littorale) : aux Barres,
    // un prédicat à son niveau propre ne change jamais la valeur publiée (#1089).
    const segment = model.groupes![0]!.barres[0]!.segments[0]!
    expect(segment.value).toBe(10) // 0,1 publié, intact
    expect(segment.membresRetenus).toBeUndefined()
    expect(segment.passingMembers).toBeUndefined()
  })

  it('prédicat de figure neutre pour la cible (niveau propre région) : la barre seule décide, par le neutre existant', () => {
    const popRegion: FiltreSpecData = {
      conditions: {
        A: { source: { kind: 'cellule', cellule: popCellule, niveau: 'region' }, condition: { kind: 'au-moins', valeur: 0 } },
      },
      expression: 'A', auto: true,
    }
    const model = composer(specBarres(popRegion, [
      groupe('g-rural', barre('b-rural', rural)),
    ]))
    // ET(neutre, rural) = rural : {A, C, D, E}.
    expect(model.groupes![0]!.barres[0]!.segments[0]).toMatchObject({ membresRetenus: 4, membresTotal: 5 })
  })

  it('neutre dans la barre (revanche) : prédicat de barre au niveau propre du segment, la figure décide', () => {
    const popRegion: FiltreSpecData = {
      conditions: {
        A: { source: { kind: 'cellule', cellule: popCellule, niveau: 'region' }, condition: { kind: 'au-moins', valeur: 0 } },
      },
      expression: 'A', auto: true,
    }
    const model = composer(specBarres(rural, [
      groupe('g-neutre', barre('b-neutre', popRegion)),
    ]))
    // ET(rural, neutre-region) = rural : {A, C, D, E}, poolée rurale.
    const segment = model.groupes![0]!.barres[0]!.segments[0]!
    expect(segment).toMatchObject({ membresRetenus: 4, membresTotal: 5 })
    expect(segment.value).toBeCloseTo((1 + 30 + 20 + 5) / (10 + 50 + 50 + 10) * 100)
  })

  it('expression invalide d’une barre : ses segments en erreur, les autres barres (même groupe) intactes', () => {
    const invalide: FiltreSpecData = {
      conditions: { A: pop10k.conditions.A! }, expression: 'A ET Z', auto: false,
    }
    const spec = specBarres(undefined, [
      groupe('g-mix', [
        barre('b-invalide', invalide),
        barre('b-sain'),
      ]),
    ])
    const model = composeFigure({
      spec, reference, cohorts, discovery,
      cahierTerritory: reference.find((t) => t.territoire === '22001')!,
    })
    const [invalideBarre, sain] = model.bars!.groupes![0]!.barres
    expect(invalideBarre!.segments[0]!.value).toBeNull()
    expect(invalideBarre!.segments[0]!.reason).toContain('Z')
    expect(invalideBarre!.segments[0]).toMatchObject({ membresRetenus: 0, membresTotal: 0 })
    // L'autre barre du même créneau garde sa valeur publiée (région 99 %), jamais contaminée.
    expect(sain!.segments[0]!.value).toBe(99)
    // Revue 5 : l'erreur de barre reste locale au segment — jamais globale.
    expect(model.filterInfo?.erreur ?? null).toBeNull()
    expect(model.emptyText ?? null).toBeNull()
    expect(model.bars!.emptyText ?? null).toBeNull()
  })

  it('sous-titre auto : filtres de barres seuls, verbalisés par barre et joints', () => {
    const bars = barsSpec([
      groupe('g1', [
        barre('b1', littoralC),
        barre('b2', rural),
      ]),
      groupe('g2', barre('b3')),
    ])
    bars.labels = { b1: 'Barre littoral', b2: 'Barre rurale' }
    const spec = {
      ...specBarres(undefined, bars.bars),
      bars,
      display: displayedByDefault(),
    }
    const model = composeFigure({
      spec, reference, cohorts, discovery,
      cahierTerritory: reference.find((t) => t.territoire === '22001')!,
    })
    expect(model.subtitle).toBe(
      'Barre littoral : Littorale · Barre rurale : Classe de densité : Rural dispersé',
    )
    expect(model.subtitleVisible).toBe(true)
  })

  it('sous-titre auto : figure puis barres ; un sous-titre écrit gagne toujours', () => {
    const bars = barsSpec([groupe('g1', barre('b1', littoralC))])
    bars.labels = { b1: 'Barre littoral' }
    const base = {
      ...specBarres(rural, bars.bars),
      bars,
      display: displayedByDefault(),
    }
    const cahier = reference.find((t) => t.territoire === '22001')!
    const combine = composeFigure({ spec: base, reference, cohorts, discovery, cahierTerritory: cahier })
    expect(combine.subtitle).toBe('Classe de densité : Rural dispersé · Barre littoral : Littorale')
    const ecrit = composeFigure({
      spec: { ...base, texts: { subtitle: 'Sous-titre écrit' } },
      reference, cohorts, discovery, cahierTerritory: cahier,
    })
    expect(ecrit.subtitle).toBe('Sous-titre écrit')
  })

  it('un filtre de barre alimente le sous-titre du modèle sans aucun drapeau d’affichage (#1607)', () => {
    const avecBarre = specBarres(undefined, [groupe('g1', barre('b1', littoralC))])
    const cahier = reference.find((t) => t.territoire === '22001')!
    const model = composeFigure({ spec: avecBarre, reference, cohorts, discovery, cahierTerritory: cahier })
    expect(avecBarre.display).toEqual({ points: false })
    expect(model.subtitle).toContain('Littorale')
    expect(model.subtitleVisible).toBe(true)
    const libreSeul = specBarres(undefined, [groupe('g1', barre('b1', libre))])
    expect(libreSeul.display).toEqual({ points: false })
  })

  it('aperçu de figure : une erreur de barre ignorée, les comptes de figure seuls', () => {
    const invalide: FiltreSpecData = {
      conditions: { A: pop10k.conditions.A! }, expression: 'A ET Z', auto: false,
    }
    const model = composeFigure({
      spec: specBarres(rural, [
        groupe('g-invalide', barre('b-invalide', invalide)),
        groupe('g-sain', barre('b-sain')),
      ]),
      reference, cohorts, discovery,
      cahierTerritory: reference.find((t) => t.territoire === '22001')!,
    })
    const apercu = texteAppercuFiltre(model)!
    expect(apercu).toContain('4 communes retenues sur 5')
    expect(apercu).not.toContain('Z')
    expect(apercu).not.toContain('0 commune retenue sur 0')
  })

  it('plan de lecture : prédicat de barre et recalcul au niveau membre lus aux côtés de la figure', () => {
    const spec = specBarres(rural, [groupe('g-pop', barre('b-pop', pop10k))])
    const reads = figureReads(spec, 'region').map((r) => `${r.cell.resource}|${r.level}`)
    expect(reads).toContain('population|commune')
    expect(reads).toContain('acces_voiture|commune')
    expect(reads).toContain('acces_voiture|region')
    expect(cellulesLiees(spec).map((c) => c.resource)).toContain('population')
  })
})

describe('filtres par segment — deux segments d’une même barre (#1488)', () => {
  function specDeuxSegments(filtreFigure?: FiltreSpecData): CahierFigureSpecResolu {
    return specBarres(filtreFigure, [groupe('g1', [{
      id: 'b1',
      segments: [
        { cell: voiture, territory: { kind: 'fixed', type: 'region', id: '53' }, filtre: rural },
        { cell: voiture, territory: { kind: 'fixed', type: 'region', id: '53' }, filtre: littoralC },
      ],
    }])])
  }

  it('deux segments d’une même barre retiennent des membres et calculent des valeurs différents', () => {
    const model = composer(specDeuxSegments())
    const barre = model.bars[0]!
    expect(barre.segments).toHaveLength(2)
    expect(barre.segments[0]).toMatchObject({ membresRetenus: 4, membresTotal: 5 })
    expect(barre.segments[0]!.value).toBeCloseTo((1 + 30 + 20 + 5) / (10 + 50 + 50 + 10) * 100)
    expect(barre.segments[1]).toMatchObject({ membresRetenus: 3, membresTotal: 5 })
    expect(barre.segments[1]!.value).toBeCloseTo((10 + 20 + 5) / (50 + 50 + 10) * 100)
    expect(barre.segments[0]!.value).not.toBe(barre.segments[1]!.value)
    const complet = composeFigure({
      spec: specDeuxSegments(), reference, cohorts, discovery,
      cahierTerritory: reference.find((t) => t.territoire === '22001')!,
    })
    const apercu = texteAppercuFiltre(complet)!
    expect(apercu).toContain('4 communes retenues sur 5')
    expect(apercu).toContain('3 communes retenues sur 5')
  })

  it('le filtre de figure se cumule au filtre de CHAQUE segment, jamais en remplacement', () => {
    // Figure rurale : segment 0 rural ∩ rural = rural (4/5) ; segment 1 rural ∩ littoral C = {D,E} (2/5).
    const model = composer(specDeuxSegments(rural))
    const barre = model.bars[0]!
    expect(barre.segments[0]).toMatchObject({ membresRetenus: 4, membresTotal: 5 })
    expect(barre.segments[1]).toMatchObject({ membresRetenus: 2, membresTotal: 5 })
    expect(barre.segments[1]!.value).toBeCloseTo((20 + 5) / (50 + 10) * 100)
  })

  it('erreur locale : un segment en erreur n’affecte ni l’autre segment ni la figure', () => {
    const invalide: FiltreSpecData = { conditions: { A: pop10k.conditions.A! }, expression: 'A ET Z', auto: false }
    const spec = specBarres(undefined, [groupe('g1', [{
      id: 'b1',
      segments: [
        { cell: voiture, territory: { kind: 'fixed', type: 'region', id: '53' }, filtre: invalide },
        { cell: voiture, territory: { kind: 'fixed', type: 'region', id: '53' }, filtre: littoralC },
      ],
    }])])
    const model = composeFigure({
      spec, reference, cohorts, discovery,
      cahierTerritory: reference.find((t) => t.territoire === '22001')!,
    })
    const barre = model.bars!.bars[0]!
    expect(barre.segments[0]!.value).toBeNull()
    expect(barre.segments[0]!.reason).toContain('Z')
    expect(barre.segments[1]!.value).toBeCloseTo((10 + 20 + 5) / (50 + 50 + 10) * 100)
    expect(model.filterInfo?.erreur ?? null).toBeNull()
  })
})

/* ------------------------------------------------------------ brouillon pur */

describe('brouillon — filtres de segment copiés profondément (#1488)', () => {
  it('appliquer : copie profonde par segment choisi, les autres intacts, la spec d’entrée inchangée', () => {
    const base = barsStockees([
      groupe('g1', [barre('g1'), barre('g1b')]),
      groupe('g2', barre('g2', rural)),
      groupe('g3', barre('g3')),
    ])
    const next = appliquerFiltreSegments(base, [cleCibleSegment('g1', 0), cleCibleSegment('g3', 0)], 'B')
    expect(next.bars[0]!.barres[0]!.segments[0]!.filtre).toBe('B')
    expect(next.bars[0]!.barres[1]!.segments[0]!.filtre).toBeUndefined()
    expect(next.bars[2]!.barres[0]!.segments[0]!.filtre).toBe('B')
    expect(next.bars[1]!.barres[0]!.segments[0]!.filtre).toBe('A')
    expect(base.bars[0]!.barres[0]!.segments[0]!.filtre).toBeUndefined()
  })

  it('deux segments d’une même barre portent des filtres indépendants (clé barId::rang)', () => {
    const base = barsStockees([groupe('g1', [{
      id: 'b1',
      segments: [
        { cell: voiture, territory: { kind: 'fixed', type: 'region', id: '53' } },
        { cell: popCellule, territory: { kind: 'fixed', type: 'region', id: '53' } },
      ],
    }])])
    const next = appliquerFiltreSegments(base, [cleCibleSegment('b1', 1)], 'B')
    expect(next.bars[0]!.barres[0]!.segments[0]!.filtre).toBeUndefined()
    expect(next.bars[0]!.barres[0]!.segments[1]!.filtre).toBe('B')
    expect(base.bars[0]!.barres[0]!.segments[1]!.filtre).toBeUndefined()
  })

  it('appliquer un brouillon vide retire le filtre du segment choisi, seulement lui', () => {
    const base = barsStockees([
      groupe('g1', [barre('b1', littoralC), barre('b2', rural)]),
      groupe('g2', barre('b3', rural)),
    ])
    const next = appliquerFiltreSegments(base, [cleCibleSegment('b1', 0)], '')
    expect(next.bars[0]!.barres[0]!.segments[0]!.filtre).toBeUndefined()
    expect(next.bars[0]!.barres[1]!.segments[0]!.filtre).toBe('B')
    expect(next.bars[1]!.barres[0]!.segments[0]!.filtre).toBe('B')
  })

  it('retirer le filtre d’un segment ne touche que ce segment (même dans une barre à deux segments)', () => {
    const base = barsStockees([
      groupe('g1', [barre('b1', littoralC), barre('b2', rural)]),
      groupe('g2', [{
        id: 'b3',
        segments: [
          { cell: voiture, territory: { kind: 'fixed', type: 'region', id: '53' }, filtre: littoralC },
          { cell: popCellule, territory: { kind: 'fixed', type: 'region', id: '53' }, filtre: rural },
        ],
      }]),
    ])
    const next = retirerFiltreSegment(base, cleCibleSegment('b3', 1))
    expect(next.bars[0]!.barres[0]!.segments[0]!.filtre).toBe('A')
    expect(next.bars[0]!.barres[1]!.segments[0]!.filtre).toBe('B')
    expect(next.bars[1]!.barres[0]!.segments[0]!.filtre).toBe('A')
    expect(next.bars[1]!.barres[0]!.segments[1]!.filtre).toBeUndefined()
    expect(base.bars[1]!.barres[0]!.segments[1]!.filtre).toBe('B')
  })

  it('territoire collectif : tous les segments des barres nommées changent, les autres non, en une écriture', () => {
    const baseResolue: FigureBarsSpecResolu = {
      bars: [
        groupe('g1', [
          { id: 'b1', segments: [{ cell: popCellule, territory: { kind: 'cahier' } }] },
          { id: 'b2', segments: [
            { cell: popCellule, territory: { kind: 'cahier' } },
            { cell: voiture, territory: { kind: 'fixed', type: 'commune', id: '22001' } },
          ] },
        ]),
        groupe('g2', [
          { id: 'b3', segments: [{ cell: popCellule, territory: { kind: 'cahier' } }] },
          { id: 'b4', segments: [{ cell: popCellule, territory: { kind: 'fixed', type: 'commune', id: '29001' } }] },
        ]),
      ],
      orientation: 'colonnes', sort: 'manuel', percentScale: false,
      nameSource: 'cellule',
    }
    const base = specStockeeAvecListeDepuisResolue({
      prereglage: 'barres', mark: 'bar', rows: { kind: 'level', level: 'region' },
      encodings: {}, display: displayedByDefault(), texts: {}, bars: baseResolue,
    }).spec.bars!
    const cible = { kind: 'fixed' as const, type: 'region' as const, id: '53' }
    const next = definirTerritoireBarres(base, ['b1', 'b2', 'b3'], cible)
    expect(next.bars[0]!.barres[0]!.segments[0]!.territory).toEqual(cible)
    expect(next.bars[0]!.barres[1]!.segments).toHaveLength(2)
    expect(next.bars[0]!.barres[1]!.segments.every((s) => s.territory.kind === 'fixed' && s.territory.id === '53')).toBe(true)
    expect(next.bars[1]!.barres[0]!.segments[0]!.territory).toEqual(cible)
    // La barre non sélectionnée reste intacte ; la spec d'entrée aussi.
    expect(next.bars[1]!.barres[1]!.segments[0]!.territory).toEqual({ kind: 'fixed', type: 'commune', id: '29001' })
    expect(base.bars[0]!.barres[0]!.segments[0]!.territory).toEqual({ kind: 'cahier' })
    expect(base.bars[1]!.barres[0]!.segments[0]!.territory).toEqual({ kind: 'cahier' })
    // Déjà dans le territoire demandé : aucune écriture inutile.
    expect(definirTerritoireBarres(base, ['b1'], { kind: 'cahier' })).toBe(base)
  })
})

/* ------------------------------------------------------ schéma et aller-retour */

function docAvecBars(bars: unknown, filtre?: unknown) {
  return {
    type: 'doc',
    content: [{
      type: 'figure',
      attrs: {
        id: 'f1',
        spec: {
          prereglage: 'barres', mark: 'bar', rows: { kind: 'level', level: 'region' },
          encodings: {}, display: displayedByDefault(), texts: {},
          ...(filtre ? { filtre } : {}),
          bars,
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
}

describe('schéma, migration et aller-retour des filtres de segment (#1488)', () => {
  it('un document groupé avec filtres de segment valide et se recharge à l’identique', () => {
    const groupes = [
      groupe('g1', [barre('b1', littoralC), barre('b2', rural)]),
      groupe('g2', barre('b3')),
    ]
    const bars = barsStockees(groupes)
    expect(documentInvalidPath(docAvecBars(bars, 'A'))).toBeNull()
    const recharge = JSON.parse(JSON.stringify(bars)) as FigureBarsSpec
    expect(recharge).toEqual(bars)
    expect(normaliserPartBarres(recharge)).toEqual(bars)
    const avant = composer(specBarres(rural, groupes))
    const apres = composer(resoudreSpecFigure(
      specStockeeAvecListeDepuisResolue(specBarres(rural, groupes)).spec,
      specStockeeAvecListeDepuisResolue(specBarres(rural, groupes)).liste,
    ))
    expect(apres.groupes!.map((g) => g.barres.map((b) => b.segments[0]!.membresRetenus)))
      .toEqual(avant.groupes!.map((g) => g.barres.map((b) => b.segments[0]!.membresRetenus)))
  })

  it('migration : un ancien filtre de barre se copie sur CHAQUE segment, en copies indépendantes, une seule fois', () => {
    const legacy = {
      ...barsSpec([]),
      bars: [{
        id: 'g1',
        barres: [{
          id: 'b1',
          filtre: rural,
          segments: [
            { cell: voiture, territory: { kind: 'fixed', type: 'region', id: '53' } },
            { cell: popCellule, territory: { kind: 'fixed', type: 'region', id: '53' } },
          ],
        }, {
          id: 'b2',
          segments: [{ cell: voiture, territory: { kind: 'fixed', type: 'region', id: '53' } }],
        }],
      }],
    } as unknown as Parameters<typeof normaliserPartBarres>[0]
    const migre = normaliserPartBarres(legacy)
    const [b1, b2] = migre.bars[0]!.barres
    expect('filtre' in (b1 as object)).toBe(false)
    expect(b1!.segments[0]!.filtre).toBe('A')
    expect(b1!.segments[1]!.filtre).toBe('A')
    // Absent reste absent.
    expect(b2!.segments[0]!.filtre).toBeUndefined()
    // Idempotente : une seconde normalisation rend le même objet/spec.
    const encore = normaliserPartBarres(migre)
    expect(encore).toBe(migre)
    expect(encore).toEqual(migre)
    // Les expressions sont des chaînes : aucun aliasing possible entre segments.
  })

  it('migration à la lecture : parseCahier migre un ancien filtre de barre avant de valider et le rouvre', () => {
    const legacyBars = {
      ...barsSpec([]),
      bars: [{
        id: 'g1',
        barres: [{
          id: 'b1',
          filtre: littoralC,
          segments: [
            { cell: voiture, territory: { kind: 'fixed', type: 'region', id: '53' } },
            { cell: popCellule, territory: { kind: 'fixed', type: 'region', id: '53' } },
          ],
        }],
      }],
    }
    const cahier = {
      schemaVersion: 3, id: 'cahier-legacy', title: 'Ancien',
      pages: [{ id: 'page-1', title: 'Page', document: docAvecBars(legacyBars) }],
    }
    const parsed = parseCahier(JSON.parse(JSON.stringify(cahier)))
    expect(parsed.ok).toBe(true)
    if (!parsed.ok) return
    const spec = ((parsed.cahier as any).pages[0].document.content[0]).attrs.spec as CahierFigureSpec
    const barreLue = spec.bars!.bars[0]!.barres[0]!
    expect('filtre' in (barreLue as object)).toBe(false)
    expect(barreLue.segments[0]!.filtre).toBe('A')
    expect(barreLue.segments[1]!.filtre).toBe('A')
    // Rechargement à l'identique après migration : plus rien à migrer.
    const reopened = parseCahier(JSON.parse(JSON.stringify(parsed.cahier)))
    expect(reopened.ok).toBe(true)
    if (!reopened.ok) return
    const specRelue = ((reopened.cahier as any).pages[0].document.content[0]).attrs.spec as CahierFigureSpec
    expect(specRelue.bars!.bars[0]!.barres[0]!.segments[0]!.filtre).toBe('A')
    expect(documentInvalidPath(((reopened.cahier as any).pages[0].document))).toBeNull()
  })

  it('un document groupé sans filtre de segment est inchangé par la normalisation', () => {
    const bars = barsStockees([groupe('g1', barre('b1')), groupe('g2', barre('b2'))])
    expect(normaliserPartBarres(bars)).toEqual(bars)
    expect(documentInvalidPath(docAvecBars(bars))).toBeNull()
    const plat = {
      ...bars,
      bars: bars.bars.flatMap((g) => g.barres),
    } as unknown as Parameters<typeof normaliserPartBarres>[0]
    const migre = normaliserPartBarres(plat)
    expect(migre.bars.every((g) => !('filtre' in g))).toBe(true)
  })

  it('le validateur refuse un filtre de segment altéré, en nommant le segment et le champ', () => {
    const bars = barsSpec([groupe('g1', barre('b1', littoralC)), groupe('g2', barre('b2'))])
    const altereAttribut = JSON.parse(JSON.stringify(bars)) as FigureBarsSpec
    altereAttribut.bars[0]!.barres[0]!.segments[0]!.filtre = {
      conditions: {
        A: { source: { kind: 'reference', attribut: 'attribut-inconnu', niveau: 'commune' }, condition: { kind: 'dans', valeurs: ['C'] } },
      },
      expression: 'A', auto: true,
    } as unknown as string
    const chemin = documentInvalidPath(docAvecBars(altereAttribut))
    expect(chemin).toBeTruthy()
    expect(chemin).toContain('figure.bars.bars[0].barres[0].segments[0].filtre')

    const altereCle = JSON.parse(JSON.stringify(bars)) as any
    altereCle.bars[0].barres[0].segments[0].filtre.clefEnTrop = true
    const cheminCle = documentInvalidPath(docAvecBars(altereCle))
    expect(cheminCle).toBeTruthy()
    expect(cheminCle).toContain('.segments[0].filtre')
  })

  it('le validateur refuse un filtre au niveau de la BARRE ou du groupe, en nommant son chemin', () => {
    const bars = barsSpec([groupe('g1', barre('b1', littoralC))])
    const barreLegacy = JSON.parse(JSON.stringify(bars)) as any
    barreLegacy.bars[0].barres[0].filtre = littoralC
    expect(documentInvalidPath(docAvecBars(barreLegacy))).toContain('figure.bars.bars[0].barres[0].filtre')

    const groupeLegacy = JSON.parse(JSON.stringify(bars)) as any
    groupeLegacy.bars[0].filtre = littoralC
    expect(documentInvalidPath(docAvecBars(groupeLegacy))).toContain('figure.bars.bars[0].filtre')
  })
})

/* ------------------------------------------------------------ interface : toile */

const montages: Array<{ unmount: () => void }> = []
const hotes: HTMLElement[] = []

function fakeFetch(): FakeFetchV2 {
  const valeursUI: Record<string, Array<[string, number]>> = {
    population: [['22001', 5_000], ['22002', 30_000], ['29001', 25_000]],
    ind_x: [['22001', 10], ['22002', 20], ['29001', 30]],
    ind_y: [['22001', 1], ['22002', 2], ['29001', 3]],
    acces_voiture: [['22001', 0.1], ['22002', 0.2], ['29001', 0.6]],
  }
  return apiV2DepuisDecouverte({
    reference: referenceUI,
    decouverte: discovery,
    valeurs: Object.fromEntries(discovery.map((ressource) => [
      ressource.resource_id,
      {
        parNiveau: {
          commune: valeursUI[ressource.resource_id] ?? [['22001', 1]],
          region: [['53', 99]],
        },
      },
    ])),
  })
}

async function attendreAcquisitions(): Promise<void> {
  for (let i = 0; i < 5; i++) { await flushPromises(); await nextTick() }
}

beforeEach(() => {
  ;(window as any).matchMedia = (window as any).matchMedia || (() => ({ matches: false, addEventListener() {}, removeEventListener() {} }))
  vi.stubGlobal('fetch', fakeFetch())
})
afterEach(() => {
  montages.splice(0).forEach((w) => w.unmount())
  hotes.splice(0).forEach((h) => h.remove())
  vi.unstubAllGlobals()
})

const boutonParTexte = (w: any, texte: string) =>
  w.findAll('button').find((b: any) => b.text() === texte)!

/** Référence d'interface : 3 communes (A rurale non littorale, B littorale, C rurale). */
const referenceUI: Territoire[] = [
  { territoire: '22001', type: 'commune', nom: 'Commune A', epci: '200000001', departement: '22', classe_densite_code: '7', classe_densite_libelle_public: 'Rural dispersé', littoral_code: 'NC' },
  { territoire: '22002', type: 'commune', nom: 'Commune B', epci: '200000001', departement: '22', classe_densite_code: '1', classe_densite_libelle_public: 'Grande ville', littoral_code: 'C' },
  { territoire: '29001', type: 'commune', nom: 'Commune C', epci: '200000002', departement: '29', classe_densite_code: '7', classe_densite_libelle_public: 'Rural dispersé', littoral_code: 'NC' },
  { territoire: '200000001', type: 'epci', nom: 'EPCI X', epci: null, departement: '22' },
  { territoire: '200000002', type: 'epci', nom: 'EPCI Y', epci: null, departement: '29' },
  { territoire: '53', type: 'region', nom: 'Bretagne', epci: null, departement: null },
] as Territoire[]

const pop20000: FiltreSpecData = {
  conditions: {
    A: { source: { kind: 'cellule', cellule: popCellule, niveau: 'commune' }, condition: { kind: 'au-moins', valeur: 20_000 } },
  },
  expression: 'A', auto: true,
}

function specUI(over: { filtre?: FiltreSpecData; groupes: FigureBarGroupResolu[] }): CahierFigureSpecResolu {
  return {
    prereglage: 'barres', mark: 'bar', rows: { kind: 'level', level: 'region' },
    encodings: {}, display: displayedByDefault(), texts: {},
    ...(over.filtre ? { filtre: over.filtre } : {}),
    bars: {
      bars: over.groupes, orientation: 'colonnes', sort: 'manuel', percentScale: false,
      nameSource: 'territoire',
    },
  }
}

const REGION_UI = { kind: 'fixed', type: 'region', id: '53' } as const
const COMMUNE_UI = { kind: 'fixed', type: 'commune', id: '22001' } as const
/** Une barre simple sur un territoire (région 53 par défaut), à la population. */
function barrePopUI(
  id: string,
  filtre?: FiltreSpecData,
  territory: FigureBarResolu['segments'][number]['territory'] = REGION_UI,
): FigureBarResolu {
  return {
    id,
    segments: [{ cell: popCellule, territory, ...(filtre ? { filtre } : {}) }],
  }
}
/** Sélection de segments par la liste Territoire(s) : pilote la même portée que la toile. */
async function choisirViaTerritoire(w: any, cles: readonly string[]): Promise<void> {
  await w.find('[data-onglet="territoire"]').trigger('click')
  await attendreAcquisitions()
  for (const cle of cles) await w.find(`[data-territoire-cible="${cle}"]`).trigger('click')
  await w.find('[data-onglet="filtre"]').trigger('click')
  await attendreAcquisitions()
}

function groupePop(id: string, libelle: string, barres: FigureBarResolu | FigureBarResolu[]): FigureBarGroupResolu {
  return { id, libelle, barres: Array.isArray(barres) ? barres : [barres] }
}

function monterChoix(spec: CahierFigureSpecResolu, territoire: Territoire | null = referenceUI[5]!) {
  const convertie = specStockeeAvecListeDepuisResolue(spec)
  const wrapper = mount(DataChooser, {
    props: {
      open: true, discovery, loading: false, error: null,
      level: 'commune', spec: convertie.spec, targetEncoding: 'filtre',
      conditionsDuCahier: convertie.liste,
      prereglages: FIGURE_PREREGLAGES, reference: referenceUI, territoire,
    },
  })
  montages.push(wrapper)
  return wrapper
}

async function attendreApercu(): Promise<void> {
  await new Promise((r) => setTimeout(r, 350))
  await attendreAcquisitions()
}

const barreCanva = (w: any, id: string) => w.find(`[data-barres-canvas] [data-barre-id="${id}"]`)
const segmentCanva = (w: any, id: string, index = 0) =>
  barreCanva(w, id).find(`.cahier-barres__segment[data-segment-index="${index}"]`)

describe('dialogue — portée du filtre par barres dans la toile (#1453)', () => {
  // Filtre de figure pop20000 : non vide avec les filtres de b1 (littoral C) et b2 (pop20000)
  // — les deux barres restent dessinées donc leurs segments cliquables (#1488).
  // Barres à la commune : les prédicats de niveau commune n'ont aucun effet
  // membres sur une cible commune, donc les barres restent dessinées et leurs
  // segments cliquables dans la toile de portée (#1488).
  const specDeuxBarres = () => specUI({
    filtre: pop20000,
    groupes: [
      groupePop('g1', 'Créneau mixte', [
        barrePopUI('b1', littoralC, COMMUNE_UI),
        barrePopUI('b2', pop20000, COMMUNE_UI),
      ]),
    ],
  })

  it('le sélecteur « Figure entière » et la toile des barres existent ; défaut = figure entière', async () => {
    const w = monterChoix(specDeuxBarres())
    await attendreAcquisitions()
    const toggle = w.find('[data-portee-figure]')
    expect(toggle.exists()).toBe(true)
    expect(toggle.text()).toContain('Figure entière')
    expect(toggle.attributes('aria-pressed')).toBe('true')
    expect(w.find('[data-barres-canvas]').exists()).toBe(true)
    expect(barreCanva(w, 'b1').exists()).toBe(true)
    expect(barreCanva(w, 'b2').exists()).toBe(true)
    expect(w.findAll('.cahier-barres__segment--choisi')).toHaveLength(0)
    // Contexte d'édition par défaut : le filtre de figure (population ≥ 20 000).
    expect(w.find('[data-filtre-condition-lettre="A"]').exists()).toBe(true)
    expect(w.text()).toContain('population ≥')
  })

  it('cliquer une barre la sélectionne (surbrillance forte) ; re-cliquer la désélectionne et revient à la figure', async () => {
    const w = monterChoix(specDeuxBarres())
    await attendreAcquisitions()
    await segmentCanva(w, 'b1').trigger('click')
    expect(segmentCanva(w, 'b1').classes()).toContain('cahier-barres__segment--choisi')
    expect(segmentCanva(w, 'b1').classes()).toContain('cahier-barres__segment--choisi')
    expect(segmentCanva(w, 'b2').classes()).not.toContain('cahier-barres__segment--choisi')
    expect(w.find('[data-portee-figure]').attributes('aria-pressed')).toBe('false')
    // Le brouillon édité démarre du filtre stocké de la barre (littoral).
    expect(w.text()).toContain('littorale')
    // Re-cliquer la même barre la retire : retour à la portée figure.
    await segmentCanva(w, 'b1').trigger('click')
    expect(segmentCanva(w, 'b1').classes()).not.toContain('cahier-barres__segment--choisi')
    expect(w.find('[data-portee-figure]').attributes('aria-pressed')).toBe('true')
    expect(w.text()).toContain('population ≥')
  })

  it('multi-sélection : deux barres choisies restent surlignées ; Figure entière vide la sélection', async () => {
    const w = monterChoix(specDeuxBarres())
    await attendreAcquisitions()
    await segmentCanva(w, 'b1').trigger('click')
    await segmentCanva(w, 'b2').trigger('click')
    expect(segmentCanva(w, 'b1').classes()).toContain('cahier-barres__segment--choisi')
    expect(segmentCanva(w, 'b2').classes()).toContain('cahier-barres__segment--choisi')
    // Le brouillon partagé reste celui initialisé à la première barre (b1, littoral).
    expect(w.text()).toContain('littorale')
    await w.find('[data-portee-figure]').trigger('click')
    expect(segmentCanva(w, 'b1').classes()).not.toContain('cahier-barres__segment--choisi')
    expect(segmentCanva(w, 'b2').classes()).not.toContain('cahier-barres__segment--choisi')
    expect(w.find('[data-portee-figure]').attributes('aria-pressed')).toBe('true')
  })

  it('Valider en portée barres : copie profonde sur CHAQUE barre choisie (même groupe), filtre de figure intact', async () => {
    const spec = specDeuxBarres()
    const w = monterChoix(spec)
    await attendreAcquisitions()
    await segmentCanva(w, 'b1').trigger('click')
    await segmentCanva(w, 'b2').trigger('click')
    const champ = w.find('[data-filtre-expression]')
    ;(champ.element as HTMLInputElement).value = 'NON A'
    await champ.trigger('input')
    await boutonParTexte(w, 'Valider').trigger('click')
    const sauvegarde = w.emitted('save')?.at(-1)?.[0] as CahierFigureSpec
    expect(sauvegarde).toBeTruthy()
    // Figure entière inchangée (format stocké : expression seule, #1654).
    expect(sauvegarde.filtre).toBe('A')
    const [b1, b2] = sauvegarde.bars!.bars[0]!.barres
    expect(b1!.segments[0]!.filtre).toBe('NON A')
    expect(b2!.segments[0]!.filtre).toEqual(b1!.segments[0]!.filtre)
    // La spec d'entrée n'a pas été mutée par le dialogue.
    expect(spec.bars!.bars[0]!.barres[0]!.segments[0]!.filtre!.expression).toBe('A')
  })

  it('Valider en portée figure : seule la figure change, les filtres de barres restent', async () => {
    const w = monterChoix(specDeuxBarres())
    await attendreAcquisitions()
    const champ = w.find('[data-filtre-expression]')
    ;(champ.element as HTMLInputElement).value = 'NON A'
    await champ.trigger('input')
    await boutonParTexte(w, 'Valider').trigger('click')
    const sauvegarde = w.emitted('save')?.at(-1)?.[0] as CahierFigureSpec
    expect(sauvegarde.filtre).toBe('NON A')
    expect(sauvegarde.bars!.bars[0]!.barres[0]!.segments[0]!.filtre).toBe('B')
    expect(sauvegarde.bars!.bars[0]!.barres[1]!.segments[0]!.filtre).toBe('A')
  })

  it('Annuler en portée barres : rien n’est commité, la spec d’entrée est intacte', async () => {
    const spec = specDeuxBarres()
    const w = monterChoix(spec)
    await attendreAcquisitions()
    await segmentCanva(w, 'b1').trigger('click')
    const champ = w.find('[data-filtre-expression]')
    ;(champ.element as HTMLInputElement).value = 'NON A'
    await champ.trigger('input')
    await boutonParTexte(w, 'Annuler').trigger('click')
    expect(w.emitted('cancel')).toBeTruthy()
    expect(w.emitted('save')).toBeUndefined()
    expect(spec.bars!.bars[0]!.barres[0]!.segments[0]!.filtre).toEqual(littoralC)
    expect(spec.filtre).toEqual(pop20000)
  })

  it('aperçu en portée barres : les retenus des seules barres choisies', async () => {
    const spec = specUI({
      groupes: [
        groupePop('g1', 'Créneau mixte', [
          barrePopUI('b1', littoralC),
          barrePopUI('b2', rural),
        ]),
      ],
    })
    const w = monterChoix(spec)
    await attendreAcquisitions()
    // Choisir b2 seule : son brouillon part de son filtre stocké (rural = 2 sur 3).
    await choisirViaTerritoire(w, ['b2::0'])
    await attendreApercu()
    const apercu = w.find('[data-filtre-apercu]')
    expect(apercu.exists()).toBe(true)
    expect(apercu.text()).toContain('2 communes retenues sur 3')
    expect(apercu.text()).not.toContain('1 commune retenue')
  })

  it('aperçu en portée barres : b1 seule (littoral) ne montre pas les retenus de b2', async () => {
    const spec = specUI({
      groupes: [
        groupePop('g1', 'Créneau mixte', [
          barrePopUI('b1', littoralC),
          barrePopUI('b2', rural),
        ]),
      ],
    })
    const w = monterChoix(spec)
    await attendreAcquisitions()
    await choisirViaTerritoire(w, ['b1::0'])
    await attendreApercu()
    const apercu = w.find('[data-filtre-apercu]')
    expect(apercu.exists()).toBe(true)
    expect(apercu.text()).toContain('1 commune retenue sur 3')
    expect(apercu.text()).not.toContain('2 communes retenues')
  })

  it('les éditions survivent aux changements de portée : figure puis barre puis figure', async () => {
    const w = monterChoix(specDeuxBarres())
    await attendreAcquisitions()
    const champFigure = w.find('[data-filtre-expression]')
    ;(champFigure.element as HTMLInputElement).value = 'NON A'
    await champFigure.trigger('input')
    // Aller à la barre 1 (son brouillon démarre de son filtre stocké)…
    await segmentCanva(w, 'b1').trigger('click')
    expect((w.find('[data-filtre-expression]').element as HTMLInputElement).value).toBe('B')
    expect(w.text()).toContain('littorale')
    // …éditer la barre, revenir à la figure : l'édition de figure est toujours là.
    const champBarre = w.find('[data-filtre-expression]')
    ;(champBarre.element as HTMLInputElement).value = 'A OU NON A'
    await champBarre.trigger('input')
    await w.find('[data-portee-figure]').trigger('click')
    expect((w.find('[data-filtre-expression]').element as HTMLInputElement).value).toBe('NON A')
    expect(w.text()).toContain('population ≥')
    // Revenir à la barre 1 : son édition est conservée, pas le stocké.
    await segmentCanva(w, 'b1').trigger('click')
    expect((w.find('[data-filtre-expression]').element as HTMLInputElement).value).toBe('A OU NON A')
  })

  it('chaque barre garde son brouillon : changer de barre recharge celui de la barre', async () => {
    const w = monterChoix(specDeuxBarres())
    await attendreAcquisitions()
    await segmentCanva(w, 'b2').trigger('click')
    expect(w.text()).toContain('population ≥')
    const champ = w.find('[data-filtre-expression]')
    ;(champ.element as HTMLInputElement).value = 'NON A'
    await champ.trigger('input')
    // Choisir aussi b1 : le contexte d'édition suit le PREMIER id écrit (b1)
    // et charge SON brouillon stocké (littoral), pas celui de b2.
    await segmentCanva(w, 'b1').trigger('click')
    expect(w.text()).toContain('littorale')
    expect(w.text()).not.toContain('population ≥')
    expect((w.find('[data-filtre-expression]').element as HTMLInputElement).value).toBe('B')
    // Décocher b1 : b2 seule, son édition NON A est conservée dans son brouillon.
    await segmentCanva(w, 'b1').trigger('click')
    expect(w.text()).toContain('population ≥')
    expect((w.find('[data-filtre-expression]').element as HTMLInputElement).value).toBe('NON A')
  })

  it('une même session : bar1=littoral, bar2=NON littoral, bar3 intacte — trois filtres distincts', async () => {
    const spec = specUI({
      groupes: [
        groupePop('g1', 'Créneau mixte', [
          barrePopUI('b1', undefined, COMMUNE_UI),
          barrePopUI('b2', undefined, COMMUNE_UI),
          barrePopUI('b3', undefined, COMMUNE_UI),
        ]),
      ],
    })
    const w = monterChoix(spec)
    await attendreAcquisitions()
    // Barre 1 : condition littoral (A = Littorale) — aucune catégorie pré-cochée (#1463) : on coche C.
    await segmentCanva(w, 'b1').trigger('click')
    await w.find('[data-filtre-ajouter-condition]').trigger('click')
    await w.find('[data-filtre-choix-reference="littoral"]').trigger('click')
    await w.find('[data-filtre-categorie="C"]').trigger('click')
    expect(w.find('[data-filtre-expression]').exists()).toBe(true)
    expect((w.find('[data-filtre-expression]').element as HTMLInputElement).value).toBe('A')
    // Barre 2 seule : Figure entière vide la sélection puis b2 ; son brouillon
    // démarre vide (pas celui de b1), on pose NON A.
    await w.find('[data-portee-figure]').trigger('click')
    await segmentCanva(w, 'b2').trigger('click')
    expect(w.text()).not.toContain('littorale')
    await w.find('[data-filtre-ajouter-condition]').trigger('click')
    await w.find('[data-filtre-choix-reference="littoral"]').trigger('click')
    await w.find('[data-filtre-categorie="C"]').trigger('click')
    const champ2 = w.find('[data-filtre-expression]')
    ;(champ2.element as HTMLInputElement).value = 'NON A'
    await champ2.trigger('input')
    // Revenir à bar1 : son édition (A) est restaurée ; re-vérifier bar2 ensuite.
    await w.find('[data-portee-figure]').trigger('click')
    await segmentCanva(w, 'b1').trigger('click')
    expect((w.find('[data-filtre-expression]').element as HTMLInputElement).value).toBe('A')
    await w.find('[data-portee-figure]').trigger('click')
    await segmentCanva(w, 'b2').trigger('click')
    expect((w.find('[data-filtre-expression]').element as HTMLInputElement).value).toBe('NON A')
    // Valider depuis la portée de b2 : les deux brouillons modifiés sont commités.
    await boutonParTexte(w, 'Valider').trigger('click')
    const sauvegarde = w.emitted('save')?.at(-1)?.[0] as CahierFigureSpec
    const [b1, b2, b3] = sauvegarde.bars!.bars[0]!.barres
    expect(b1!.segments[0]!.filtre).toBe('A')
    expect(b2!.segments[0]!.filtre).toBe('NON A')
    expect(b3!.segments[0]!.filtre).toBeUndefined()
    // La spec d'entrée reste intacte (aucune barre n'avait de filtre).
    expect(spec.bars!.bars[0]!.barres.every((b) => b.segments.every((s) => s.filtre === undefined))).toBe(true)
  })

  it('multi-sélection SANS édition ne copie pas le brouillon courant sur les autres barres', async () => {
    const w = monterChoix(specDeuxBarres())
    await attendreAcquisitions()
    await segmentCanva(w, 'b1').trigger('click')
    await segmentCanva(w, 'b2').trigger('click')
    // Les deux barres sont sélectionnées, mais rien n'est édité en multi.
    expect(segmentCanva(w, 'b2').classes()).toContain('cahier-barres__segment--choisi')
    await boutonParTexte(w, 'Valider').trigger('click')
    const sauvegarde = w.emitted('save')?.at(-1)?.[0] as CahierFigureSpec
    const [b1, b2] = sauvegarde.bars!.bars[0]!.barres
    expect(b1!.segments[0]!.filtre).toBe('B')
    expect(b2!.segments[0]!.filtre).toBe('A')
  })

  it('multi-sélection PUIS édition : le brouillon courant est copié sur chaque barre sélectionnée', async () => {
    const w = monterChoix(specDeuxBarres())
    await attendreAcquisitions()
    await segmentCanva(w, 'b1').trigger('click')
    await segmentCanva(w, 'b2').trigger('click')
    const champ = w.find('[data-filtre-expression]')
    ;(champ.element as HTMLInputElement).value = 'NON A'
    await champ.trigger('input')
    await boutonParTexte(w, 'Valider').trigger('click')
    const sauvegarde = w.emitted('save')?.at(-1)?.[0] as CahierFigureSpec
    const [b1, b2] = sauvegarde.bars!.bars[0]!.barres
    expect(b1!.segments[0]!.filtre).toBe('NON A')
    expect(b2!.segments[0]!.filtre).toEqual(b1!.segments[0]!.filtre)
  })

  it('multi-édition puis ajout d’une troisième barre : le brouillon multi est scellé sur b1+b2, b3 reste intacte', async () => {
    const spec = specUI({
      filtre: pop20000,
      groupes: [
        groupePop('g1', 'Créneau mixte', [
          barrePopUI('b1', littoralC, COMMUNE_UI),
          barrePopUI('b2', pop20000, COMMUNE_UI),
          barrePopUI('b3', undefined, COMMUNE_UI),
        ]),
      ],
    })
    const w = monterChoix(spec)
    await attendreAcquisitions()
    await segmentCanva(w, 'b1').trigger('click')
    await segmentCanva(w, 'b2').trigger('click')
    const champ = w.find('[data-filtre-expression]')
    ;(champ.element as HTMLInputElement).value = 'NON A'
    await champ.trigger('input')
    // Ajouter b3 après l'édition multi : le brouillon multi est scellé sur
    // b1 et b2 avant que la sélection ne change ; b3 n'est pas touchée.
    await segmentCanva(w, 'b3').trigger('click')
    await boutonParTexte(w, 'Valider').trigger('click')
    const sauvegarde = w.emitted('save')?.at(-1)?.[0] as CahierFigureSpec
    const [b1, b2, b3] = sauvegarde.bars!.bars[0]!.barres
    expect(b1!.segments[0]!.filtre).toBe('NON A')
    expect(b2!.segments[0]!.filtre).toBe('NON A')
    expect(b3!.segments[0]!.filtre).toBeUndefined()
    expect(sauvegarde.filtre).toBe('A')
  })

  it('aperçu de figure : l’erreur d’une barre non choisie n’y paraît pas', async () => {
    const invalide: FiltreSpecData = {
      conditions: { A: pop20000.conditions.A! }, expression: 'A ET Z', auto: false,
    }
    const spec = specUI({
      groupes: [
        groupePop('g1', 'Créneau mixte', [
          barrePopUI('b1', littoralC),
          barrePopUI('b2', invalide),
        ]),
      ],
    })
    const w = monterChoix(spec)
    await attendreAcquisitions()
    await attendreApercu()
    const apercu = w.find('[data-filtre-apercu]')
    expect(apercu.exists()).toBe(true)
    expect(apercu.text()).toContain('1 commune retenue sur 3')
    expect(apercu.text()).not.toContain('Z')
  })

  it('portée barres : l’erreur stockée de la barre choisie s’y montre seule ; éditer la corrige', async () => {
    const invalide: FiltreSpecData = {
      conditions: { A: pop20000.conditions.A! }, expression: 'A ET Z', auto: false,
    }
    const spec = specUI({
      groupes: [
        groupePop('g1', 'Créneau mixte', [
          barrePopUI('b1', littoralC),
          barrePopUI('b2', invalide),
        ]),
      ],
    })
    const w = monterChoix(spec)
    await attendreAcquisitions()
    // Portée b2 seule, choisie depuis la liste Territoire(s) (sa barre est sans
    // segment dessiné à cause de l'erreur) : son brouillon stocké est invalide —
    // l'erreur paraît dans l'éditeur et Valider est bloqué.
    await choisirViaTerritoire(w, ['b2::0'])
    expect(w.find('[data-filtre-erreur]').text()).toContain('Z')
    expect(boutonParTexte(w, 'Valider').attributes('disabled')).toBeDefined()
    // Passer à b1 seule (vraie barre filtrante, valeur absente ici) charge le
    // brouillon valide de b1 : l'erreur stockée de b2 (non éditée) ne s'affiche plus.
    // (La sélection précédente est restaurée à la réouverture #1663 revue round 4 :
    // on la retire d'abord, puis on choisit b1.)
    await choisirViaTerritoire(w, ['b2::0', 'b1::0'])
    expect(w.find('[data-filtre-erreur]').exists()).toBe(false)
    await attendreApercu()
    const apercu = w.find('[data-filtre-apercu]')
    expect(apercu.exists()).toBe(true)
    expect(apercu.text()).not.toContain('Z')
  })

  it('réouverture d’un spec sauvegardé avec filtre déjà appliqué : aperçu retenu du générateur, jamais sans effet (#1488)', async () => {
    const generateur = {
      kind: 'generator' as const,
      source: { kind: 'fixed' as const, type: 'epci' as const, id: '200000001' },
      level: 'commune' as const,
    }
    const sauvee = JSON.parse(JSON.stringify(specUI({
      filtre: pop20000,
      groupes: [groupePop('g1', 'Créneau généré', [{
        id: 'b1',
        segments: [{ cell: popCellule, territory: generateur, placement: 'dans-groupe' }],
      }])],
    }))) as CahierFigureSpecResolu
    const w = monterChoix(sauvee)
    await attendreApercu()
    const apercu = w.find('[data-filtre-apercu]')
    expect(apercu.exists()).toBe(true)
    expect(apercu.text()).toContain('1 commune retenue sur 2')
    expect(apercu.text()).not.toContain('ne change pas les valeurs des barres')
  })

  it('portée segments : dans une barre à deux segments, l’aperçu ne parle que du segment choisi (#1488)', async () => {
    const spec = specUI({
      groupes: [groupePop('g1', 'Créneau deux segments', [{
        id: 'b1',
        segments: [
          { cell: popCellule, territory: { kind: 'fixed', type: 'region', id: '53' }, filtre: rural },
          { cell: popCellule, territory: { kind: 'fixed', type: 'region', id: '53' }, filtre: littoralC },
        ],
      }])],
    })
    const w = monterChoix(spec)
    await attendreAcquisitions()
    await choisirViaTerritoire(w, ['b1::0'])
    await attendreApercu()
    let apercu = w.find('[data-filtre-apercu]')
    expect(apercu.text()).toContain('2 communes retenues sur 3')
    expect(apercu.text()).not.toContain('1 commune retenue')
    await choisirViaTerritoire(w, ['b1::0', 'b1::1'])
    await attendreApercu()
    apercu = w.find('[data-filtre-apercu]')
    expect(apercu.text()).toContain('1 commune retenue sur 3')
    expect(apercu.text()).not.toContain('2 communes retenues')
  })

  it('portée segments : l’erreur d’un segment invalide ne paraît que quand CE segment est choisi', async () => {
    const invalide: FiltreSpecData = {
      conditions: { A: pop20000.conditions.A! }, expression: 'A ET Z', auto: false,
    }
    const spec = specUI({
      groupes: [groupePop('g1', 'Créneau deux segments', [{
        id: 'b1',
        segments: [
          { cell: popCellule, territory: { kind: 'fixed', type: 'region', id: '53' }, filtre: invalide },
          { cell: popCellule, territory: { kind: 'fixed', type: 'region', id: '53' }, filtre: rural },
        ],
      }])],
    })
    const w = monterChoix(spec)
    await attendreAcquisitions()
    // Le segment en erreur n'a pas de rectangle dessiné : on le choisit par la
    // liste Territoire(s), qui pilote la même portée de filtre.
    await choisirViaTerritoire(w, ['b1::0'])
    expect(w.find('[data-filtre-erreur]').text()).toContain('Z')
    expect(boutonParTexte(w, 'Valider').attributes('disabled')).toBeDefined()
    await choisirViaTerritoire(w, ['b1::0', 'b1::1'])
    expect(w.find('[data-filtre-erreur]').exists()).toBe(false)
    await attendreApercu()
    const apercu = w.find('[data-filtre-apercu]')
    expect(apercu.text()).toContain('2 communes retenues sur 3')
    expect(apercu.text()).not.toContain('Z')
  })

  it('portée segments : chaque segment d’une même barre garde son brouillon ; Valider écrit les deux', async () => {
    const spec = specUI({
      groupes: [groupePop('g1', 'Créneau deux segments', [{
        id: 'b1',
        segments: [
          { cell: popCellule, territory: { kind: 'fixed', type: 'region', id: '53' } },
          { cell: popCellule, territory: { kind: 'fixed', type: 'region', id: '53' } },
        ],
      }])],
    })
    const w = monterChoix(spec)
    await attendreAcquisitions()
    await segmentCanva(w, 'b1', 0).trigger('click')
    await w.find('[data-filtre-ajouter-condition]').trigger('click')
    await w.find('[data-filtre-choix-reference="littoral"]').trigger('click')
    await w.find('[data-filtre-categorie="C"]').trigger('click')
    const champ = w.find('[data-filtre-expression]')
    ;(champ.element as HTMLInputElement).value = 'A'
    await champ.trigger('input')
    await w.find('[data-portee-figure]').trigger('click')
    await segmentCanva(w, 'b1', 1).trigger('click')
    await w.find('[data-filtre-ajouter-condition]').trigger('click')
    await w.find('[data-filtre-choix-reference="littoral"]').trigger('click')
    await w.find('[data-filtre-categorie="C"]').trigger('click')
    const champ2 = w.find('[data-filtre-expression]')
    ;(champ2.element as HTMLInputElement).value = 'NON A'
    await champ2.trigger('input')
    await boutonParTexte(w, 'Valider').trigger('click')
    const sauvegarde = w.emitted('save')?.at(-1)?.[0] as CahierFigureSpec
    const [seg0, seg1] = sauvegarde.bars!.bars[0]!.barres[0]!.segments
    expect(seg0!.filtre).toBe('A')
    expect(seg1!.filtre).toBe('NON A')
    expect(seg0!.filtre).not.toBe(seg1!.filtre)
  })

  it('portée segments : une Condition de Valeur sans borne bloque Valider avec sa raison (#1654, round 5)', async () => {
    const spec = specUI({
      groupes: [groupePop('g1', 'Créneau sans borne', [{
        id: 'b1',
        segments: [{ cell: popCellule, territory: { kind: 'fixed', type: 'region', id: '53' } }],
      }])],
    })
    const w = monterChoix(spec)
    await attendreAcquisitions()
    await segmentCanva(w, 'b1', 0).trigger('click')
    await w.find('[data-filtre-ajouter-condition]').trigger('click')
    await w.find('[data-filtre-choix-cellule="population"]').trigger('click')
    await attendreAcquisitions()
    expect(boutonParTexte(w, 'Valider').attributes('disabled')).toBeDefined()
    expect(w.find('.choix-donnees__raison').text()).toBe('Posez une borne pour A, ou retirez-la.')
    await boutonParTexte(w, 'Valider').trigger('click')
    expect(w.emitted('save')).toBeUndefined()
    const min = w.find('[data-filtre-borne-min]')
    ;(min.element as HTMLInputElement).value = '1000'
    await min.trigger('change')
    await attendreAcquisitions()
    expect(boutonParTexte(w, 'Valider').attributes('disabled')).toBeUndefined()
  })

  it('portée segments : multi-sélection de deux segments d’une même barre puis édition copie sur chacun', async () => {
    const spec = specUI({
      groupes: [groupePop('g1', 'Créneau deux segments', [{
        id: 'b1',
        segments: [
          { cell: popCellule, territory: { kind: 'fixed', type: 'region', id: '53' } },
          { cell: popCellule, territory: { kind: 'fixed', type: 'region', id: '53' } },
        ],
      }])],
    })
    const w = monterChoix(spec)
    await attendreAcquisitions()
    await segmentCanva(w, 'b1', 0).trigger('click')
    await segmentCanva(w, 'b1', 1).trigger('click')
    expect(segmentCanva(w, 'b1', 0).classes()).toContain('cahier-barres__segment--choisi')
    expect(segmentCanva(w, 'b1', 1).classes()).toContain('cahier-barres__segment--choisi')
    await w.find('[data-filtre-ajouter-condition]').trigger('click')
    await w.find('[data-filtre-choix-reference="littoral"]').trigger('click')
    await w.find('[data-filtre-categorie="C"]').trigger('click')
    await boutonParTexte(w, 'Valider').trigger('click')
    const sauvegarde = w.emitted('save')?.at(-1)?.[0] as CahierFigureSpec
    const [seg0, seg1] = sauvegarde.bars!.bars[0]!.barres[0]!.segments
    expect(seg0!.filtre).toBe('A')
    expect(seg1!.filtre).toBe('A')
  })

  it('Nuage : aucun sélecteur de portée (filtre de figure seul, comme avant)', async () => {
    const spec: CahierFigureSpecResolu = {
      prereglage: 'nuage', mark: 'point', rows: { kind: 'level', level: 'commune' },
      encodings: { x: { resource: 'ind_x', coordinates: {} }, y: { resource: 'population', coordinates: {} } },
      display: displayedByDefault(), texts: {}, filtre: rural,
    }
    const convertie = specStockeeAvecListeDepuisResolue(spec)
    const wrapper = mount(DataChooser, {
      props: {
        open: true, discovery, loading: false, error: null,
        level: 'commune', spec: convertie.spec, targetEncoding: 'filtre',
        conditionsDuCahier: convertie.liste,
        prereglages: FIGURE_PREREGLAGES, reference: referenceUI, territoire: referenceUI[5]!,
      },
    })
    montages.push(wrapper)
    await attendreAcquisitions()
    expect(wrapper.find('[data-portee-figure]').exists()).toBe(false)
    expect(wrapper.find('[data-canvas-portee]').exists()).toBe(false)
  })
})

describe('phrase d’effet des Barres sur territoires résolus (#1453 revue 1)', () => {
  // Segment lié au Cahier, aucun territoire de page choisi : la composition
  // lit la région de la référence (resoudreTerritoire) — le prédicat commune
  // y a un effet membres, jamais « sans effet ». Lignes aux communes : le
  // niveau de lignes ne doit jamais servir de repli pour les Barres.
  function specCahierLie(over: { filtre?: FiltreSpecData; filtreBarre?: FiltreSpecData }): CahierFigureSpecResolu {
    const barreCahier: FigureBarResolu = {
      id: 'b1',
      segments: [{ cell: popCellule, territory: { kind: 'cahier' }, ...(over.filtreBarre ? { filtre: over.filtreBarre } : {}) }],
    }
    const groupeCahier: FigureBarGroupResolu = {
      id: 'g1', libelle: 'Créneau du Cahier',
      barres: [barreCahier],
    }
    return {
      ...specUI({ filtre: over.filtre, groupes: [groupeCahier] }),
      rows: { kind: 'level', level: 'commune' },
    }
  }

  it('portée figure, territoire null : l’effet dit le recalcul membres, pas « sans effet »', async () => {
    const w = monterChoix(specCahierLie({ filtre: pop20000 }), null)
    await attendreAcquisitions()
    const effet = w.find('[data-filtre-effet]')
    expect(effet.exists()).toBe(true)
    expect(effet.text()).toContain('dans chaque barre')
    expect(effet.text()).not.toContain('Sans effet')
  })

  it('portée barre, territoire null : même phrase juste sur le filtre de la barre', async () => {
    const w = monterChoix(specCahierLie({ filtreBarre: pop20000 }), null)
    await attendreAcquisitions()
    await choisirViaTerritoire(w, ['b1::0'])
    const effet = w.find('[data-filtre-effet]')
    expect(effet.exists()).toBe(true)
    expect(effet.text()).toContain('dans chaque barre')
    expect(effet.text()).not.toContain('Sans effet')
  })

  it('générateur : le niveau segment suit le niveau membre, pas celui de la source (#1487)', async () => {
    const generateur = {
      kind: 'generator' as const,
      source: { kind: 'fixed' as const, type: 'epci' as const, id: '200000001' },
      level: 'commune' as const,
    }
    const spec = specUI({
      filtre: pop20000,
      groupes: [groupePop('g1', 'Créneau généré', [{
        id: 'b1',
        segments: [{ cell: popCellule, territory: generateur, placement: 'dans-groupe' }],
      }])],
    })
    const w = monterChoix(spec, referenceUI[3]!)
    await attendreAcquisitions()
    const effet = w.find('[data-filtre-effet]')
    expect(effet.exists()).toBe(true)
    // Niveau membre = commune : le prédicat commune est au même niveau que les
    // lignes lues, jamais « membres » contre le niveau source EPCI.
    expect(effet.text()).toContain('Sans effet sur cette figure')
    expect(effet.text()).not.toContain('dans chaque barre')
  })

  it('territoires de segments irrésolus : phrase neutre, jamais le niveau de lignes', () => {
    const w = mount(FiltreEditor, {
      props: {
        modelValue: 'A', conditions: specStockeeAvecListeDepuisResolue(specBarres(pop20000, [])).liste,
        niveauLignes: 'commune', mode: 'barres',
        niveauSegment: null, territoiresSegments: [],
        discovery, reference: referenceUI, cohorts: [],
      },
    })
    montages.push(w)
    const effet = w.find('[data-filtre-effet]')
    expect(effet.exists()).toBe(true)
    expect(effet.text()).toContain('Dans les barres où elle s’applique')
    expect(effet.text()).not.toContain('Sans effet')
  })
})

/** Un modèle de rendu minimal fidèle aux ids stables de la toile (pour cliquer les barres en test). */
function modelePour(spec: import('@/cahier/figure/barres/types').FigureBarsSpec): FigureBarsModel {
  let sourceIndex = 0
  const groupes: FigureBarGroupModel[] = spec.bars.map((groupe, indexGroupe) => {
    const barres: FigureBarModel[] = groupe.barres.map((barre) => {
      const id = barre.id ?? `barre-${sourceIndex}`
      const model: FigureBarModel = {
        id, key: id, name: id, territory: null, segments: [], total: 0, missing: false,
        sourceIndex: sourceIndex++,
      }
      return model
    })
    const premier = barres[0]!
    return { id: groupe.id ?? `groupe-${indexGroupe}`, name: premier.name, barres, sourceIndex: indexGroupe, missing: false }
  })
  return {
    orientation: spec.orientation, sort: spec.sort, sortSousBarres: spec.sortSousBarres ?? 'manuel',
    percentScale: spec.percentScale, inclineLabels: false,
    // #1539: colourSource modèle dérivé; source stockée dans encodings.colour.
    barWidth: 'moyenne', repere: null, nameSource: spec.nameSource, colourSource: 'cellule',
    sharedName: '', unit: 'hab.', minimum: 0, maximum: 100, ticks: [0, 50, 100],
    bars: groupes.flatMap((g) => g.barres), groupes, legend: [], emptyText: null, toutesIndisponibles: false,
  }
}

describe('toile — résumé et « Retirer le filtre » par segment (#1488)', () => {
  function monterCanvas(specResolue: FigureBarsSpecResolu) {
    const convertie = specStockeeAvecListeDepuisResolue({
      prereglage: 'barres', mark: 'bar', rows: { kind: 'level', level: 'region' },
      encodings: {}, display: displayedByDefault(), texts: {}, bars: specResolue,
    })
    const spec = convertie.spec.bars!
    const wrapper = mount(BarresCanvas, {
      props: {
        spec, conditionsDuCahier: convertie.liste, modele: modelePour(spec), reference: referenceUI, cahier: null,
        discovery, unite: 'hab.', loading: false, cible: { kind: 'nouvelle' } as const,
      },
    })
    montages.push(wrapper)
    return wrapper
  }

  it('le panneau résume le filtre du segment et le retire du seul segment choisi (même dans un groupe)', async () => {
    const spec: FigureBarsSpecResolu = {
      bars: [
        {
          id: 'g1',
          barres: [
            { id: 'a', segments: [{ cell: popCellule, territory: { kind: 'cahier' }, filtre: littoralC }] },
            { id: 'b', segments: [{ cell: popCellule, territory: { kind: 'cahier' }, filtre: rural }] },
          ],
        },
        { id: 'g2', barres: [{ id: 'c', segments: [{ cell: popCellule, territory: { kind: 'cahier' }, filtre: rural }] }] },
      ],
      orientation: 'colonnes', sort: 'manuel', percentScale: false,
      nameSource: 'cellule',
    }
    const w = monterCanvas(spec)
    // Un clic sélectionne la sous-barre c (sélection simple).
    await w.find('[data-barre-id="c"]').trigger('click')
    expect(w.find('[data-filtre-segment]').text()).toContain('Rural dispersé')
    const bouton = w.find('[data-retirer-filtre-segment]')
    expect(bouton.exists()).toBe(true)
    expect(bouton.text()).toBe('Retirer le filtre')
    await bouton.trigger('click')
    const next = w.emitted('update:spec')!.at(-1)![0] as FigureBarsSpec
    expect(next.bars[1]!.barres[0]!.segments[0]!.filtre).toBeUndefined()
    expect(next.bars[0]!.barres[0]!.segments[0]!.filtre).toBe('A')
    expect(next.bars[0]!.barres[1]!.segments[0]!.filtre).toBe('B')
  })

  it('deux segments d’une même barre : chaque filtre a son résumé et son Retirer, les autres restent', async () => {
    const spec: FigureBarsSpecResolu = {
      bars: [{
        id: 'g1',
        barres: [{
          id: 'a',
          segments: [
            { cell: popCellule, territory: { kind: 'cahier' }, filtre: littoralC },
            { cell: voiture, territory: { kind: 'cahier' }, filtre: rural },
          ],
        }],
      }],
      orientation: 'colonnes', sort: 'manuel', percentScale: false,
      nameSource: 'cellule',
    }
    const w = monterCanvas(spec)
    await w.find('[data-barre-id="a"]').trigger('click')
    const resumes = w.findAll('[data-filtre-segment]')
    expect(resumes).toHaveLength(2)
    expect(resumes[0]!.text()).toContain('Littorale')
    expect(resumes[1]!.text()).toContain('Rural dispersé')
    const boutons = w.findAll('[data-retirer-filtre-segment]')
    expect(boutons).toHaveLength(2)
    await boutons[1]!.trigger('click')
    const next = w.emitted('update:spec')!.at(-1)![0] as FigureBarsSpec
    expect(next.bars[0]!.barres[0]!.segments[0]!.filtre).toBe('A')
    expect(next.bars[0]!.barres[0]!.segments[1]!.filtre).toBeUndefined()
  })

  it('sans filtre sur le segment choisi : aucun bouton ni résumé', async () => {
    const spec: FigureBarsSpecResolu = {
      bars: [{ id: 'g1', barres: [{ id: 'a', segments: [{ cell: popCellule, territory: { kind: 'cahier' } }] }] }],
      orientation: 'colonnes', sort: 'manuel', percentScale: false,
      nameSource: 'cellule',
    }
    const w = monterCanvas(spec)
    await w.find('[data-barre-id="a"]').trigger('click')
    expect(w.find('[data-retirer-filtre-segment]').exists()).toBe(false)
    expect(w.find('[data-filtre-segment]').exists()).toBe(false)
  })
})

describe('toile — sélection multiple et territoire collectif (#1453)', () => {
  function specQuatreBarres(): FigureBarsSpecResolu {
    return {
      bars: [
        {
          id: 'g1',
          barres: [
            { id: 'b1', segments: [{ cell: popCellule, territory: { kind: 'cahier' } }] },
            { id: 'b2', segments: [
              { cell: popCellule, territory: { kind: 'cahier' } },
              { cell: voiture, territory: { kind: 'fixed', type: 'commune', id: '22001' } },
            ] },
          ],
        },
        {
          id: 'g2',
          barres: [
            { id: 'b3', segments: [{ cell: popCellule, territory: { kind: 'cahier' } }] },
            { id: 'b4', segments: [{ cell: popCellule, territory: { kind: 'fixed', type: 'commune', id: '29001' } }] },
          ],
        },
      ],
      orientation: 'colonnes', sort: 'manuel', percentScale: false,
      nameSource: 'cellule',
    }
  }

  function monterCollectif(specResolue: FigureBarsSpecResolu) {
    const convertie = specStockeeAvecListeDepuisResolue({
      prereglage: 'barres', mark: 'bar', rows: { kind: 'level', level: 'region' },
      encodings: {}, display: displayedByDefault(), texts: {}, bars: specResolue,
    })
    const spec = convertie.spec.bars!
    const wrapper = mount(BarresCanvas, {
      props: {
        spec, conditionsDuCahier: convertie.liste, modele: modelePour(spec), reference: referenceUI, cahier: referenceUI[5]!,
        unite: 'hab.', loading: false, cible: { kind: 'nouvelle' } as const,
      },
    })
    montages.push(wrapper)
    return wrapper
  }

  it('sélectionner trois barres puis choisir un territoire fixe met à jour tous leurs segments, pas la quatrième', async () => {
    const spec = specQuatreBarres()
    const w = monterCollectif(spec)
    await w.find('[data-barre-id="b1"]').trigger('click')
    await w.find('[data-barre-id="b2"]').trigger('click')
    await w.find('[data-barre-id="b3"]').trigger('click')
    expect(w.find('[data-barre-id="b1"]').attributes('aria-pressed')).toBe('true')
    expect(w.find('[data-barre-id="b2"]').attributes('aria-pressed')).toBe('true')
    expect(w.find('[data-barre-id="b3"]').attributes('aria-pressed')).toBe('true')
    expect(w.find('[data-barre-id="b4"]').attributes('aria-pressed')).toBe('false')
    expect(w.find('[data-panneau-collectif]').exists()).toBe(true)
    expect(w.find('[data-territoire-collectif]').exists()).toBe(true)
    // Ouvrir le menu territoire (téléporté) et choisir la région Bretagne.
    await w.find('[data-territoire-collectif]').trigger('click')
    const menu = new DOMWrapper(document.body)
    await menu.find('.bouton-comparaison__champ').setValue('Bretagne')
    await new Promise((r) => setTimeout(r, 250))
    const option = [...document.querySelectorAll('.bouton-comparaison__option:not([data-option-cahier])')]
      .find((o) => o.textContent?.includes('Bretagne'))!
    await new DOMWrapper(option).trigger('click')
    await flushPromises()
    const emissions = w.emitted('update:spec')!
    expect(emissions).toHaveLength(1)
    const next = emissions[0]![0] as FigureBarsSpec
    const cible = { kind: 'fixed', type: 'region', id: '53' }
    expect(next.bars[0]!.barres[0]!.segments[0]!.territory).toEqual(cible)
    expect(next.bars[0]!.barres[1]!.segments).toHaveLength(2)
    expect(next.bars[0]!.barres[1]!.segments.every((s) => s.territory.kind === 'fixed' && s.territory.id === '53')).toBe(true)
    expect(next.bars[1]!.barres[0]!.segments[0]!.territory).toEqual(cible)
    expect(next.bars[1]!.barres[1]!.segments[0]!.territory).toEqual({ kind: 'fixed', type: 'commune', id: '29001' })
  })

  it('basculer une barre hors de la sélection : le contrôle collectif disparaît quand il ne reste qu’une barre', async () => {
    const w = monterCollectif(specQuatreBarres())
    await w.find('[data-barre-id="b1"]').trigger('click')
    await w.find('[data-barre-id="b2"]').trigger('click')
    expect(w.find('[data-panneau-collectif]').exists()).toBe(true)
    // Re-cliquer b2 la retire : b1 seule -> panneau simple, contrôle collectif absent.
    await w.find('[data-barre-id="b2"]').trigger('click')
    expect(w.find('[data-panneau-collectif]').exists()).toBe(false)
    expect(w.find('[data-territoire-collectif]').exists()).toBe(false)
    expect(w.find('[data-panneau]').exists()).toBe(true)
    // Sélection par id stable : elle survit à un tri qui déplace le dessin.
    const trie = monterCollectif({ ...specQuatreBarres(), sort: 'descendant' })
    await trie.find('[data-barre-id="b1"]').trigger('click')
    await trie.find('[data-barre-id="b2"]').trigger('click')
    expect(trie.find('[data-panneau-collectif]').exists()).toBe(true)
  })
})

describe('rangée Données — Retirer ne retire que le filtre de figure (#1453)', () => {
  async function attendreTicks(): Promise<void> {
    for (let i = 0; i < 4; i++) { await nextTick(); await new Promise((r) => setTimeout(r, 0)) }
  }

  it('removeFigureFilter sur des Barres : figure retirée, filtres de barres intacts', async () => {
    const spec = specUI({
      filtre: rural,
      groupes: [
        groupePop('g1', 'Créneau mixte', [
          barrePopUI('b1', littoralC),
          barrePopUI('b2', rural),
        ]),
      ],
    })
    const convertie = specStockeeAvecListeDepuisResolue(spec)
    const doc = {
      type: 'doc',
      content: [{
        type: 'figure',
        attrs: { id: 'fig-retrait-barres', spec: convertie.spec, width: 'full', align: 'left', height: 'normal' },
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
    const ctx = {
      reference: ref<any>(referenceUI), cohorts: ref<any[]>([]), discovery: ref<any>(discovery),
      loading: ref(false), erreur: ref<string | null>(null), editable: ref(true),
      conditionsDuCahier: ref(convertie.liste),
    }
    const docRef = ref(doc as any)
    const Harness = defineComponent({
      components: { DocumentEditor },
      setup() { return { docRef } },
      template: '<DocumentEditor ref="ed" :model-value="docRef" :editable="true" @update:modelValue="docRef = $event" />',
    })
    const wrapper = mount(Harness, { global: { provide: { cahierFigureContext: ctx }, stubs: { teleport: true } } })
    montages.push(wrapper)
    await attendreTicks()
    const ed = (wrapper.findComponent(DocumentEditor).vm as any).editor
    let posFigure = -1
    ed.state.doc.descendants((node: any, pos: number) => {
      if (node.type.name === 'figure') posFigure = pos
      return true
    })
    expect(posFigure).toBeGreaterThanOrEqual(0)
    ed.chain().focus().setNodeSelection(posFigure).run()
    await nextTick()
    const specFigure = (): CahierFigureSpec => {
      let trouvee: any = null
      ed.state.doc.descendants((node: any) => {
        if (node.type.name === 'figure') trouvee = node.attrs.spec
        return true
      })
      return trouvee as CahierFigureSpec
    }
    ;(wrapper.findComponent(DocumentEditor).vm as any).toolbarActions.removeFigureFilter()
    await attendreTicks()
    expect(specFigure().filtre).toBeUndefined()
    expect(specFigure().bars!.bars[0]!.barres[0]!.segments[0]!.filtre).toBe('B')
    expect(specFigure().bars!.bars[0]!.barres[1]!.segments[0]!.filtre).toBe('A')
  })
})

describe('téléphone — l’éditeur par ligne reste dans le flux sous la figure épinglée (#1663 revue round 12)', () => {
  it('ouverture directe en largeur téléphone : les éditeurs sont rendus sous le wrapper épinglable (outils + figure), jamais téléportés', async () => {
    const originale = window.matchMedia
    window.matchMedia = ((requete: string) => ({
      matches: requete.includes('760'),
      media: requete,
      onchange: null,
      addEventListener() {},
      removeEventListener() {},
      addListener() {},
      removeListener() {},
      dispatchEvent() { return false },
    })) as typeof window.matchMedia
    try {
      const w = monterChoix(specUI({ groupes: [groupePop('g1', 'Créneau', [barrePopUI('b1', littoralC)])] }))
      await attendreAcquisitions()
      await w.find('[data-barre-id="b1"]').trigger('click')
      const epingle = w.find('.canvas-epingle')
      expect(epingle.exists()).toBe(true)
      expect(epingle.find('[data-figure-outils]').exists()).toBe(true)
      expect(epingle.find('[data-figure-contenu]').exists()).toBe(true)
      const panneau = w.find('[data-barres-canvas] [data-panneau]')
      expect(panneau.exists()).toBe(true)
      expect(epingle.element.contains(panneau.element)).toBe(false)
    } finally {
      window.matchMedia = originale
    }
  })

  it('le premier tiroir reste le premier enfant de la colonne des sections (bordure haute restaurée)', () => {
    const w = monterChoix(specUI({ groupes: [groupePop('g1', 'Créneau', [barrePopUI('b1', littoralC)])] }))
    const colonne = w.find('.choix-donnees__sections-colonne')
    expect(colonne.exists()).toBe(true)
    expect(colonne.element.firstElementChild?.classList.contains('choix-donnees__section')).toBe(true)
  })
})

describe('téléphone — la portée du filtre recalcule l’échelle dans le budget épinglable (#1663 revue round 14)', () => {
  it('ouverture de Population : la barre de portée apparaît, l’observateur de l’ensemble épinglable remesure et resserre la figure', async () => {
    const proto = HTMLElement.prototype
    const restaures: Array<() => void> = []
    const stubAccesseur = (prop: string, get: (el: HTMLElement) => number) => {
      const ancienne = Object.getOwnPropertyDescriptor(proto, prop)
      Object.defineProperty(proto, prop, { configurable: true, get() { return get(this as HTMLElement) } })
      restaures.push(() => {
        Reflect.deleteProperty(proto, prop)
        if (ancienne) Object.defineProperty(proto, prop, ancienne)
      })
    }
    stubAccesseur('clientWidth', (el) => el.classList.contains('choix-donnees__toile-gauche') ? 334 : el.classList.contains('choix-donnees__corps--sections') ? 334 : 0)
    stubAccesseur('clientHeight', (el) => el.classList.contains('choix-donnees__corps--sections') ? 660 : el.classList.contains('choix-donnees__toile-gauche') ? 500 : 0)
    stubAccesseur('offsetHeight', (el) => el.hasAttribute('data-figure-contenu') ? 340 : 0)
    const protoElement = Element.prototype
    const ancienneRect = Object.getOwnPropertyDescriptor(protoElement, 'getBoundingClientRect')
    Object.defineProperty(protoElement, 'getBoundingClientRect', {
      configurable: true,
      value: function (this: Element) {
        // Montage détaché (hors document) : la portée se cherche dans l'ensemble épinglé de la boîte.
        const portee = this.closest?.('.canvas-epingle')?.querySelector('[data-portee-figure]')
        const sommet = this.classList?.contains('canvas-figure') ? (portee ? 110 : 40) : 0
        return { x: 0, y: sommet, top: sommet, left: 0, bottom: sommet, right: 0, width: 0, height: 0, toJSON: () => ({}) } as DOMRect
      },
    })
    restaures.push(() => {
      Reflect.deleteProperty(protoElement, 'getBoundingClientRect')
      if (ancienneRect) Object.defineProperty(protoElement, 'getBoundingClientRect', ancienneRect)
    })
    const originaleMQ = window.matchMedia
    window.matchMedia = ((requete: string) => ({
      matches: requete.includes('760'),
      media: requete,
      onchange: null,
      addEventListener() {},
      removeEventListener() {},
      addListener() {},
      removeListener() {},
      dispatchEvent() { return false },
    })) as typeof window.matchMedia
    const observateurs: Array<{ cb: () => void; els: Set<Element> }> = []
    const ancienRO = (globalThis as Record<string, unknown>).ResizeObserver
    ;(globalThis as Record<string, unknown>).ResizeObserver = class {
      cb: () => void
      els = new Set<Element>()
      constructor(cb: () => void) { this.cb = cb; observateurs.push(this) }
      observe(el: Element) { this.els.add(el) }
      unobserve(el: Element) { this.els.delete(el) }
      disconnect() { this.els.clear() }
    }
    try {
      const convertie = specStockeeAvecListeDepuisResolue(specUI({ groupes: [groupePop('g1', 'Créneau', [barrePopUI('b1', littoralC)])] }))
      const w = mount(DataChooser, {
        props: {
          open: true, discovery, loading: false, error: null,
          level: 'commune', spec: convertie.spec,
          conditionsDuCahier: convertie.liste,
          prereglages: FIGURE_PREREGLAGES, reference: referenceUI, territoire: referenceUI[5]!,
        },
      })
      montages.push(w)
      await attendreAcquisitions()
      await nextTick()
      // Budget téléphone : plafond 257 (39 % de 660) − outils 40 → figure 217 de haut
      // (boîte arrondie au-dessus : tout le dessin réduit, libellés compris).
      expect(w.find('.canvas-figure').attributes('style')).toContain('height: 217px')
      await w.find('[data-onglet="filtre"]').trigger('click')
      await nextTick()
      expect(w.find('[data-portee-figure]').exists()).toBe(true)
      // La barre de portée a grandi l'ensemble épinglé : son observateur remesure.
      const epingle = w.find('.canvas-epingle').element as Element
      observateurs.filter((o) => o.els.has(epingle)).forEach((o) => o.cb())
      await nextTick()
      // Outils 110 (portée comprise) → figure resserrée à 147, ensemble dans le budget.
      expect(w.find('.canvas-figure').attributes('style')).toContain('height: 147px')
      expect(w.find('[data-figure-contenu]').attributes('style')).toContain('transform: scale(0.4323529411764706)')
    } finally {
      restaures.forEach((r) => r())
      window.matchMedia = originaleMQ
      ;(globalThis as Record<string, unknown>).ResizeObserver = ancienRO
    }
  })
})

describe('toile — la figure réduite traverse hôte → panneau → toile (#1663 revue round 11)', () => {
  it('les props atteignent le dessin rendu et la hauteur d’outils (marges comprises) est retranchée de la hauteur utile', async () => {
    // Tailles simulées : colonne 2000×300, boîte de figure à 40 px du haut du
    // contenu (outils + interstices), contenu de figure 340. L'échelle attendue
    // est donc (300-40)/340 — sans la soustraction elle vaudrait 300/340.
    const proto = HTMLElement.prototype
    const restaurations: Array<() => void> = []
    const stub = (prop: 'clientWidth' | 'clientHeight' | 'offsetHeight' | 'offsetTop', get: (el: HTMLElement) => number) => {
      const ancienne = Object.getOwnPropertyDescriptor(proto, prop)
      Object.defineProperty(proto, prop, { configurable: true, get() { return get(this as HTMLElement) } })
      restaurations.push(() => {
        Reflect.deleteProperty(proto, prop)
        if (ancienne) Object.defineProperty(proto, prop, ancienne)
      })
    }
    stub('clientWidth', (el) => el.classList.contains('choix-donnees__toile-gauche') ? 2000 : el.classList.contains('choix-donnees__corps--sections') ? 2400 : 0)
    stub('clientHeight', (el) => el.classList.contains('choix-donnees__toile-gauche') ? 300 : 0)
    stub('offsetHeight', (el) => el.hasAttribute('data-figure-contenu') ? 340 : 0)
    // La mesure d'outils lit les rect.top (boîte de figure à 40 sous l'ensemble épinglable).
    const protoElement = Element.prototype
    const ancienneRect = Object.getOwnPropertyDescriptor(protoElement, 'getBoundingClientRect')
    Object.defineProperty(protoElement, 'getBoundingClientRect', {
      configurable: true,
      value: function (this: Element) {
        const sommet = this.classList.contains('canvas-figure') ? 40 : 0
        return { x: 0, y: sommet, top: sommet, left: 0, bottom: sommet, right: 0, width: 0, height: 0, toJSON: () => ({}) } as DOMRect
      },
    })
    restaurations.push(() => {
      Reflect.deleteProperty(protoElement, 'getBoundingClientRect')
      if (ancienneRect) Object.defineProperty(protoElement, 'getBoundingClientRect', ancienneRect)
    })
    const ancienRO = (globalThis as Record<string, unknown>).ResizeObserver
    ;(globalThis as Record<string, unknown>).ResizeObserver = class { observe() {} unobserve() {} disconnect() {} }
    try {
      const w = monterChoix(specUI({ groupes: [groupePop('g1', 'Créneau', [barrePopUI('b1', littoralC)])] }))
      await nextTick()
      const contenu = w.find('[data-figure-contenu]')
      expect(contenu.exists()).toBe(true)
      expect(contenu.attributes('style')).toContain('width: 1010px')
      expect(contenu.attributes('style')).toContain('transform: scale(0.7647058823529411)')
      const boite = w.find('.canvas-figure')
      expect(boite.attributes('style')).toContain('width: 772px')
      expect(boite.attributes('style')).toContain('height: 260px')
    } finally {
      restaurations.forEach((r) => r())
      ;(globalThis as Record<string, unknown>).ResizeObserver = ancienRO
    }
  })
})
