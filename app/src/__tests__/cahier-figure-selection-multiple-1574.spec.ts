import { LISTE_CONDITIONS_VIDE } from '@/cahier/conditions/listeCahier'
/**
 * La sélection multiple du catalogue (#1574) : une capacité partagée de la
 * couche des panneaux (`panneaux/contrat.ts` / `outils.ts`), appelée par
 * Barres et Courbe. Un « Ajouter » = un seul changement du Brouillon de
 * figure ; les Cellules retenues gardent l'ordre de sélection ; les verrous
 * d'unité et d'axe se jugent dans l'ordre d'ajout ; une sélection simple se
 * comporte comme l'addition simple d'aujourd'hui ; Nuage garde son choix simple.
 */
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'

import { FIGURE_COURBE_AXE_AIDE_TEXT, FIGURE_COURBE_REMPLACEMENT_REFUSE_TEXT, FIGURE_SELECTION_DETAIL_INCOMPLET_TEXT } from '@/cahier/content'
import DataChooser from '@/cahier/figure/DataChooser.vue'
import { FIGURE_PREREGLAGES } from '@/cahier/figure/prereglages'
import { creerPanneauBarres } from '@/cahier/figure/barres/PanneauBarres.vue'
import { creerPanneauCourbe } from '@/cahier/figure/courbe/PanneauCourbe.vue'
import { ajouterBarre, ajouterBarreSegments, ajouterBarreSegmentsDansGroupe, barresVides, empilerSegment, empilerSegments, segmentDe } from '@/cahier/figure/barres/brouillon'
import { courbeVide } from '@/cahier/figure/courbe/brouillon'
import { sousBarres } from '@/cahier/figure/barres/types'
import { basculerValeurDeclaree, cellulesCombinees, creerValeursDetailMulti, verrouUniteEffectif } from '@/cahier/figure/panneaux'
import type { CahierFigureSpec } from '@/cahier/figure/types'
import type { FigureDiscoveryResource } from '@/cahier/figure/discovery'
import type { ChoixRessource, EnvironnementPanneau } from '@/cahier/figure/panneaux'

const mounted: Array<ReturnType<typeof mount>> = []

beforeEach(() => {
  vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener() {}, removeEventListener() {} }))
})
afterEach(() => {
  for (const w of mounted.splice(0)) w.unmount()
  vi.unstubAllGlobals()
})

const HORIZONS = [
  { value: '5', label: '5 min', unit: 'minutes' },
  { value: '10', label: '10 min', unit: 'minutes' },
  { value: '15', label: '15 min', unit: 'minutes' },
  { value: '20', label: '20 min', unit: 'minutes' },
]

const discovery = [
  { resource_id: 'alpha', theme_id: 'demographie', label: 'Alpha', unit: '%', allowed_levels: ['commune'], cellule: { coordinates: [], default_point: {} } },
  { resource_id: 'beta', theme_id: 'demographie', label: 'Beta', unit: '%', allowed_levels: ['commune'], cellule: { coordinates: [], default_point: {} } },
  { resource_id: 'gamma', theme_id: 'demographie', label: 'Gamma', unit: '%', allowed_levels: ['commune'], cellule: { coordinates: [], default_point: {} } },
  { resource_id: 'delta', theme_id: 'demographie', label: 'Delta', unit: '%', allowed_levels: ['commune'], cellule: { coordinates: [], default_point: {} } },
  { resource_id: 'epsilon', theme_id: 'demographie', label: 'Epsilon', unit: '%', allowed_levels: ['commune'], cellule: { coordinates: [], default_point: {} } },
  { resource_id: 'autre', theme_id: 'demographie', label: 'Autre unité', unit: 'ans', allowed_levels: ['commune'], cellule: { coordinates: [], default_point: {} } },
  {
    resource_id: 'avec_detail', theme_id: 'demographie', label: 'Avec détail', unit: '%', allowed_levels: ['commune'],
    cellule: {
      coordinates: [{ name: 'detail', label: 'Tranche', values: [{ value: 'x', label: 'X', unit: '%' }, { value: 'y', label: 'Y', unit: '%' }] }],
      default_point: { detail: 'x' },
    },
  },
  {
    resource_id: 'acces', theme_id: 'mobilite', label: 'Accès aux équipements', unit: '%', allowed_levels: ['commune'],
    cellule: { coordinates: [{ name: 'horizon', label: 'Durée', values: HORIZONS }], default_point: { horizon: '15' } },
  },
  {
    resource_id: 'acces_velo', theme_id: 'mobilite', label: 'Accès à vélo', unit: '%', allowed_levels: ['commune'],
    cellule: { coordinates: [{ name: 'horizon', label: 'Durée', values: HORIZONS }], default_point: { horizon: '15' } },
  },
  {
    resource_id: 'acces_mode', theme_id: 'mobilite', label: 'Accès par mode', unit: '%', allowed_levels: ['commune'],
    cellule: {
      coordinates: [
        { name: 'mode', label: 'Mode', values: [{ value: 'voiture', label: 'Voiture', unit: '%' }] },
        { name: 'horizon', label: 'Durée', values: HORIZONS },
      ],
      default_point: { mode: 'voiture', horizon: '15' },
    },
  },
  {
    resource_id: 'age_moyen', theme_id: 'demographie', label: 'Âge moyen', unit: 'ans', allowed_levels: ['commune'],
    cellule: { coordinates: [{ name: 'horizon', label: 'Durée', values: HORIZONS }], default_point: { horizon: '15' } },
  },
  {
    resource_id: 'sans_defaut', theme_id: 'demographie', label: 'Sans défaut', unit: '%', allowed_levels: ['commune'],
    cellule: {
      coordinates: [{ name: 'detail', label: 'Tranche', values: [{ value: 'a', label: 'Choix A', unit: '%' }, { value: 'b', label: 'Choix B', unit: '%' }] }],
      default_point: null,
    },
  },
  {
    resource_id: 'sans_axe', theme_id: 'demographie', label: 'Sans axe', unit: '%', allowed_levels: ['commune'],
    cellule: { coordinates: [{ name: 'annee', label: 'Année', values: [{ value: '2022', label: '2022', unit: '%' }] }], default_point: { annee: '2022' } },
  },
] as unknown as FigureDiscoveryResource[]

function ressource(id: string): FigureDiscoveryResource {
  const trouve = discovery.find((r) => r.resource_id === id)
  if (!trouve) throw new Error(`ressource ${id}`)
  return trouve
}
function hit(id: string): ChoixRessource {
  return { resource: ressource(id) }
}

function specVide(mark: 'bar' | 'line'): CahierFigureSpec {
  return {
    prereglage: mark === 'bar' ? 'barres' : 'courbe',
    mark,
    rows: { kind: 'level', level: 'commune' },
    encodings: { colour: { kind: 'source', par: 'cellule' } },
    display: { points: false },
    texts: {},
    ...(mark === 'bar' ? { bars: barresVides() } : { courbe: courbeVide() }),
  }
}

function monter(type: 'barres' | 'courbe' | 'nuage', props: Record<string, unknown> = {}) {
  const w = mount(DataChooser, {
    props: {
      open: true,
      discovery,
      loading: false,
      error: null,
      level: 'commune',
      spec: null,
      targetEncoding: null,
      prereglages: [FIGURE_PREREGLAGES.find((p) => p.id === type)!],
      reference: [],
      territoire: null,
      ...props,
    },
    attachTo: document.body,
  })
  mounted.push(w)
  return w
}

function ligne(w: ReturnType<typeof monter>, label: string) {
  const li = w.findAll('li.choix-donnees__ligne').find((row) => row.find('.choix-donnees__item-label').text().includes(label))
  expect(li, `ligne ${label}`).toBeTruthy()
  return li!
}

async function basculer(w: ReturnType<typeof monter>, label: string) {
  const toggle = ligne(w, label).find('[data-selection-multiple]')
  expect(toggle.exists(), `bascule ${label}`).toBe(true)
  await toggle.trigger('click')
  await flushPromises()
}

async function ajouterSelection(w: ReturnType<typeof monter>) {
  const barre = w.find('[data-selection-multiple-barre]')
  expect(barre.exists(), 'barre de sélection').toBe(true)
  await barre.find('[data-selection-ajouter]').trigger('click')
  await flushPromises()
}

async function valider(w: ReturnType<typeof monter>): Promise<CahierFigureSpec> {
  const btn = w.findAll('button').find((b) => b.text().trim() === 'Valider')
  expect(btn, 'bouton Valider').toBeTruthy()
  await btn!.trigger('click')
  await flushPromises()
  const events = w.emitted('save')
  expect(events?.length, 'save émis').toBeTruthy()
  return events![events!.length - 1]![0] as CahierFigureSpec
}

describe('Barres : ajout multiple partagé (#1574)', () => {
  it('ajoute les segments ensemble : une barre neuve de N segments, dans l’ordre de sélection', async () => {
    const w = monter('barres')
    for (const label of ['Alpha', 'Beta', 'Gamma', 'Delta']) await basculer(w, label)

    const barre = w.find('[data-selection-multiple-barre]')
    expect(barre.text()).toContain('4 indicateurs sélectionnés')
    expect(barre.find('[data-selection-ajouter]').text()).toBe('Ajouter 4 segments')

    await ajouterSelection(w)
    expect(w.find('[data-selection-multiple-barre]').exists()).toBe(false)

    const spec = await valider(w)
    const sous = sousBarres(spec.bars!)
    expect(sous).toHaveLength(1)
    expect(sous[0]!.barre.segments.map((s) => s.cell)).toEqual([
      { resource: 'alpha', coordinates: {} },
      { resource: 'beta', coordinates: {} },
      { resource: 'gamma', coordinates: {} },
      { resource: 'delta', coordinates: {} },
    ])
    expect(sous[0]!.barre.segments.every((s) => s.territory.kind === 'cahier')).toBe(true)
  })

  it('sur « Empiler », ajoute les segments à la barre visée, dans l’ordre de sélection', async () => {
    const w = monter('barres')
    await ligne(w, 'Alpha').find('.choix-donnees__item').trigger('click')
    await flushPromises()
    await ajouterSelection(w)
    const empiler = w.findAll('[data-panneau] button').find((b) => b.text() === 'Empiler')!
    await empiler.trigger('click')
    await flushPromises()

    for (const label of ['Beta', 'Gamma', 'Delta', 'Epsilon']) await basculer(w, label)
    const barre = w.find('[data-selection-multiple-barre]')
    expect(barre.find('[data-selection-ajouter]').text()).toBe('Empiler 4 segments')
    await ajouterSelection(w)

    const spec = await valider(w)
    const sous = sousBarres(spec.bars!)
    expect(sous).toHaveLength(1)
    expect(sous[0]!.barre.segments.map((s) => s.cell.resource)).toEqual(['alpha', 'beta', 'gamma', 'delta', 'epsilon'])
  })

  it('une sélection simple se comporte comme l’addition simple d’aujourd’hui', async () => {
    const w = monter('barres')
    await basculer(w, 'Alpha')
    expect(w.find('[data-selection-multiple-barre]').text()).toContain('1 indicateur sélectionné')
    await ajouterSelection(w)
    const viaSelection = await valider(w)

    const w2 = monter('barres')
    await ligne(w2, 'Alpha').find('.choix-donnees__item').trigger('click')
    await flushPromises()
    const viaClic = await valider(w2)

    expect(sousBarres(viaSelection.bars!)[0]!.barre.segments).toEqual(sousBarres(viaClic.bars!)[0]!.barre.segments)
  })

  it('une Cellule d’une autre unité montre sa raison et sa bascule est refusée, sans bloquer le clic simple qui remplace (#1578)', async () => {
    const w = monter('barres')
    await basculer(w, 'Alpha')
    const autre = ligne(w, 'Autre unité')
    const principal = autre.find('.choix-donnees__item')
    // L'éligibilité du clic simple se juge contre la figure seule : la ligne
    // reste cliquable pour remplacer la sélection, en montrant sa raison.
    expect(principal.attributes('disabled')).toBeUndefined()
    expect(principal.text()).toContain('Unité différente')
    const toggle = autre.find('[data-selection-multiple]')
    expect(toggle.attributes('disabled')).toBeDefined()

    // Un clic forcé sur la bascule désactivée n'entre pas dans la sélection.
    await toggle.trigger('click')
    expect(w.find('[data-selection-multiple-barre]').text()).toContain('1 indicateur sélectionné')

    await basculer(w, 'Beta')
    expect(w.find('[data-selection-multiple-barre]').text()).toContain('2 indicateurs sélectionnés')
    await ajouterSelection(w)
    const spec = await valider(w)
    expect(sousBarres(spec.bars!)[0]!.barre.segments.map((s) => s.cell.resource)).toEqual(['alpha', 'beta'])
  })

  it('les bascules sont des boutons natifs, atteignables et actionnables au clavier', async () => {
    const w = monter('barres')
    const toggle = ligne(w, 'Alpha').find('[data-selection-multiple]')
    expect(toggle.element.tagName).toBe('BUTTON')
    expect(toggle.attributes('type')).toBe('button')
    expect(toggle.attributes('tabindex')).toBeUndefined()
    expect(toggle.attributes('aria-pressed')).toBe('false')
    expect(toggle.attributes('aria-label')).toContain('Alpha')
    ;(toggle.element as HTMLElement).focus()
    expect(document.activeElement).toBe(toggle.element)
    await toggle.trigger('click')
    expect(toggle.attributes('aria-pressed')).toBe('true')
  })

  it('Nuage garde son choix simple : aucune bascule de sélection multiple', () => {
    const w = monter('nuage')
    expect(w.findAll('[data-selection-multiple]')).toHaveLength(0)
  })
})

describe('Courbe : ajout multiple partagé (#1574)', () => {
  it('crée une nouvelle série par Cellule retenue, dans l’ordre, sans la coordonnée d’axe', async () => {
    const w = monter('courbe')
    // La première Cellule retenue (une seule coordonnée déclarée) désigne l'axe.
    await basculer(w, 'Accès aux équipements')
    await basculer(w, 'Accès à vélo')
    await basculer(w, 'Accès par mode')

    const barre = w.find('[data-selection-multiple-barre]')
    expect(barre.text()).toContain('3 indicateurs sélectionnés')
    expect(barre.find('[data-selection-ajouter]').text()).toBe('Ajouter 3 séries')
    await ajouterSelection(w)

    const spec = await valider(w)
    expect(spec.courbe?.axe).toBe('horizon')
    expect(spec.courbe?.series.map((s) => s.cell)).toEqual([
      { resource: 'acces', coordinates: {} },
      { resource: 'acces_velo', coordinates: {} },
      { resource: 'acces_mode', coordinates: { mode: 'voiture' } },
    ])
    expect(spec.courbe?.series.every((s) => s.territory.kind === 'cahier')).toBe(true)
  })

  it('montre les raisons des autres unités et des ressources sans l’axe et refuse leur bascule (#1578)', async () => {
    const w = monter('courbe')
    await basculer(w, 'Accès aux équipements')

    const autreUnite = ligne(w, 'Âge moyen')
    expect(autreUnite.find('.choix-donnees__item').text()).toContain('Unité différente')
    expect(autreUnite.find('[data-selection-multiple]').attributes('disabled')).toBeDefined()

    const sansAxe = ligne(w, 'Sans axe')
    expect(sansAxe.find('.choix-donnees__item').text()).toContain('Axe différent')
    expect(sansAxe.find('.choix-donnees__item').text()).toContain('Durée')
    expect(sansAxe.find('.choix-donnees__item').text()).not.toContain('horizon')
    expect(sansAxe.find('[data-selection-multiple]').attributes('disabled')).toBeDefined()

    await autreUnite.find('[data-selection-multiple]').trigger('click')
    await sansAxe.find('[data-selection-multiple]').trigger('click')
    expect(w.find('[data-selection-multiple-barre]').text()).toContain('1 indicateur sélectionné')
  })

  it('une sélection simple se comporte comme l’addition simple d’aujourd’hui', async () => {
    const w = monter('courbe')
    await basculer(w, 'Accès aux équipements')
    await ajouterSelection(w)
    const viaSelection = await valider(w)

    const w2 = monter('courbe')
    await ligne(w2, 'Accès aux équipements').find('.choix-donnees__item').trigger('click')
    await flushPromises()
    await w2.find('[data-choisir-axe="horizon"]').trigger('click')
    await w2.findAll('.choix-donnees__detail-actions button').find((b) => b.text() === 'Ajouter une série')!.trigger('click')
    await flushPromises()
    const viaDetail = await valider(w2)

    expect(viaSelection.courbe?.axe).toBe(viaDetail.courbe?.axe)
    expect(viaSelection.courbe?.series.map((s) => s.cell)).toEqual(viaDetail.courbe?.series.map((s) => s.cell))
    expect(viaSelection.courbe?.series.map((s) => s.territory)).toEqual(viaDetail.courbe?.series.map((s) => s.territory))
  })

  it('le remplacement d’une série (« Changer l’indicateur ») garde son choix simple', () => {
    const spec = specVide('line')
    spec.courbe!.axe = 'horizon'
    spec.courbe!.series = [{ id: 's1', cell: { resource: 'acces', coordinates: {} }, territory: { kind: 'cahier' } }]
    const etat = { spec }
    const env = envSimule(etat, { appels: 0 })
    const controleur = creerPanneauCourbe(env)
    expect(controleur.selectionMultiple).toBeDefined()
    controleur.definirCibleCourbe({ kind: 'cellule', serieId: 's1' })
    expect(controleur.selectionMultiple).toBeUndefined()
    expect(controleur.estCompletPourValider(etat.spec)).toBe(true)
  })

  it('la sélection multiple en attente survit à l’entrée et à la sortie du mode remplacement', () => {
    const spec = specVide('line')
    spec.courbe!.axe = 'horizon'
    spec.courbe!.series = [{ id: 's1', cell: { resource: 'acces', coordinates: {} }, territory: { kind: 'cahier' } }]
    const etat = { spec }
    const env = envSimule(etat, { appels: 0 })
    const controleur = creerPanneauCourbe(env)
    const selection = controleur.selectionMultiple!
    selection.basculer(hit('acces_velo'))
    selection.basculer(hit('acces_mode'))
    expect(selection.nombre).toBe(2)

    controleur.definirCibleCourbe({ kind: 'cellule', serieId: 's1' })
    expect(controleur.selectionMultiple).toBeUndefined()
    expect(selection.nombre).toBe(2)

    controleur.definirCibleCourbe({ kind: 'nouvelle' })
    expect(controleur.selectionMultiple).toBe(selection)
    expect(controleur.selectionMultiple!.nombre).toBe(2)
    expect(controleur.selectionMultiple!.cellules).toEqual([
      { resource: 'acces_velo', coordinates: {} },
      { resource: 'acces_mode', coordinates: { mode: 'voiture' } },
    ])
  })

  it('le remplacement d’une série refuse plus d’une Cellule, sans lever ni tronquer (#1578 suite)', () => {
    const spec = specVide('line')
    spec.courbe!.axe = 'horizon'
    spec.courbe!.series = [{ id: 's1', cell: { resource: 'acces', coordinates: {} }, territory: { kind: 'cahier' } }]
    const etat = { spec }
    const compteur = { appels: 0 }
    const env = envSimule(etat, compteur)
    const controleur = creerPanneauCourbe(env)
    const selection = controleur.selectionMultiple!
    selection.basculer(hit('acces_velo'))
    selection.basculer(hit('acces_mode'))
    controleur.definirCibleCourbe({ kind: 'cellule', serieId: 's1' })

    expect(selection.ajouter()).toBe(false)
    expect(controleur.retourAjoutRefuse?.()).toBe(FIGURE_COURBE_REMPLACEMENT_REFUSE_TEXT)
    expect(compteur.appels).toBe(0)
    expect(etat.spec.courbe?.series).toHaveLength(1)
    expect(etat.spec.courbe?.series[0]?.cell.resource).toBe('acces')
    expect(selection.nombre).toBe(2)

    // Revenir à « nouvelle » débloque l'ajout des deux Cellules, rien n'a été perdu.
    controleur.definirCibleCourbe({ kind: 'nouvelle' })
    expect(controleur.retourAjoutRefuse?.()).toBeNull()
    expect(selection.ajouter()).toBe(true)
    expect(etat.spec.courbe?.series.map((s) => s.cell.resource))
      .toEqual(['acces', 'acces_velo', 'acces_mode'])
  })
})

describe('Sélection multiple : un seul changement du brouillon (#1574)', () => {
  it('Barres : sélectionner 4 Cellules puis Ajouter appelle une seule opération et garde l’ordre', () => {
    const etat = { spec: specVide('bar') }
    etat.spec.bars = ajouterBarre(barresVides(), segmentDe({ resource: 'alpha', coordinates: {} }))
    const compteur = { appels: 0 }
    const env = envSimule(etat, compteur)
    const controleur = creerPanneauBarres(env)
    const selection = controleur.selectionMultiple!
    expect(selection).toBeDefined()
    for (const id of ['beta', 'gamma', 'delta', 'epsilon']) selection.basculer(hit(id))
    expect(selection.nombre).toBe(4)
    expect(selection.cellules).toEqual([
      { resource: 'beta', coordinates: {} },
      { resource: 'gamma', coordinates: {} },
      { resource: 'delta', coordinates: {} },
      { resource: 'epsilon', coordinates: {} },
    ])
    expect(selection.ajouter()).toBe(true)
    expect(compteur.appels).toBe(1)
    expect(selection.nombre).toBe(0)
    const sous = sousBarres(etat.spec.bars!)
    expect(sous).toHaveLength(2)
    expect(sous[1]!.barre.segments.map((s) => s.cell.resource)).toEqual(['beta', 'gamma', 'delta', 'epsilon'])
  })

  it('Courbe : sélectionner 3 Cellules puis Ajouter appelle une seule opération, une série par Cellule', () => {
    const etat = { spec: specVide('line') }
    const compteur = { appels: 0 }
    const env = envSimule(etat, compteur)
    const controleur = creerPanneauCourbe(env)
    const selection = controleur.selectionMultiple!
    expect(selection).toBeDefined()
    for (const id of ['acces', 'acces_velo', 'acces_mode']) selection.basculer(hit(id))
    expect(selection.nombre).toBe(3)
    expect(selection.ajouter()).toBe(true)
    expect(compteur.appels).toBe(1)
    expect(selection.nombre).toBe(0)
    expect(etat.spec.courbe?.axe).toBe('horizon')
    expect(etat.spec.courbe?.series.map((s) => s.cell)).toEqual([
      { resource: 'acces', coordinates: {} },
      { resource: 'acces_velo', coordinates: {} },
      { resource: 'acces_mode', coordinates: { mode: 'voiture' } },
    ])
  })

  it('Barres : la première Cellule retenue pose le verrou d’unité de la sélection en cours', () => {
    const etat = { spec: specVide('bar') }
    const env = envSimule(etat, { appels: 0 })
    const controleur = creerPanneauBarres(env)
    const selection = controleur.selectionMultiple!
    selection.basculer(hit('alpha'))
    expect(controleur.raisonIndisponible(ressource('autre'))).toContain('Unité différente')
    expect(selection.estSelectionnable(hit('autre'))).toBe(false)
    selection.basculer(hit('autre'))
    expect(selection.nombre).toBe(1)
    selection.basculer(hit('beta'))
    expect(selection.nombre).toBe(2)
  })
})

describe('Ajout multiple de segments dans le brouillon Barres (#1574)', () => {
  const seg = (resource: string) => segmentDe({ resource, coordinates: {} })
  it('ajouterBarreSegments crée une seule barre portant tous les segments, dans l’ordre', () => {
    const next = ajouterBarreSegments(barresVides(), [seg('a'), seg('b'), seg('c')])
    const sous = sousBarres(next)
    expect(sous).toHaveLength(1)
    expect(sous[0]!.barre.segments.map((s) => s.cell.resource)).toEqual(['a', 'b', 'c'])
  })
  it('empilerSegments et ajouterBarreSegmentsDansGroupe ajoutent tous les segments en une écriture', () => {
    const base = ajouterBarreSegments(barresVides(), [seg('a')])
    const barId = sousBarres(base)[0]!.barre.id!
    const empile = empilerSegments(base, barId, [seg('b'), seg('c')])
    expect(sousBarres(empile)[0]!.barre.segments.map((s) => s.cell.resource)).toEqual(['a', 'b', 'c'])
    expect(empilerSegment(base, barId, seg('b'))).toEqual(empilerSegments(base, barId, [seg('b')]))

    const groupeId = base.bars[0]!.id!
    const dansGroupe = ajouterBarreSegmentsDansGroupe(base, groupeId, [seg('d'), seg('e')])
    const sous = sousBarres(dansGroupe)
    expect(sous).toHaveLength(2)
    expect(sous[1]!.barre.segments.map((s) => s.cell.resource)).toEqual(['d', 'e'])
  })
  it('sans segment ou cible inconnue, la spec reste telle quelle', () => {
    const vide = barresVides()
    expect(ajouterBarreSegments(vide, [])).toBe(vide)
    expect(ajouterBarreSegmentsDansGroupe(vide, 'absent', [seg('a')])).toBe(vide)
    expect(empilerSegments(vide, 'absent', [seg('a')])).toBe(vide)
  })
})

describe('Valeurs d’une coordonnée en multi-sélection (#1574)', () => {
  it('Barres : cocher toutes les valeurs d’une coordonnée au détail puis Ajouter crée une barre de 4 segments', async () => {
    const w = monter('barres')
    await ligne(w, 'Accès aux équipements').find('.choix-donnees__item').trigger('click')
    await flushPromises()
    expect(w.find('[data-aide-multi]').text()).toContain('chacune devient un segment')

    // La valeur par défaut (15 min) est déjà sélectionnée ; Ctrl+clic ajoute
    // les trois autres à la sélection (#1578).
    const valeur = (texte: string) => w.findAll('.choix-donnees__valeur').find((b) => b.text() === texte)!
    expect(valeur('15 min').attributes('aria-pressed')).toBe('true')
    for (const texte of ['5 min', '10 min', '20 min']) {
      expect(valeur(texte).attributes('aria-pressed')).toBe('false')
      await valeur(texte).trigger('click', { ctrlKey: true })
    }
    for (const texte of ['5 min', '10 min', '15 min', '20 min']) {
      expect(valeur(texte).attributes('aria-pressed')).toBe('true')
    }
    const ajouter = w.findAll('.choix-donnees__detail-actions button').find((b) => b.text() === 'Ajouter 4 segments')
    expect(ajouter, 'bouton Ajouter 4 segments').toBeTruthy()
    await ajouter!.trigger('click')
    await flushPromises()

    const spec = await valider(w)
    const sous = sousBarres(spec.bars!)
    expect(sous).toHaveLength(1)
    expect(sous[0]!.barre.segments.map((s) => s.cell)).toEqual([
      { resource: 'acces', coordinates: { horizon: '5' } },
      { resource: 'acces', coordinates: { horizon: '10' } },
      { resource: 'acces', coordinates: { horizon: '15' } },
      { resource: 'acces', coordinates: { horizon: '20' } },
    ])
  })

  it('Barres : une seule valeur cochée au détail garde le libellé et le résultat d’aujourd’hui', async () => {
    const w = monter('barres')
    await ligne(w, 'Accès aux équipements').find('.choix-donnees__item').trigger('click')
    await flushPromises()
    const ajouter = w.findAll('.choix-donnees__detail-actions button').find((b) => b.text() === 'Ajouter')
    expect(ajouter).toBeTruthy()
    await ajouter!.trigger('click')
    await flushPromises()
    const spec = await valider(w)
    expect(sousBarres(spec.bars!)[0]!.barre.segments.map((s) => s.cell)).toEqual([
      { resource: 'acces', coordinates: { horizon: '15' } },
    ])
  })

  it('les valeurs retenues suivent l’ordre déclaré et le produit des coordonnées fait les Cellules', () => {
    const declarees = [
      { name: 'mode', values: [{ value: 'a' }, { value: 'b' }] },
      { name: 'annee', values: [{ value: '2021' }, { value: '2022' }] },
    ]
    // Clic sur 2022 puis 2021 : l'ordre retenu reste l'ordre déclaré.
    const annees = basculerValeurDeclaree(['2021'], declarees[1]!.values, '2022')
    expect(annees).toEqual(['2021', '2022'])
    expect(basculerValeurDeclaree(annees, declarees[1]!.values, '2021')).toEqual(['2022'])
    expect(cellulesCombinees('x', ['mode', 'annee'], declarees, { mode: ['b'], annee: ['2021', '2022'] })).toEqual([
      { resource: 'x', coordinates: { mode: 'b', annee: '2021' } },
      { resource: 'x', coordinates: { mode: 'b', annee: '2022' } },
    ])
    expect(cellulesCombinees('x', ['mode', 'annee'], declarees, { mode: ['b'], annee: [] })).toEqual([])
    expect(cellulesCombinees('x', [], [], {})).toEqual([{ resource: 'x', coordinates: {} }])
  })

  it('Barres : la cible « groupe » reçoit une seule sous-barre portant les Cellules retenues', () => {
    const etat = { spec: specVide('bar') }
    etat.spec.bars = ajouterBarre(barresVides(), segmentDe({ resource: 'alpha', coordinates: {} }))
    const groupeId = etat.spec.bars.bars[0]!.id!
    const env = envSimule(etat, { appels: 0 })
    const controleur = creerPanneauBarres(env)
    controleur.definirCibleBarre({ kind: 'groupe', groupeId })
    for (const id of ['beta', 'gamma']) controleur.selectionMultiple!.basculer(hit(id))
    expect(controleur.selectionMultiple!.libelleAjouter()).toBe('Ajouter 2 segments dans le groupe')
    controleur.selectionMultiple!.ajouter()
    const sous = sousBarres(etat.spec.bars!)
    expect(sous).toHaveLength(2)
    expect(sous[1]!.barre.segments.map((s) => s.cell.resource)).toEqual(['beta', 'gamma'])
    expect(sous[1]!.indexGroupe).toBe(0)
  })
})

describe('Revue standards (#1574)', () => {
  it('un seul chemin d’ajout et un seul libellé compté par panneau, état multi-valeurs partagé', () => {
    const lire = (chemin: string) => readFileSync(resolve(process.cwd(), 'src/cahier/figure', chemin), 'utf8')
    const barres = lire('barres/PanneauBarres.vue')
    const courbe = lire('courbe/PanneauCourbe.vue')
    const outils = lire('panneaux/outils.ts')
    for (const [nom, source] of [['Barres', barres], ['Courbe', courbe]] as const) {
      expect(source, `${nom} : un seul ajouterCellules`).toMatch(/^ {2}function ajouterCellules\(/m)
      expect(source.match(/function ajouterCellules\(/g), `${nom} : ajouterCellules défini une fois`).toHaveLength(1)
      expect(source.match(/function libelleAjout\(/g), `${nom} : libelleAjout défini une fois`).toHaveLength(1)
      expect(source, `${nom} : état multi-valeurs partagé`).toContain('creerValeursDetailMulti(')
      expect(source, `${nom} : pas de copie du détail multi-valeurs`).not.toContain('draftMulti')
    }
    expect(barres, 'Barres : un seul libellé d’ajout').not.toContain('libelleAjoutSelection')
    expect(outils, 'outils : plus de second wrapper d’unité').not.toContain('uniteDeCellule')
    expect(outils, 'outils : détail multi-valeurs défini une fois').toMatch(/export function creerValeursDetailMulti\(/)
    expect(lire('core/unite.ts').match(/export function uniteIndicateur\(/g)).toHaveLength(1)
    expect(lire('barres/brouillon.ts')).not.toContain('function uniteIndicateur(')
  })

  it('verrouUniteEffectif choisit le verrou de la figure, sinon celui de la sélection, sinon figure vide', () => {
    expect(verrouUniteEffectif({
      aDesElementsFigure: true, uniteFigure: '%', aUneSelection: true, uniteSelection: 'ans',
    })).toEqual({ verrou: '%', figureVide: false })
    expect(verrouUniteEffectif({
      aDesElementsFigure: false, uniteFigure: null, aUneSelection: true, uniteSelection: 'ans',
    })).toEqual({ verrou: 'ans', figureVide: false })
    expect(verrouUniteEffectif({
      aDesElementsFigure: false, uniteFigure: null, aUneSelection: false, uniteSelection: null,
    })).toEqual({ verrou: null, figureVide: true })
  })

  it('creerValeursDetailMulti : initialise, bascule en ordre déclaré, définit, retire et vide', () => {
    const valeurs = creerValeursDetailMulti()
    const ressourceDetail = ressource('acces_mode')
    valeurs.initialiser(ressourceDetail, { mode: 'voiture', horizon: '15' })
    expect(valeurs.valeursChoisies('mode')).toEqual(['voiture'])
    expect(valeurs.valeursChoisies('horizon')).toEqual(['15'])
    const horizons = ressourceDetail.cellule!.coordinates.find((c) => c.name === 'horizon')!.values
    valeurs.basculer('horizon', '10', horizons)
    expect(valeurs.valeursChoisies('horizon')).toEqual(['10', '15'])
    valeurs.definir('mode', ['marche'])
    expect(valeurs.valeursChoisies('mode')).toEqual(['marche'])
    valeurs.retirer('horizon')
    expect(valeurs.definie('horizon')).toBe(false)
    expect(valeurs.valeursChoisies('horizon')).toEqual([])
    valeurs.vider()
    expect(valeurs.choisies()).toEqual({})
  })

  it('Barres : le libellé compté précède le verbe sur les trois cibles, détail comme sélection', () => {
    const etat = { spec: specVide('bar') }
    etat.spec.bars = ajouterBarre(barresVides(), segmentDe({ resource: 'alpha', coordinates: {} }))
    const env = envSimule(etat, { appels: 0 })
    const controleur = creerPanneauBarres(env)
    const selection = controleur.selectionMultiple!
    for (const id of ['beta', 'gamma', 'delta']) selection.basculer(hit(id))
    expect(selection.libelleAjouter()).toBe('Ajouter 3 segments')
    const barId = sousBarres(etat.spec.bars!)[0]!.barre.id!
    controleur.definirCibleBarre({ kind: 'segment', barId })
    expect(selection.libelleAjouter()).toBe('Empiler 3 segments')
    const groupeId = etat.spec.bars.bars[0]!.id!
    controleur.definirCibleBarre({ kind: 'groupe', groupeId })
    expect(selection.libelleAjouter()).toBe('Ajouter 3 segments dans le groupe')
  })
})

describe('C1 : aucune bascule désactivée sans raison (#1574)', () => {
  it('Barres : une ressource sans valeur par défaut reste ajoutable au détail ; la bascule dit pourquoi elle attend', async () => {
    const w = monter('barres')
    const row = ligne(w, 'Sans défaut')
    const principal = row.find('.choix-donnees__item')
    const toggle = row.find('[data-selection-multiple]')
    expect(principal.attributes('disabled')).toBeUndefined()
    expect(toggle.attributes('disabled')).toBeDefined()
    expect(principal.text()).toContain(FIGURE_SELECTION_DETAIL_INCOMPLET_TEXT)
    expect(toggle.attributes('title')).toBe(FIGURE_SELECTION_DETAIL_INCOMPLET_TEXT)

    // L'addition simple par le détail fonctionne toujours.
    await principal.trigger('click')
    await flushPromises()
    await w.findAll('.choix-donnees__valeur').find((b) => b.text() === 'Choix A')!.trigger('click')
    expect(w.findAll('.choix-donnees__detail-actions button').find((b) => b.text() === 'Ajouter')).toBeTruthy()
    await w.findAll('.choix-donnees__detail-actions button').find((b) => b.text() === 'Ajouter')!.trigger('click')
    await flushPromises()
    const spec = await valider(w)
    expect(sousBarres(spec.bars!)[0]!.barre.segments.map((s) => s.cell)).toEqual([
      { resource: 'sans_defaut', coordinates: { detail: 'a' } },
    ])
  })

  it('Barres : la bascule d’une ressource sans défaut expose sa raison dans le panneau (#1574)', () => {
    const etat = { spec: specVide('bar') }
    const env = envSimule(etat, { appels: 0 })
    const controleur = creerPanneauBarres(env)
    const selection = controleur.selectionMultiple!
    const sansDefaut = hit('sans_defaut')
    expect(selection.estSelectionnable(sansDefaut)).toBe(false)
    expect(selection.raisonNonSelectionnable(sansDefaut)).toBe(FIGURE_SELECTION_DETAIL_INCOMPLET_TEXT)
    selection.basculer(sansDefaut)
    expect(selection.nombre).toBe(0)
  })

  it('Courbe : une ressource à deux coordonnées sur figure vide dit que l’axe reste à désigner, puis se sélectionne', async () => {
    const w = monter('courbe')
    const row = ligne(w, 'Accès par mode')
    const principal = row.find('.choix-donnees__item')
    const toggle = row.find('[data-selection-multiple]')
    expect(principal.attributes('disabled')).toBeUndefined()
    expect(toggle.attributes('disabled')).toBeDefined()
    expect(principal.text()).toContain(FIGURE_COURBE_AXE_AIDE_TEXT)
    expect(toggle.attributes('title')).toBe(FIGURE_COURBE_AXE_AIDE_TEXT)

    // Le détail désigne l'axe ; la bascule devient disponible et l'ajout multiple marche.
    await principal.trigger('click')
    await flushPromises()
    await w.find('[data-choisir-axe="horizon"]').trigger('click')
    await flushPromises()
    const toggleApres = ligne(w, 'Accès par mode').find('[data-selection-multiple]')
    expect(toggleApres.attributes('disabled')).toBeUndefined()
    await toggleApres.trigger('click')
    await flushPromises()
    expect(w.find('[data-selection-multiple-barre]').text()).toContain('1 indicateur sélectionné')
    await ajouterSelection(w)
    const spec = await valider(w)
    expect(spec.courbe?.axe).toBe('horizon')
    expect(spec.courbe?.series.map((s) => s.cell)).toEqual([
      { resource: 'acces_mode', coordinates: { mode: 'voiture' } },
    ])
  })
})

describe('C2 : une sélection en attente n’est jamais vidée par une action étrangère (#1574)', () => {
  it('Barres : reinitialiserDetail et entrerMarque conservent la sélection ; seul un ajout la vide', () => {
    const etat = { spec: specVide('bar') }
    const env = envSimule(etat, { appels: 0 })
    const controleur = creerPanneauBarres(env)
    const selection = controleur.selectionMultiple!
    selection.basculer(hit('alpha'))
    selection.basculer(hit('beta'))
    controleur.reinitialiserDetail?.()
    expect(selection.nombre).toBe(2)
    expect(selection.cellules.map((c) => c.resource)).toEqual(['alpha', 'beta'])
    controleur.entrerMarque(FIGURE_PREREGLAGES.find((p) => p.id === 'barres')!)
    expect(selection.nombre).toBe(2)
    expect(selection.ajouter()).toBe(true)
    expect(selection.nombre).toBe(0)
  })

  it('Courbe : reinitialiserDetail et changement de cible conservent la sélection en attente', () => {
    const etat = { spec: specVide('line') }
    const env = envSimule(etat, { appels: 0 })
    const controleur = creerPanneauCourbe(env)
    const selection = controleur.selectionMultiple!
    selection.basculer(hit('acces'))
    selection.basculer(hit('acces_velo'))
    controleur.reinitialiserDetail?.()
    expect(selection.nombre).toBe(2)
    controleur.definirCibleCourbe({ kind: 'cellule', serieId: 's1' })
    expect(selection.nombre).toBe(2)
    controleur.entrerMarque(FIGURE_PREREGLAGES.find((p) => p.id === 'courbe')!)
    expect(selection.nombre).toBe(2)
  })

  it('retirerChoix : entrée absente sans effet, ordre des autres ticks conservé', () => {
    const etat = { spec: specVide('bar') }
    const env = envSimule(etat, { appels: 0 })
    const controleur = creerPanneauBarres(env)
    const selection = controleur.selectionMultiple!
    selection.basculer(hit('alpha'))
    selection.basculer(hit('beta'))
    selection.basculer(hit('gamma'))
    selection.basculer(hit('delta'))

    selection.retirerChoix(hit('epsilon'))
    expect(selection.cellules.map((c) => c.resource)).toEqual(['alpha', 'beta', 'gamma', 'delta'])

    selection.retirerChoix(hit('beta'))
    expect(selection.cellules.map((c) => c.resource)).toEqual(['alpha', 'gamma', 'delta'])
    expect(selection.nombre).toBe(3)
  })

  it('mode remplacement Courbe (sélection masquée) : Valider commet quand même les ticks en attente', async () => {
    const w = monter('courbe')
    await basculer(w, 'Accès aux équipements')
    await ajouterSelection(w)

    // Un tick en attente, puis entrée en mode remplacement d'une série :
    // la sélection multiple est masquée par l'hôte, pas vidée (#1574 C2).
    await basculer(w, 'Accès à vélo')
    expect(w.find('[data-selection-multiple-barre]').text()).toContain('1 indicateur sélectionné')
    const changer = w.find('[data-changer-cellule]')
    expect(changer.exists(), 'bouton Changer l’indicateur').toBe(true)
    await changer.trigger('click')
    await flushPromises()
    expect(w.find('[data-selection-multiple-barre]').exists()).toBe(false)

    // Valider commet le tick en attente dans la cible active (le remplacement).
    const spec = await valider(w)
    expect(spec.courbe?.series.map((s) => s.cell)).toEqual([
      { resource: 'acces_velo', coordinates: {} },
    ])
  })

  it('mode remplacement Courbe avec DEUX ticks en attente : Valider refuse lisiblement, sans lever ni perdre', async () => {
    const w = monter('courbe')
    await basculer(w, 'Accès aux équipements')
    await ajouterSelection(w)

    await basculer(w, 'Accès à vélo')
    await basculer(w, 'Accès par mode')
    expect(w.find('[data-selection-multiple-barre]').text()).toContain('2 indicateurs sélectionnés')
    await w.find('[data-changer-cellule]').trigger('click')
    await flushPromises()
    expect(w.find('[data-selection-multiple-barre]').exists()).toBe(false)

    const boutonValider = w.findAll('button').find((b) => b.text().trim() === 'Valider')!
    await boutonValider.trigger('click')
    await flushPromises()

    // Aucun sauvetage, aucun lever : le dialogue reste ouvert avec le refus affiché.
    expect(w.emitted('save')).toBeUndefined()
    const refus = w.find('[data-refus-ajout]')
    expect(refus.exists(), 'message de refus visible').toBe(true)
    expect(refus.text()).toBe(FIGURE_COURBE_REMPLACEMENT_REFUSE_TEXT)

    // Compléter le remplacement par le détail (un seul indicateur) puis Valider :
    // le remplacement s'applique, la cible repasse à « nouvelle » et l'autre
    // tick en attente entre comme série neuve — rien n'a été perdu.
    await ligne(w, 'Accès à vélo').find('.choix-donnees__item').trigger('click')
    await flushPromises()
    const spec = await valider(w)
    expect(spec.courbe?.series.map((s) => s.cell.resource))
      .toEqual(['acces_velo', 'acces_mode'])
  })
})

describe('C4 : l’identité de sélection est la Cellule, jamais la recherche (#1574)', () => {
  it('deux recherches différentes sur la même ligne désignent le même choix (pas de doublon)', () => {
    const etat = { spec: specVide('bar') }
    const env = envSimule(etat, { appels: 0 })
    const controleur = creerPanneauBarres(env)
    const selection = controleur.selectionMultiple!
    const sansRecherche = hit('acces_mode')
    const avecPreselect = {
      resource: ressource('acces_mode'),
      preselect: { coordinate: 'mode', value: 'voiture' },
    }
    selection.basculer(sansRecherche)
    expect(selection.nombre).toBe(1)
    expect(selection.estSelectionne(avecPreselect)).toBe(true)
    selection.basculer(avecPreselect)
    expect(selection.nombre).toBe(0)
    selection.basculer(avecPreselect)
    expect(selection.nombre).toBe(1)
  })

  it('vider la recherche garde la ligne sélectionnée et l’ajout n’a qu’une Cellule', async () => {
    const w = monter('barres')
    const recherche = w.find('.choix-donnees__recherche input')
    await recherche.setValue('Voiture')
    await flushPromises()
    const row = ligne(w, 'Accès par mode')
    const toggle = row.find('[data-selection-multiple]')
    await toggle.trigger('click')
    await flushPromises()
    expect(w.find('[data-selection-multiple-barre]').text()).toContain('1 indicateur sélectionné')

    await recherche.setValue('')
    await flushPromises()
    const rowApres = ligne(w, 'Accès par mode')
    expect(rowApres.find('[data-selection-multiple]').attributes('aria-pressed')).toBe('true')
    expect(w.find('[data-selection-multiple-barre]').text()).toContain('1 indicateur sélectionné')

    await ajouterSelection(w)
    const spec = await valider(w)
    const sous = sousBarres(spec.bars!)
    expect(sous).toHaveLength(1)
    expect(sous[0]!.barre.segments.map((s) => s.cell)).toEqual([
      { resource: 'acces_mode', coordinates: { mode: 'voiture', horizon: '15' } },
    ])
  })

  it('la Cellule résolue à la bascule (présélection non par défaut) est celle ajoutée, nommée avec sa valeur', async () => {
    const w = monter('barres')
    const recherche = w.find('.choix-donnees__recherche input')
    await recherche.setValue('20 min')
    await flushPromises()
    const row = ligne(w, 'Accès par mode')
    await row.find('[data-selection-multiple]').trigger('click')
    await flushPromises()

    // Le compte et l'infobulle nomment la Cellule retenue avec sa valeur, pas seulement la ressource.
    const barre = w.find('[data-selection-multiple-barre]')
    expect(barre.text()).toContain('1 indicateur sélectionné')
    expect(barre.text()).toContain('20 min')
    expect(barre.attributes('title')).toContain('Accès par mode')
    expect(barre.attributes('title')).toContain('20 min')
    expect(ligne(w, 'Accès par mode').find('[data-selection-multiple]').attributes('aria-label')).toContain('20 min')

    await recherche.setValue('')
    await flushPromises()
    const rowApres = ligne(w, 'Accès par mode')
    const toggleApres = rowApres.find('[data-selection-multiple]')
    expect(toggleApres.attributes('aria-pressed')).toBe('true')
    expect(toggleApres.attributes('aria-label')).toContain('20 min')
    expect(w.find('[data-selection-multiple-barre]').text()).toContain('1 indicateur sélectionné')

    await ajouterSelection(w)
    const spec = await valider(w)
    const sous = sousBarres(spec.bars!)
    expect(sous).toHaveLength(1)
    expect(sous[0]!.barre.segments.map((s) => s.cell)).toEqual([
      { resource: 'acces_mode', coordinates: { mode: 'voiture', horizon: '20' } },
    ])
  })

  it('la Cellule retenue est figée à la bascule ; décocher la ligne retire la Cellule de sa ressource', async () => {
    const w = monter('barres')
    const recherche = w.find('.choix-donnees__recherche input')
    await recherche.setValue('20 min')
    await flushPromises()
    await ligne(w, 'Accès par mode').find('[data-selection-multiple]').trigger('click')
    await flushPromises()
    expect(w.find('[data-selection-multiple-barre]').exists()).toBe(true)

    await recherche.setValue('')
    await flushPromises()
    const toggle = ligne(w, 'Accès par mode').find('[data-selection-multiple]')
    expect(toggle.attributes('aria-pressed')).toBe('true')
    await toggle.trigger('click')
    await flushPromises()
    expect(w.find('[data-selection-multiple-barre]').exists()).toBe(false)
    expect(ligne(w, 'Accès par mode').find('[data-selection-multiple]').attributes('aria-pressed')).toBe('false')
  })

  it('un choix déjà retenu se décoche par sa ressource, même depuis une autre présélection', () => {
    const etat = { spec: specVide('bar') }
    const env = envSimule(etat, { appels: 0 })
    const controleur = creerPanneauBarres(env)
    const selection = controleur.selectionMultiple!
    const preselect20 = { resource: ressource('acces_mode'), preselect: { coordinate: 'horizon', value: '20' } }
    const preselect10 = { resource: ressource('acces_mode'), preselect: { coordinate: 'horizon', value: '10' } }
    selection.basculer(preselect20)
    expect(selection.cellules).toEqual([
      { resource: 'acces_mode', coordinates: { mode: 'voiture', horizon: '20' } },
    ])
    expect(selection.estSelectionne(preselect10)).toBe(true)
    expect(selection.cellules).toEqual([
      { resource: 'acces_mode', coordinates: { mode: 'voiture', horizon: '20' } },
    ])
    selection.basculer(preselect10)
    expect(selection.nombre).toBe(0)
  })
})

/* ------------------------------------------------------------ hôte simulé des panneaux */

function envSimule(etat: { spec: CahierFigureSpec }, compteur: { appels: number }): EnvironnementPanneau {
  return {
    conditionsDuCahier: () => LISTE_CONDITIONS_VIDE,
    discovery: () => discovery,
    reference: () => [],
    territoire: () => null,
    targetEncoding: () => null,
    brouillonActif: () => etat.spec,
    selectedResourceId: () => null,
    setSelectedResourceId: () => {},
    selectedResource: () => null,
    draftCoords: () => ({}),
    setDraftCoords: () => {},
    detailFiltersReset: () => {},
    activeEncoding: () => null,
    setActiveEncoding: () => {},
    onglet: () => 'donnees',
    setOnglet: () => {},
    niveauActif: () => etat.spec.rows.level,
    requiredEncodings: () => [],
    encodagesActifs: () => etat.spec.encodings,
    celluleValide: () => true,
    etatEncodage: () => '',
    resumeFiltre: () => '',
    draftFiltre: () => ({ conditions: {}, expression: '', auto: true }),
    setDraftFiltre: () => {},
    appliquerAuBrouillon: (operation) => {
      compteur.appels += 1
      etat.spec = operation(etat.spec)
    },
    resetDetail: () => {},
    selectEncoding: () => {},
    nextEncoding: () => null,
    nextRequiredEmpty: () => null,
    applyCurrentToEncoding: () => false,
    chargerEncodageDansDetail: () => {},
    isPhone: () => false,
    setMobileStep: () => {},
  }
}
