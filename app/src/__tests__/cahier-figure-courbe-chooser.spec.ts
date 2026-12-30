/**
 * Le choix des données d'une Courbe (#1471) : la première série choisit l'axe,
 * les suivantes sont verrouillées sur le même axe ET la même unité (grisées
 * avec leur raison nommée), et « Valider » écrit la part Courbe du document.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'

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

const HORIZONS = [
  { value: '5', label: '5 min', unit: 'minutes' },
  { value: '10', label: '10 min', unit: 'minutes' },
  { value: '15', label: '15 min', unit: 'minutes' },
  { value: '20', label: '20 min', unit: 'minutes' },
]

const discovery = [
  {
    resource_id: 'acces', theme_id: 'mobilite', label: 'Accès aux équipements', unit: '%',
    allowed_levels: ['commune', 'region'],
    cellule: {
      coordinates: [{ name: 'horizon', label: 'Durée', values: HORIZONS }],
      default_point: { horizon: '15' },
    },
  },
  {
    resource_id: 'acces_velo', theme_id: 'mobilite', label: 'Accès à vélo', unit: '%',
    allowed_levels: ['commune', 'region'],
    cellule: {
      coordinates: [{ name: 'horizon', label: 'Durée', values: HORIZONS }],
      default_point: { horizon: '15' },
    },
  },
  {
    resource_id: 'acces_mode', theme_id: 'mobilite', label: 'Accès par mode', unit: '%',
    allowed_levels: ['commune', 'region'],
    cellule: {
      coordinates: [
        { name: 'mode', label: 'Mode', values: [{ value: 'voiture', label: 'Voiture', unit: '%' }] },
        { name: 'horizon', label: 'Durée', values: HORIZONS },
      ],
      default_point: { mode: 'voiture', horizon: '15' },
    },
  },
  {
    // Déclare bien l'axe, mais une AUTRE unité : le verrou d'unité la refuse.
    resource_id: 'age_moyen', theme_id: 'demographie', label: 'Âge moyen', unit: 'ans',
    allowed_levels: ['commune', 'region'],
    cellule: {
      coordinates: [{ name: 'horizon', label: 'Durée', values: HORIZONS }],
      default_point: { horizon: '15' },
    },
  },
  {
    // Ne déclare pas l'axe : le verrou d'AXE la refuse, avec la raison nommée.
    resource_id: 'densite', theme_id: 'demographie', label: 'Densité de population', unit: '%',
    allowed_levels: ['commune', 'region'],
    cellule: {
      coordinates: [{ name: 'annee', label: 'Année', values: [{ value: '2022', label: '2022', unit: '%' }] }],
      default_point: { annee: '2022' },
    },
  },
] as any

function fakeFetch(decouverte: readonly any[] = discovery): FakeFetchV2 {
  return apiV2DepuisDecouverte({ reference: territoireReference, decouverte })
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
      prereglages: [FIGURE_PREREGLAGES.find((p) => p.id === 'courbe')!],
      reference: territoireReference,
      territoire,
      ...props,
    },
  })
}

function itemParTexte(w: ReturnType<typeof monter>, texte: string) {
  return w.findAll('.choix-donnees__item').find((b) => b.text().includes(texte))
}

/** Le bouton principal du panneau de détail (série neuve / remplacement). */
function actionDetail(w: ReturnType<typeof monter>, texte: string) {
  return w.findAll('.choix-donnees__detail-actions button').find((b) => b.text() === texte)
}

beforeEach(() => {
  ;(window as any).matchMedia = (window as any).matchMedia || (() => ({ matches: false, addEventListener() {}, removeEventListener() {} }))
})
afterEach(() => { vi.unstubAllGlobals() })

describe('DataChooser — toile de Courbe (#1471)', () => {
  it('le type Courbes ouvre la toile vide et « Valider » attend une série', async () => {
    const w = monter()
    await w.find('[data-onglet="type"]').trigger('click')
    expect(w.find('[data-type-choix="courbe"]').text()).toBe('Courbes')
    expect(w.find('[data-type-choix="courbe"]').attributes('aria-pressed')).toBe('true')
    expect(w.find('[data-courbe-canvas]').exists()).toBe(true)
    expect(w.find('[data-courbe-canvas] [data-ajouter-serie-bouton]').exists()).toBe(true)
    // Vide, la toile montre son CADRE d'axes comme les Barres vides (#1663 revue
    // round 5), plus l'aide courte sous le dessin — pas le seul texte vide.
    expect(w.find('[data-courbe-canvas] svg').exists()).toBe(true)
    expect(w.find('[data-courbe-canvas]').text()).toContain('Sélectionnez une série du dessin')
    expect(w.findAll('button').find((b) => b.text() === 'Valider')!.attributes('disabled')).toBeDefined()
  })

  it('la première série choisit l’axe ; la coordonnée libre devient l’axe de la Figure', async () => {
    const w = monter()
    await itemParTexte(w, 'Accès aux équipements')!.trigger('click')
    await flushPromises()
    // Tant qu'aucun axe n'est désigné, chaque coordonnée offre de le devenir.
    expect(w.find('[data-choisir-axe="horizon"]').exists()).toBe(true)
    await w.find('[data-choisir-axe="horizon"]').trigger('click')
    expect(w.find('[data-axe-serie]').text()).toContain('Axe des courbes')
    expect(w.find('[data-axe-serie]').text()).toContain('Durée')
    await actionDetail(w, 'Ajouter une série')!.trigger('click')
    await flushPromises()
    expect(w.findAll('[data-serie-item]')).toHaveLength(1)
    expect(w.find('[data-axe]').text()).toBe('Axe des courbes : Durée')
    expect(w.findAll('button').find((b) => b.text() === 'Valider')!.attributes('disabled')).toBeUndefined()
  })

  it('grise une autre unité ET une ressource sans l’axe, chacune avec sa raison nommée', async () => {
    const w = monter()
    await itemParTexte(w, 'Accès aux équipements')!.trigger('click')
    await flushPromises()
    await w.find('[data-choisir-axe="horizon"]').trigger('click')
    await actionDetail(w, 'Ajouter une série')!.trigger('click')
    await flushPromises()

    const autreUnite = itemParTexte(w, 'Âge moyen')!
    expect(autreUnite.attributes('disabled')).toBeDefined()
    expect(autreUnite.text()).toContain('Unité différente')

    const sansAxe = itemParTexte(w, 'Densité de population')!
    expect(sansAxe.attributes('disabled')).toBeDefined()
    expect(sansAxe.text()).toContain('Axe différent')
    expect(sansAxe.text()).toContain('Durée')

    // Même axe, même unité : utilisable.
    expect(itemParTexte(w, 'Accès à vélo')!.attributes('disabled')).toBeUndefined()
  })

  it('désigner un axe candidat laisse une autre unité cliquable pour remplacer ; le verrou s’active après la série', async () => {
    const w = monter()
    await itemParTexte(w, 'Accès aux équipements')!.trigger('click')
    await flushPromises()
    await w.find('[data-choisir-axe="horizon"]').trigger('click')
    // La ligne cliquée est la sélection en cours (#1578), mais son éligibilité au
    // clic simple se juge contre la figure seule : l'autre unité reste cliquable
    // pour la remplacer ; sa bascule tactile est refusée avec sa raison.
    const autreUnite = itemParTexte(w, 'Âge moyen')!
    expect(autreUnite.attributes('disabled')).toBeUndefined()
    expect(autreUnite.text()).toContain('Unité différente')
    const ligneAge = w.findAll('li.choix-donnees__ligne').find((row) => row.text().includes('Âge moyen'))!
    expect(ligneAge.find('[data-selection-multiple]').attributes('disabled')).toBeDefined()
    // Seule une ressource sans l'axe est déjà grisée par le verrou d'axe.
    expect(itemParTexte(w, 'Densité de population')!.attributes('disabled')).toBeDefined()

    // Son unique coordonnée est l'axe déjà désigné : le clic simple la
    // sélectionne seule (remplacement), « Ajouter une série » la commet, unité « ans ».
    await autreUnite.trigger('click')
    await flushPromises()
    expect(w.findAll('[data-serie-item]')).toHaveLength(0)
    await w.find('[data-selection-ajouter]').trigger('click')
    await flushPromises()
    expect(w.findAll('[data-serie-item]')).toHaveLength(1)
    expect(w.find('[data-axe]').text()).toBe('Axe des courbes : Durée')

    // La première série est commitée (unité « ans ») : le verrou d'unité grise
    // maintenant les ressources d'une autre unité.
    const pourcent = itemParTexte(w, 'Accès aux équipements')!
    expect(pourcent.attributes('disabled')).toBeDefined()
    expect(pourcent.text()).toContain('Unité différente')
    expect(pourcent.text()).toContain('ans')
  })

  it('une seconde série du même axe entre par « Ajouter », et la Figure garde son axe', async () => {
    const w = monter()
    await itemParTexte(w, 'Accès aux équipements')!.trigger('click')
    await flushPromises()
    await w.find('[data-choisir-axe="horizon"]').trigger('click')
    await actionDetail(w, 'Ajouter une série')!.trigger('click')
    await flushPromises()
    await itemParTexte(w, 'Accès à vélo')!.trigger('click')
    await flushPromises()
    // Un clic seul ne saute plus dans le brouillon (#1578).
    expect(w.findAll('[data-serie-item]')).toHaveLength(1)
    await w.find('[data-selection-ajouter]').trigger('click')
    await flushPromises()
    expect(w.findAll('[data-serie-item]')).toHaveLength(2)
    expect(w.find('[data-axe]').text()).toBe('Axe des courbes : Durée')
  })

  it('une ressource à plusieurs coordonnées fixe les autres et laisse l’axe à la Figure', async () => {
    const w = monter()
    await itemParTexte(w, 'Accès par mode')!.trigger('click')
    await flushPromises()
    // Le mode est présélectionné ; seule la durée reste à désigner comme axe.
    await w.find('[data-choisir-axe="horizon"]').trigger('click')
    await actionDetail(w, 'Ajouter une série')!.trigger('click')
    await flushPromises()
    expect(w.findAll('[data-serie-item]')).toHaveLength(1)
  })

  it('« Valider » écrit la part Courbe : l’axe, des Cellules SANS la coordonnée d’axe', async () => {
    const w = monter()
    await itemParTexte(w, 'Accès par mode')!.trigger('click')
    await flushPromises()
    await w.find('[data-choisir-axe="horizon"]').trigger('click')
    await actionDetail(w, 'Ajouter une série')!.trigger('click')
    await flushPromises()
    await w.findAll('button').find((b) => b.text() === 'Valider')!.trigger('click')
    const spec = w.emitted('save')!.at(-1)![0] as CahierFigureSpec
    expect(spec.mark).toBe('line')
    expect(spec.courbe?.axe).toBe('horizon')
    expect(spec.courbe?.series).toHaveLength(1)
    expect(spec.courbe?.series[0]!.cell).toEqual({ resource: 'acces_mode', coordinates: { mode: 'voiture' } })
    expect(spec.courbe?.series[0]!.territory).toEqual({ kind: 'cahier' })
    expect(spec.bars).toBeUndefined()
  })

  it('coche plusieurs valeurs (modes) et « Valider » crée une série par Cellule en un coup, parmi les verrous', async () => {
    const modes = {
      resource_id: 'acces_modes_detaille', theme_id: 'mobilite', label: 'Accès par mode détaillé', unit: '%',
      allowed_levels: ['commune', 'region'],
      cellule: {
        coordinates: [
          {
            name: 'mode', label: 'Mode',
            values: [
              { value: 'car', label: 'Voiture', unit: '%' },
              { value: 'bike', label: 'Vélo', unit: '%' },
              { value: 'walk', label: 'Marche', unit: '%' },
            ],
          },
          { name: 'kind', label: 'Mesure', values: [{ value: 'volume', label: 'Volume', unit: '%' }] },
          { name: 'horizon', label: 'Durée', values: HORIZONS },
        ],
        default_point: { kind: 'volume', horizon: '15' },
      },
    }
    const w = monter({ discovery: [...discovery, modes] })
    await itemParTexte(w, 'Accès par mode détaillé')!.trigger('click')
    await flushPromises()
    const boutonMode = (texte: string) => w.findAll('.choix-donnees__valeur').find((b) => b.text() === texte)!
    // Le clic simple sélectionne seul ; Ctrl+clic ajoute à la sélection (#1578).
    await boutonMode('Marche').trigger('click')
    await boutonMode('Voiture').trigger('click', { ctrlKey: true })
    await boutonMode('Vélo').trigger('click', { ctrlKey: true })
    expect(boutonMode('Voiture').attributes('aria-pressed')).toBe('true')
    expect(boutonMode('Vélo').attributes('aria-pressed')).toBe('true')
    expect(boutonMode('Marche').attributes('aria-pressed')).toBe('true')
    await w.find('[data-choisir-axe="horizon"]').trigger('click')
    await flushPromises()

    // Une seule valeur reste le flux simple d'aujourd'hui.
    expect(w.findAll('.choix-donnees__detail-actions button').some((b) => b.text() === 'Ajouter 3 séries')).toBe(true)
    // « Valider » commet les trois Cellules d'un coup, sans passer par le bouton d'ajout.
    await w.findAll('button').find((b) => b.text() === 'Valider')!.trigger('click')
    const spec = w.emitted('save')!.at(-1)![0] as CahierFigureSpec
    expect(spec.courbe?.axe).toBe('horizon')
    expect(spec.courbe?.series).toHaveLength(3)
    expect(spec.courbe?.series.map((serie) => serie.cell)).toEqual([
      { resource: 'acces_modes_detaille', coordinates: { mode: 'car', kind: 'volume' } },
      { resource: 'acces_modes_detaille', coordinates: { mode: 'bike', kind: 'volume' } },
      { resource: 'acces_modes_detaille', coordinates: { mode: 'walk', kind: 'volume' } },
    ])
    for (const serie of spec.courbe?.series ?? []) expect(serie.territory).toEqual({ kind: 'cahier' })
  })

  it('multi-sélection : le bouton d’ajout crée N séries et les verrous restent appliqués', async () => {
    const modes = {
      resource_id: 'acces_deux_modes', theme_id: 'mobilite', label: 'Accès deux modes', unit: '%',
      allowed_levels: ['commune', 'region'],
      cellule: {
        coordinates: [
          {
            name: 'mode', label: 'Mode',
            values: [
              { value: 'car', label: 'Voiture', unit: '%' },
              { value: 'bike', label: 'Vélo', unit: '%' },
            ],
          },
          { name: 'horizon', label: 'Durée', values: HORIZONS },
        ],
        default_point: null,
      },
    }
    const w = monter({ discovery: [...discovery, modes] })
    await itemParTexte(w, 'Accès deux modes')!.trigger('click')
    await flushPromises()
    await w.find('[data-choisir-axe="horizon"]').trigger('click')
    const boutonValeur = (texte: string) => w.findAll('.choix-donnees__valeur').find((b) => b.text() === texte)!
    await boutonValeur('Voiture').trigger('click')
    await boutonValeur('Vélo').trigger('click', { ctrlKey: true })
    await actionDetail(w, 'Ajouter 2 séries')!.trigger('click')
    await flushPromises()
    expect(w.findAll('[data-serie-item]')).toHaveLength(2)
    expect(w.find('[data-axe]').text()).toBe('Axe des courbes : Durée')
    // Les mêmes verrous qu'avant : autre unité et autre axe restent grisés.
    expect(itemParTexte(w, 'Âge moyen')!.attributes('disabled')).toBeDefined()
    expect(itemParTexte(w, 'Densité de population')!.attributes('disabled')).toBeDefined()
    expect(itemParTexte(w, 'Accès à vélo')!.attributes('disabled')).toBeUndefined()
  })

  it('grise les indicateurs inéligibles avec leur raison nommée, en multi-sélection comme au remplacement', async () => {
    const ressourcesIneligibles = {
      resource_id: 'acces_modes_detaille', theme_id: 'mobilite', label: 'Accès par mode détaillé', unit: '%',
      allowed_levels: ['commune', 'region'],
      cellule: {
        coordinates: [
          {
            name: 'mode', label: 'Mode',
            values: [
              { value: 'car', label: 'Voiture', unit: '%' },
              { value: 'bike', label: 'Vélo', unit: '%' },
            ],
          },
          { name: 'horizon', label: 'Durée', values: HORIZONS },
        ],
        default_point: null,
      },
    }
    const sansCoordonnee = {
      resource_id: 'sans_coordonnee', theme_id: 'demographie', label: 'Sans coordonnée', unit: '%',
      allowed_levels: ['commune', 'region'],
      cellule: { coordinates: [], default_point: null },
    }
    const accesVide = {
      resource_id: 'acces_vide', theme_id: 'mobilite', label: 'Accès sans valeur', unit: '%',
      allowed_levels: ['commune', 'region'],
      cellule: { coordinates: [{ name: 'horizon', label: 'Durée', values: [] }], default_point: null },
    }
    const accesModeIncomplet = {
      resource_id: 'acces_mode_incomplet', theme_id: 'mobilite', label: 'Accès mode incomplet', unit: '%',
      allowed_levels: ['commune', 'region'],
      cellule: {
        coordinates: [
          { name: 'mode', label: 'Mode', values: [] },
          { name: 'horizon', label: 'Durée', values: HORIZONS },
        ],
        default_point: null,
      },
    }
    const w = monter({ discovery: [...discovery, ressourcesIneligibles, sansCoordonnee, accesVide, accesModeIncomplet] })

    // Avant toute série : coordonnée vide et ressource sans coordonnée sont grisées,
    // chacune avec sa raison nommée ; la ressource éligible reste utilisable.
    const sansCoord = itemParTexte(w, 'Sans coordonnée')!
    expect(sansCoord.attributes('disabled')).toBeDefined()
    expect(sansCoord.text()).toContain('Sans coordonnée')
    const axeVide = itemParTexte(w, 'Accès sans valeur')!
    expect(axeVide.attributes('disabled')).toBeDefined()
    expect(axeVide.text()).toContain('Coordonnée incomplète')
    expect(axeVide.text()).toContain('Durée')
    const modeIncomplet = itemParTexte(w, 'Accès mode incomplet')!
    expect(modeIncomplet.attributes('disabled')).toBeDefined()
    expect(modeIncomplet.text()).toContain('Coordonnée incomplète')
    expect(modeIncomplet.text()).toContain('Mode')
    await axeVide.trigger('click')
    await flushPromises()
    expect(w.find('.choix-donnees__details').exists()).toBe(false)

    // Flux multi-sélection : deux modes cochés, l'axe libre désigné.
    await itemParTexte(w, 'Accès par mode détaillé')!.trigger('click')
    await flushPromises()
    const boutonValeur = (texte: string) => w.findAll('.choix-donnees__valeur').find((b) => b.text() === texte)!
    await boutonValeur('Voiture').trigger('click')
    await boutonValeur('Vélo').trigger('click', { ctrlKey: true })
    await w.find('[data-choisir-axe="horizon"]').trigger('click')
    await actionDetail(w, 'Ajouter 2 séries')!.trigger('click')
    await flushPromises()
    expect(w.findAll('[data-serie-item]')).toHaveLength(2)
    for (const texte of ['Sans coordonnée', 'Accès sans valeur', 'Accès mode incomplet']) {
      expect(itemParTexte(w, texte)!.attributes('disabled')).toBeDefined()
    }
    expect(itemParTexte(w, 'Accès aux équipements')!.attributes('disabled')).toBeUndefined()
    expect(itemParTexte(w, 'Accès à vélo')!.attributes('disabled')).toBeUndefined()

    // Flux de remplacement (un seul choix de Cellule) : mêmes raisons nommées.
    await w.find('[data-serie-item]').trigger('click')
    await w.find('[data-changer-cellule]').trigger('click')
    const axeVideRemplacement = itemParTexte(w, 'Accès sans valeur')!
    expect(axeVideRemplacement.attributes('disabled')).toBeDefined()
    expect(axeVideRemplacement.text()).toContain('Coordonnée incomplète')
    expect(itemParTexte(w, 'Sans coordonnée')!.text()).toContain('Sans coordonnée')
    expect(itemParTexte(w, 'Accès mode incomplet')!.text()).toContain('Coordonnée incomplète')
  })

  it('« Changer l’indicateur » reste borné au même axe et à la même unité', async () => {
    const w = monter()
    await itemParTexte(w, 'Accès aux équipements')!.trigger('click')
    await flushPromises()
    await w.find('[data-choisir-axe="horizon"]').trigger('click')
    await actionDetail(w, 'Ajouter une série')!.trigger('click')
    await flushPromises()
    await w.find('[data-changer-cellule]').trigger('click')
    expect(w.find('.choix-donnees__item--grise')).toBeTruthy()
    // Une Cellule sans autre coordonnée se sélectionne au clic puis remplace
    // par « Remplacer l’indicateur » (#1578) ; elle n'a pas le droit de changer
    // l'axe ni l'unité de la Figure.
    await itemParTexte(w, 'Accès à vélo')!.trigger('click')
    await flushPromises()
    expect(w.findAll('[data-serie-item]')).toHaveLength(1)
    await actionDetail(w, 'Remplacer l’indicateur')!.trigger('click')
    await flushPromises()
    expect(w.findAll('[data-serie-item]')).toHaveLength(1)
    expect(w.find('[data-liste-series]').text()).toContain('Accès à vélo')
    await w.findAll('button').find((b) => b.text() === 'Valider')!.trigger('click')
    const spec = w.emitted('save')!.at(-1)![0] as CahierFigureSpec
    expect(spec.courbe?.series).toHaveLength(1)
    expect(spec.courbe?.series[0]!.cell).toEqual({ resource: 'acces_velo', coordinates: {} })
    expect(spec.courbe?.axe).toBe('horizon')
  })
})
