/**
 * #1666 — la Présentation entre dans le même Brouillon de figure :
 * « Annuler » jette aussi les changements de présentation de la session,
 * « Valider » les commet avec les données (un seul commit : la spec portée
 * par les opérations, plus la présentation portée par les options).
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { mount } from '@vue/test-utils'

import DataChooser from '@/cahier/figure/DataChooser.vue'
import { FIGURE_PREREGLAGES } from '@/cahier/figure/prereglages'
import type { CahierFigureSpec, OptionsInsertionFigure } from '@/cahier/figure/types'
import type { FigureDiscoveryResource } from '@/cahier/figure/discovery'

const mounted: Array<ReturnType<typeof mount>> = []

beforeEach(() => {
  vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener() {}, removeEventListener() {} }))
})
afterEach(() => {
  for (const w of mounted.splice(0)) w.unmount()
  vi.unstubAllGlobals()
})

const discovery = [
  { resource_id: 'densite', theme_id: 'demographie', label: 'Densité', unit: 'hab/km2', allowed_levels: ['commune', 'epci'], cellule: { coordinates: [], default_point: {} as Record<string, string> } },
  { resource_id: 'structure_age', theme_id: 'demographie', label: 'Structure par âge', unit: '%', allowed_levels: ['commune', 'epci'], cellule: { coordinates: [{ name: 'detail', label: 'Tranche', values: [{ value: '65-79', label: '65 à 79 ans' }] }, { name: 'sex', values: [{ value: 'F', label: 'Femmes' }] }], default_point: { detail: '65-79', sex: 'F' } } },
] as unknown as FigureDiscoveryResource[]

const territoire = { territoire: 'FR', type: 'pays', nom: 'France', departement: null, epci: null }

function specNuageComplet(): CahierFigureSpec {
  return {
    prereglage: 'nuage',
    mark: 'point',
    rows: { kind: 'level', level: 'commune' },
    encodings: {
      x: { resource: 'densite', coordinates: {} },
      y: { resource: 'structure_age', coordinates: { detail: '65-79', sex: 'F' } },
      colour: { resource: 'densite', coordinates: {} },
    },
    display: { points: false },
    texts: {},
  }
}

function mountChooser() {
  const w = mount(DataChooser, {
    props: {
      open: true,
      discovery,
      loading: false,
      error: null,
      level: 'commune',
      spec: specNuageComplet(),
      prereglages: FIGURE_PREREGLAGES,
      reference: [],
      territoire: territoire as never,
      elementsFigure: ['figureTitle', 'figureSubtitle', 'figureLegend', 'figureSource'],
      largeurFigure: 'full',
      hauteurFigure: 'normal',
      alignementFigure: 'left',
    },
    attachTo: document.body,
  })
  mounted.push(w)
  return w
}

/** Ouvre Éléments, retire la Légende, puis pose Espacement « Aéré » et Largeur « 1/2 ». */
async function changerPresentation(wrapper: ReturnType<typeof mount>): Promise<void> {
  const enteteElements = wrapper.find('[data-onglet="elements"]')
  expect(enteteElements.exists(), 'section Éléments').toBe(true)
  await enteteElements.trigger('click')

  const basculeLegende = wrapper.find('[data-presentation-bascule="legend"]')
  expect(basculeLegende.exists(), 'bascule Légende').toBe(true)
  expect(basculeLegende.attributes('aria-pressed')).toBe('true')
  await basculeLegende.trigger('click')
  expect(basculeLegende.attributes('aria-pressed')).toBe('false')

  const enteteMiseEnPage = wrapper.find('[data-onglet="mise-en-page"]')
  expect(enteteMiseEnPage.exists(), 'section Mise en page').toBe(true)
  await enteteMiseEnPage.trigger('click')

  const espacement = wrapper.find('[data-presentation-controle="mise-espacement"] [data-presentation-option="aere"]')
  expect(espacement.exists(), 'option Espacement aéré').toBe(true)
  await espacement.trigger('click')

  const largeur = wrapper.find('[data-presentation-controle="mise-largeur"] [data-presentation-option="half"]')
  expect(largeur.exists(), 'option Largeur 1/2').toBe(true)
  await largeur.trigger('click')
}

async function boutonTexte(wrapper: ReturnType<typeof mount>, texte: string) {
  const bouton = wrapper.findAll('button').find((b) => b.text().trim() === texte)
  expect(bouton, `bouton « ${texte} »`).toBeTruthy()
  return bouton!
}

describe('Éditeur de figure : la présentation dans le même brouillon (#1666)', () => {
  it('Annuler jette la présentation de la session ; Valider la commet avec les données', async () => {
    // Annuler : aucun save, le document d'origine n'est pas touché.
    const annule = mountChooser()
    await changerPresentation(annule)
    await (await boutonTexte(annule, 'Annuler')).trigger('click')
    expect(annule.emitted('cancel')?.length).toBe(1)
    expect(annule.emitted('save')).toBeUndefined()

    // Valider : un seul commit portant données + présentation.
    const valide = mountChooser()
    await changerPresentation(valide)
    const boutonValider = await boutonTexte(valide, 'Valider')
    expect(boutonValider.attributes('disabled')).toBeUndefined()
    await boutonValider.trigger('click')

    const saves = valide.emitted('save')
    expect(saves?.length).toBe(1)
    const [spec, options] = saves![0] as [CahierFigureSpec, OptionsInsertionFigure]
    // La part spec de la présentation passe par les opérations (Espacement).
    expect(spec.spacing).toBe('aere')
    // La part document (éléments présents, largeur) voyage dans les options du commit.
    expect(options.presentation).toBeTruthy()
    expect(options.presentation!.elements).not.toContain('figureLegend')
    expect(options.presentation!.elements).toContain('figureTitle')
    expect(options.presentation!.elements).not.toContain('figureAxisX')
    expect(options.presentation!.largeur).toBe('half')
    expect(options.presentation!.hauteur).toBe('normal')
    expect(options.presentation!.alignement).toBe('left')
  })
})
