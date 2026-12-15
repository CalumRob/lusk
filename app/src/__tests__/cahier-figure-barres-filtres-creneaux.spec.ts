/**
 * Filtres par barre (#1453) : un filtre de population par créneau (slot) des
 * Barres, cumulé avec le filtre de figure — jamais en remplacement.
 *
 * L'effectif d'un segment = filtre de figure ET filtre de son créneau, évalué
 * par le même moteur Kleene/neutre (#1089) : un filtre de créneau libre ou
 * absent laisse le filtre de figure seul ; un inconnu dans une couche rend le
 * sommet inconnu (exclu des retenus), jamais inclus.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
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
  appliquerFiltreGroupes, retirerFiltreGroupe,
} from '@/cahier/figure/barres/brouillon'
import { normaliserPartBarres } from '@/cahier/figure/barres/types'
import type {
  CahierFigureSpec, FigureBarGroup, FigureBarsSpec,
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
const libre: FiltreSpecData = {
  conditions: {
    A: { source: { kind: 'cellule', cellule: popCellule, niveau: 'commune' }, condition: { kind: 'au-moins', valeur: 0 }, libre: true },
  },
  expression: '', auto: true,
}

function groupe(id: string, extra: Partial<FigureBarGroup> = {}, territoire: FigureBarGroup['barres'][number]['segments'][number]['territory'] = { kind: 'fixed', type: 'region', id: '53' }): FigureBarGroup {
  return {
    id,
    barres: [{ id: `barre-${id}`, segments: [{ cell: voiture, territory: territoire }] }],
    ...extra,
  }
}

function barsSpec(groupes: FigureBarGroup[]): FigureBarsSpec {
  return {
    bars: groupes, orientation: 'colonnes', sort: 'manuel', percentScale: false,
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

describe('filtres par barre — cumul figure ∧ créneau (#1453)', () => {
  it('figure rurale × créneau littoral / NON littoral / aucun : intersections à la main, jamais le remplacement', () => {
    const model = composer(specBarres(rural, [
      groupe('g-littoral', { filtre: littoralC }),
      groupe('g-non-littoral', { filtre: nonLittoral }),
      groupe('g-sans-filtre'),
    ]))
    const [littoral, nonLittoralBarre, sansFiltre] = model.groupes!
    // Littoral seul donnerait {B, D, E} ; rural ∧ littoral = {D, E} : poolée (20+5)/(50+10).
    expect(littoral!.barres[0]!.segments[0]).toMatchObject({ membresRetenus: 2, membresTotal: 5 })
    expect(littoral!.barres[0]!.segments[0]!.value).toBeCloseTo((20 + 5) / (50 + 10) * 100)
    // Rural ∧ NON littoral (NOT C) = {A, C} : poolée (1+30)/(10+50).
    expect(nonLittoralBarre!.barres[0]!.segments[0]).toMatchObject({ membresRetenus: 2, membresTotal: 5 })
    expect(nonLittoralBarre!.barres[0]!.segments[0]!.value).toBeCloseTo((1 + 30) / (10 + 50) * 100)
    // Sans filtre de créneau : la figure seule, rural = {A, C, D, E}.
    expect(sansFiltre!.barres[0]!.segments[0]).toMatchObject({ membresRetenus: 4, membresTotal: 5 })
    expect(sansFiltre!.barres[0]!.segments[0]!.value).toBeCloseTo((1 + 30 + 20 + 5) / (10 + 50 + 50 + 10) * 100)
  })

  it('filtre de créneau libre (inerte) ou vide = filtre de figure seul', () => {
    const model = composer(specBarres(rural, [
      groupe('g-libre', { filtre: libre }),
      groupe('g-vide', { filtre: { conditions: {}, expression: '', auto: true } }),
    ]))
    for (const groupeModel of model.groupes!) {
      expect(groupeModel.barres[0]!.segments[0]).toMatchObject({ membresRetenus: 4, membresTotal: 5 })
      expect(groupeModel.barres[0]!.segments[0]!.value).toBeCloseTo((1 + 30 + 20 + 5) / 120 * 100)
    }
  })

  it('inconnu dans une couche ⇒ inconnu au sommet, exclu des retenus (aussi sous NON dans l’autre couche)', () => {
    const model = composer(specBarres(pop10k, [
      groupe('g-littoral', { filtre: littoralC }),
    ]))
    // pop ≥ 10 000 ∧ littoral : {B, D}. E : pop inconnue ∧ littoral oui = inconnu, exclu.
    expect(model.groupes![0]!.barres[0]!.segments[0]).toMatchObject({ membresRetenus: 2, membresTotal: 5 })
    expect(model.groupes![0]!.barres[0]!.segments[0]!.value).toBeCloseTo((10 + 20) / (50 + 50) * 100)

    const modelNon = composer(specBarres(littoralC, [
      groupe('g-non-pop', { filtre: nonPop10k }),
    ]))
    // littoral ∧ NON(pop ≥ 10 000) : B/D échouent au NON, E : oui ∧ NOT(inconnu)=inconnu.
    // Personne ne passe définitivement : 0 retenu, segment absent.
    const segment = modelNon.groupes![0]!.barres[0]!.segments[0]!
    expect(segment).toMatchObject({ membresRetenus: 0, membresTotal: 5, value: null })
    expect(segment.reason).toContain('Aucun membre')
  })

  it('niveau propre aux deux couches : valeur publiée intacte, aucun compte de membres', () => {
    const model = composer(specBarres(pop10k, [
      groupe('g-commune', { filtre: littoralC }, { kind: 'cahier' }),
    ]))
    // Le segment se lit sur la commune A (5 000 hab., non littorale) : aux Barres,
    // un prédicat à son niveau propre ne change jamais la valeur publiée (#1089).
    const segment = model.groupes![0]!.barres[0]!.segments[0]!
    expect(segment.value).toBe(10) // 0,1 publié, intact
    expect(segment.membresRetenus).toBeUndefined()
    expect(segment.passingMembers).toBeUndefined()
  })

  it('prédicat de figure neutre pour la cible (niveau propre région) : le créneau seul décide, par le neutre existant', () => {
    const popRegion: FiltreSpecData = {
      conditions: {
        A: { source: { kind: 'cellule', cellule: popCellule, niveau: 'region' }, condition: { kind: 'au-moins', valeur: 0 } },
      },
      expression: 'A', auto: true,
    }
    const model = composer(specBarres(popRegion, [
      groupe('g-rural', { filtre: rural }),
    ]))
    // ET(neutre, rural) = rural : {A, C, D, E}.
    expect(model.groupes![0]!.barres[0]!.segments[0]).toMatchObject({ membresRetenus: 4, membresTotal: 5 })
  })

  it('neutre dans le créneau (revanche) : prédicat de créneau au niveau propre du segment, la figure décide', () => {
    const popRegion: FiltreSpecData = {
      conditions: {
        A: { source: { kind: 'cellule', cellule: popCellule, niveau: 'region' }, condition: { kind: 'au-moins', valeur: 0 } },
      },
      expression: 'A', auto: true,
    }
    const model = composer(specBarres(rural, [
      groupe('g-neutre', { filtre: popRegion }),
    ]))
    // ET(rural, neutre-region) = rural : {A, C, D, E}, poolée rurale.
    const segment = model.groupes![0]!.barres[0]!.segments[0]!
    expect(segment).toMatchObject({ membresRetenus: 4, membresTotal: 5 })
    expect(segment.value).toBeCloseTo((1 + 30 + 20 + 5) / (10 + 50 + 50 + 10) * 100)
  })

  it('expression invalide d’un créneau : ses segments en erreur, les autres créneaux intacts', () => {
    const invalide: FiltreSpecData = {
      conditions: { A: pop10k.conditions.A! }, expression: 'A ET Z', auto: false,
    }
    const spec = specBarres(undefined, [
      groupe('g-invalide', { filtre: invalide }),
      groupe('g-sain'),
    ])
    const model = composeFigure({
      spec, reference, cohorts, discovery,
      cahierTerritory: reference.find((t) => t.territoire === '22001')!,
    })
    const [erreur, sain] = model.bars!.groupes!
    expect(erreur!.barres[0]!.segments[0]!.value).toBeNull()
    expect(erreur!.barres[0]!.segments[0]!.reason).toContain('Z')
    expect(erreur!.barres[0]!.segments[0]).toMatchObject({ membresRetenus: 0, membresTotal: 0 })
    // L'autre créneau garde sa valeur publiée (région 99 %), jamais contaminée.
    expect(sain!.barres[0]!.segments[0]!.value).toBe(99)
    // Revue 5 : l'erreur de créneau reste locale au segment — jamais globale.
    expect(model.filterInfo?.erreur ?? null).toBeNull()
    expect(model.emptyText ?? null).toBeNull()
    expect(model.bars!.emptyText ?? null).toBeNull()
  })

  it('sous-titre auto : filtres de créneaux seuls, verbalisés par créneau et joints', () => {
    const spec = {
      ...specBarres(undefined, [
        groupe('g1', { libelle: 'Créneau littoral', filtre: littoralC }),
        groupe('g2', { libelle: 'Créneau rural', filtre: rural }),
        groupe('g3', { libelle: 'Créneau libre' }),
      ]),
      display: { ...displayedByDefault(), subtitle: true },
    }
    const model = composeFigure({
      spec, reference, cohorts, discovery,
      cahierTerritory: reference.find((t) => t.territoire === '22001')!,
    })
    expect(model.subtitle).toBe(
      'Créneau littoral : Littorale · Créneau rural : Classe de densité : Rural dispersé',
    )
    expect(model.subtitleVisible).toBe(true)
  })

  it('sous-titre auto : figure puis créneaux ; un sous-titre écrit gagne toujours', () => {
    const base = {
      ...specBarres(rural, [groupe('g1', { libelle: 'Créneau littoral', filtre: littoralC })]),
      display: { ...displayedByDefault(), subtitle: true },
    }
    const cahier = reference.find((t) => t.territoire === '22001')!
    const combine = composeFigure({ spec: base, reference, cohorts, discovery, cahierTerritory: cahier })
    expect(combine.subtitle).toBe('Classe de densité : Rural dispersé · Créneau littoral : Littorale')
    const ecrit = composeFigure({
      spec: { ...base, texts: { subtitle: 'Sous-titre écrit' } },
      reference, cohorts, discovery, cahierTerritory: cahier,
    })
    expect(ecrit.subtitle).toBe('Sous-titre écrit')
  })

  it('activation du sous-titre : un filtre de créneau seul l’active, un libre non', () => {
    const sans = specBarres(undefined, [groupe('g1')])
    const avecCreneau = specBarres(undefined, [groupe('g1', { filtre: littoralC })])
    expect(avecSousTitreActiveSiFiltreAjoute(sans, avecCreneau).display.subtitle).toBe(true)
    expect(avecSousTitreActiveSiFiltreAjoute(null, avecCreneau).display.subtitle).toBe(true)
    const libreSeul = specBarres(undefined, [groupe('g1', { filtre: libre })])
    expect(avecSousTitreActiveSiFiltreAjoute(sans, libreSeul).display.subtitle).toBe(false)
    // Déjà actif avant (par un créneau) : le drapeau OFF de l'auteur est respecté.
    expect(avecSousTitreActiveSiFiltreAjoute(avecCreneau, avecCreneau).display.subtitle).toBe(false)
  })

  it('aperçu de figure : une erreur de créneau ignorée, les comptes de figure seuls', () => {
    const invalide: FiltreSpecData = {
      conditions: { A: pop10k.conditions.A! }, expression: 'A ET Z', auto: false,
    }
    const model = composeFigure({
      spec: specBarres(rural, [
        groupe('g-invalide', { filtre: invalide }),
        groupe('g-sain'),
      ]),
      reference, cohorts, discovery,
      cahierTerritory: reference.find((t) => t.territoire === '22001')!,
    })
    const apercu = texteAppercuFiltre(model)!
    expect(apercu).toContain('4 communes retenues sur 5')
    expect(apercu).not.toContain('Z')
    expect(apercu).not.toContain('0 commune retenue sur 0')
  })

  it('plan de lecture : prédicat de créneau et recalcul au niveau membre lus aux côtés de la figure', () => {
    const spec = specBarres(rural, [groupe('g-pop', { filtre: pop10k })])
    const reads = figureReads(spec, 'region').map((r) => `${r.cell.resource}|${r.level}`)
    expect(reads).toContain('population|commune')
    expect(reads).toContain('acces_voiture|commune')
    expect(reads).toContain('acces_voiture|region')
    expect(cellulesLiees(spec).map((c) => c.resource)).toContain('population')
  })
})

/* ------------------------------------------------------------ brouillon pur */

describe('brouillon — filtre de créneau copié profondément (#1453)', () => {
  it('appliquer : copie profonde par créneau choisi, les autres intacts, la spec d’entrée inchangée', () => {
    const base = barsSpec([groupe('g1'), groupe('g2', { filtre: rural }), groupe('g3')])
    const next = appliquerFiltreGroupes(base, ['g1', 'g3'], littoralC)
    expect(next.bars[0]!.filtre).toEqual(littoralC)
    expect(next.bars[2]!.filtre).toEqual(littoralC)
    expect(next.bars[1]!.filtre).toEqual(rural)
    expect(base.bars[0]!.filtre).toBeUndefined()
    // Indépendance : modifier un créneau ne touche ni l'autre ni le brouillon source.
    const valeurs1 = (next.bars[0]!.filtre!.conditions.A!.condition as { valeurs: string[] }).valeurs
    valeurs1.push('NC')
    expect((next.bars[2]!.filtre!.conditions.A!.condition as { valeurs: string[] }).valeurs).toEqual(['C'])
    expect((littoralC.conditions.A!.condition as { valeurs: string[] }).valeurs).toEqual(['C'])
    expect(next.bars[0]!.filtre).not.toBe(next.bars[2]!.filtre)
    expect(next.bars[0]!.filtre!.conditions.A).not.toBe(next.bars[2]!.filtre!.conditions.A)
  })

  it('appliquer un brouillon vide retire le filtre des créneaux choisis, seulement eux', () => {
    const base = barsSpec([groupe('g1', { filtre: littoralC }), groupe('g2', { filtre: rural })])
    const next = appliquerFiltreGroupes(base, ['g1'], { conditions: {}, expression: '', auto: true })
    expect(next.bars[0]!.filtre).toBeUndefined()
    expect(next.bars[1]!.filtre).toEqual(rural)
  })

  it('retirer le filtre d’un créneau ne touche que ce créneau', () => {
    const base = barsSpec([groupe('g1', { filtre: littoralC }), groupe('g2', { filtre: rural })])
    const next = retirerFiltreGroupe(base, 'g1')
    expect(next.bars[0]!.filtre).toBeUndefined()
    expect(next.bars[1]!.filtre).toEqual(rural)
    expect(base.bars[0]!.filtre).toEqual(littoralC)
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

describe('schéma et aller-retour des filtres de créneau (#1453)', () => {
  it('un document groupé avec filtres de créneau valide et se recharge à l’identique', () => {
    const bars = barsSpec([groupe('g1', { filtre: littoralC }), groupe('g2')])
    expect(documentInvalidPath(docAvecBars(bars, rural))).toBeNull()
    const recharge = JSON.parse(JSON.stringify(bars)) as FigureBarsSpec
    expect(recharge).toEqual(bars)
    expect(normaliserPartBarres(recharge)).toEqual(bars)
    const avant = composer(specBarres(rural, bars.bars))
    const apres = composer(specBarres(rural, recharge.bars))
    expect(apres.groupes!.map((g) => g.barres[0]!.segments[0]!.membresRetenus))
      .toEqual(avant.groupes!.map((g) => g.barres[0]!.segments[0]!.membresRetenus))
  })

  it('un document groupé sans filtre de créneau est inchangé par la normalisation', () => {
    const bars = barsSpec([groupe('g1'), groupe('g2')])
    expect(normaliserPartBarres(bars)).toEqual(bars)
    expect(documentInvalidPath(docAvecBars(bars))).toBeNull()
    const plat = {
      ...bars,
      bars: bars.bars.flatMap((g) => g.barres),
    } as unknown as Parameters<typeof normaliserPartBarres>[0]
    const migre = normaliserPartBarres(plat)
    expect(migre.bars.every((g) => g.filtre === undefined)).toBe(true)
  })

  it('le validateur refuse un filtre de créneau altéré, en le nommant', () => {
    const bars = barsSpec([groupe('g1', { filtre: littoralC }), groupe('g2')])
    const altereAttribut = JSON.parse(JSON.stringify(bars)) as FigureBarsSpec
    altereAttribut.bars[0]!.filtre = {
      conditions: {
        A: { source: { kind: 'reference', attribut: 'attribut-inconnu', niveau: 'commune' }, condition: { kind: 'dans', valeurs: ['C'] } },
      },
      expression: 'A', auto: true,
    }
    const chemin = documentInvalidPath(docAvecBars(altereAttribut))
    expect(chemin).toBeTruthy()
    expect(chemin).toContain('.filtre.')
    expect(chemin).toContain('attribut')

    const altereCle = JSON.parse(JSON.stringify(bars)) as any
    altereCle.bars[0].filtre.clefEnTrop = true
    const cheminCle = documentInvalidPath(docAvecBars(altereCle))
    expect(cheminCle).toBeTruthy()
    expect(cheminCle).toContain('.filtre')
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

function groupePop(id: string, libelle: string, filtre?: FiltreSpecData): FigureBarGroup {
  return {
    id, libelle,
    barres: [{ id: `barre-${id}`, segments: [{ cell: popCellule, territory: { kind: 'fixed', type: 'region', id: '53' } }] }],
    ...(filtre ? { filtre } : {}),
  }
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

describe('dialogue — portée du filtre (#1453)', () => {
  const specDeuxCreneaux = () => specUI({
    filtre: rural,
    groupes: [
      groupePop('g1', 'Créneau littoral', littoralC),
      groupePop('g2', 'Créneau populeux', pop20000),
    ],
  })

  it('le sélecteur « Figure entière » / créneaux par libellé existe ; défaut = figure entière', async () => {
    const w = monterChoix(specDeuxCreneaux())
    await attendreAcquisitions()
    expect(w.find('[data-portee-figure]').exists()).toBe(true)
    expect(w.find('[data-portee-figure]').text()).toContain('Figure entière')
    expect((w.find('[data-portee-figure] input').element as HTMLInputElement).checked).toBe(true)
    const cases = w.findAll('[data-portee-groupe]')
    expect(cases.map((c) => c.attributes('data-portee-groupe'))).toEqual(['g1', 'g2'])
    expect(w.text()).toContain('Créneau littoral')
    expect(w.text()).toContain('Créneau populeux')
    // Contexte d'édition par défaut : le filtre de figure (rural).
    expect(w.find('[data-filtre-condition-lettre="A"]').exists()).toBe(true)
    expect(w.text()).toContain('Rural dispersé')
  })

  it('cocher un créneau bascule l’édition sur son filtre ; le ré-ouvrir multi-créneaux repart du premier dans l’ordre des créneaux', async () => {
    const w = monterChoix(specDeuxCreneaux())
    await attendreAcquisitions()
    // D'abord le second créneau seul : son filtre (population) est édité.
    await w.find('[data-portee-groupe="g2"]').setValue(true)
    expect(w.text()).toContain('population ≥')
    // Puis le premier (ordre d'écriture) : le premier sélectionné par l'ordre des
    // créneaux devient g1, l'édition repart de son filtre (littoral).
    await w.find('[data-portee-groupe="g1"]').setValue(true)
    expect(w.text()).toContain('littorale')
    expect(w.text()).not.toContain('population ≥')
    expect((w.find('[data-filtre-expression]').element as HTMLInputElement).value).toBe('A')
  })

  it('Valider en portée créneaux : copie profonde sur CHAQUE créneau coché, filtre de figure intact', async () => {
    const spec = specDeuxCreneaux()
    const w = monterChoix(spec)
    await attendreAcquisitions()
    await w.find('[data-portee-groupe="g1"]').setValue(true)
    await w.find('[data-portee-groupe="g2"]').setValue(true)
    const champ = w.find('[data-filtre-expression]')
    ;(champ.element as HTMLInputElement).value = 'NON A'
    await champ.trigger('input')
    await boutonParTexte(w, 'Valider').trigger('click')
    const sauvegarde = w.emitted('save')?.at(-1)?.[0] as CahierFigureSpec
    expect(sauvegarde).toBeTruthy()
    // Figure entière inchangée.
    expect(sauvegarde.filtre).toEqual(rural)
    const [g1, g2] = sauvegarde.bars!.bars
    expect(g1!.filtre?.expression).toBe('NON A')
    expect(g2!.filtre).toEqual(g1!.filtre)
    // Copies indépendantes : toucher g1 ne touche ni g2 ni le brouillon d'origine.
    expect(g1!.filtre).not.toBe(g2!.filtre)
    expect(g1!.filtre!.conditions.A).not.toBe(g2!.filtre!.conditions.A)
    ;(g1!.filtre!.conditions.A!.condition as { valeurs: string[] }).valeurs.push('NC')
    expect((g2!.filtre!.conditions.A!.condition as { valeurs: string[] }).valeurs).toEqual(['C'])
    // La spec d'entrée n'a pas été mutée par le dialogue.
    expect(spec.bars!.bars[0]!.filtre!.expression).toBe('A')
  })

  it('Valider en portée figure : seule la figure change, les filtres de créneaux restent', async () => {
    const w = monterChoix(specDeuxCreneaux())
    await attendreAcquisitions()
    const champ = w.find('[data-filtre-expression]')
    ;(champ.element as HTMLInputElement).value = 'NON A'
    await champ.trigger('input')
    await boutonParTexte(w, 'Valider').trigger('click')
    const sauvegarde = w.emitted('save')?.at(-1)?.[0] as CahierFigureSpec
    expect(sauvegarde.filtre?.expression).toBe('NON A')
    expect(sauvegarde.bars!.bars[0]!.filtre).toEqual(littoralC)
    expect(sauvegarde.bars!.bars[1]!.filtre).toEqual(pop20000)
  })

  it('Annuler en portée créneaux : rien n’est commité, la spec d’entrée est intacte', async () => {
    const spec = specDeuxCreneaux()
    const w = monterChoix(spec)
    await attendreAcquisitions()
    await w.find('[data-portee-groupe="g1"]').setValue(true)
    const champ = w.find('[data-filtre-expression]')
    ;(champ.element as HTMLInputElement).value = 'NON A'
    await champ.trigger('input')
    await boutonParTexte(w, 'Annuler').trigger('click')
    expect(w.emitted('cancel')).toBeTruthy()
    expect(w.emitted('save')).toBeUndefined()
    expect(spec.bars!.bars[0]!.filtre).toEqual(littoralC)
    expect(spec.filtre).toEqual(rural)
  })

  it('aperçu en portée créneau : les retenus des seuls créneaux choisis', async () => {
    const spec = specUI({
      groupes: [
        groupePop('g1', 'Créneau littoral', littoralC),
        groupePop('g2', 'Créneau rural', rural),
      ],
    })
    const w = monterChoix(spec)
    await attendreAcquisitions()
    await w.find('[data-portee-groupe="g1"]').setValue(true)
    await new Promise((r) => setTimeout(r, 350))
    await attendreAcquisitions()
    const apercu = w.find('[data-filtre-apercu]')
    expect(apercu.exists()).toBe(true)
    // Littoral seul : 1 commune (B) sur 3. Le créneau rural non choisi (2 sur 3) n'y paraît pas.
    expect(apercu.text()).toContain('1 commune retenue sur 3')
    expect(apercu.text()).not.toContain('2 communes retenues')
  })

  it('les éditions survivent aux changements de portée : figure puis créneau puis figure', async () => {
    const w = monterChoix(specDeuxCreneaux())
    await attendreAcquisitions()
    const champFigure = w.find('[data-filtre-expression]')
    ;(champFigure.element as HTMLInputElement).value = 'NON A'
    await champFigure.trigger('input')
    // Aller au créneau 1 (son brouillon démarre de son filtre stocké)…
    await w.find('[data-portee-groupe="g1"]').setValue(true)
    expect((w.find('[data-filtre-expression]').element as HTMLInputElement).value).toBe('A')
    expect(w.text()).toContain('littorale')
    // …éditer le créneau, revenir à la figure : l'édition de figure est toujours là.
    const champCreneau = w.find('[data-filtre-expression]')
    ;(champCreneau.element as HTMLInputElement).value = 'NON A'
    await champCreneau.trigger('input')
    await w.find('[data-portee-figure] input').setValue(true)
    expect((w.find('[data-filtre-expression]').element as HTMLInputElement).value).toBe('NON A')
    expect(w.text()).toContain('Rural dispersé')
    // Revenir au créneau 1 : son édition NON A est conservée, pas le stocké.
    await w.find('[data-portee-groupe="g1"]').setValue(true)
    expect((w.find('[data-filtre-expression]').element as HTMLInputElement).value).toBe('NON A')
  })

  it('changer de premier créneau conserve le brouillon de l’ancien premier', async () => {
    const w = monterChoix(specDeuxCreneaux())
    await attendreAcquisitions()
    await w.find('[data-portee-groupe="g2"]').setValue(true)
    expect(w.text()).toContain('population ≥')
    const champ = w.find('[data-filtre-expression]')
    ;(champ.element as HTMLInputElement).value = 'NON A'
    await champ.trigger('input')
    // Cocher g1 (premier dans l'ordre des créneaux) : contexte g1, brouillon stocké.
    await w.find('[data-portee-groupe="g1"]').setValue(true)
    expect(w.text()).toContain('littorale')
    expect((w.find('[data-filtre-expression]').element as HTMLInputElement).value).toBe('A')
    // Décocher g1 : retour au contexte g2 — l'édition NON A y est toujours.
    await w.find('[data-portee-groupe="g1"]').setValue(false)
    expect(w.text()).toContain('population ≥')
    expect((w.find('[data-filtre-expression]').element as HTMLInputElement).value).toBe('NON A')
  })

  it('aperçu de figure : l’erreur d’un créneau non choisi n’y paraît pas', async () => {
    const invalide: FiltreSpecData = {
      conditions: { A: pop20000.conditions.A! }, expression: 'A ET Z', auto: false,
    }
    const spec = specUI({
      groupes: [
        groupePop('g1', 'Créneau littoral', littoralC),
        groupePop('g2', 'Créneau cassé', invalide),
      ],
    })
    const w = monterChoix(spec)
    await attendreAcquisitions()
    await new Promise((r) => setTimeout(r, 350))
    await attendreAcquisitions()
    const apercu = w.find('[data-filtre-apercu]')
    expect(apercu.exists()).toBe(true)
    expect(apercu.text()).toContain('1 commune retenue sur 3')
    expect(apercu.text()).not.toContain('Z')
  })

  it('aperçu en portée créneaux : l’erreur du créneau édité s’y montre seule', async () => {
    const invalide: FiltreSpecData = {
      conditions: { A: pop20000.conditions.A! }, expression: 'A ET Z', auto: false,
    }
    const spec = specUI({
      groupes: [
        groupePop('g1', 'Créneau littoral', littoralC),
        groupePop('g2', 'Créneau cassé', invalide),
      ],
    })
    const w = monterChoix(spec)
    await attendreAcquisitions()
    // Portée g2 seul : son brouillon stocké est invalide — l'erreur paraît dans
    // l'éditeur (ligne d'erreur de la portée) et Valider est bloqué.
    await w.find('[data-portee-groupe="g2"]').setValue(true)
    expect(w.find('[data-filtre-erreur]').text()).toContain('Z')
    expect(boutonParTexte(w, 'Valider').attributes('disabled')).toBeDefined()
    // Cocher aussi g1 : le contexte devient g1 (premier, valide). L'erreur
    // stockée de g2 ne paraît plus : Valider écrirait le brouillon valide de
    // g1 sur les deux créneaux — l'aperçu de portée montre ce résultat-là.
    await w.find('[data-portee-groupe="g1"]').setValue(true)
    await new Promise((r) => setTimeout(r, 350))
    await attendreAcquisitions()
    expect(w.find('[data-filtre-erreur]').exists()).toBe(false)
    const apercu = w.find('[data-filtre-apercu]')
    expect(apercu.exists()).toBe(true)
    expect(apercu.text()).toContain('1 commune retenue sur 3')
    expect(apercu.text()).not.toContain('Z')
  })

  it('libellés de créneaux identiques : suffixés dans la liste et les noms accessibles', async () => {
    const spec = specUI({
      groupes: [
        groupePop('g1', 'Densité de population · Bretagne', littoralC),
        groupePop('g2', 'Densité de population · Bretagne'),
        groupePop('g3', 'Densité de population · Bretagne'),
      ],
    })
    const w = monterChoix(spec)
    await attendreAcquisitions()
    const cases = w.findAll('[data-portee-groupe]')
    expect(cases).toHaveLength(3)
    const libelles = cases.map((c) => (c.element.closest('label')?.textContent ?? '').trim())
    expect(libelles).toEqual([
      'Densité de population · Bretagne',
      'Densité de population · Bretagne (2)',
      'Densité de population · Bretagne (3)',
    ])
    expect(new Set(libelles).size).toBe(3)
    expect(cases.map((c) => c.attributes('aria-label'))).toEqual(libelles)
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
    expect(wrapper.find('[data-portee-groupe]').exists()).toBe(false)
  })
})

describe('phrase d’effet des Barres sur territoires résolus (#1453 revue 1)', () => {
  // Segment lié au Cahier, aucun territoire de page choisi : la composition
  // lit la région de la référence (resoudreTerritoire) — le prédicat commune
  // y a un effet membres, jamais « sans effet ». Lignes aux communes : le
  // niveau de lignes ne doit jamais servir de repli pour les Barres.
  function specCahierLie(over: { filtre?: FiltreSpecData; filtreCreneau?: FiltreSpecData }): CahierFigureSpec {
    const groupe: FigureBarGroup = {
      id: 'g1', libelle: 'Créneau du Cahier',
      barres: [{ id: 'b1', segments: [{ cell: popCellule, territory: { kind: 'cahier' } }] }],
      ...(over.filtreCreneau ? { filtre: over.filtreCreneau } : {}),
    }
    return {
      ...specUI({ filtre: over.filtre, groupes: [groupe] }),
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

  it('portée créneau, territoire null : même phrase juste sur le filtre du créneau', async () => {
    const w = monterChoix(specCahierLie({ filtreCreneau: pop20000 }), null)
    await attendreAcquisitions()
    await w.find('[data-portee-groupe="g1"]').setValue(true)
    const effet = w.find('[data-filtre-effet]')
    expect(effet.exists()).toBe(true)
    expect(effet.text()).toContain('dans chaque barre')
    expect(effet.text()).not.toContain('Sans effet')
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

describe('toile — « Retirer le filtre » d’un créneau (#1453)', () => {
  function monterCanvas(spec: FigureBarsSpec) {
    const wrapper = mount(BarresCanvas, {
      props: {
        spec, modele: null, reference: referenceUI, cahier: null,
        unite: 'hab.', loading: false, cible: { kind: 'nouvelle' } as const,
      },
    })
    montages.push(wrapper)
    return wrapper
  }

  it('le panneau retire le filtre du créneau choisi seulement', async () => {
    const spec: FigureBarsSpec = {
      bars: [
        { id: 'g1', filtre: littoralC, barres: [{ id: 'a', segments: [{ cell: popCellule, territory: { kind: 'cahier' } }] }] },
        { id: 'g2', filtre: rural, barres: [{ id: 'b', segments: [{ cell: popCellule, territory: { kind: 'cahier' } }] }] },
      ],
      orientation: 'colonnes', sort: 'manuel', percentScale: false,
      nameSource: 'cellule', colourSource: 'cellule',
    }
    const w = monterCanvas(spec)
    // La sélection par défaut est la dernière sous-barre (g2).
    const bouton = w.find('[data-retirer-filtre-groupe]')
    expect(bouton.exists()).toBe(true)
    expect(bouton.text()).toBe('Retirer le filtre')
    await bouton.trigger('click')
    const next = w.emitted('update:spec')!.at(-1)![0] as FigureBarsSpec
    expect(next.bars[1]!.filtre).toBeUndefined()
    expect(next.bars[0]!.filtre).toEqual(littoralC)
  })

  it('sans filtre sur le créneau choisi : aucun bouton', () => {
    const spec: FigureBarsSpec = {
      bars: [{ id: 'g1', barres: [{ id: 'a', segments: [{ cell: popCellule, territory: { kind: 'cahier' } }] }] }],
      orientation: 'colonnes', sort: 'manuel', percentScale: false,
      nameSource: 'cellule', colourSource: 'cellule',
    }
    const w = monterCanvas(spec)
    expect(w.find('[data-retirer-filtre-groupe]').exists()).toBe(false)
  })
})

describe('rangée Données — Retirer ne retire que le filtre de figure (#1453)', () => {
  async function attendreTicks(): Promise<void> {
    for (let i = 0; i < 4; i++) { await nextTick(); await new Promise((r) => setTimeout(r, 0)) }
  }

  it('removeFigureFilter sur des Barres : figure retirée, filtres de créneaux intacts', async () => {
    const spec = specUI({
      filtre: rural,
      groupes: [
        groupePop('g1', 'Créneau littoral', littoralC),
        groupePop('g2', 'Créneau rural', rural),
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
    expect(specFigure().bars!.bars[0]!.filtre).toEqual(littoralC)
    expect(specFigure().bars!.bars[1]!.filtre).toEqual(rural)
  })
})
