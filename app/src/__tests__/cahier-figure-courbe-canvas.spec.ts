/**
 * La toile de Courbe montée (#1471) : liste des séries, panneau de la série
 * choisie (nom, territoire, changer l'indicateur, monter, descendre, retirer)
 * et « + » au bout de l'axe. L'alpha vit dans l'onglet Territoire(s) (#1489).
 */
import { mount } from '@vue/test-utils'
import { DOMWrapper } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'

import CourbeCanvas from '@/cahier/figure/courbe/CourbeCanvas.vue'
import type {
  FigureCourbeModel, FigureCourbePointModel, FigureCourbeSerieModel, FigureCourbeSpec,
} from '@/cahier/figure/courbe/types'
import type { Territoire } from '@/payload/types'

const reference: Territoire[] = [
  { territoire: '22001', type: 'commune', nom: 'Commune A', departement: '22', epci: 'EPCI A' },
  { territoire: '53', type: 'region', nom: 'Bretagne', departement: null, epci: null },
] as Territoire[]

const cahier = reference[0]!

function points(valeurs: Array<number | null>): FigureCourbePointModel[] {
  return valeurs.map((value, index) => ({
    key: `${index}`,
    axisValue: String((index + 1) * 5),
    axisLabel: `${(index + 1) * 5} min`,
    value,
    reason: value === null ? 'Absence de donnée.' : null,
    unit: '%',
  }))
}

function serieModele(id: string, name: string, valeurs: Array<number | null>, color = '#111111'): FigureCourbeSerieModel {
  return {
    id, key: id, name, defaultName: name, categoryKey: id,
    cellLabel: name, territory: { id: '22001', type: 'commune', nom: 'Commune A' },
    color, points: points(valeurs), segments: [[0, 1, 2, 3]], isoles: [], missing: false, sourceIndex: 0,
  }
}

function modele(series: FigureCourbeSerieModel[]): FigureCourbeModel {
  return {
    axe: 'horizon', axeLabel: 'Durée', axeUnit: 'minutes',
    axisValues: ['5', '10', '15', '20'], axisLabels: ['5 min', '10 min', '15 min', '20 min'],
    inclineLabels: false, repere: null, nameSource: 'cellule', points: false, sharedName: '%',
    unit: '%', minimum: 0, maximum: 100, ticks: [0, 50, 100], series, legend: [], emptyText: null,
    toutesIndisponibles: false,
  }
}

const cellule = (resource: string) => ({ resource, coordinates: {} })

function specSimple(): FigureCourbeSpec {
  return {
    axe: 'horizon',
    series: [
      { id: 's1', cell: cellule('acces'), territory: { kind: 'cahier' } },
      { id: 's2', cell: cellule('acces'), territory: { kind: 'fixed', type: 'region', id: '53' } },
    ],
    nameSource: 'cellule',
  }
}

function modeleSimple(): FigureCourbeModel {
  const [a, b] = [
    serieModele('s1', 'Commune A', [10, 20, 30, 40]),
    serieModele('s2', 'Bretagne', [60, 70, 80, 90], '#222222'),
  ]
  return { ...modele([a!, b!]), sharedName: 'Accès aux équipements' }
}

function monter(spec: FigureCourbeSpec = specSimple(), model: FigureCourbeModel = modeleSimple(), extra: Record<string, unknown> = {}) {
  return mount(CourbeCanvas, {
    props: {
      spec,
      modele: model,
      reference,
      cahier,
      unite: '%',
      axeLibelle: 'Durée',
      loading: false,
      cible: { kind: 'nouvelle' } as const,
      ...extra,
    },
  })
}

describe('toile de Courbe (#1471)', () => {
  it('figure réduite : seul le dessin est disposé à la taille réelle puis réduit (#1663 revue round 11)', () => {
    const w = monter(undefined, undefined, {
      largeurFigurePx: 1010, echelleFigure: 0.5, largeurFigureReduitePx: 505, hauteurFigureReduitePx: 170,
    })
    expect(w.find('[data-figure-contenu]').attributes('style')).toContain('width: 1010px')
    expect(w.find('[data-figure-contenu]').attributes('style')).toContain('transform: scale(0.5)')
    expect(w.find('.canvas-figure').attributes('style')).toContain('width: 505px')
    expect(w.find('.canvas-figure').attributes('style')).toContain('height: 170px')
  })

  it('montre l’axe de la figure, l’unité, le dessin et la liste des séries', () => {
    const w = monter()
    expect(w.find('[data-axe]').text()).toBe('Axe des courbes : Durée')
    expect(w.find('[data-unite]').text()).toBe('Unité : %')
    expect(w.find('[data-dessin]').attributes('contenteditable')).toBe('false')
    expect(w.findAll('[data-serie-item]').map((item) => item.attributes('data-serie-item'))).toEqual(['s1', 's2'])
    expect(w.find('.cahier-courbe').attributes('data-interactive')).toBe('')
    expect(w.find('[data-ajouter-serie]').exists()).toBe(true)
  })

  it('choisir une série ouvre son panneau ; nom, monter/descendre et retirer écrivent la spec, sans toggle Demi-teinte', async () => {
    const w = monter()
    await w.find('[data-serie-item="s2"]').trigger('click')
    const panneau = () => w.find('[data-panneau]')
    expect(panneau().exists()).toBe(true)
    expect(panneau().attributes('aria-label')).toBe('Série 2')
    expect(panneau().text()).toContain('Bretagne')
    expect(panneau().find('[data-demi-teinte]').exists()).toBe(false)
    expect(panneau().find('[data-alpha-plage]').exists()).toBe(false)

    await w.find('[data-libelle-serie]').setValue('  Ma série  ')
    await w.find('[data-libelle-serie]').trigger('change')
    expect((w.emitted('update:spec')!.at(-1)![0] as FigureCourbeSpec).labels).toEqual({ s2: 'Ma série' })

    await w.find('[data-monter-serie]').trigger('click')
    const montee = w.emitted('update:spec')!.at(-1)![0] as FigureCourbeSpec
    expect(montee.series.map((serie) => serie.id)).toEqual(['s2', 's1'])

    await w.find('[data-retirer-serie]').trigger('click')
    const retiree = w.emitted('update:spec')!.at(-1)![0] as FigureCourbeSpec
    expect(retiree.series.map((serie) => serie.id)).toEqual(['s1'])
  })

  it('aux extrémités, monter et descendre sont désactivés', async () => {
    const w = monter()
    await w.find('[data-serie-item="s1"]').trigger('click')
    expect(w.find('[data-monter-serie]').attributes('disabled')).toBeDefined()
    expect(w.find('[data-descendre-serie]').attributes('disabled')).toBeUndefined()
    await w.find('[data-serie-item="s2"]').trigger('click')
    expect(w.find('[data-descendre-serie]').attributes('disabled')).toBeDefined()
  })

  it('« Changer l’indicateur » et « Ajouter une série » remontent au dialogue', async () => {
    const w = monter()
    await w.find('[data-serie-item="s1"]').trigger('click')
    await w.find('[data-changer-cellule]').trigger('click')
    expect(w.emitted('changerCellule')).toEqual([['s1']])
    await w.find('[data-ajouter-serie]').trigger('click')
    expect(w.emitted('ajouter')).toHaveLength(1)
  })

  it('le territoire d’une série se choisit dans le menu partagé, sans toucher les autres', async () => {
    const w = monter()
    await w.find('[data-serie-item="s1"]').trigger('click')
    const declencheur = w.find('[data-panneau] [data-territoire-declencheur]')
    expect(declencheur.text()).toBe('Territoire du Cahier')
    await declencheur.trigger('click')
    const menu = new DOMWrapper(document.body)
    await menu.find('.bouton-comparaison__champ').setValue('Bretagne')
    await new Promise((resolve) => setTimeout(resolve, 250))
    const option = [...document.querySelectorAll('.bouton-comparaison__option')]
      .find((o) => o.textContent?.includes('Bretagne'))!
    await new DOMWrapper(option).trigger('click')
    const next = w.emitted('update:spec')!.at(-1)![0] as FigureCourbeSpec
    expect(next.series[0]!.territory).toEqual({ kind: 'fixed', type: 'region', id: '53' })
    expect(next.series[1]!.territory).toEqual({ kind: 'fixed', type: 'region', id: '53' })
  })

  it('une série générée sélectionne sa série parente et annonce le territoire développé (#1487)', async () => {
    const specGen: FigureCourbeSpec = {
      ...specSimple(),
      series: [{
        id: 'gen', cell: cellule('acces'),
        territory: { kind: 'generator', source: { kind: 'fixed', type: 'epci', id: '200000001' }, level: 'commune' },
      }],
    }
    const serieGen = { ...serieModele('gen::22001', 'Commune A', [10, 20, 30, 40]), generatedBy: 'gen' }
    const serieGenB = { ...serieModele('gen::22002', 'Commune B', [20, 30, 40, 50], '#222222'), generatedBy: 'gen' }
    const autre = serieModele('s2', 'Autre', [5, 10, 15, 20], '#333333')
    const w = monter(specGen, modele([serieGen, serieGenB, autre]))
    await w.find('[data-serie-item="gen"]').trigger('click')
    expect(w.find('[data-panneau] [data-territoire-declencheur]').text()).toBe('Développé — 200000001 · communes')
    // La série parente sélectionnée teinte toutes ses lignes générées, pas les autres (#1488).
    expect(w.findAll('.cahier-courbe__serie--choisie').map((s) => s.attributes('data-serie-id')))
      .toEqual(['gen::22001', 'gen::22002'])
    expect(w.find('[data-serie-id="s2"]').classes()).not.toContain('cahier-courbe__serie--choisie')
  })

  it('une série génératrice renommée : nom parent, résumé développé honnête et squelette de panneau partagé (#1488)', async () => {
    const specGen: FigureCourbeSpec = {
      ...specSimple(),
      labels: { gen: 'Mon nom' },
      series: [{
        id: 'gen', cell: cellule('acces'),
        territory: { kind: 'generator', source: { kind: 'fixed', type: 'epci', id: '200000001' }, level: 'commune' },
      }],
    }
    const membreA = {
      ...serieModele('gen::22001', 'Mon nom', [10, 20, 30, 40]),
      generatedBy: 'gen', defaultName: 'Accès aux équipements · Commune A',
    }
    const membreB = {
      ...serieModele('gen::22002', 'Mon nom', [null, null, null, null]),
      generatedBy: 'gen', defaultName: 'Accès aux équipements · Commune B', missing: true,
    }
    const w = monter(specGen, { ...modele([membreA, membreB]), sharedName: 'Accès aux équipements' })
    await w.find('[data-serie-item="gen"]').trigger('click')
    const panneau = w.find('[data-panneau]')
    expect(panneau.find('.courbe-canvas__panneau-titre').text()).toBe('Mon nom')
    expect(panneau.find('[data-valeur]').text()).toBe('2 communes · 1 sans valeur')
    const champ = panneau.find('[data-libelle-serie]')
    expect((champ.element as HTMLInputElement).value).toBe('Mon nom')
    expect(champ.attributes('placeholder')).toBe('Accès aux équipements')
    await champ.setValue('Nouveau nom')
    await champ.trigger('change')
    expect((w.emitted('update:spec')!.at(-1)![0] as FigureCourbeSpec).labels).toEqual({ gen: 'Nouveau nom' })
    const enfants = panneau.element.children
    expect(Array.from(enfants).slice(0, 2).map((el) => el.tagName.toLowerCase())).toEqual(['header', 'label'])
    expect(enfants[1]!.classList.contains('courbe-canvas__nom')).toBe(true)
    expect(enfants[enfants.length - 1]!.classList.contains('courbe-canvas__actions')).toBe(true)
  })

  it('une série absente reste listée « non disponible », et la cible nomme la série à remplacer', async () => {
    const absente = serieModele('s1', 'Accès aux équipements', [null, null, null, null])
    absente.missing = true
    const w = monter(specSimple(), modele([absente, serieModele('s2', 'Accès à vélo', [10, 20, 30, 40], '#333333')]))
    expect(w.find('[data-liste-series]').text()).toContain('non disponible')
    await w.setProps({ cible: { kind: 'cellule', serieId: 's2' } })
    await w.find('[data-serie-item="s2"]').trigger('click')
    expect(w.find('.courbe-canvas__cible').text()).toContain('remplacera « Accès à vélo »')
  })
})
