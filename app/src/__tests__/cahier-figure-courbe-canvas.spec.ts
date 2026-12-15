/**
 * La toile de Courbe montée (#1471) : liste des séries, panneau de la série
 * choisie (nom, territoire, demi-teinte, changer l'indicateur, monter,
 * descendre, retirer) et « + » au bout de l'axe.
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
    inclineLabels: false, repere: null, nameSource: 'cellule', colourSource: 'cellule', points: false, sharedName: '%',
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
    colourSource: 'cellule',
  }
}

function modeleSimple(): FigureCourbeModel {
  const [a, b] = [
    serieModele('s1', 'Accès aux équipements · Commune A', [10, 20, 30, 40]),
    serieModele('s2', 'Accès aux équipements · Bretagne', [60, 70, 80, 90], '#222222'),
  ]
  return modele([a!, b!])
}

function monter(
  spec: FigureCourbeSpec = specSimple(),
  model: FigureCourbeModel = modeleSimple(),
  extra: Record<string, unknown> = {},
) {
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
  it('montre l’axe de la figure, l’unité, le dessin et la liste des séries', () => {
    const w = monter()
    expect(w.find('[data-axe]').text()).toBe('Axe de la courbe : Durée')
    expect(w.find('[data-unite]').text()).toBe('Unité : %')
    expect(w.find('[data-dessin]').attributes('contenteditable')).toBe('false')
    expect(w.findAll('[data-serie-item]').map((item) => item.attributes('data-serie-item'))).toEqual(['s1', 's2'])
    expect(w.find('.cahier-courbe').attributes('data-interactive')).toBe('')
    expect(w.find('[data-ajouter-serie]').exists()).toBe(true)
  })

  it('choisir une série ouvre son panneau ; nom, demi-teinte, monter/descendre et retirer écrivent la spec', async () => {
    const w = monter()
    await w.find('[data-serie-item="s2"]').trigger('click')
    const panneau = () => w.find('[data-panneau]')
    expect(panneau().exists()).toBe(true)
    expect(panneau().attributes('aria-label')).toBe('Série 2')
    expect(panneau().text()).toContain('Accès aux équipements · Bretagne')

    await w.find('[data-libelle-serie]').setValue('  Ma série  ')
    await w.find('[data-libelle-serie]').trigger('change')
    expect((w.emitted('update:spec')!.at(-1)![0] as FigureCourbeSpec).labels).toEqual({ s2: 'Ma série' })

    await w.find('[data-demi-teinte]').trigger('click')
    expect((w.emitted('update:spec')!.at(-1)![0] as FigureCourbeSpec).series[1]!.demiTeinte).toBe(true)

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

  it('le choix Population déploie la série, montre le compte de membres et limite les niveaux à la Cellule (#1472)', async () => {
    const discovery = [
      { resource_id: 'acces', label: 'Accès aux équipements', unit: '%', allowed_levels: ['commune', 'epci'] },
    ] as any
    const specPop: FigureCourbeSpec = {
      axe: 'horizon',
      series: [{ id: 's-pop', cell: cellule('acces'), territory: { kind: 'population', level: 'epci' } }],
      nameSource: 'cellule',
      colourSource: 'cellule',
    }
    const lignePop = (territoire: string, nom: string, color: string): FigureCourbeSerieModel => ({
      ...serieModele(`s-pop|${territoire}`, nom, [10, 20, 30, 40], color),
      key: `s-pop|${territoire}`,
      cellLabel: 'Accès aux équipements',
      territory: { id: territoire, type: 'epci', nom },
      generatedBy: { serieId: 's-pop', level: 'epci' },
    })
    const w = monter(specPop, modele([
      lignePop('200000001', 'EPCI X', '#111111'),
      lignePop('200000002', 'EPCI Y', '#111111'),
    ]), { discovery })

    await w.find('[data-serie-item="s-pop"]').trigger('click')
    const panneau = w.find('[data-panneau]')
    expect(panneau.exists()).toBe(true)
    expect(panneau.text()).toContain('Accès aux équipements')
    expect(panneau.find('[data-membres-population]').text()).toBe('2 EPCI')
    expect(panneau.find('[data-libelle-serie]').exists()).toBe(false)
    expect(panneau.find('[data-demi-teinte]').exists()).toBe(false)
    expect(panneau.find('[data-note-population]').text()).toContain('nom et teinte automatiques')
    expect(panneau.find('[data-territoire-declencheur]').text()).toBe('Population')

    const select = panneau.find('[data-niveau-population]')
    expect(select.findAll('option').map((option) => option.attributes('value'))).toEqual(['commune', 'epci'])
    await select.setValue('commune')
    const modifiee = w.emitted('update:spec')!.at(-1)![0] as FigureCourbeSpec
    expect(modifiee.series[0]!.territory).toEqual({ kind: 'population', level: 'commune' })
    expect(modifiee.series[0]!.id).toBe('s-pop')
  })

  it('sans territoire du Cahier, Population n’invente aucun niveau : select vide + placeholder (#1472)', async () => {
    const discovery = [
      { resource_id: 'acces', label: 'Accès aux équipements', unit: '%', allowed_levels: ['commune', 'epci'] },
    ] as any
    // Première bascule : aucune niveau n'est écrit dans la liaison.
    const w = monter(specSimple(), modeleSimple(), { discovery, cahier: null })
    await w.find('[data-serie-item="s1"]').trigger('click')
    await w.find('[data-rattachement-population]').trigger('click')
    const next = w.emitted('update:spec')!.at(-1)![0] as FigureCourbeSpec
    expect(next.series[0]!.territory).toEqual({ kind: 'population' })
    expect(next.series[0]!.territory).not.toHaveProperty('level')

    // Le panneau d'une population sans niveau : select sur le placeholder,
    // aucun compte de membres, et l'absence honnête dans le dessin.
    const specSansNiveau: FigureCourbeSpec = {
      axe: 'horizon',
      series: [{ id: 's-pop', cell: cellule('acces'), territory: { kind: 'population' } }],
      nameSource: 'cellule',
      colourSource: 'cellule',
    }
    const modeleSansNiveau = modele([])
    modeleSansNiveau.emptyText = 'Choisir un niveau de population'
    modeleSansNiveau.toutesIndisponibles = true
    const w2 = monter(specSansNiveau, modeleSansNiveau, { discovery, cahier: null })
    await w2.find('[data-serie-item="s-pop"]').trigger('click')
    const select = w2.find('[data-niveau-population]')
    expect((select.element as HTMLSelectElement).value).toBe('')
    expect(select.findAll('option').map((option) => option.text())).toEqual(['Choisir un niveau', 'Commune', 'EPCI'])
    expect(w2.find('[data-membres-population]').exists()).toBe(false)
    expect(w2.find('.cahier-courbe__vide').text()).toBe('Choisir un niveau de population')

    // Choisir un niveau l'écrit dans la liaison.
    await select.setValue('epci')
    const choisi = w2.emitted('update:spec')!.at(-1)![0] as FigureCourbeSpec
    expect(choisi.series[0]!.territory).toEqual({ kind: 'population', level: 'epci' })
  })

  it('une série explicite peut choisir Population ; le Cahier/Fixé reste accessible (#1472)', async () => {
    const discovery = [
      { resource_id: 'acces', label: 'Accès aux équipements', unit: '%', allowed_levels: ['commune', 'region'] },
    ] as any
    const w = monter(specSimple(), modeleSimple(), { discovery })
    await w.find('[data-serie-item="s1"]').trigger('click')
    await w.find('[data-rattachement-population]').trigger('click')
    const next = w.emitted('update:spec')!.at(-1)![0] as FigureCourbeSpec
    // Le type du Cahier (commune) est autorisé : c'est le niveau par défaut.
    expect(next.series[0]!.territory).toEqual({ kind: 'population', level: 'commune' })
    expect(next.series[1]!.territory).toEqual({ kind: 'fixed', type: 'region', id: '53' })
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
