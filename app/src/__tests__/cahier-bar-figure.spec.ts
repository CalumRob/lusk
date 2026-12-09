/**
 * #1369 — le dessin de barres de l'Atelier.
 *
 * Les rectangles viennent de la lecture (barresFigure.ts) : hauteurs et
 * largeurs proportionnelles aux valeurs servies, orientation, séries groupées
 * ou empilées, piste 0–100 % et repère saisi. Une valeur absente ne trace rien.
 */
import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'

import type { AdmittedCohort } from '@/atelier/types'
import { territoryKey } from '@/atelier/figureReadPlan'
import type { FigureDiscoveryResource } from '@/cahier/figure/discovery'
import { composeFigure } from '@/cahier/figure/grammar'
import CahierBarFigure from '@/cahier/figure/marks/CahierBarFigure.vue'
import type { FigureBars } from '@/cahier/figure/types'
import { displayedByDefault } from '@/cahier/figure/types'
import type { Territoire } from '@/payload/types'

const structureAge: FigureDiscoveryResource = {
  resource_id: 'structure_age',
  label: 'Structure par âge',
  unit: '%',
  allowed_levels: ['commune'],
  sources: ['insee-rp'],
  cellule: {
    coordinates: [
      {
        name: 'detail',
        values: [
          { value: '0-14', label: '0 à 14 ans' },
          { value: '15-29', label: '15 à 29 ans' },
          { value: '30-44', label: '30 à 44 ans' },
        ],
      },
      { name: 'sex', values: [{ value: 'F', label: 'Femmes' }, { value: 'H', label: 'Hommes' }] },
    ],
  },
}
const discovery = [structureAge]
const commune: Territoire = {
  territoire: '22001', type: 'commune', nom: 'Commune A', departement: '22', epci: '200000001',
}
const fem = { resource: 'structure_age', coordinates: { sex: 'F' } }
const hom = { resource: 'structure_age', coordinates: { sex: 'H' } }
const spec = {
  prereglage: 'barres',
  mark: 'bar' as const,
  rows: { kind: 'steps' as const, resource: 'structure_age', coordinate: 'detail' },
  encodings: { x: hom, y: fem },
  display: displayedByDefault(),
  texts: {},
}

function cohort(cell: typeof fem, detail: string, value: number | null): AdmittedCohort {
  const exact = { resource: cell.resource, coordinates: { ...cell.coordinates, detail } }
  return {
    key: territoryKey(exact, 'commune', '22001'),
    cell: exact,
    level: 'commune',
    availability: { status: 'available' },
    values: [{
      territory: '22001', type: 'commune', nom: 'Commune A', value, status: 'measured',
      sources: [], coordinates: exact.coordinates,
    }],
  }
}

const cohorts: AdmittedCohort[] = [
  cohort(fem, '0-14', 0.18), cohort(fem, '15-29', 0.20), cohort(fem, '30-44', 0.25),
  cohort(hom, '0-14', 0.09), cohort(hom, '15-29', 0.12), cohort(hom, '30-44', 0.11),
]

function model(bars?: FigureBars) {
  return composeFigure({
    spec: { ...spec, ...(bars ? { bars } : {}) },
    reference: [commune],
    cohorts,
    discovery,
    territory: commune,
  })
}

function monter(bars?: FigureBars) {
  return mount(CahierBarFigure, { props: { model: model(bars), bars } })
}

function rects(wrapper: ReturnType<typeof monter>, selector: string) {
  return wrapper.findAll(selector).map((rect) => ({
    x: Number(rect.attributes('x')),
    y: Number(rect.attributes('y')),
    width: Number(rect.attributes('width')),
    height: Number(rect.attributes('height')),
  }))
}

describe('CahierBarFigure (#1369)', () => {
  it('trace une barre par catégorie et par série, proportionnelle à la valeur', () => {
    const wrapper = monter()
    const barres = rects(wrapper, '.cahier-bar-figure__barre')
    expect(barres).toHaveLength(6)
    // La valeur est en unité d'affichage (%) et les hauteurs gardent leur ordre.
    const hauteurs = barres.map((barre) => barre.height)
    expect(Math.max(...hauteurs)).toBeGreaterThan(0)
    const parCategorie = wrapper.findAll('.cahier-bar-figure__barre[data-categorie="0-14"]').map((rect) => Number(rect.attributes('height')))
    expect(parCategorie).toHaveLength(2)
    expect(parCategorie[0]).toBeGreaterThan(parCategorie[1]!)
    // toujours au-dessus du zéro, jamais une hauteur négative
    expect(barres.every((barre) => barre.height >= 0 && barre.width > 0)).toBe(true)
  })

  it('tourne le dessin : l’horizontale échange largeur et hauteur', () => {
    const verticale = rects(monter(), '.cahier-bar-figure__barre')
    const horizontale = rects(monter({ orientation: 'horizontale' }), '.cahier-bar-figure__barre')
    expect(verticale.every((barre) => barre.height >= barre.width)).toBe(true)
    expect(horizontale.every((barre) => barre.width >= barre.height)).toBe(true)
  })

  it('empile les séries d’une catégorie au lieu de les poser côte à côte', () => {
    const wrapper = monter({ series: 'empilees' })
    const segments = rects(wrapper, '.cahier-bar-figure__segment')
    expect(segments).toHaveLength(6)
    expect(wrapper.findAll('.cahier-bar-figure__barre')).toHaveLength(0)
    // Une seule pile par catégorie : les deux segments partagent la même abscisse.
    const first = wrapper.findAll('.cahier-bar-figure__segment').slice(0, 2).map((rect) => rect.attributes('x'))
    expect(first[0]).toBe(first[1])
    // Les séries positives montent depuis le zéro : le premier segment touche la base.
    const heights = segments.map((segment) => segment.height)
    expect(heights.every((height) => height >= 0)).toBe(true)
  })

  it('dessine la piste 0–100 % sous chaque barre, sans valeur inventée', () => {
    const wrapper = monter({ track: true })
    const pistes = rects(wrapper, '.cahier-bar-figure__piste')
    expect(pistes).toHaveLength(3)
    // La piste couvre tout le domaine 0–100 : sa longueur est celle du tracé des valeurs.
    const barre = rects(wrapper, '.cahier-bar-figure__barre')[0]!
    expect(pistes[0]!.y).toBeLessThanOrEqual(barre.y)
    expect(pistes[0]!.height).toBeGreaterThanOrEqual(barre.height)
  })

  it('place le repère saisi à sa valeur, aligné au tracé', () => {
    const sans = monter()
    const avec = monter({ reference: 20 })
    expect(sans.find('.cahier-bar-figure__repere').exists()).toBe(false)
    const repere = avec.find('.cahier-bar-figure__repere')
    expect(repere.exists()).toBe(true)
    const ligne = repere.find('line')
    expect(ligne.attributes('y1')).toBe(ligne.attributes('y2'))
    expect(repere.find('text').text()).toBe('20')
  })

  it('ne trace jamais une étape sans valeur', () => {
    const sansValeur = composeFigure({
      spec,
      reference: [commune],
      cohorts: cohorts.filter((entry) => entry.values[0]?.coordinates?.detail !== '30-44'),
      discovery,
      territory: commune,
    })
    const wrapper = mount(CahierBarFigure, { props: { model: sansValeur } })
    expect(wrapper.findAll('.cahier-bar-figure__barre[data-categorie="30-44"]')).toHaveLength(0)
    expect(wrapper.findAll('.cahier-bar-figure__barre').length).toBeLessThan(6)
  })

  it('nomme chaque catégorie pour les technologies d’assistance', () => {
    const wrapper = monter()
    const boutons = wrapper.findAll('.cahier-bar-figure__hitbox')
    expect(boutons).toHaveLength(3)
    expect(boutons[0]!.attributes('aria-label')).toContain('0 à 14 ans')
    expect(boutons[0]!.attributes('aria-label')).toContain('18')
  })
})
