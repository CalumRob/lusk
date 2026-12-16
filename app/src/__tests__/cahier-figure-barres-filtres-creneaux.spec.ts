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
import { documentInvalidPath } from '@/cahier/document'
import DataChooser from '@/cahier/figure/DataChooser.vue'
import { composeFigure, cellulesLiees } from '@/cahier/figure/grammar'
import { figureReads } from '@/cahier/figure/read'
import { FIGURE_PREREGLAGES } from '@/cahier/figure/prereglages'
import { displayedByDefault } from '@/cahier/figure/types'
import {
  avecSousTitreActiveSiFiltreAjoute, texteAppercuFiltre, type FiltreSpecData,
} from '@/cahier/figure/core/filtre'
import BarresCanvas from '@/cahier/figure/barres/BarresCanvas.vue'
import FiltreEditor from '@/cahier/figure/filtre/FiltreEditor.vue'
import {
  appliquerFiltreBarres, definirTerritoireBarres, retirerFiltreBarre,
} from '@/cahier/figure/barres/brouillon'
import { normaliserPartBarres } from '@/cahier/figure/barres/types'
import type { FigureBarModel, FigureBarGroupModel, FigureBarsModel } from '@/cahier/figure/barres/types'
import type {
  CahierFigureSpec, FigureBar, FigureBarGroup, FigureBarsSpec,
} from '@/cahier/figure/types'
import type { Territoire } from '@/payload/types'
import { observationCohort } from './helpers/atelierFixtures'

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
  cohorte(voiture, 'commune', [['22001', 0.1], ['22002', 0.2], ['29001', 0.6], ['35001', 0.3], ['56001', 0.5]],
    (id) => ({ numerateur: composantes[id]![0], denominateur: composantes[id]![1] })),
  cohorte(voiture, 'region', [['53', 0.99]]),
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
  territory: FigureBar['segments'][number]['territory'] = { kind: 'fixed', type: 'region', id: '53' },
): FigureBar {
  return {
    id,
    segments: [{ cell: voiture, territory }],
    ...(filtre ? { filtre } : {}),
  }
}

function groupe(id: string, barres: FigureBar | FigureBar[], extra: Partial<FigureBarGroup> = {}): FigureBarGroup {
  return { id, barres: Array.isArray(barres) ? barres : [barres], ...extra }
}

function barsSpec(groupes: FigureBarGroup[]): FigureBarsSpec {
  return {
    bars: groupes, orientation: 'colonnes', sort: 'manuel', sortSousBarres: 'manuel', percentScale: false,
    nameSource: 'territoire', colourSource: 'territoire',
  }
}

function specBarres(filtre: FiltreSpecData | undefined, groupes: FigureBarGroup[]): CahierFigureSpec {
  return {
    prereglage: 'barres', mark: 'bar', rows: { kind: 'level', level: 'region' },
    encodings: {}, display: displayedByDefault(), texts: {},
    ...(filtre ? { filtre } : {}),
    bars: barsSpec(groupes),
  }
}

function composer(spec: CahierFigureSpec) {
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
      display: { ...displayedByDefault(), subtitle: true },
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
      display: { ...displayedByDefault(), subtitle: true },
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

  it('activation du sous-titre : un filtre de barre seul l’active, un libre non', () => {
    const sans = specBarres(undefined, [groupe('g1', barre('b1'))])
    const avecBarre = specBarres(undefined, [groupe('g1', barre('b1', littoralC))])
    expect(avecSousTitreActiveSiFiltreAjoute(sans, avecBarre).display.subtitle).toBe(true)
    expect(avecSousTitreActiveSiFiltreAjoute(null, avecBarre).display.subtitle).toBe(true)
    const libreSeul = specBarres(undefined, [groupe('g1', barre('b1', libre))])
    expect(avecSousTitreActiveSiFiltreAjoute(sans, libreSeul).display.subtitle).toBe(false)
    // Déjà actif avant (par une barre) : le drapeau OFF de l'auteur est respecté.
    expect(avecSousTitreActiveSiFiltreAjoute(avecBarre, avecBarre).display.subtitle).toBe(false)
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

/* ------------------------------------------------------------ brouillon pur */

describe('brouillon — filtre de barre copié profondément (#1453)', () => {
  it('appliquer : copie profonde par barre choisie, les autres intacts, la spec d’entrée inchangée', () => {
    const base = barsSpec([
      groupe('g1', [barre('g1'), barre('g1b')]),
      groupe('g2', barre('g2', rural)),
      groupe('g3', barre('g3')),
    ])
    const next = appliquerFiltreBarres(base, ['g1', 'g3'], littoralC)
    expect(next.bars[0]!.barres[0]!.filtre).toEqual(littoralC)
    expect(next.bars[0]!.barres[1]!.filtre).toBeUndefined()
    expect(next.bars[2]!.barres[0]!.filtre).toEqual(littoralC)
    expect(next.bars[1]!.barres[0]!.filtre).toEqual(rural)
    expect(base.bars[0]!.barres[0]!.filtre).toBeUndefined()
    // Indépendance : modifier une barre ne touche ni l'autre ni le brouillon source.
    const valeurs1 = (next.bars[0]!.barres[0]!.filtre!.conditions.A!.condition as { valeurs: string[] }).valeurs
    valeurs1.push('NC')
    expect((next.bars[2]!.barres[0]!.filtre!.conditions.A!.condition as { valeurs: string[] }).valeurs).toEqual(['C'])
    expect((littoralC.conditions.A!.condition as { valeurs: string[] }).valeurs).toEqual(['C'])
    expect(next.bars[0]!.barres[0]!.filtre).not.toBe(next.bars[2]!.barres[0]!.filtre)
    expect(next.bars[0]!.barres[0]!.filtre!.conditions.A).not.toBe(next.bars[2]!.barres[0]!.filtre!.conditions.A)
  })

  it('appliquer un brouillon vide retire le filtre des barres choisies, seulement elles', () => {
    const base = barsSpec([
      groupe('g1', [barre('b1', littoralC), barre('b2', rural)]),
      groupe('g2', barre('b3', rural)),
    ])
    const next = appliquerFiltreBarres(base, ['b1'], { conditions: {}, expression: '', auto: true })
    expect(next.bars[0]!.barres[0]!.filtre).toBeUndefined()
    expect(next.bars[0]!.barres[1]!.filtre).toEqual(rural)
    expect(next.bars[1]!.barres[0]!.filtre).toEqual(rural)
  })

  it('retirer le filtre d’une barre ne touche que cette barre (même dans un groupe)', () => {
    const base = barsSpec([
      groupe('g1', [barre('b1', littoralC), barre('b2', rural)]),
      groupe('g2', barre('b3', rural)),
    ])
    const next = retirerFiltreBarre(base, 'b1')
    expect(next.bars[0]!.barres[0]!.filtre).toBeUndefined()
    expect(next.bars[0]!.barres[1]!.filtre).toEqual(rural)
    expect(next.bars[1]!.barres[0]!.filtre).toEqual(rural)
    expect(base.bars[0]!.barres[0]!.filtre).toEqual(littoralC)
  })

  it('territoire collectif : tous les segments des barres nommées changent, les autres non, en une écriture', () => {
    const base: FigureBarsSpec = {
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
      nameSource: 'cellule', colourSource: 'cellule',
    }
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

function docAvecBars(bars: unknown, filtre?: FiltreSpecData) {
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

describe('schéma et aller-retour des filtres de barre (#1453)', () => {
  it('un document groupé avec filtres de barre valide et se recharge à l’identique', () => {
    const bars = barsSpec([
      groupe('g1', [barre('b1', littoralC), barre('b2', rural)]),
      groupe('g2', barre('b3')),
    ])
    expect(documentInvalidPath(docAvecBars(bars, rural))).toBeNull()
    const recharge = JSON.parse(JSON.stringify(bars)) as FigureBarsSpec
    expect(recharge).toEqual(bars)
    expect(normaliserPartBarres(recharge)).toEqual(bars)
    const avant = composer(specBarres(rural, bars.bars))
    const apres = composer(specBarres(rural, recharge.bars))
    expect(apres.groupes!.map((g) => g.barres.map((b) => b.segments[0]!.membresRetenus)))
      .toEqual(avant.groupes!.map((g) => g.barres.map((b) => b.segments[0]!.membresRetenus)))
  })

  it('un document groupé sans filtre de barre est inchangé par la normalisation', () => {
    const bars = barsSpec([groupe('g1', barre('b1')), groupe('g2', barre('b2'))])
    expect(normaliserPartBarres(bars)).toEqual(bars)
    expect(documentInvalidPath(docAvecBars(bars))).toBeNull()
    const plat = {
      ...bars,
      bars: bars.bars.flatMap((g) => g.barres),
    } as unknown as Parameters<typeof normaliserPartBarres>[0]
    const migre = normaliserPartBarres(plat)
    expect(migre.bars.every((g) => !('filtre' in g))).toBe(true)
  })

  it('le validateur refuse un filtre de barre altéré, en nommant la barre et le champ', () => {
    const bars = barsSpec([groupe('g1', barre('b1', littoralC)), groupe('g2', barre('b2'))])
    const altereAttribut = JSON.parse(JSON.stringify(bars)) as FigureBarsSpec
    altereAttribut.bars[0]!.barres[0]!.filtre = {
      conditions: {
        A: { source: { kind: 'reference', attribut: 'attribut-inconnu', niveau: 'commune' }, condition: { kind: 'dans', valeurs: ['C'] } },
      },
      expression: 'A', auto: true,
    }
    const chemin = documentInvalidPath(docAvecBars(altereAttribut))
    expect(chemin).toBeTruthy()
    expect(chemin).toContain('figure.bars.bars[0].barres[0].filtre')
    expect(chemin).toContain('attribut')

    const altereCle = JSON.parse(JSON.stringify(bars)) as any
    altereCle.bars[0].barres[0].filtre.clefEnTrop = true
    const cheminCle = documentInvalidPath(docAvecBars(altereCle))
    expect(cheminCle).toBeTruthy()
    expect(cheminCle).toContain('.filtre')
  })

  it('le validateur refuse l’ancienne forme de filtre au niveau du groupe, en nommant son chemin', () => {
    const bars = barsSpec([groupe('g1', barre('b1', littoralC))])
    const ancienne = JSON.parse(JSON.stringify(bars)) as any
    ancienne.bars[0].filtre = littoralC
    expect(documentInvalidPath(docAvecBars(ancienne))).toContain('figure.bars.bars[0].filtre')
  })
})

/* ------------------------------------------------------------ interface : toile */

const montages: Array<{ unmount: () => void }> = []
const hotes: HTMLElement[] = []

function fakeFetch(): ReturnType<typeof vi.fn> {
  const valeursUI: Record<string, Array<[string, number]>> = {
    population: [['22001', 5_000], ['22002', 30_000], ['29001', 25_000]],
    ind_x: [['22001', 10], ['22002', 20], ['29001', 30]],
    ind_y: [['22001', 1], ['22002', 2], ['29001', 3]],
    acces_voiture: [['22001', 0.1], ['22002', 0.2], ['29001', 0.6]],
  }
  return vi.fn(async (_url: string | URL | Request, init?: RequestInit) => {
    const body = JSON.parse(String(init?.body ?? '{"items":[]}')) as { items: Array<{ id: string; resource: string; target: { type: string } }> }
    const results = (body.items ?? []).map((item) => {
      const niveau = item.target.type === 'region' ? 'region' : (item.target.type as 'commune')
      const rows: Array<[string, number]> = niveau === 'region' ? [['53', 99]] : (valeursUI[item.resource] ?? [['22001', 1]])
      return {
        id: item.id, resource: item.resource, status: 'available',
        data: observationCohort(item.resource, niveau as 'commune', rows),
      }
    })
    return new Response(JSON.stringify({ contract: 'semantic-read-batch-v2', results }), { status: 200 })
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

function specUI(over: { filtre?: FiltreSpecData; groupes: FigureBarGroup[] }): CahierFigureSpec {
  return {
    prereglage: 'barres', mark: 'bar', rows: { kind: 'level', level: 'region' },
    encodings: {}, display: displayedByDefault(), texts: {},
    ...(over.filtre ? { filtre: over.filtre } : {}),
    bars: {
      bars: over.groupes, orientation: 'colonnes', sort: 'manuel', percentScale: false,
      nameSource: 'territoire', colourSource: 'territoire',
    },
  }
}

/** Une barre simple sur le territoire du Cahier (région 53), à la population. */
function barrePopUI(id: string, filtre?: FiltreSpecData): FigureBar {
  return {
    id,
    segments: [{ cell: popCellule, territory: { kind: 'fixed', type: 'region', id: '53' } }],
    ...(filtre ? { filtre } : {}),
  }
}

function groupePop(id: string, libelle: string, barres: FigureBar | FigureBar[]): FigureBarGroup {
  return { id, libelle, barres: Array.isArray(barres) ? barres : [barres] }
}

function monterChoix(spec: CahierFigureSpec, territoire: Territoire | null = referenceUI[5]!) {
  const wrapper = mount(DataChooser, {
    props: {
      open: true, discovery, loading: false, error: null,
      level: 'commune', spec, targetEncoding: 'filtre',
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

const barreCanva = (w: any, id: string) => w.find(`[data-canvas-portee] [data-barre-id="${id}"]`)

describe('dialogue — portée du filtre par barres dans la toile (#1453)', () => {
  const specDeuxBarres = () => specUI({
    filtre: rural,
    groupes: [
      groupePop('g1', 'Créneau mixte', [
        barrePopUI('b1', littoralC),
        barrePopUI('b2', pop20000),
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
    expect(w.find('[data-canvas-portee]').exists()).toBe(true)
    expect(barreCanva(w, 'b1').exists()).toBe(true)
    expect(barreCanva(w, 'b2').exists()).toBe(true)
    expect(barreCanva(w, 'b1').attributes('aria-pressed')).toBe('false')
    // Contexte d'édition par défaut : le filtre de figure (rural).
    expect(w.find('[data-filtre-condition-lettre="A"]').exists()).toBe(true)
    expect(w.text()).toContain('Rural dispersé')
  })

  it('cliquer une barre la sélectionne (surbrillance forte) ; re-cliquer la désélectionne et revient à la figure', async () => {
    const w = monterChoix(specDeuxBarres())
    await attendreAcquisitions()
    await barreCanva(w, 'b1').trigger('click')
    expect(barreCanva(w, 'b1').attributes('aria-pressed')).toBe('true')
    expect(barreCanva(w, 'b1').classes()).toContain('cahier-barres__barre--choisie')
    expect(barreCanva(w, 'b2').attributes('aria-pressed')).toBe('false')
    expect(w.find('[data-portee-figure]').attributes('aria-pressed')).toBe('false')
    // Le brouillon édité démarre du filtre stocké de la barre (littoral).
    expect(w.text()).toContain('littorale')
    // Re-cliquer la même barre la retire : retour à la portée figure.
    await barreCanva(w, 'b1').trigger('click')
    expect(barreCanva(w, 'b1').attributes('aria-pressed')).toBe('false')
    expect(w.find('[data-portee-figure]').attributes('aria-pressed')).toBe('true')
    expect(w.text()).toContain('Rural dispersé')
  })

  it('multi-sélection : deux barres choisies restent surlignées ; Figure entière vide la sélection', async () => {
    const w = monterChoix(specDeuxBarres())
    await attendreAcquisitions()
    await barreCanva(w, 'b1').trigger('click')
    await barreCanva(w, 'b2').trigger('click')
    expect(barreCanva(w, 'b1').attributes('aria-pressed')).toBe('true')
    expect(barreCanva(w, 'b2').attributes('aria-pressed')).toBe('true')
    // Le brouillon partagé reste celui initialisé à la première barre (b1, littoral).
    expect(w.text()).toContain('littorale')
    await w.find('[data-portee-figure]').trigger('click')
    expect(barreCanva(w, 'b1').attributes('aria-pressed')).toBe('false')
    expect(barreCanva(w, 'b2').attributes('aria-pressed')).toBe('false')
    expect(w.find('[data-portee-figure]').attributes('aria-pressed')).toBe('true')
  })

  it('Valider en portée barres : copie profonde sur CHAQUE barre choisie (même groupe), filtre de figure intact', async () => {
    const spec = specDeuxBarres()
    const w = monterChoix(spec)
    await attendreAcquisitions()
    await barreCanva(w, 'b1').trigger('click')
    await barreCanva(w, 'b2').trigger('click')
    const champ = w.find('[data-filtre-expression]')
    ;(champ.element as HTMLInputElement).value = 'NON A'
    await champ.trigger('input')
    await boutonParTexte(w, 'Valider').trigger('click')
    const sauvegarde = w.emitted('save')?.at(-1)?.[0] as CahierFigureSpec
    expect(sauvegarde).toBeTruthy()
    // Figure entière inchangée.
    expect(sauvegarde.filtre).toEqual(rural)
    const [b1, b2] = sauvegarde.bars!.bars[0]!.barres
    expect(b1!.filtre?.expression).toBe('NON A')
    expect(b2!.filtre).toEqual(b1!.filtre)
    // Copies indépendantes : toucher b1 ne touche ni b2 ni le brouillon d'origine.
    expect(b1!.filtre).not.toBe(b2!.filtre)
    expect(b1!.filtre!.conditions.A).not.toBe(b2!.filtre!.conditions.A)
    ;(b1!.filtre!.conditions.A!.condition as { valeurs: string[] }).valeurs.push('NC')
    expect((b2!.filtre!.conditions.A!.condition as { valeurs: string[] }).valeurs).toEqual(['C'])
    // La spec d'entrée n'a pas été mutée par le dialogue.
    expect(spec.bars!.bars[0]!.barres[0]!.filtre!.expression).toBe('A')
  })

  it('Valider en portée figure : seule la figure change, les filtres de barres restent', async () => {
    const w = monterChoix(specDeuxBarres())
    await attendreAcquisitions()
    const champ = w.find('[data-filtre-expression]')
    ;(champ.element as HTMLInputElement).value = 'NON A'
    await champ.trigger('input')
    await boutonParTexte(w, 'Valider').trigger('click')
    const sauvegarde = w.emitted('save')?.at(-1)?.[0] as CahierFigureSpec
    expect(sauvegarde.filtre?.expression).toBe('NON A')
    expect(sauvegarde.bars!.bars[0]!.barres[0]!.filtre).toEqual(littoralC)
    expect(sauvegarde.bars!.bars[0]!.barres[1]!.filtre).toEqual(pop20000)
  })

  it('Annuler en portée barres : rien n’est commité, la spec d’entrée est intacte', async () => {
    const spec = specDeuxBarres()
    const w = monterChoix(spec)
    await attendreAcquisitions()
    await barreCanva(w, 'b1').trigger('click')
    const champ = w.find('[data-filtre-expression]')
    ;(champ.element as HTMLInputElement).value = 'NON A'
    await champ.trigger('input')
    await boutonParTexte(w, 'Annuler').trigger('click')
    expect(w.emitted('cancel')).toBeTruthy()
    expect(w.emitted('save')).toBeUndefined()
    expect(spec.bars!.bars[0]!.barres[0]!.filtre).toEqual(littoralC)
    expect(spec.filtre).toEqual(rural)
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
    await barreCanva(w, 'b2').trigger('click')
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
    await barreCanva(w, 'b1').trigger('click')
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
    await barreCanva(w, 'b1').trigger('click')
    expect((w.find('[data-filtre-expression]').element as HTMLInputElement).value).toBe('A')
    expect(w.text()).toContain('littorale')
    // …éditer la barre, revenir à la figure : l'édition de figure est toujours là.
    const champBarre = w.find('[data-filtre-expression]')
    ;(champBarre.element as HTMLInputElement).value = 'A OU NON A'
    await champBarre.trigger('input')
    await w.find('[data-portee-figure]').trigger('click')
    expect((w.find('[data-filtre-expression]').element as HTMLInputElement).value).toBe('NON A')
    expect(w.text()).toContain('Rural dispersé')
    // Revenir à la barre 1 : son édition est conservée, pas le stocké.
    await barreCanva(w, 'b1').trigger('click')
    expect((w.find('[data-filtre-expression]').element as HTMLInputElement).value).toBe('A OU NON A')
  })

  it('chaque barre garde son brouillon : changer de barre recharge celui de la barre', async () => {
    const w = monterChoix(specDeuxBarres())
    await attendreAcquisitions()
    await barreCanva(w, 'b2').trigger('click')
    expect(w.text()).toContain('population ≥')
    const champ = w.find('[data-filtre-expression]')
    ;(champ.element as HTMLInputElement).value = 'NON A'
    await champ.trigger('input')
    // Choisir aussi b1 : le contexte d'édition suit le PREMIER id écrit (b1)
    // et charge SON brouillon stocké (littoral), pas celui de b2.
    await barreCanva(w, 'b1').trigger('click')
    expect(w.text()).toContain('littorale')
    expect(w.text()).not.toContain('population ≥')
    expect((w.find('[data-filtre-expression]').element as HTMLInputElement).value).toBe('A')
    // Décocher b1 : b2 seule, son édition NON A est conservée dans son brouillon.
    await barreCanva(w, 'b1').trigger('click')
    expect(w.text()).toContain('population ≥')
    expect((w.find('[data-filtre-expression]').element as HTMLInputElement).value).toBe('NON A')
  })

  it('une même session : bar1=littoral, bar2=NON littoral, bar3 intacte — trois filtres distincts', async () => {
    const spec = specUI({
      groupes: [
        groupePop('g1', 'Créneau mixte', [
          barrePopUI('b1'),
          barrePopUI('b2'),
          barrePopUI('b3'),
        ]),
      ],
    })
    const w = monterChoix(spec)
    await attendreAcquisitions()
    // Barre 1 : condition littoral (A = Littorale) — aucune catégorie pré-cochée (#1463) : on coche C.
    await barreCanva(w, 'b1').trigger('click')
    await w.find('[data-filtre-ajouter-condition]').trigger('click')
    await w.find('[data-filtre-choix-reference="littoral"]').trigger('click')
    await w.find('[data-filtre-categorie="C"]').trigger('click')
    expect(w.find('[data-filtre-expression]').exists()).toBe(true)
    expect((w.find('[data-filtre-expression]').element as HTMLInputElement).value).toBe('A')
    // Barre 2 seule : Figure entière vide la sélection puis b2 ; son brouillon
    // démarre vide (pas celui de b1), on pose NON A.
    await w.find('[data-portee-figure]').trigger('click')
    await barreCanva(w, 'b2').trigger('click')
    expect(w.text()).not.toContain('littorale')
    await w.find('[data-filtre-ajouter-condition]').trigger('click')
    await w.find('[data-filtre-choix-reference="littoral"]').trigger('click')
    await w.find('[data-filtre-categorie="C"]').trigger('click')
    const champ2 = w.find('[data-filtre-expression]')
    ;(champ2.element as HTMLInputElement).value = 'NON A'
    await champ2.trigger('input')
    // Revenir à bar1 : son édition (A) est restaurée ; re-vérifier bar2 ensuite.
    await w.find('[data-portee-figure]').trigger('click')
    await barreCanva(w, 'b1').trigger('click')
    expect((w.find('[data-filtre-expression]').element as HTMLInputElement).value).toBe('A')
    await w.find('[data-portee-figure]').trigger('click')
    await barreCanva(w, 'b2').trigger('click')
    expect((w.find('[data-filtre-expression]').element as HTMLInputElement).value).toBe('NON A')
    // Valider depuis la portée de b2 : les deux brouillons modifiés sont commités.
    await boutonParTexte(w, 'Valider').trigger('click')
    const sauvegarde = w.emitted('save')?.at(-1)?.[0] as CahierFigureSpec
    const [b1, b2, b3] = sauvegarde.bars!.bars[0]!.barres
    expect(b1!.filtre?.expression).toBe('A')
    expect(b2!.filtre?.expression).toBe('NON A')
    expect(b3!.filtre).toBeUndefined()
    expect(b1!.filtre).not.toBe(b2!.filtre)
    expect(b1!.filtre!.conditions.A).not.toBe(b2!.filtre!.conditions.A)
    // La spec d'entrée reste intacte (aucune barre n'avait de filtre).
    expect(spec.bars!.bars[0]!.barres.every((b) => b.filtre === undefined)).toBe(true)
  })

  it('multi-sélection SANS édition ne copie pas le brouillon courant sur les autres barres', async () => {
    const w = monterChoix(specDeuxBarres())
    await attendreAcquisitions()
    await barreCanva(w, 'b1').trigger('click')
    await barreCanva(w, 'b2').trigger('click')
    // Les deux barres sont sélectionnées, mais rien n'est édité en multi.
    expect(barreCanva(w, 'b2').attributes('aria-pressed')).toBe('true')
    await boutonParTexte(w, 'Valider').trigger('click')
    const sauvegarde = w.emitted('save')?.at(-1)?.[0] as CahierFigureSpec
    const [b1, b2] = sauvegarde.bars!.bars[0]!.barres
    expect(b1!.filtre).toEqual(littoralC)
    expect(b2!.filtre).toEqual(pop20000)
  })

  it('multi-sélection PUIS édition : le brouillon courant est copié sur chaque barre sélectionnée', async () => {
    const w = monterChoix(specDeuxBarres())
    await attendreAcquisitions()
    await barreCanva(w, 'b1').trigger('click')
    await barreCanva(w, 'b2').trigger('click')
    const champ = w.find('[data-filtre-expression]')
    ;(champ.element as HTMLInputElement).value = 'NON A'
    await champ.trigger('input')
    await boutonParTexte(w, 'Valider').trigger('click')
    const sauvegarde = w.emitted('save')?.at(-1)?.[0] as CahierFigureSpec
    const [b1, b2] = sauvegarde.bars!.bars[0]!.barres
    expect(b1!.filtre?.expression).toBe('NON A')
    expect(b2!.filtre).toEqual(b1!.filtre)
    expect(b1!.filtre).not.toBe(b2!.filtre)
    expect(b1!.filtre!.conditions.A).not.toBe(b2!.filtre!.conditions.A)
  })

  it('multi-édition puis ajout d’une troisième barre : le brouillon multi est scellé sur b1+b2, b3 reste intacte', async () => {
    const spec = specUI({
      filtre: rural,
      groupes: [
        groupePop('g1', 'Créneau mixte', [
          barrePopUI('b1', littoralC),
          barrePopUI('b2', pop20000),
          barrePopUI('b3'),
        ]),
      ],
    })
    const w = monterChoix(spec)
    await attendreAcquisitions()
    await barreCanva(w, 'b1').trigger('click')
    await barreCanva(w, 'b2').trigger('click')
    const champ = w.find('[data-filtre-expression]')
    ;(champ.element as HTMLInputElement).value = 'NON A'
    await champ.trigger('input')
    // Ajouter b3 après l'édition multi : le brouillon multi est scellé sur
    // b1 et b2 avant que la sélection ne change ; b3 n'est pas touchée.
    await barreCanva(w, 'b3').trigger('click')
    await boutonParTexte(w, 'Valider').trigger('click')
    const sauvegarde = w.emitted('save')?.at(-1)?.[0] as CahierFigureSpec
    const [b1, b2, b3] = sauvegarde.bars!.bars[0]!.barres
    expect(b1!.filtre?.expression).toBe('NON A')
    expect(b2!.filtre?.expression).toBe('NON A')
    expect(b1!.filtre).not.toBe(b2!.filtre)
    expect(b3!.filtre).toBeUndefined()
    expect(sauvegarde.filtre).toEqual(rural)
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
    // Portée b2 seule : son brouillon stocké est invalide — l'erreur paraît dans
    // l'éditeur et Valider est bloqué.
    await barreCanva(w, 'b2').trigger('click')
    expect(w.find('[data-filtre-erreur]').text()).toContain('Z')
    expect(boutonParTexte(w, 'Valider').attributes('disabled')).toBeDefined()
    // Passer à b1 seule (décocher b2 puis Figure entière/b1) charge le brouillon
    // valide de b1 : l'erreur stockée de b2 (non éditée) ne s'affiche plus.
    await w.find('[data-portee-figure]').trigger('click')
    await barreCanva(w, 'b1').trigger('click')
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
    }))) as CahierFigureSpec
    const w = monterChoix(sauvee)
    await attendreApercu()
    const apercu = w.find('[data-filtre-apercu]')
    expect(apercu.exists()).toBe(true)
    expect(apercu.text()).toContain('1 commune retenue sur 2')
    expect(apercu.text()).not.toContain('ne change pas les valeurs des barres')
  })

  it('Nuage : aucun sélecteur de portée (filtre de figure seul, comme avant)', async () => {
    const spec: CahierFigureSpec = {
      prereglage: 'nuage', mark: 'point', rows: { kind: 'level', level: 'commune' },
      encodings: { x: { resource: 'ind_x', coordinates: {} }, y: { resource: 'population', coordinates: {} } },
      display: displayedByDefault(), texts: {}, filtre: rural,
    }
    const wrapper = mount(DataChooser, {
      props: {
        open: true, discovery, loading: false, error: null,
        level: 'commune', spec, targetEncoding: 'filtre',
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
  function specCahierLie(over: { filtre?: FiltreSpecData; filtreBarre?: FiltreSpecData }): CahierFigureSpec {
    const barreCahier: FigureBar = {
      id: 'b1',
      segments: [{ cell: popCellule, territory: { kind: 'cahier' } }],
      ...(over.filtreBarre ? { filtre: over.filtreBarre } : {}),
    }
    const groupeCahier: FigureBarGroup = {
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
    await barreCanva(w, 'b1').trigger('click')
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
        modelValue: pop20000, niveauLignes: 'commune', mode: 'barres',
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
function modelePour(spec: FigureBarsSpec): FigureBarsModel {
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
    barWidth: 'moyenne', repere: null, nameSource: spec.nameSource, colourSource: spec.colourSource,
    sharedName: '', unit: 'hab.', minimum: 0, maximum: 100, ticks: [0, 50, 100],
    bars: groupes.flatMap((g) => g.barres), groupes, legend: [], emptyText: null, toutesIndisponibles: false,
  }
}

describe('toile — « Retirer le filtre » d’une barre (#1453)', () => {
  function monterCanvas(spec: FigureBarsSpec) {
    const wrapper = mount(BarresCanvas, {
      props: {
        spec, modele: modelePour(spec), reference: referenceUI, cahier: null,
        unite: 'hab.', loading: false, cible: { kind: 'nouvelle' } as const,
      },
    })
    montages.push(wrapper)
    return wrapper
  }

  it('le panneau retire le filtre de la barre choisie seulement (même dans un groupe)', async () => {
    const spec: FigureBarsSpec = {
      bars: [
        {
          id: 'g1',
          barres: [
            { id: 'a', filtre: littoralC, segments: [{ cell: popCellule, territory: { kind: 'cahier' } }] },
            { id: 'b', filtre: rural, segments: [{ cell: popCellule, territory: { kind: 'cahier' } }] },
          ],
        },
        { id: 'g2', barres: [{ id: 'c', filtre: rural, segments: [{ cell: popCellule, territory: { kind: 'cahier' } }] }] },
      ],
      orientation: 'colonnes', sort: 'manuel', percentScale: false,
      nameSource: 'cellule', colourSource: 'cellule',
    }
    const w = monterCanvas(spec)
    // Un clic sélectionne la sous-barre c (sélection simple).
    await w.find('[data-barre-id="c"]').trigger('click')
    const bouton = w.find('[data-retirer-filtre-barre]')
    expect(bouton.exists()).toBe(true)
    expect(bouton.text()).toBe('Retirer le filtre')
    await bouton.trigger('click')
    const next = w.emitted('update:spec')!.at(-1)![0] as FigureBarsSpec
    expect(next.bars[1]!.barres[0]!.filtre).toBeUndefined()
    expect(next.bars[0]!.barres[0]!.filtre).toEqual(littoralC)
    expect(next.bars[0]!.barres[1]!.filtre).toEqual(rural)
  })

  it('sans filtre sur la barre choisie : aucun bouton', async () => {
    const spec: FigureBarsSpec = {
      bars: [{ id: 'g1', barres: [{ id: 'a', segments: [{ cell: popCellule, territory: { kind: 'cahier' } }] }] }],
      orientation: 'colonnes', sort: 'manuel', percentScale: false,
      nameSource: 'cellule', colourSource: 'cellule',
    }
    const w = monterCanvas(spec)
    await w.find('[data-barre-id="a"]').trigger('click')
    expect(w.find('[data-retirer-filtre-barre]').exists()).toBe(false)
  })
})

describe('toile — sélection multiple et territoire collectif (#1453)', () => {
  function specQuatreBarres(): FigureBarsSpec {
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
      nameSource: 'cellule', colourSource: 'cellule',
    }
  }

  function monterCollectif(spec: FigureBarsSpec) {
    const wrapper = mount(BarresCanvas, {
      props: {
        spec, modele: modelePour(spec), reference: referenceUI, cahier: referenceUI[5]!,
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
    const doc = {
      type: 'doc',
      content: [{
        type: 'figure',
        attrs: { id: 'fig-retrait-barres', spec, width: 'full', align: 'left', height: 'normal' },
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
    expect(specFigure().bars!.bars[0]!.barres[0]!.filtre).toEqual(littoralC)
    expect(specFigure().bars!.bars[0]!.barres[1]!.filtre).toEqual(rural)
  })
})
