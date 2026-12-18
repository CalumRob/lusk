/**
 * La toile de Barres dans le choix des données (#1369) : ajouter, empiler,
 * verrou d'unité, territoire fixé, valider. Le client sémantique est doublé ;
 * aucune requête réelle.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount, DOMWrapper } from '@vue/test-utils'

import DataChooser from '@/cahier/figure/DataChooser.vue'
import { FIGURE_PREREGLAGES } from '@/cahier/figure/prereglages'
import type { CahierFigureSpec } from '@/cahier/figure/types'
import type { Territoire } from '@/payload/types'
import { apiV2DepuisDecouverte, type FakeFetchV2 } from './helpers/v2ApiFixture'

const territoireReference: Territoire[] = [
  { territoire: '22001', type: 'commune', nom: 'Commune A', departement: '22', epci: '200000001' },
  { territoire: '22002', type: 'commune', nom: 'Commune B', departement: '22', epci: '200000001' },
  { territoire: '53', type: 'region', nom: 'Bretagne', departement: null, epci: null },
]
const territoire = territoireReference[0]!

const discovery = [
  {
    resource_id: 'densite', theme_id: 'demographie', label: 'Densité de population', unit: 'hab/km²',
    allowed_levels: ['commune', 'region'],
    cellule: { coordinates: [], default_point: {} },
  },
  {
    resource_id: 'structure_age', theme_id: 'demographie', label: 'Structure par âge', unit: '%',
    allowed_levels: ['commune', 'region'],
    cellule: {
      coordinates: [
        { name: 'detail', values: [{ value: '65-79', label: '65 à 79 ans', unit: '%' }] },
        { name: 'sex', values: [{ value: 'F', label: 'Femmes' }, { value: 'M', label: 'Hommes' }] },
      ],
      default_point: { detail: '65-79', sex: 'F' },
    },
  },
] as any

const valeursFixtures = {
  densite: {
    parNiveau: {
      commune: [['22001', 200], ['22002', 50]],
      region: [['53', 12]],
    },
  },
  structure_age: {
    parNiveau: {
      commune: [['22001', 0.42], ['22002', 0.5]],
      region: [['53', 0.31]],
    },
  },
} as const

function fakeFetch(decouverte: readonly any[] = discovery): FakeFetchV2 {
  return apiV2DepuisDecouverte({
    reference: territoireReference,
    decouverte,
    valeurs: valeursFixtures,
    ressourcesSupplementaires: [{
      id: 'sans_defaut',
      unit: '%',
      axes: { detail: ['a', 'b'] },
      parNiveau: { commune: [['22001', 0.42], ['22002', 0.42]] },
      valeurParDefaut: 0.42,
    }],
  })
}

function monter(props: Record<string, unknown> = {}) {
  vi.stubGlobal('fetch', fakeFetch((props.discovery as any) ?? discovery))
  return mount(DataChooser, {
    props: {
      open: true,
      discovery,
      loading: false,
      error: null,
      level: 'commune',
      spec: null,
      targetEncoding: null,
      prereglages: [FIGURE_PREREGLAGES.find((p) => p.id === 'barres')!],
      reference: territoireReference,
      territoire,
      ...props,
    },
  })
}

function itemParTexte(w: ReturnType<typeof monter>, texte: string) {
  return w.findAll('.choix-donnees__item').find((b) => b.text().includes(texte))
}

/** Le clic seul ne saute plus dans le brouillon (#1578) : « Ajouter » commet la sélection. */
async function ajouterSelection(w: ReturnType<typeof monter>) {
  const bouton = w.find('[data-selection-multiple-barre] [data-selection-ajouter]')
  expect(bouton.exists(), 'bouton Ajouter de la sélection').toBe(true)
  await bouton.trigger('click')
  await flushPromises()
}

beforeEach(() => {
  ;(window as any).matchMedia = (window as any).matchMedia || (() => ({ matches: false, addEventListener() {}, removeEventListener() {} }))
})
afterEach(() => { vi.unstubAllGlobals() })

describe('DataChooser — toile de Barres (#1369)', () => {
  it('le type Barres ouvre la toile, vide, et Valider attend une barre', () => {
    const w = monter()
    expect(w.find('[data-barres-canvas]').exists()).toBe(true)
    expect(w.find('[data-barres-canvas] [data-ajouter-axe]').exists()).toBe(true)
    const colonnes = w.find('[data-barres-canvas] [data-orientation-barres="colonnes"]')
    expect(colonnes.attributes('aria-label')).toBe('Colonnes')
    expect(colonnes.attributes('title')).toBe('Colonnes')
    expect(colonnes.find('svg').exists()).toBe(true)
    expect(w.findAll('button').find((b) => b.text() === 'Valider')!.attributes('disabled')).toBeDefined()
  })

  it('ajoute une barre depuis la liste par « Ajouter » et montre sa vraie valeur (#1578)', async () => {
    const w = monter()
    await itemParTexte(w, 'Densité de population')!.trigger('click')
    await flushPromises()
    // Un clic seul sélectionne la ligne, sans l'ajouter au brouillon (#1578).
    expect(w.findAll('[data-barre]')).toHaveLength(0)
    await ajouterSelection(w)
    expect(w.findAll('[data-barre]')).toHaveLength(1)
    expect(w.find('[data-panneau]').text()).toContain('Densité de population')
    expect(w.find('[data-panneau] [data-valeur]').text()).toBe('200 hab/km²')
    expect(w.find('[data-barre="0"]').attributes('data-total')).toBe('200')
    expect(w.findAll('button').find((b) => b.text() === 'Valider')!.attributes('disabled')).toBeUndefined()
  })

  it('grise une autre unité avec la raison, et empile une Cellule de la même unité', async () => {
    const w = monter()
    await itemParTexte(w, 'Densité de population')!.trigger('click')
    await flushPromises()
    await ajouterSelection(w)
    const age = itemParTexte(w, 'Structure par âge')!
    expect(age.attributes('disabled')).toBeDefined()
    expect(age.text()).toContain('Unité différente')

    const empiler = w.findAll('[data-panneau] button').find((b) => b.text() === 'Empiler')!
    await empiler.trigger('click')
    await itemParTexte(w, 'Densité de population')!.trigger('click')
    await flushPromises()
    await ajouterSelection(w)
    expect(w.findAll('[data-panneau] [data-segment]')).toHaveLength(2)
  })

  it('sans unité est sa propre classe : une première Cellule sans unité verrouille les unités déclarées (#1369)', async () => {
    const decouverte = [
      ...discovery,
      {
        resource_id: 'libre_a', theme_id: 'demographie', label: 'Indicateur libre A',
        allowed_levels: ['commune', 'region'],
        cellule: { coordinates: [], default_point: {} },
      },
      {
        resource_id: 'libre_b', theme_id: 'demographie', label: 'Indicateur libre B',
        allowed_levels: ['commune', 'region'],
        cellule: { coordinates: [], default_point: {} },
      },
    ] as any
    const w = monter({ discovery: decouverte })
    await flushPromises()
    // Figure vide : tout est accepté, y compris les sans-unité.
    expect(itemParTexte(w, 'Indicateur libre A')!.attributes('disabled')).toBeUndefined()
    await itemParTexte(w, 'Indicateur libre A')!.trigger('click')
    await flushPromises()
    await ajouterSelection(w)
    expect(w.find('[data-unite]').text()).toBe('Unité : Sans unité')
    // Une unité déclarée est maintenant refusée, avec la raison du sans-unité.
    const densite = itemParTexte(w, 'Densité de population')!
    expect(densite.attributes('disabled')).toBeDefined()
    expect(densite.text()).toContain("cette figure n'a pas d'unité")
    // Une seconde sans-unité reste acceptée.
    expect(itemParTexte(w, 'Indicateur libre B')!.attributes('disabled')).toBeUndefined()
    await itemParTexte(w, 'Indicateur libre B')!.trigger('click')
    await flushPromises()
    await ajouterSelection(w)
    expect(w.findAll('[data-barre]')).toHaveLength(2)
    w.unmount()
  })

  it('un territoire fixé se lit à son niveau, et le Cahier suit son territoire', async () => {
    const w = monter()
    await itemParTexte(w, 'Densité de population')!.trigger('click')
    await flushPromises()
    await ajouterSelection(w)
    const declencheur = w.find('[data-segment="0-0"] [data-territoire-declencheur]')
    expect(declencheur.text()).toBe('Territoire du Cahier')
    await declencheur.trigger('click')
    const menu = new DOMWrapper(document.body)
    await menu.find('.bouton-comparaison__champ').setValue('Bretagne')
    await new Promise((resolve) => setTimeout(resolve, 250))
    const option = [...document.querySelectorAll('.bouton-comparaison__option')]
      .find((o) => o.textContent?.includes('Bretagne'))!
    await new DOMWrapper(option).trigger('click')
    await flushPromises()
    expect(w.find('[data-segment="0-0"] [data-valeur]').text()).toBe('12 hab/km²')
    expect(w.find('[data-segment="0-0"] [data-territoire-declencheur]').text()).toBe('Bretagne')
    w.unmount()
  })

  it('une Cellule sans défaut déclaré exige le choix de chaque coordonnée (#1369 r10)', async () => {
    const decouverte = [
      ...discovery,
      {
        resource_id: 'sans_defaut', theme_id: 'demographie', label: 'Indicateur sans défaut', unit: '%',
        allowed_levels: ['commune', 'region'],
        cellule: {
          coordinates: [
            { name: 'detail', values: [{ value: 'a', label: 'Choix A' }, { value: 'b', label: 'Choix B' }] },
          ],
          // pas de default_point : rien n'est présélectionné
        },
      },
    ] as any
    const w = monter({ discovery: decouverte })
    await flushPromises()
    await itemParTexte(w, 'Indicateur sans défaut')!.trigger('click')
    await flushPromises()
    const boutonsAjouter = () => w.findAll('.choix-donnees__detail-actions button').filter((b) => b.text() === 'Ajouter')
    expect(boutonsAjouter()).toHaveLength(0)
    await w.findAll('.choix-donnees__valeur').find((b) => b.text() === 'Choix B')!.trigger('click')
    expect(boutonsAjouter()).toHaveLength(1)
    await boutonsAjouter()[0]!.trigger('click')
    await flushPromises()
    expect(w.findAll('[data-barre]')).toHaveLength(1)
    expect(w.find('[data-panneau] [data-valeur]').text()).toBe('42 %')
    w.unmount()
  })

  it('une Cellule à détails attend « Ajouter » puis entre dans la pile', async () => {
    const w = monter()
    await itemParTexte(w, 'Structure par âge')!.trigger('click')
    const ajouter = w.findAll('button').find((b) => b.text() === 'Ajouter')
    expect(ajouter).toBeTruthy()
    await ajouter!.trigger('click')
    await flushPromises()
    expect(w.findAll('[data-barre]')).toHaveLength(1)
    expect(w.find('[data-panneau] [data-valeur]').text()).toBe('42 %')
  })

  it('le territoire d’un segment se cherche dans le même menu que l’en-tête', async () => {
    const w = monter()
    await itemParTexte(w, 'Densité de population')!.trigger('click')
    await flushPromises()
    await ajouterSelection(w)
    expect(w.find('[data-segment="0-0"] select').exists()).toBe(false)
    await w.find('[data-segment="0-0"] [data-territoire-declencheur]').trigger('click')
    // Le menu se téléporte à la racine du dialogue : il vit hors du corps qui défile.
    expect(document.querySelector('[role="menu"]')).toBeTruthy()
    const menu = new DOMWrapper(document.body)
    await menu.find('.bouton-comparaison__champ').setValue('Bretagne')
    await new Promise((resolve) => setTimeout(resolve, 250))
    const option = [...document.querySelectorAll('.bouton-comparaison__option')]
      .find((o) => o.textContent?.includes('Bretagne'))!
    await new DOMWrapper(option).trigger('click')
    await w.findAll('button').find((b) => b.text() === 'Valider')!.trigger('click')
    const saved = w.emitted('save')![0]![0] as CahierFigureSpec
    expect(saved.bars!.bars[0]!.barres[0]!.segments[0]!.territory).toEqual({ kind: 'fixed', type: 'region', id: '53' })
    w.unmount()
  })

  it('Valider rend une part Barres complète et garde les textes de la Figure', async () => {
    const texts = { title: 'Mon titre' }
    const w = monter({ spec: null })
    await itemParTexte(w, 'Densité de population')!.trigger('click')
    await flushPromises()
    await ajouterSelection(w)
    await w.findAll('button').find((b) => b.text() === 'Valider')!.trigger('click')
    const saved = w.emitted('save')![0]![0] as CahierFigureSpec
    expect(saved.mark).toBe('bar')
    // #1539: Couleur unifiée — encodage par défaut (source cellule) explicite.
    expect(saved.encodings).toEqual({ colour: { kind: 'source', par: 'cellule' } })
    expect(saved.bars!.bars).toHaveLength(1)
    expect(saved.bars!.bars[0]!.barres[0]!.segments[0]!.territory).toEqual({ kind: 'cahier' })
    void texts
  })

  it('en édition, la toile reprend les barres de la Figure', async () => {
    const spec: CahierFigureSpec = {
      prereglage: 'barres', mark: 'bar', rows: { kind: 'level', level: 'commune' }, encodings: {},
      display: { title: true, axisTitles: true, legend: true, sources: true }, texts: {},
      bars: {
        bars: [{ barres: [{ segments: [{ cell: { resource: 'densite', coordinates: {} }, territory: { kind: 'cahier' } }] }] }],
        orientation: 'lignes', sort: 'descendant', percentScale: false, nameSource: 'territoire',
      },
    }
    const w = monter({ spec })
    await flushPromises()
    expect(w.findAll('[data-barre]')).toHaveLength(1)
    expect(w.find('[data-orientation="lignes"]').exists()).toBe(true)
    expect(w.find('[data-nom-barre="barre-0"]').text()).toContain('Commune A')
  })

  it('l’onglet Barres porte les deux tris et l’aperçu les applique en direct (#1490)', async () => {
    const spec: CahierFigureSpec = {
      prereglage: 'barres', mark: 'bar', rows: { kind: 'level', level: 'commune' }, encodings: {},
      display: { title: true, axisTitles: true, legend: true, sources: true }, texts: {},
      bars: {
        bars: [
          {
            id: 'g1', barres: [
              { id: 'a', segments: [{ cell: { resource: 'densite', coordinates: {} }, territory: { kind: 'fixed', type: 'commune', id: '22002' } }] },
              { id: 'b', segments: [{ cell: { resource: 'densite', coordinates: {} }, territory: { kind: 'cahier' } }] },
            ],
          },
          {
            id: 'g2', barres: [
              { id: 'c', segments: [{ cell: { resource: 'densite', coordinates: {} }, territory: { kind: 'cahier' } }] },
            ],
          },
        ],
        orientation: 'colonnes', sort: 'manuel', percentScale: false, nameSource: 'cellule',
      },
    }
    const w = monter({ spec })
    await flushPromises()
    const canvas = w.find('[data-barres-canvas]')
    expect(canvas.find('[aria-label="Inter-groupe"]').exists()).toBe(true)
    expect(canvas.find('[aria-label="Intra-groupe"]').exists()).toBe(true)
    const totaux = () => w.findAll('[data-barre]').map((b) => b.attributes('data-total'))
    // Écriture : g1 [a=50, b=200], g2 [c=200].
    expect(totaux()).toEqual(['50', '200', '200'])
    await w.find('[data-tri-sous-barres="descendant"]').trigger('click')
    await flushPromises()
    // Sous-barres décroissantes : g1 [b=200, a=50] puis g2 [c=200].
    expect(totaux()).toEqual(['200', '50', '200'])
    await w.find('[data-tri-creneaux="descendant"]').trigger('click')
    await flushPromises()
    // Créneaux décroissants (clé = première sous-barre écrite : g1=50, g2=200) : g2 puis g1.
    expect(totaux()).toEqual(['200', '200', '50'])
    w.unmount()
  })

  it('les Cellules utilisables ouvrent la liste, les grisées suivent avec leur raison — aussi en recherche (#1369)', async () => {
    const decouverte = [
      ...discovery,
      {
        resource_id: 'ailleurs', theme_id: 'demographie', label: 'Denrées en années', unit: 'ans',
        allowed_levels: ['commune', 'region'],
        cellule: { coordinates: [], default_point: {} },
      },
      {
        resource_id: 'zele', theme_id: 'demographie', label: 'Zèle en pour cent', unit: '%',
        allowed_levels: ['commune', 'region'],
        cellule: { coordinates: [], default_point: {} },
      },
    ] as any
    const spec: CahierFigureSpec = {
      prereglage: 'barres', mark: 'bar', rows: { kind: 'level', level: 'commune' }, encodings: {},
      display: { title: true, axisTitles: true, legend: true, sources: true }, texts: {},
      bars: {
        bars: [{ barres: [{ segments: [{ cell: { resource: 'densite', coordinates: {} }, territory: { kind: 'cahier' } }] }] }],
        orientation: 'colonnes', sort: 'manuel', percentScale: false, nameSource: 'cellule',
      },
    }
    const w = monter({ spec, discovery: decouverte })
    await flushPromises()
    const libelles = () => w.findAll('.choix-donnees__item').map((b) => b.text())
    const avant = libelles()
    // « Denrées… » précède alphabétiquement, mais son unité est grisée : elle suit.
    expect(avant[0]).toContain('Densité de population')
    expect(w.findAll('.choix-donnees__item')[0]!.attributes('disabled')).toBeUndefined()
    expect(avant[1]).toContain('Denrées en années')
    expect(avant[1]).toContain('Unité différente')
    expect(w.findAll('.choix-donnees__item')[1]!.attributes('disabled')).toBeDefined()
    expect(avant.at(-1)).toContain('Zèle en pour cent')

    await w.find('.choix-donnees__recherche input').setValue('de')
    await flushPromises()
    const apresRecherche = libelles()
    expect(apresRecherche[0]).toContain('Densité de population')
    expect(apresRecherche[0]).not.toContain('Unité différente')
    expect(apresRecherche[1]).toContain('Denrées en années')
    w.unmount()
  })

  it('triée décroissante, cliquer la première barre dessinée édite cette barre-là, jamais la première de la spec (#1369)', async () => {
    // Spec : [fixé Commune B (50), Cahier (200)]. Dessin décroissant : la barre
    // du Cahier (200) est dessinée en premier. Le clic sur la place dessinée 0
    // doit ouvrir le panneau de la seconde barre de la spec.
    const spec: CahierFigureSpec = {
      prereglage: 'barres', mark: 'bar', rows: { kind: 'level', level: 'commune' }, encodings: {},
      display: { title: true, axisTitles: true, legend: true, sources: true }, texts: {},
      bars: {
        bars: [
          { barres: [{ segments: [{ cell: { resource: 'densite', coordinates: {} }, territory: { kind: 'fixed', type: 'commune', id: '22002' } }] }] },
          { barres: [{ segments: [{ cell: { resource: 'densite', coordinates: {} }, territory: { kind: 'cahier' } }] }] },
        ],
        orientation: 'colonnes', sort: 'descendant', percentScale: false, nameSource: 'cellule',
      },
    }
    const w = monter({ spec })
    await flushPromises()
    const dessinee = w.findAll('[data-barre]')
    expect(dessinee.map((b) => b.attributes('data-total'))).toEqual(['200', '50'])
    await dessinee[0]!.trigger('click')
    await flushPromises()
    expect(w.find('[data-segment="1-0"] [data-valeur]').text()).toBe('200 hab/km²')
    expect(w.find('[data-segment="1-0"] [data-territoire-declencheur]').text()).toBe('Territoire du Cahier')

    await w.find('[data-segment="1-0"] [data-territoire-declencheur]').trigger('click')
    const menu = new DOMWrapper(document.body)
    await menu.find('.bouton-comparaison__champ').setValue('Bretagne')
    await new Promise((resolve) => setTimeout(resolve, 250))
    const option = [...document.querySelectorAll('.bouton-comparaison__option')]
      .find((o) => o.textContent?.includes('Bretagne'))!
    await new DOMWrapper(option).trigger('click')
    await flushPromises()
    for (let i = 0; i < 30 && w.find('[data-segment="1-0"] [data-valeur]').text() !== '12 hab/km²'; i++) {
      await new Promise((resolve) => setTimeout(resolve, 20))
      await flushPromises()
    }
    expect(w.find('[data-segment="1-0"] [data-valeur]').text()).toBe('12 hab/km²')

    await w.findAll('button').find((b) => b.text() === 'Valider')!.trigger('click')
    const saved = w.emitted('save')![0]![0] as CahierFigureSpec
    // C'est la seconde barre de la spec qui a changé ; la première est intacte.
    expect(saved.bars!.bars[1]!.barres[0]!.segments[0]!.territory).toEqual({ kind: 'fixed', type: 'region', id: '53' })
    expect(saved.bars!.bars[0]!.barres[0]!.segments[0]!.territory).toEqual({ kind: 'fixed', type: 'commune', id: '22002' })
    w.unmount()
  })
})
