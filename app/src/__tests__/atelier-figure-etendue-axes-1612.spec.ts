import { sansConditionsRef } from '@/atelier/figureAttrs'
import { LISTE_CONDITIONS_VIDE, resoudreSpecFigure } from '@/cahier/conditions/listeCahier'
/**
 * #1612 — Étendue (d'axe) : bornes auteur des axes numériques, valeurs hors
 * étendue non dessinées, flèche au bord de l'axe, compte vivant dans le
 * dialogue, domaine naturel en indication, réinitialisation.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { apiV2DepuisDecouverte } from './helpers/v2ApiFixture'
import { mount, type VueWrapper } from '@vue/test-utils'
import { computed, defineComponent, nextTick, ref } from 'vue'
import { NodeSelection } from '@tiptap/pm/state'

import DataChooser from '@/cahier/figure/DataChooser.vue'
import DocumentRenderer from '@/atelier/DocumentRenderer.vue'
import DocumentEditor from '@/atelier/DocumentEditor.vue'
import { documentInvalidPath, type CahierDocument, type CahierNode } from '@/cahier/document'
import { composeFigure } from '@/cahier/figure/grammar'
import { courbeVide } from '@/cahier/figure/courbe/brouillon'
import { parserBorneEtendue } from '@/cahier/figure/axesPresentation'
import { commettreFigure, reinitialiserPresentationFigure } from '@/cahier/figure/operations'
import { displayedByDefault, type CahierFigureSpec } from '@/cahier/figure/types'
import { figurePourPrereglage, FIGURE_PREREGLAGES } from '@/cahier/figure/prereglages'
import type { FigureDiscoveryResource } from '@/cahier/figure/discovery'
import type { AdmittedCohort } from '@/atelier/types'
import type { Territoire } from '@/payload/types'
import { formaterNombreFR } from '@/payload/selectors'
import { cellKey } from '@/atelier/state'
import { atelierReferenceFixture } from './helpers/atelierFixtures'

const reference: Territoire[] = atelierReferenceFixture
const cellX = { resource: 'rx', coordinates: {} }
const cellY = { resource: 'ry', coordinates: {} }
const horizon5 = { resource: 'acces', coordinates: { horizon: '5' } }
const horizon15 = { resource: 'acces', coordinates: { horizon: '15' } }
const horizon30 = { resource: 'acces', coordinates: { horizon: '30' } }

const discovery = [
  { resource_id: 'rx', label: 'Indicateur X', unit: 'u', allowed_levels: ['commune'], cellule: { coordinates: [] } },
  { resource_id: 'ry', label: 'Indicateur Y', unit: '%', allowed_levels: ['commune'], cellule: { coordinates: [] } },
  {
    resource_id: 'acces', label: 'Accès aux équipements', unit: '%', allowed_levels: ['commune'],
    cellule: {
      coordinates: [{
        name: 'horizon',
        values: [
          { value: '5', label: '5 min', unit: 'minutes' },
          { value: '15', label: '15 min', unit: 'minutes' },
          { value: '30', label: '30 min', unit: 'minutes' },
        ],
      }],
      default_point: { horizon: '15' },
    },
  },
] as unknown as FigureDiscoveryResource[]

function cohort(cell: { resource: string; coordinates: Record<string, string> }, values: Array<[string, number]>, level = 'commune'): AdmittedCohort {
  return {
    key: `${cellKey(cell)}|${level}`, cell, level, availability: { status: 'available' },
    values: values.map(([territory, value]) => ({
      territory, type: 'commune', nom: `Commune ${territory}`, value, status: 'measured', sources: [],
    })),
  } as unknown as AdmittedCohort
}

const cohorts: AdmittedCohort[] = [
  cohort(cellX, [['22001', 1000], ['22002', 2500]]),
  cohort(cellY, [['22001', 0.12], ['22002', 0.34]]),
  cohort(horizon5, [['22001', 0.1], ['22002', 0.2]]),
  cohort(horizon15, [['22001', 0.3], ['22002', 0.4]]),
  cohort(horizon30, [['22001', 0.2], ['22002', 0.5]]),
]

function specNuage(overrides: Partial<CahierFigureSpec> = {}): CahierFigureSpec {
  return {
    ...figurePourPrereglage('nuage', 'commune')!,
    mark: 'point',
    encodings: { x: cellX, y: cellY },
    display: displayedByDefault(),
    texts: {},
    ...overrides,
  }
}

function specBarres(overrides: Partial<CahierFigureSpec> = {}): CahierFigureSpec {
  return {
    ...figurePourPrereglage('barres', 'commune')!,
    mark: 'bar',
    display: displayedByDefault(),
    texts: {},
    bars: {
      bars: [{ id: 'g1', barres: [{ id: 'b1', segments: [{ cell: cellX, territory: { kind: 'cahier' } }] }] }],
      orientation: 'colonnes', sort: 'manuel', percentScale: false, nameSource: 'cellule',
    },
    ...overrides,
  }
}

function specCourbe(overrides: Partial<CahierFigureSpec> = {}): CahierFigureSpec {
  return {
    ...figurePourPrereglage('courbe', 'commune')!,
    mark: 'line',
    display: displayedByDefault(),
    texts: {},
    courbe: {
      ...courbeVide(),
      axe: 'horizon',
      series: [{ id: 's1', cell: { resource: 'acces', coordinates: {} }, territory: { kind: 'cahier' } }],
    },
    ...overrides,
  }
}

const SIX = ['figureTitle', 'figureSubtitle', 'figureAxisX', 'figureAxisY', 'figureLegend', 'figureSource']

function figureNode(spec: CahierFigureSpec, types: readonly string[] = SIX): CahierNode {
  return {
    type: 'figure',
    attrs: { spec, id: 'fig-1', width: 'full', align: 'left', height: 'normal' },
    content: types.map((type) => ({ type, attrs: { auto: true } })),
  }
}

function documentPour(spec: CahierFigureSpec): CahierDocument {
  return { type: 'doc', content: [figureNode(spec)] }
}

const territoire = reference[0]!

function composer(spec: CahierFigureSpec) {
  return composeFigure({ spec: resoudreSpecFigure(spec, LISTE_CONDITIONS_VIDE), reference, cohorts, discovery, cahierTerritory: territoire })
}

const montages: Array<{ unmount: () => void }> = []
afterEach(() => { montages.splice(0).forEach((w) => w.unmount()); vi.unstubAllGlobals() })

beforeEach(() => {
  if (!(window as any).ResizeObserver) {
    ;(window as any).ResizeObserver = class { observe() {} unobserve() {} disconnect() {} }
  }
})

function monterApercu(spec: CahierFigureSpec) {
  const wrapper = mount(DocumentRenderer, {
    props: { conditionsDuCahier: LISTE_CONDITIONS_VIDE, document: documentPour(spec), reference, cohorts, discovery, loading: false, erreur: null, territoire },
  })
  montages.push(wrapper)
  return wrapper
}

/**
 * Les valeurs des Cellules servent aux domaines naturels et aux comptes hors
 * étendue : l'Éditeur les lit par l'API v2 (fixture hermétique), comme le
 * dialogue les recevait de son hôte.
 */
function stubFetchValeurs(): void {
  vi.stubGlobal('fetch', apiV2DepuisDecouverte({
    reference: atelierReferenceFixture,
    // L'unité « u » de la découverte du fichier n'a pas d'échelle déclarée dans
    // la loi : la fixture catalogue déclare « hab/km² » pour rx (échelle 1,
    // valeurs inchangées — « % » multiplierait par 100).
    decouverte: discovery.map((r) => (r.resource_id === 'rx' ? { ...r, unit: 'hab/km²' } : r)),
    valeurs: {
      rx: { parNiveau: { commune: [['22001', 1000], ['22002', 2500]] } },
      ry: { parNiveau: { commune: [['22001', 0.12], ['22002', 0.34]] } },
      acces: {
        valeurs: (membre, coordonnees) => (({
          '5': { '22001': 0.1, '22002': 0.2 },
          '15': { '22001': 0.3, '22002': 0.4 },
          '30': { '22001': 0.2, '22002': 0.5 },
        } as Record<string, Record<string, number>>)[coordonnees.horizon ?? '']?.[membre.id]),
      },
    },
  }))
}

/** L'Éditeur de figure sur la même spec (#1666) : les deux axes sont empilés dans la section Axes. */
async function monterDialog(spec: CahierFigureSpec) {
  stubFetchValeurs()
  const wrapper = mount(DataChooser, {
    attachTo: document.body,
    props: {
      conditionsDuCahier: LISTE_CONDITIONS_VIDE,
      open: true,
      spec,
      level: spec.rows.level,
      prereglages: FIGURE_PREREGLAGES,
      reference,
      discovery,
      loading: false,
      error: null,
      territoire,
      elementsFigure: SIX,
      largeurFigure: 'full',
      hauteurFigure: 'normal',
      alignementFigure: 'left',
    },
  })
  montages.push(wrapper)
  await settle()
  return wrapper
}

async function ouvrirDetailAxe(wrapper: VueWrapper<any>, _axe: 'x' | 'y'): Promise<void> {
  await wrapper.find('[data-onglet="axes"]').trigger('click')
  await nextTick()
}

/** Valide l'Éditeur monté seul et rend la spec commise. */
async function validerEditeur(wrapper: VueWrapper<any>): Promise<CahierFigureSpec> {
  await wrapper.findAll('button').find((b) => b.text().trim() === 'Valider')!.trigger('click')
  await nextTick()
  const saves = wrapper.emitted('save')
  expect(saves?.length).toBeTruthy()
  return saves!.at(-1)![0] as CahierFigureSpec
}

describe('modèle — Étendue des axes numériques (#1612)', () => {
  it('Nuage : l’étendue resserrée devient le domaine dessiné ; le naturel et le compte restent exposés', () => {
    const modele = composer(specNuage({ axes: { y: { minimum: 0.2, maximum: 0.4 } } }))
    expect(modele.axes.y?.minimum).toBe(0.2)
    expect(modele.axes.y?.maximum).toBe(0.4)
    expect(modele.axes.y?.naturelMinimum).toBe(0)
    expect(modele.axes.y?.naturelMaximum).toBe(0.4)
    expect(modele.axes.y?.horsEtendue).toEqual({ bas: 1, haut: 0 })
    expect(modele.axes.y?.etendueIgnoree).toBeUndefined()
    expect(modele.axes.y?.presentation).toMatchObject({ minimum: 0.2, maximum: 0.4 })
    // L'éligibilité au dessin vient du modèle, pas d'un recalcul dans le tracé.
    expect(modele.points.find((point) => point.key === '22001')?.horsEtendue).toBe(true)
    // Absent = dessiné : seul le point hors étendue porte le drapeau.
    expect(modele.points.find((point) => point.key === '22002')?.horsEtendue).toBeFalsy()
    // L’autre axe garde son domaine naturel dérivé.
    expect(modele.axes.x?.minimum).toBe(0)
    expect(modele.axes.x?.maximum).toBe(3000)
    expect(modele.axes.x?.horsEtendue).toBeUndefined()
  })

  it('Nuage : élargir étend l’axe sans exclure aucune valeur', () => {
    const modele = composer(specNuage({ axes: { y: { maximum: 10 } } }))
    expect(modele.axes.y?.minimum).toBe(0)
    expect(modele.axes.y?.maximum).toBe(10)
    expect(modele.axes.y?.horsEtendue).toBeUndefined()
  })

  it('étendue invalide (min ≥ max, seule ou contre le naturel) : repli sur le naturel, exposé comme ignorée, jamais une échelle cassée', () => {
    const paire = composer(specNuage({ axes: { y: { minimum: 5, maximum: 1 } } }))
    expect(paire.axes.y?.minimum).toBe(0)
    expect(paire.axes.y?.maximum).toBe(0.4)
    expect(paire.axes.y?.horsEtendue).toBeUndefined()
    expect(paire.axes.y?.etendueIgnoree).toBe(true)

    const contreNaturel = composer(specNuage({ axes: { y: { minimum: 999 } } }))
    expect(contreNaturel.axes.y?.minimum).toBe(0)
    expect(contreNaturel.axes.y?.maximum).toBe(0.4)
    expect(contreNaturel.axes.y?.etendueIgnoree).toBe(true)
    // Aucun point n'est alors déclaré hors étendue : le domaine dessiné est le naturel.
    expect(contreNaturel.points.every((point) => point.horsEtendue !== true)).toBe(true)

    const barres = composer(specBarres({ axes: { y: { minimum: 99999 } } }))
    expect(barres.bars?.maximum).toBe(1000)
    expect(barres.bars?.etendueIgnoree).toBe(true)
    expect(barres.axes.y?.etendueIgnoree).toBe(true)

    const courbe = composer(specCourbe({ axes: { y: { maximum: -1 } } }))
    expect(courbe.courbe?.maximum).toBe(0.3)
    expect(courbe.courbe?.etendueIgnoree).toBe(true)
    expect(courbe.axes.y?.etendueIgnoree).toBe(true)
  })

  it('Courbe : l’étendue y borne le domaine, les graduations et le compte des points dehors', () => {
    const modele = composer(specCourbe({ axes: { y: { maximum: 0.25 } } }))
    expect(modele.courbe?.maximum).toBe(0.25)
    expect(modele.courbe?.minimum).toBe(0)
    expect(modele.courbe?.ticks.at(-1)).toBe(0.25)
    expect(modele.courbe?.horsEtendue).toEqual({ bas: 0, haut: 1 })
    expect(modele.axes.y?.naturelMaximum).toBe(0.3)
    expect(modele.axes.y?.horsEtendue).toEqual({ bas: 0, haut: 1 })
  })

  it('Barres colonnes : l’étendue y borne le domaine et les graduations ; compte par barre', () => {
    const modele = composer(specBarres({ axes: { y: { maximum: 500 } } }))
    expect(modele.bars?.maximum).toBe(500)
    expect(modele.bars?.ticks).toEqual([0, 125, 250, 375, 500])
    expect(modele.bars?.horsEtendue).toEqual({ bas: 0, haut: 1 })
    expect(modele.axes.y?.naturelMaximum).toBe(1000)
    expect(modele.axes.y?.horsEtendue).toEqual({ bas: 0, haut: 1 })
    // L'éligibilité vient du modèle (total contre domaine dessiné), pas du tracé.
    expect(modele.bars?.bars[0]?.horsEtendue).toBe(true)
  })

  it('Barres lignes : l’étendue suit le rôle (axe x des valeurs) ; l’axe des catégories l’ignore', () => {
    const modele = composer(specBarres({
      bars: { ...specBarres().bars!, orientation: 'lignes' },
      axes: { x: { maximum: 500 }, y: { minimum: 5, maximum: 9 } },
    }))
    expect(modele.bars?.maximum).toBe(500)
    expect(modele.axes.x?.maximum).toBe(500)
    expect(modele.axes.x?.horsEtendue).toEqual({ bas: 0, haut: 1 })
    // Catégories : ni domaine ni compte d’étendue.
    expect(modele.axes.y?.minimum).toBe(0)
    expect(modele.axes.y?.maximum).toBe(1)
    expect(modele.axes.y?.horsEtendue).toBeUndefined()
  })

  it('Barres en échelle 0–100 % : une étendue auteur borne aussi l’échelle fixe', () => {
    const modele = composer(specBarres({
      bars: { ...specBarres().bars!, percentScale: true },
      axes: { y: { maximum: 50 } },
    }))
    expect(modele.bars?.maximum).toBe(50)
    expect(modele.bars?.ticks).toEqual([0, 12.5, 25, 37.5, 50])
  })

  it('les axes de catégories n’offrent jamais d’étendue (Courbe x, Barres x en colonnes)', () => {
    const courbe = composer(specCourbe({ axes: { x: { minimum: 3, maximum: 7 }, y: { maximum: 0.25 } } }))
    expect(courbe.axes.x?.horsEtendue).toBeUndefined()
    expect(courbe.courbe?.maximum).toBe(0.25)

    const barres = composer(specBarres({ axes: { x: { minimum: 3, maximum: 7 } } }))
    expect(barres.bars?.maximum).toBe(1000)
    expect(barres.axes.x?.horsEtendue).toBeUndefined()
  })

  it('changer l’orientation des Barres fait suivre l’étendue à son rôle', () => {
    const colonnes = specBarres({ axes: { y: { minimum: 10, maximum: 20 } } })
    const lignes = commettreFigure(colonnes, {
      ...colonnes,
      bars: { ...colonnes.bars!, orientation: 'lignes' },
    })
    expect(lignes.axes).toEqual({ x: { minimum: 10, maximum: 20 } })
  })

  it('réinitialiser la présentation efface l’étendue sans toucher aux données ni aux textes', () => {
    const base = specNuage({
      texts: { title: 'Titre écrit' },
      axes: { y: { minimum: 0.2, maximum: 0.4, ticks: false } },
    })
    const r = reinitialiserPresentationFigure(base)
    expect(r.axes).toBeUndefined()
    expect(r.texts).toEqual({ title: 'Titre écrit' })
    expect(r.encodings.y).toEqual(cellY)
    const modele = composer(r)
    expect(modele.axes.y?.minimum).toBe(0)
    expect(modele.axes.y?.maximum).toBe(0.4)
  })

  it('réinitialiser avec une étendue posée et des renommages préservés ensemble : l’étendue part, le renommage reste', () => {
    const base = specBarres({
      axes: {
        x: { labelOverrides: { g1: 'Créneau renommé' } },
        y: { minimum: 10, maximum: 500 },
      },
    })
    const r = reinitialiserPresentationFigure(base)
    expect(r.axes).toEqual({ x: { labelOverrides: { g1: 'Créneau renommé' } } })
    const modele = composer(r)
    expect(modele.bars?.groupes[0]?.name).toBe('Créneau renommé')
    expect(modele.bars?.maximum).toBe(1000)
    expect(modele.axes.y?.etendueIgnoree).toBeUndefined()
  })

  it('le schéma accepte les bornes finies ordonnées et refuse le reste par son chemin', () => {
    expect(documentInvalidPath(documentPour(specNuage({
      axes: { y: { minimum: 0, maximum: 10 } },
    })))).toBeNull()
    const avecAxes = (axes: unknown) => documentInvalidPath(documentPour(specNuage({ axes } as never)))
    expect(avecAxes({ y: { minimum: 5, maximum: 5 } })).toContain('figure.axes.y')
    expect(avecAxes({ y: { minimum: 9, maximum: 1 } })).toContain('figure.axes.y')
    expect(avecAxes({ y: { minimum: 'x' } })).toContain('figure.axes.y.minimum')
    expect(avecAxes({ y: { maximum: Number.POSITIVE_INFINITY } })).toContain('figure.axes.y.maximum')
  })

  it('lecture d’une borne tapée : espaces français, virgule décimale, vide = retour au naturel', () => {
    expect(parserBorneEtendue('42 120')).toBe(42120)
    expect(parserBorneEtendue('1,5')).toBe(1.5)
    expect(parserBorneEtendue('  -3.25 ')).toBe(-3.25)
    expect(parserBorneEtendue('')).toBeUndefined()
    expect(parserBorneEtendue('   ')).toBeUndefined()
    expect(parserBorneEtendue('abc')).toBeNull()
    // Le format visé est le décimal tapé : ni hexadécimal ni notation scientifique.
    expect(parserBorneEtendue('0x10')).toBeNull()
    expect(parserBorneEtendue('1e3')).toBeNull()
    expect(parserBorneEtendue('1 000,5')).toBe(1000.5)
  })
})

describe('rendu — hors étendue non dessiné, flèche au bord (#1612)', () => {
  it('Barres (Aperçu) : la barre dont le total dépasse l’étendue n’est pas dessinée, la flèche haut paraît, les graduations suivent', async () => {
    const w = monterApercu(specBarres({ axes: { y: { maximum: 500 } } }))
    await nextTick()
    const labels = w.findAll('.cahier-figure-tick-label--y').map((n) => n.text())
    expect(labels).toContain('500')
    expect(labels).not.toContain(formaterNombreFR(1000))
    // Aucun segment tronqué au plafond : la barre entière est cachée, jamais
    // confondable avec une barre valant exactement le maximum.
    expect(w.findAll('.cahier-barres__segment')).toHaveLength(0)
    // La zone de survol de la barre cachée ne doit pas non plus parler pour elle.
    expect(w.findAll('.cahier-barres__zone')).toHaveLength(0)
    const fleches = w.findAll('[data-etendue-fleche]')
    expect(fleches).toHaveLength(1)
    expect(fleches[0]!.attributes('data-etendue-fleche')).toBe('max')
    expect(fleches[0]!.attributes('data-etendue-axe')).toBe('y')
  })

  it('Barres empilées : une pile dont le total dépasse l’étendue est cachée entière, ses segments compris', async () => {
    const base = specBarres()
    const spec = specBarres({
      bars: {
        ...base.bars!,
        bars: [{
          id: 'g1',
          barres: [{
            id: 'b1',
            segments: [
              { cell: cellX, territory: { kind: 'cahier' } },
              { cell: cellY, territory: { kind: 'cahier' } },
            ],
          }],
        }],
      },
      axes: { y: { maximum: 500 } },
    })
    const modele = composer(spec)
    expect(modele.bars?.horsEtendue).toEqual({ bas: 0, haut: 1 })
    const w = monterApercu(spec)
    await nextTick()
    expect(w.findAll('.cahier-barres__segment')).toHaveLength(0)
    expect(w.findAll('[data-etendue-fleche="max"]')).toHaveLength(1)
  })

  it('Barres : une barre dans l’étendue reste dessinée normalement', async () => {
    const w = monterApercu(specBarres({ axes: { y: { maximum: 2000 } } }))
    await nextTick()
    const segments = w.findAll('.cahier-barres__segment')
    expect(segments).toHaveLength(1)
    const y = Number(segments[0]!.attributes('y'))
    const height = Number(segments[0]!.attributes('height'))
    // Le haut du segment reste dans le tracé (borne haute du tracé = 16).
    expect(y).toBeGreaterThan(16)
    expect(y + height).toBeGreaterThan(y)
    expect(w.findAll('[data-etendue-fleche]')).toHaveLength(0)
  })

  it('Barres sans étendue : aucune flèche', async () => {
    const w = monterApercu(specBarres())
    await nextTick()
    expect(w.findAll('[data-etendue-fleche]')).toHaveLength(0)
  })

  it('Courbe (Aperçu) : le trait est coupé à la borne, le point dehors n’est pas marqué, la flèche paraît', async () => {
    const w = monterApercu(specCourbe({
      display: { points: true },
      axes: { y: { maximum: 0.25 } },
    }))
    await nextTick()
    const traits = w.findAll('[data-trait]').map((n) => n.attributes('points') ?? '')
    expect(traits.length).toBeGreaterThan(0)
    const ordonnees = traits.flatMap((trait) => trait.split(' ').map((part) => Number(part.split(',')[1])))
    expect(ordonnees.every((y) => y >= 16)).toBe(true)
    expect(ordonnees.some((y) => y === 16)).toBe(true)
    const marques = w.findAll('[data-point]')
    expect(marques.map((n) => n.attributes('data-valeur'))).not.toContain('0.3')
    expect(marques.map((n) => n.attributes('data-valeur'))).toContain('0.1')
    const fleches = w.findAll('[data-etendue-fleche]')
    expect(fleches).toHaveLength(1)
    expect(fleches[0]!.attributes('data-etendue-fleche')).toBe('max')
  })

  it('Courbe : aucun survol n’est enregistré pour un point hors étendue (infobulle d’un point non dessiné impossible)', async () => {
    const w = monterApercu(specCourbe({
      display: { points: true },
      axes: { y: { maximum: 0.25 } },
    }))
    await nextTick()
    const zones = w.findAll('[data-zone-point]').map((n) => n.attributes('data-zone-point'))
    // Le point 0,3 (horizon 15) est hors étendue : pas de zone, donc pas d'infobulle.
    expect(zones).not.toContain('s1|15')
    expect(zones).toContain('s1|5')
    expect(zones).toContain('s1|30')
  })

  it('Nuage (Aperçu) : le point hors étendue n’est pas dessiné, la flèche y paraît au bord haut', async () => {
    const w = monterApercu(specNuage({ axes: { y: { maximum: 0.2 } } }))
    await nextTick()
    expect(w.findAll('.cahier-scatter-points circle')).toHaveLength(1)
    const fleches = w.findAll('[data-etendue-fleche="max"][data-etendue-axe="y"]')
    expect(fleches).toHaveLength(1)
    expect(w.findAll('[data-etendue-fleche="min"]')).toHaveLength(0)
  })

  it('Nuage (Aperçu) : côté bas, la flèche min paraît au bord bas et seul le point hors étendue disparaît', async () => {
    const w = monterApercu(specNuage({ axes: { y: { minimum: 0.2 } } }))
    await nextTick()
    expect(w.findAll('.cahier-scatter-points circle')).toHaveLength(1)
    const flechesMin = w.findAll('[data-etendue-fleche="min"][data-etendue-axe="y"]')
    expect(flechesMin).toHaveLength(1)
    expect(Number(flechesMin[0]!.attributes('points')?.split(' ')[0]?.split(',')[1])).toBeGreaterThan(0)
    expect(w.findAll('[data-etendue-fleche="max"]')).toHaveLength(0)
  })

  it('Nuage sans étendue : les deux points sont dessinés, aucune flèche', async () => {
    const w = monterApercu(specNuage())
    await nextTick()
    expect(w.findAll('.cahier-scatter-points circle')).toHaveLength(2)
    expect(w.findAll('[data-etendue-fleche]')).toHaveLength(0)
  })

  it('Barres : un repère hors de l’étendue dessinée n’est ni dessiné ni plaqué au bord ; dans l’étendue, il paraît', async () => {
    const avecRepere = (axes?: CahierFigureSpec['axes']) => specBarres({
      bars: { ...specBarres().bars!, reperes: { y: { value: 800, label: 'Seuil', axis: 'y' } } },
      ...(axes ? { axes } : {}),
    })
    const dedans = monterApercu(avecRepere({ y: { maximum: 2000 } }))
    await nextTick()
    expect(dedans.find('[data-repere]').exists()).toBe(true)
    expect(dedans.find('[data-repere]').text()).toContain('Seuil')

    const dehors = monterApercu(avecRepere({ y: { maximum: 500 } }))
    await nextTick()
    // Jamais une ligne plaquée au plafond qui dirait « 500 » pour un repère à 800.
    expect(dehors.find('[data-repere]').exists()).toBe(false)
    expect(dehors.findAll('[data-etendue-fleche="max"]')).toHaveLength(1)
  })

  it('Courbe : un repère hors de l’étendue dessinée n’est ni dessiné ni plaqué au bord', async () => {
    const avecRepere = (maximum?: number) => specCourbe({
      courbe: {
        ...courbeVide(),
        axe: 'horizon',
        series: [{ id: 's1', cell: { resource: 'acces', coordinates: {} }, territory: { kind: 'cahier' } }],
        reperes: { y: { value: 0.35, label: 'Cible', axis: 'y' } },
      },
      ...(maximum !== undefined ? { axes: { y: { maximum } } } : {}),
    })
    const dedans = monterApercu(avecRepere(0.5))
    await nextTick()
    expect(dedans.find('[data-repere]').exists()).toBe(true)

    const dehors = monterApercu(avecRepere(0.25))
    await nextTick()
    expect(dehors.find('[data-repere]').exists()).toBe(false)
  })

  it('Nuage : un repère hors de l’étendue dessinée n’est ni dessiné ni plaqué au bord', async () => {
    const avecRepere = (maximum: number) => specNuage({
      reperes: { y: { value: 0.34, label: 'Cible' } },
      axes: { y: { maximum } },
    })
    const dedans = monterApercu(avecRepere(0.4))
    await nextTick()
    expect(dedans.find('[data-repere]').exists()).toBe(true)

    const dehors = monterApercu(avecRepere(0.2))
    await nextTick()
    expect(dehors.find('[data-repere]').exists()).toBe(false)
  })
})

describe('Éditeur — champs d’étendue de la section Axes (#1612, #1666)', () => {
  it('chaque axe numérique offre Min./Max. avec le domaine naturel en indication ; les catégories n’en offrent pas', async () => {
    const w = await monterDialog(specBarres())

    await ouvrirDetailAxe(w, 'x')
    expect(w.find('[data-presentation-axe-min="x"]').exists()).toBe(false)
    expect(w.find('[data-presentation-axe-max="x"]').exists()).toBe(false)

    const min = w.find('[data-presentation-axe-min="y"]')
    const max = w.find('[data-presentation-axe-max="y"]')
    expect(min.exists()).toBe(true)
    expect(max.exists()).toBe(true)
    expect(min.attributes('placeholder')).toBe(formaterNombreFR(0))
    expect(max.attributes('placeholder')).toBe(formaterNombreFR(1000))
    expect(w.find('[data-onglet="axes"]').text()).toContain('Étendue auto')
  })

  it('écrire une borne va au brouillon ; effacer rend au domaine naturel', async () => {
    const w = await monterDialog(specBarres())
    await ouvrirDetailAxe(w, 'y')

    const max = w.find('[data-presentation-axe-max="y"]')
    await max.setValue('500')
    await max.trigger('change')
    await nextTick()
    expect((w.find('[data-presentation-axe-max="y"]').element as HTMLInputElement).value).toBe('500')

    await w.find('[data-presentation-axe-max="y"]').setValue('')
    await w.find('[data-presentation-axe-max="y"]').trigger('change')
    await nextTick()
    expect(w.find('[data-onglet="axes"]').text()).toContain('Étendue auto')

    const min = w.find('[data-presentation-axe-min="y"]')
    await min.setValue('1,5')
    await min.trigger('change')
    await nextTick()
    const specComise = await validerEditeur(w)
    expect(specComise.axes?.y?.minimum).toBe(1.5)
    expect(specComise.axes?.y?.maximum).toBeUndefined()
  })

  it('une borne qui inverse l’étendue est refusée dans l’Éditeur, sans écriture, avec la raison', async () => {
    const w = await monterDialog(specBarres())
    await ouvrirDetailAxe(w, 'y')

    const min = w.find('[data-presentation-axe-min="y"]')
    await min.setValue('2000')
    await min.trigger('change')
    expect(w.find('[data-presentation-axe-etendue-erreur]').text())
      .toContain('Le minimum doit être inférieur au maximum.')
    // Le champ contrôlé est ramené à la borne écrite : la valeur refusée ne
    // reste pas visible à côté de l'erreur.
    await nextTick()
    expect((min.element as HTMLInputElement).value).toBe('')
    const specComise = await validerEditeur(w)
    expect(specComise.axes?.y?.minimum).toBeUndefined()
  })

  it('une borne illisible affiche « Saisissez un nombre. », distincte du message d’inversion, et le champ retrouve la borne écrite', async () => {
    const w = await monterDialog(specBarres({ axes: { y: { maximum: 500 } } }))
    await ouvrirDetailAxe(w, 'y')

    const max = w.find('[data-presentation-axe-max="y"]')
    expect((max.element as HTMLInputElement).value).toBe('500')
    await max.setValue('abc')
    await max.trigger('change')
    const erreur = w.find('[data-presentation-axe-etendue-erreur]')
    expect(erreur.text()).toContain('Saisissez un nombre.')
    expect(erreur.text()).not.toContain('inférieur')
    await nextTick()
    expect((max.element as HTMLInputElement).value).toBe('500')
    const specComise = await validerEditeur(w)
    expect(specComise.axes?.y?.maximum).toBe(500)
  })

  it('étendue qui inverse le domaine naturel (données réduites) : le résumé de la bande ne la prétend pas appliquée et le détail dit pourquoi', async () => {
    const w = await monterDialog(specBarres({ axes: { y: { minimum: 99999 } } }))
    // Le domaine appliqué est le naturel : la bande dit « Étendue auto », pas « dès 99 999 ».
    expect(w.find('[data-onglet="axes"]').text()).toContain('Étendue auto')
    expect(w.find('[data-onglet="axes"]').text()).not.toContain('99 999')

    await ouvrirDetailAxe(w, 'y')
    // La borne écrite reste dans le champ (à corriger ou effacer)…
    const min = w.find('[data-presentation-axe-min="y"]')
    expect((min.element as HTMLInputElement).value).toContain('99999')
    // …mais le détail dit qu'elle ne s'applique pas, et aucun compte hors étendue ne paraît.
    expect(w.find('[data-presentation-axe-etendue-ignoree]').text())
      .toContain('Étendue ignorée')
    expect(w.find('[data-presentation-axe-hors-etendue]').exists()).toBe(false)
  })

  it('le compte hors étendue s’affiche en direct dans le détail, et le résumé de la bande suit l’étendue', async () => {
    const w = await monterDialog(specBarres({ axes: { y: { maximum: 500 } } }))
    expect(w.find('[data-onglet="axes"]').text()).toContain('Étendue jusqu’à 500')

    await ouvrirDetailAxe(w, 'y')
    expect(w.find('[data-presentation-axe-hors-etendue]').text())
      .toBe('1 valeur hors de l’étendue — flèche affichée au bord de l’axe')
  })

  it('sans étendue, aucun compte hors étendue ne paraît', async () => {
    const w = await monterDialog(specBarres())
    await ouvrirDetailAxe(w, 'y')
    expect(w.find('[data-presentation-axe-hors-etendue]').exists()).toBe(false)
  })

  it('la spec commise rend la même flèche dans l’Aperçu partagé', async () => {
    const spec = specBarres({ axes: { y: { maximum: 500 } } })
    const w = await monterDialog(spec)
    const specComise = await validerEditeur(w)

    const lecteur = monterApercu(specComise)
    await nextTick()
    expect(lecteur.findAll('[data-etendue-fleche="max"]')).toHaveLength(1)
  })
})

async function settle(): Promise<void> {
  for (let i = 0; i < 5; i += 1) {
    await nextTick()
    await new Promise((resolve) => setTimeout(resolve, 0))
  }
}

describe('Atelier — l’étendue posée dans l’Éditeur se commet au Valider partout (#1612, #1666)', () => {
  it('Modifier et document portent la même étendue après Valider ; annuler la défait', async () => {
    const ctx = {
      reference: ref(reference),
      cohorts: ref(cohorts),
      discovery: ref(discovery),
      loading: ref(false),
      erreur: ref<string | null>(null),
      editable: ref(true),
    }
    const doc = ref<CahierDocument>(documentPour(specBarres()))
    const Harness = defineComponent({
      components: { DocumentEditor, DataChooser },
      setup() {
        const edRef = ref<any>(null)
        const editeurOuvert = ref(true)
        const state = () => edRef.value?.toolbarState
        const figureCourant = computed<CahierNode | null>(() =>
          (edRef.value?.toolbarState as { figureNode?: CahierNode | null } | undefined)?.figureNode ?? null)
        const specCourant = computed(() => state()?.figureSpec ?? null)
        const attrsCourant = computed(() => state()?.figureAttrs ?? {})
        const elementsCourant = computed(() =>
          ((figureCourant.value?.content ?? []) as Array<{ type?: unknown }>).map((c) => String(c.type)))
        function appliquer(spec: CahierFigureSpec, opts: any, liste: any) {
          edRef.value?.toolbarActions.applyFigureSpec(spec, liste, opts?.presentation ?? null)
          editeurOuvert.value = false
        }
        function rouvrirEditeur() { editeurOuvert.value = true }
        return {
          doc, edRef, editeurOuvert, figureCourant, specCourant, attrsCourant, elementsCourant,
          reference, discovery, territoire, prereglages: FIGURE_PREREGLAGES, appliquer, rouvrirEditeur,
        }
      },
      template: `
        <DocumentEditor ref="edRef" :model-value="doc" :editable="true" @update:modelValue="doc = $event" />
        <DataChooser
          v-if="editeurOuvert && specCourant"
          :open="editeurOuvert"
          :discovery="discovery"
          :loading="false"
          :error="null"
          :level="specCourant.rows.level"
          :spec="specCourant"
          :prereglages="prereglages"
          :reference="reference"
          :territoire="territoire"
          :elements-figure="elementsCourant"
          :largeur-figure="attrsCourant.width"
          :hauteur-figure="attrsCourant.height"
          :alignement-figure="attrsCourant.align"
          section-cible="axes"
          @save="appliquer"
          @cancel="editeurOuvert = false"
        />
      `,
    })
    stubFetchValeurs()
    const wrapper = mount(Harness, {
      global: {
        provide: { cahierFigureContext: ctx, cahierTerritoire: ref(territoire) },
        stubs: { teleport: true },
      },
    })
    montages.push(wrapper)
    await settle()
    const vm = wrapper.findComponent(DocumentEditor).vm as any
    const ed = vm.editor
    const selectionner = () => {
      let pos = -1
      ed.state.doc.descendants((node: any, p: number) => {
        if (node.type.name === 'figure') pos = p
        return true
      })
      if (pos >= 0) ed.view.dispatch(ed.state.tr.setSelection(NodeSelection.create(ed.state.doc, pos)))
    }
    selectionner()
    await settle()
    const figureCourant = (): any => {
      let trouve: any = null
      ed.state.doc.descendants((node: any) => {
        if (node.type.name === 'figure') trouve = node
        return true
      })
      return trouve
    }

    const max = wrapper.find('[data-presentation-axe-max="y"]')
    expect(max.exists()).toBe(true)
    await max.setValue('500')
    await max.trigger('change')
    await settle()

    // Brouillon vivant : le compte hors étendue paraît dans le détail, le document attend le Valider.
    expect(wrapper.find('[data-presentation-axe-hors-etendue]').text()).toContain('1 valeur hors de l’étendue')
    expect((figureCourant().attrs.spec as CahierFigureSpec).axes?.y?.maximum).toBeUndefined()

    await wrapper.findAll('button').find((b) => b.text().trim() === 'Valider')!.trigger('click')
    await settle()
    expect((figureCourant().attrs.spec as CahierFigureSpec).axes?.y?.maximum).toBe(500)
    expect(documentInvalidPath({ type: 'doc', content: [sansConditionsRef(figureCourant().toJSON())] })).toBeNull()
    expect(wrapper.find('.cahier-doc-root [data-etendue-fleche="max"]').exists()).toBe(true)

    ed.commands.undo()
    await settle()
    selectionner()
    await settle()
    expect((figureCourant().attrs.spec as CahierFigureSpec).axes?.y?.maximum).toBeUndefined()

    ;(wrapper.vm as any).rouvrirEditeur()
    await settle()
    await wrapper.find('[data-onglet="mise-en-page"]').trigger('click')
    await settle()
    await wrapper.find('[data-presentation-reinitialiser]').trigger('click')
    await settle()
    await wrapper.findAll('button').find((b) => b.text().trim() === 'Valider')!.trigger('click')
    await settle()
    expect((figureCourant().attrs.spec as CahierFigureSpec).axes).toBeUndefined()
  })
})
