import { LISTE_CONDITIONS_VIDE } from '@/cahier/conditions/listeCahier'
/**
 * Le modèle de sélection « façon bureau » (#1578) : une seule implémentation
 * partagée par le catalogue, les valeurs d'une coordonnée et la toile des
 * segments de Barres. Couvre chaque règle sur le modèle partagé, les listes
 * du dialogue et la toile, et le bouton de figure unique de la boîte à outils.
 */
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'

import DataChooser from '@/cahier/figure/DataChooser.vue'
import BarresCanvas from '@/cahier/figure/barres/BarresCanvas.vue'
import { creerPanneauBarres } from '@/cahier/figure/barres/PanneauBarres.vue'
import { barresVides } from '@/cahier/figure/barres/brouillon'
import { sousBarres } from '@/cahier/figure/barres/types'
import { FIGURE_ANNEAU_AJOUT_REFUSE_TEXT } from '@/cahier/content'
import { figurePourPrereglage, FIGURE_PREREGLAGES } from '@/cahier/figure/prereglages'
import { creerSelectionCles, creerValeursDetailMulti, SANS_MODIFS } from '@/cahier/figure/panneaux'
import type { ChoixRessource, EnvironnementPanneau } from '@/cahier/figure/panneaux'
import type { FigureDiscoveryResource } from '@/cahier/figure/discovery'
import type { CahierFigureSpec } from '@/cahier/figure/types'
import type {
  FigureBarGroupModel, FigureBarModel, FigureBarSegmentModel, FigureBarsModel, FigureBarsSpec,
} from '@/cahier/figure/barres/types'

const mounted: Array<ReturnType<typeof mount>> = []
beforeEach(() => {
  vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener() {}, removeEventListener() {} }))
})
afterEach(() => {
  for (const wrapper of mounted.splice(0)) wrapper.unmount()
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
  { resource_id: 'autre', theme_id: 'demographie', label: 'Autre unité', unit: 'ans', allowed_levels: ['commune'], cellule: { coordinates: [], default_point: {} } },
  {
    resource_id: 'acces', theme_id: 'mobilite', label: 'Accès aux équipements', unit: '%', allowed_levels: ['commune'],
    cellule: { coordinates: [{ name: 'horizon', label: 'Durée', values: HORIZONS }], default_point: { horizon: '15' } },
  },
] as unknown as FigureDiscoveryResource[]

function ressource(id: string): FigureDiscoveryResource {
  const trouve = discovery.find((r) => r.resource_id === id)
  if (!trouve) throw new Error(`ressource ${id}`)
  return trouve
}
function hit(id: string): ChoixRessource { return { resource: ressource(id) } }

function specBarresVide(): CahierFigureSpec {
  return {
    prereglage: 'barres', mark: 'bar', rows: { kind: 'level', level: 'commune' },
    encodings: { colour: { kind: 'source', par: 'cellule' } },
    display: { points: false },
    texts: {}, bars: barresVides(),
  }
}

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

function monterChoix(props: Record<string, unknown> = {}) {
  const wrapper = mount(DataChooser, {
    props: {
      open: true, discovery, loading: false, error: null, level: 'commune', spec: null,
      targetEncoding: null, prereglages: [FIGURE_PREREGLAGES.find((p) => p.id === 'barres')!],
      reference: [], territoire: null, ...props,
    },
    attachTo: document.body,
  })
  mounted.push(wrapper)
  return wrapper
}

/** Fake timers limités à setTimeout/clearTimeout : le double-clic différé, sans gêner les microtâches Vue. */
async function avecTempsFictifs<T>(fn: () => Promise<T>): Promise<T> {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
  try { return await fn() } finally { vi.useRealTimers() }
}

function ligne(wrapper: ReturnType<typeof monterChoix>, label: string) {
  const li = wrapper.findAll('li.choix-donnees__ligne')
    .find((row) => row.find('.choix-donnees__item-label').text().includes(label))
  expect(li, `ligne ${label}`).toBeTruthy()
  return li!
}
function selectionBarre(wrapper: ReturnType<typeof monterChoix>) {
  return wrapper.find('[data-selection-multiple-barre]')
}
async function valider(wrapper: ReturnType<typeof monterChoix>): Promise<CahierFigureSpec> {
  const bouton = wrapper.findAll('button').find((b) => b.text().trim() === 'Valider')
  expect(bouton, 'bouton Valider').toBeTruthy()
  await bouton!.trigger('click')
  await flushPromises()
  const events = wrapper.emitted('save')
  expect(events?.length, 'save émis').toBeTruthy()
  return events![events!.length - 1]![0] as CahierFigureSpec
}

/* ------------------------------------------------------------ modèle partagé */

describe('Modèle de sélection partagé — catalogue (#1578)', () => {
  function creerSelection() {
    const etat = { spec: specBarresVide() }
    const compteur = { appels: 0 }
    const controleur = creerPanneauBarres(envSimule(etat, compteur))
    return { selection: controleur.selectionMultiple!, etat, compteur }
  }
  const ordreCatalogue = (): ChoixRessource[] => [
    hit('alpha'), hit('autre'), hit('beta'), hit('gamma'),
  ]

  it('un clic sélectionne l’élément seul, sans jamais ajouter au brouillon', () => {
    const { selection, etat, compteur } = creerSelection()
    selection.clic(hit('alpha'), SANS_MODIFS, ordreCatalogue())
    expect(selection.nombre).toBe(1)
    expect(selection.cellules).toEqual([{ resource: 'alpha', coordinates: {} }])
    expect(compteur.appels).toBe(0)
    expect(etat.spec.bars).toEqual(barresVides())
  })

  it('Ctrl/Cmd + clic ajoute, puis retire un élément de la sélection', () => {
    const { selection } = creerSelection()
    selection.clic(hit('alpha'), SANS_MODIFS, ordreCatalogue())
    selection.clic(hit('beta'), { ctrl: true }, ordreCatalogue())
    selection.clic(hit('gamma'), { ctrl: true }, ordreCatalogue())
    expect(selection.nombre).toBe(3)
    expect(selection.cellules.map((c) => c.resource)).toEqual(['alpha', 'beta', 'gamma'])
    selection.clic(hit('beta'), { ctrl: true }, ordreCatalogue())
    expect(selection.nombre).toBe(2)
    expect(selection.cellules.map((c) => c.resource)).toEqual(['alpha', 'gamma'])
  })

  it('Maj + clic remplit de l’ancre au cliqué dans l’ordre, en sautant les inéligibles', () => {
    const { selection } = creerSelection()
    // L'ancre alpha fixe l'unité « % » : « autre » (ans) est inéligible au milieu de la plage.
    selection.clic(hit('alpha'), SANS_MODIFS, ordreCatalogue())
    selection.clic(hit('gamma'), { shift: true }, ordreCatalogue())
    expect(selection.nombre).toBe(3)
    expect(selection.cellules.map((c) => c.resource)).toEqual(['alpha', 'beta', 'gamma'])
    expect(selection.estSelectionne(hit('autre'))).toBe(false)
  })

  it('un clic sur un autre élément remplace la sélection ; cliquer ailleurs la vide', () => {
    const { selection } = creerSelection()
    selection.clic(hit('alpha'), SANS_MODIFS, ordreCatalogue())
    selection.clic(hit('beta'), { ctrl: true }, ordreCatalogue())
    // Cliquer un membre déjà sélectionné réduit la sélection multiple à lui.
    selection.clic(hit('beta'), SANS_MODIFS, ordreCatalogue())
    expect(selection.nombre).toBe(1)
    expect(selection.cellules.map((c) => c.resource)).toEqual(['beta'])
    // Cliquer un autre élément remplace la sélection.
    selection.clic(hit('gamma'), SANS_MODIFS, ordreCatalogue())
    expect(selection.nombre).toBe(1)
    expect(selection.cellules.map((c) => c.resource)).toEqual(['gamma'])

    // Remplacer par une autre unité reste possible : l'ancienne sélection est vidée d'abord.
    selection.clic(hit('autre'), SANS_MODIFS, ordreCatalogue())
    expect(selection.nombre).toBe(1)
    expect(selection.cellules.map((c) => c.resource)).toEqual(['autre'])

    selection.clicAilleurs()
    expect(selection.nombre).toBe(0)
  })

  it('Entrée commet la sélection en UN changement du brouillon et la vide', () => {
    const { selection, etat, compteur } = creerSelection()
    selection.clic(hit('alpha'), SANS_MODIFS, ordreCatalogue())
    selection.clic(hit('beta'), { ctrl: true }, ordreCatalogue())
    expect(selection.touche(hit('alpha'), 'Enter', ordreCatalogue())).toBe(true)
    expect(compteur.appels).toBe(1)
    expect(selection.nombre).toBe(0)
    const sous = sousBarres(etat.spec.bars!)
    expect(sous).toHaveLength(1)
    expect(sous[0]!.barre.segments.map((s) => s.cell.resource)).toEqual(['alpha', 'beta'])
  })

  it('double-clic commet la sélection entière, ou l’élément seul s’il n’était pas sélectionné', () => {
    const { selection, etat, compteur } = creerSelection()
    selection.clic(hit('alpha'), SANS_MODIFS, ordreCatalogue())
    selection.clic(hit('beta'), { ctrl: true }, ordreCatalogue())
    expect(selection.doubleClic(hit('beta'))).toBe(true)
    expect(compteur.appels).toBe(1)
    expect(sousBarres(etat.spec.bars!)[0]!.barre.segments.map((s) => s.cell.resource))
      .toEqual(['alpha', 'beta'])

    const second = creerSelection()
    expect(second.selection.doubleClic(hit('gamma'))).toBe(true)
    expect(second.compteur.appels).toBe(1)
    expect(sousBarres(second.etat.spec.bars!)[0]!.barre.segments.map((s) => s.cell.resource))
      .toEqual(['gamma'])
  })

  it('clavier : Espace bascule, Maj+Bas/Haut étend depuis l’ancre', () => {
    const { selection } = creerSelection()
    expect(selection.touche(hit('alpha'), ' ', ordreCatalogue())).toBe(true)
    expect(selection.nombre).toBe(1)
    expect(selection.touche(hit('alpha'), ' ', ordreCatalogue())).toBe(true)
    expect(selection.nombre).toBe(0)

    selection.clic(hit('alpha'), SANS_MODIFS, ordreCatalogue())
    expect(selection.touche(hit('alpha'), 'ArrowDown', ordreCatalogue(), { shift: true })).toBe(true)
    expect(selection.cellules.map((c) => c.resource)).toEqual(['alpha', 'beta'])
    expect(selection.touche(hit('beta'), 'ArrowDown', ordreCatalogue(), { shift: true })).toBe(true)
    expect(selection.cellules.map((c) => c.resource)).toEqual(['alpha', 'beta', 'gamma'])
    expect(selection.touche(hit('gamma'), 'ArrowUp', ordreCatalogue(), { shift: true })).toBe(true)
    expect(selection.cellules.map((c) => c.resource)).toEqual(['alpha', 'beta'])
  })

  it('retirer (modèle) : entrée absente sans effet, ordre des autres conservé', () => {
    const modele = creerSelectionCles(() => null)
    modele.basculer('a')
    modele.basculer('b')
    modele.basculer('c')
    expect(modele.cles).toEqual(['a', 'b', 'c'])
    modele.retirer('absent')
    expect(modele.cles).toEqual(['a', 'b', 'c'])
    modele.basculer('d')
    modele.retirer('b')
    expect(modele.cles).toEqual(['a', 'c', 'd'])
    expect(modele.ancre).toBe('d')
    modele.retirer('d')
    expect(modele.cles).toEqual(['a', 'c'])
    expect(modele.ancre).toBeNull()
  })

  it('tactile : la bascule (tick) ajoute puis retire de la sélection', () => {
    const { selection } = creerSelection()
    selection.basculer(hit('alpha'))
    expect(selection.nombre).toBe(1)
    selection.basculer(hit('beta'))
    expect(selection.nombre).toBe(2)
    selection.basculer(hit('alpha'))
    expect(selection.nombre).toBe(1)
    expect(selection.cellules.map((c) => c.resource)).toEqual(['beta'])
  })

  it('un élément inéligible n’entre jamais dans la sélection et montre sa raison', () => {
    const { selection } = creerSelection()
    selection.clic(hit('alpha'), SANS_MODIFS, ordreCatalogue())
    expect(selection.raisonNonSelectionnable(hit('autre'))).toContain('Unité différente')
    selection.basculer(hit('autre'))
    selection.clic(hit('autre'), { ctrl: true }, ordreCatalogue())
    expect(selection.estSelectionne(hit('autre'))).toBe(false)
    expect(selection.cellules.map((c) => c.resource)).toEqual(['alpha'])
  })

  it('le modèle partagé est bien celui de creerSelectionMultiple (pas de seconde copie)', () => {
    const lire = (chemin: string) => readFileSync(resolve(process.cwd(), 'src/cahier/figure', chemin), 'utf8')
    const outils = lire('panneaux/outils.ts')
    const selection = lire('panneaux/selection.ts')
    expect(outils.match(/creerModeleSelection</g)?.length).toBeGreaterThanOrEqual(3)
    expect(selection).toMatch(/export function creerModeleSelection</)
    expect(outils.match(/export function creerModeleSelection|function creerModeleSelection/g)).toBeNull()
    for (const [nom, source] of [
      ['BarresCanvas', lire('barres/BarresCanvas.vue')],
      ['PanneauBarres', lire('barres/PanneauBarres.vue')],
      ['PanneauCourbe', lire('courbe/PanneauCourbe.vue')],
    ] as const) {
      expect(source, `${nom} appelle le modèle partagé`).toMatch(/creerSelectionCles\(|creerCommandesValeursDetail\(/)
      expect(source, `${nom} ne recopie pas les règles de plage`).not.toContain('findIndex((candidat) => candidat')
    }
  })
})

describe('Modèle de sélection partagé — valeurs d’une coordonnée (#1578)', () => {
  const declarees = ressource('acces').cellule!.coordinates[0]!.values
  const ordre = declarees.map((v) => v.value)

  it('clic seul, Ctrl, Maj, remplacement et clic ailleurs', () => {
    const valeurs = creerValeursDetailMulti()
    valeurs.initialiser(ressource('acces'), {})
    expect(valeurs.valeursChoisies('horizon')).toEqual([])

    valeurs.clic('horizon', '10', SANS_MODIFS, declarees)
    expect(valeurs.valeursChoisies('horizon')).toEqual(['10'])
    expect(valeurs.valeursChoisies('horizon').every((v) => v === '10')).toBe(true)

    valeurs.clic('horizon', '20', { ctrl: true }, declarees)
    expect(valeurs.valeursChoisies('horizon')).toEqual(['10', '20'])
    valeurs.clic('horizon', '10', { ctrl: true }, declarees)
    expect(valeurs.valeursChoisies('horizon')).toEqual(['20'])

    // Clic simple sur 15 remplace la sélection et pose l'ancre.
    valeurs.clic('horizon', '15', SANS_MODIFS, declarees)
    expect(valeurs.valeursChoisies('horizon')).toEqual(['15'])

    // Maj depuis l'ancre 15 vers 5 : la plage dans l'ordre affiché.
    valeurs.clic('horizon', '5', { shift: true }, declarees, ordre)
    expect(valeurs.valeursChoisies('horizon')).toEqual(['5', '10', '15'])

    valeurs.viderSelection('horizon')
    expect(valeurs.valeursChoisies('horizon')).toEqual([])
  })

  it('Maj respecte l’ordre affiché fourni (une valeur filtrée hors liste n’entre pas)', () => {
    const valeurs = creerValeursDetailMulti()
    valeurs.initialiser(ressource('acces'), {})
    valeurs.clic('horizon', '10', SANS_MODIFS, declarees, ['10', '20'])
    valeurs.clic('horizon', '20', { shift: true }, declarees, ['10', '20'])
    expect(valeurs.valeursChoisies('horizon')).toEqual(['10', '20'])
  })

  it('clavier et double-clic passent par le même modèle ; Entrée et double-clic commettent', () => {
    let appels = 0
    const valeurs = creerValeursDetailMulti({ commettre: () => { appels += 1; return true } })
    valeurs.initialiser(ressource('acces'), {})

    valeurs.touche('horizon', '10', ' ', declarees)
    expect(valeurs.valeursChoisies('horizon')).toEqual(['10'])
    // Depuis le focus 10, Maj+Bas étend à la valeur suivante dans l'ordre affiché.
    expect(valeurs.touche('horizon', '10', 'ArrowDown', declarees, ordre, { shift: true })).toBe(true)
    expect(valeurs.valeursChoisies('horizon')).toEqual(['10', '15'])
    expect(valeurs.touche('horizon', '15', 'ArrowDown', declarees, ordre, { shift: true })).toBe(true)
    expect(valeurs.valeursChoisies('horizon')).toEqual(['10', '15', '20'])

    expect(valeurs.touche('horizon', '10', 'Enter', declarees)).toBe(true)
    expect(appels).toBe(1)
    expect(valeurs.valeursChoisies('horizon')).toEqual([])

    expect(valeurs.doubleClic('horizon', '20', declarees)).toBe(true)
    expect(appels).toBe(2)
    expect(valeurs.valeursChoisies('horizon')).toEqual([])

    valeurs.basculer('horizon', '5', declarees)
    expect(valeurs.valeursChoisies('horizon')).toEqual(['5'])
    valeurs.basculer('horizon', '5', declarees)
    expect(valeurs.valeursChoisies('horizon')).toEqual([])
  })
})

/* ------------------------------------------------------------ dialogue : listes */

describe('DataChooser — sélection des lignes du catalogue (#1578)', () => {
  it('clic seul : une ligne seule sélectionnée, jamais ajoutée au brouillon', async () => {
    const w = monterChoix()
    await ligne(w, 'Alpha').find('.choix-donnees__item').trigger('click')
    await flushPromises()
    expect(selectionBarre(w).text()).toContain('1 indicateur sélectionné')
    expect(ligne(w, 'Alpha').find('[data-selection-multiple]').attributes('aria-pressed')).toBe('true')
    expect(w.findAll('[data-barre]')).toHaveLength(0)

    // Cliquer un autre élément remplace la sélection.
    await ligne(w, 'Beta').find('.choix-donnees__item').trigger('click')
    await flushPromises()
    expect(selectionBarre(w).text()).toContain('1 indicateur sélectionné')
    expect(ligne(w, 'Alpha').find('[data-selection-multiple]').attributes('aria-pressed')).toBe('false')
    expect(ligne(w, 'Beta').find('[data-selection-multiple]').attributes('aria-pressed')).toBe('true')
    expect(w.findAll('[data-barre]')).toHaveLength(0)
  })

  it('Ctrl+clic et Cmd/Meta+clic basculent dans la sélection', async () => {
    const w = monterChoix()
    await ligne(w, 'Alpha').find('.choix-donnees__item').trigger('click')
    await flushPromises()
    await ligne(w, 'Beta').find('.choix-donnees__item').trigger('click', { ctrlKey: true })
    await flushPromises()
    await ligne(w, 'Gamma').find('.choix-donnees__item').trigger('click', { metaKey: true })
    await flushPromises()
    expect(selectionBarre(w).text()).toContain('3 indicateurs sélectionnés')
    await ligne(w, 'Beta').find('.choix-donnees__item').trigger('click', { ctrlKey: true })
    await flushPromises()
    expect(selectionBarre(w).text()).toContain('2 indicateurs sélectionnés')
    expect(w.findAll('[data-barre]')).toHaveLength(0)
  })

  it('Maj+clic remplit la plage de l’ancre au cliqué dans l’ordre de la liste', async () => {
    const w = monterChoix()
    await ligne(w, 'Alpha').find('.choix-donnees__item').trigger('click')
    await flushPromises()
    // Ordre alphabétique affiché : Alpha, Beta, Delta, Gamma, puis les grisées.
    await ligne(w, 'Delta').find('.choix-donnees__item').trigger('click', { shiftKey: true })
    await flushPromises()
    expect(selectionBarre(w).text()).toContain('3 indicateurs sélectionnés')
    expect(ligne(w, 'Alpha').find('[data-selection-multiple]').attributes('aria-pressed')).toBe('true')
    expect(ligne(w, 'Beta').find('[data-selection-multiple]').attributes('aria-pressed')).toBe('true')
    expect(ligne(w, 'Delta').find('[data-selection-multiple]').attributes('aria-pressed')).toBe('true')
    expect(ligne(w, 'Gamma').find('[data-selection-multiple]').attributes('aria-pressed')).toBe('false')
    expect(w.findAll('[data-barre]')).toHaveLength(0)
  })

  it('double-clic commet la sélection en un changement ; Entrée de même', async () => {
    const w = monterChoix()
    await ligne(w, 'Alpha').find('.choix-donnees__item').trigger('click')
    await flushPromises()
    await ligne(w, 'Beta').find('.choix-donnees__item').trigger('click', { ctrlKey: true })
    await flushPromises()
    await ligne(w, 'Beta').find('.choix-donnees__item').trigger('dblclick')
    await flushPromises()
    expect(selectionBarre(w).exists()).toBe(false)
    const spec = await valider(w)
    const sous = sousBarres(spec.bars!)
    expect(sous).toHaveLength(1)
    expect(sous[0]!.barre.segments.map((s) => s.cell.resource)).toEqual(['alpha', 'beta'])

    const w2 = monterChoix()
    await ligne(w2, 'Gamma').find('.choix-donnees__item').trigger('click')
    await flushPromises()
    await ligne(w2, 'Delta').find('.choix-donnees__item').trigger('click', { ctrlKey: true })
    await flushPromises()
    await ligne(w2, 'Delta').find('.choix-donnees__item').trigger('keydown', { key: 'Enter' })
    await flushPromises()
    expect(selectionBarre(w2).exists()).toBe(false)
    const spec2 = await valider(w2)
    expect(sousBarres(spec2.bars!)[0]!.barre.segments.map((s) => s.cell.resource)).toEqual(['gamma', 'delta'])
  })

  it('Espace bascule, Maj+Haut/Bas étend, le tick tactile bascule aussi', async () => {
    const w = monterChoix()
    await ligne(w, 'Alpha').find('.choix-donnees__item').trigger('click')
    await flushPromises()
    await ligne(w, 'Beta').find('.choix-donnees__item').trigger('keydown', { key: ' ' })
    await flushPromises()
    expect(selectionBarre(w).text()).toContain('2 indicateurs sélectionnés')
    await ligne(w, 'Beta').find('.choix-donnees__item').trigger('keydown', { key: ' ' })
    await flushPromises()
    expect(selectionBarre(w).text()).toContain('1 indicateur sélectionné')
    expect(ligne(w, 'Alpha').find('[data-selection-multiple]').attributes('aria-pressed')).toBe('true')
    expect(ligne(w, 'Beta').find('[data-selection-multiple]').attributes('aria-pressed')).toBe('false')

    // Clic Alpha (ancre), puis Maj+Bas depuis Alpha étend au voisin éligible Beta.
    await ligne(w, 'Alpha').find('.choix-donnees__item').trigger('click')
    await flushPromises()
    await ligne(w, 'Alpha').find('.choix-donnees__item').trigger('keydown', { key: 'ArrowDown', shiftKey: true })
    await flushPromises()
    expect(selectionBarre(w).text()).toContain('2 indicateurs sélectionnés')
    expect(ligne(w, 'Beta').find('[data-selection-multiple]').attributes('aria-pressed')).toBe('true')

    const w2 = monterChoix()
    await ligne(w2, 'Alpha').find('[data-selection-multiple]').trigger('click')
    await flushPromises()
    expect(selectionBarre(w2).text()).toContain('1 indicateur sélectionné')
    await ligne(w2, 'Beta').find('[data-selection-multiple]').trigger('click')
    await flushPromises()
    expect(selectionBarre(w2).text()).toContain('2 indicateurs sélectionnés')
    await ligne(w2, 'Beta').find('[data-selection-multiple]').trigger('click')
    await flushPromises()
    expect(selectionBarre(w2).text()).toContain('1 indicateur sélectionné')
  })

  it('clic ailleurs sur la liste vide la sélection', async () => {
    const w = monterChoix()
    await ligne(w, 'Alpha').find('.choix-donnees__item').trigger('click')
    await flushPromises()
    expect(selectionBarre(w).exists()).toBe(true)
    await w.find('.choix-donnees__liste').trigger('click')
    await flushPromises()
    expect(selectionBarre(w).exists()).toBe(false)
    expect(ligne(w, 'Alpha').find('[data-selection-multiple]').attributes('aria-pressed')).toBe('false')
  })

  it('clic simple sur une autre unité : elle remplace la sélection et ouvre son détail (#1578)', async () => {
    const w = monterChoix()
    await ligne(w, 'Alpha').find('.choix-donnees__item').trigger('click')
    await flushPromises()
    expect(selectionBarre(w).text()).toContain('1 indicateur sélectionné')

    const autre = ligne(w, 'Autre unité').find('.choix-donnees__item')
    // La ligne reste cliquable pour remplacer ; le verrou d'unité ne grise que le multi-ajout.
    expect(autre.attributes('disabled')).toBeUndefined()
    expect(autre.text()).toContain('Unité différente')
    expect(ligne(w, 'Autre unité').find('[data-selection-multiple]').attributes('disabled')).toBeDefined()

    // Ctrl+clic reste jugé contre la sélection en cours : l'autre unité n'entre pas.
    await autre.trigger('click', { ctrlKey: true })
    await flushPromises()
    expect(selectionBarre(w).text()).toContain('1 indicateur sélectionné')
    expect(ligne(w, 'Alpha').find('[data-selection-multiple]').attributes('aria-pressed')).toBe('true')
    expect(ligne(w, 'Autre unité').find('[data-selection-multiple]').attributes('aria-pressed')).toBe('false')

    // Clic simple : la sélection est remplacée par cette seule autre unité, son détail s'ouvre.
    await autre.trigger('click')
    await flushPromises()
    expect(selectionBarre(w).text()).toContain('1 indicateur sélectionné')
    expect(ligne(w, 'Alpha').find('[data-selection-multiple]').attributes('aria-pressed')).toBe('false')
    expect(ligne(w, 'Autre unité').find('[data-selection-multiple]').attributes('aria-pressed')).toBe('true')
    expect(w.find('.choix-donnees__resultat-nom').text()).toContain('Autre unité')
    expect(w.findAll('[data-barre]')).toHaveLength(0)
  })

  it('séquence réelle clic, clic, double-clic : la sélection multiple n’est pas réduite et se commet (#1578)', () => avecTempsFictifs(async () => {
    const w = monterChoix()
    await ligne(w, 'Alpha').find('.choix-donnees__item').trigger('click')
    await flushPromises()
    await ligne(w, 'Beta').find('.choix-donnees__item').trigger('click', { ctrlKey: true })
    await flushPromises()
    expect(selectionBarre(w).text()).toContain('2 indicateurs sélectionnés')
    const beta = ligne(w, 'Beta').find('.choix-donnees__item')
    // Les deux clics d'un vrai double-clic ne réduisent pas la sélection multiple.
    await beta.trigger('click', { detail: 1 })
    await flushPromises()
    expect(selectionBarre(w).text()).toContain('2 indicateurs sélectionnés')
    await beta.trigger('click', { detail: 2 })
    await flushPromises()
    expect(selectionBarre(w).text()).toContain('2 indicateurs sélectionnés')
    await beta.trigger('dblclick')
    await flushPromises()
    expect(selectionBarre(w).exists()).toBe(false)
    // Le double-clic a annulé la réduction différée : elle ne se produit jamais.
    vi.advanceTimersByTime(500)
    await flushPromises()
    expect(selectionBarre(w).exists()).toBe(false)
    const spec = await valider(w)
    expect(sousBarres(spec.bars!)[0]!.barre.segments.map((s) => s.cell.resource)).toEqual(['alpha', 'beta'])
  }))

  it('clic simple sur un membre d’une sélection multiple la réduit à lui et ouvre son détail (#1578)', () => avecTempsFictifs(async () => {
    const w = monterChoix()
    await ligne(w, 'Alpha').find('.choix-donnees__item').trigger('click')
    await flushPromises()
    await ligne(w, 'Beta').find('.choix-donnees__item').trigger('click', { ctrlKey: true })
    await flushPromises()
    expect(selectionBarre(w).text()).toContain('2 indicateurs sélectionnés')
    await ligne(w, 'Beta').find('.choix-donnees__item').trigger('click')
    await flushPromises()
    // Avant la fenêtre de double-clic, la sélection multiple reste intacte.
    expect(selectionBarre(w).text()).toContain('2 indicateurs sélectionnés')
    vi.advanceTimersByTime(500)
    await flushPromises()
    expect(selectionBarre(w).text()).toContain('1 indicateur sélectionné')
    expect(ligne(w, 'Alpha').find('[data-selection-multiple]').attributes('aria-pressed')).toBe('false')
    expect(ligne(w, 'Beta').find('[data-selection-multiple]').attributes('aria-pressed')).toBe('true')
    expect(w.find('.choix-donnees__resultat-nom').text()).toContain('Beta')
    expect(w.findAll('[data-barre]')).toHaveLength(0)
  }))

  it('clic simple sur un élément non sélectionné le sélectionne et ouvre son détail immédiatement (#1578)', () => avecTempsFictifs(async () => {
    const w = monterChoix()
    await ligne(w, 'Alpha').find('.choix-donnees__item').trigger('click')
    await flushPromises()
    await ligne(w, 'Beta').find('.choix-donnees__item').trigger('click', { ctrlKey: true })
    await flushPromises()
    expect(selectionBarre(w).text()).toContain('2 indicateurs sélectionnés')
    await ligne(w, 'Gamma').find('.choix-donnees__item').trigger('click')
    await flushPromises()
    // Sans avancer le temps : un clic sur un non-sélectionné remplace tout de suite.
    expect(selectionBarre(w).text()).toContain('1 indicateur sélectionné')
    expect(ligne(w, 'Gamma').find('[data-selection-multiple]').attributes('aria-pressed')).toBe('true')
    expect(ligne(w, 'Alpha').find('[data-selection-multiple]').attributes('aria-pressed')).toBe('false')
    expect(ligne(w, 'Beta').find('[data-selection-multiple]').attributes('aria-pressed')).toBe('false')
    expect(w.find('.choix-donnees__resultat-nom').text()).toContain('Gamma')
  }))

  it('double-clic sur un élément non sélectionné commet cet élément seul (#1578)', async () => {
    const w = monterChoix()
    await ligne(w, 'Alpha').find('.choix-donnees__item').trigger('click')
    await flushPromises()
    const gamma = ligne(w, 'Gamma').find('.choix-donnees__item')
    await gamma.trigger('click', { detail: 1 })
    await gamma.trigger('click', { detail: 2 })
    await flushPromises()
    expect(selectionBarre(w).text()).toContain('1 indicateur sélectionné')
    await gamma.trigger('dblclick')
    await flushPromises()
    const spec = await valider(w)
    expect(sousBarres(spec.bars!)[0]!.barre.segments.map((s) => s.cell.resource)).toEqual(['gamma'])
  })
})

describe('DataChooser — sélection catalogue en attente : Valider, détail, ailleurs (#1578 suite)', () => {
  async function tick(w: ReturnType<typeof monterChoix>, label: string) {
    await ligne(w, label).find('[data-selection-multiple]').trigger('click')
    await flushPromises()
  }

  it('Valider commet la sélection catalogue en attente (ticks seuls, figure vide)', async () => {
    const w = monterChoix()
    await tick(w, 'Alpha')
    await tick(w, 'Beta')
    expect(selectionBarre(w).text()).toContain('2 indicateurs sélectionnés')
    const spec = await valider(w)
    const sous = sousBarres(spec.bars!)
    expect(sous).toHaveLength(1)
    expect(sous[0]!.barre.segments.map((s) => s.cell.resource)).toEqual(['alpha', 'beta'])
  })

  it('Valider sur une figure déjà remplie ne perd pas les ticks en attente', async () => {
    const w = monterChoix()
    await tick(w, 'Alpha')
    await selectionBarre(w).find('[data-selection-ajouter]').trigger('click')
    await flushPromises()
    expect(selectionBarre(w).exists()).toBe(false)

    await tick(w, 'Beta')
    await tick(w, 'Gamma')
    expect(selectionBarre(w).text()).toContain('2 indicateurs sélectionnés')
    const spec = await valider(w)
    const sous = sousBarres(spec.bars!)
    expect(sous.map((s) => s.barre.segments.map((segment) => segment.cell.resource)))
      .toEqual([['alpha'], ['beta', 'gamma']])
  })

  it('Valider commet le détail en attente ET les autres ticks, chacun dans son ajout', async () => {
    const w = monterChoix()
    await ligne(w, 'Accès aux équipements').find('.choix-donnees__item').trigger('click')
    await flushPromises()
    await tick(w, 'Beta')
    const cinq = w.findAll('.choix-donnees__valeur').find((b) => b.text() === '5 min')!
    await cinq.trigger('click')
    await flushPromises()
    expect(selectionBarre(w).text()).toContain('2 indicateurs sélectionnés')

    const spec = await valider(w)
    // Le détail (Accès à 5 min) entre par son commit, Beta par la sélection
    // catalogue : deux barres, aucun des deux ensembles perdu ni doublé.
    expect(sousBarres(spec.bars!).map((s) => s.barre.segments.map((segment) => segment.cell)))
      .toEqual([
        [{ resource: 'acces', coordinates: { horizon: '5' } }],
        [{ resource: 'beta', coordinates: {} }],
      ])
  })

  it('le commit du détail ne vide que son propre choix : les autres ticks restent en attente', async () => {
    const w = monterChoix()
    await ligne(w, 'Accès aux équipements').find('.choix-donnees__item').trigger('click')
    await flushPromises()
    await tick(w, 'Beta')
    expect(selectionBarre(w).text()).toContain('2 indicateurs sélectionnés')

    const dix = w.findAll('.choix-donnees__valeur').find((b) => b.text() === '10 min')!
    await dix.trigger('click')
    await flushPromises()
    await dix.trigger('keydown', { key: 'Enter' })
    await flushPromises()
    // Le détail (Accès à 10 min) est commis ; Beta reste sélectionné, prêt pour « Ajouter ».
    expect(selectionBarre(w).text()).toContain('1 indicateur sélectionné')
    expect(ligne(w, 'Beta').find('[data-selection-multiple]').attributes('aria-pressed')).toBe('true')
    expect(ligne(w, 'Accès aux équipements').find('[data-selection-multiple]').attributes('aria-pressed')).toBe('false')

    await selectionBarre(w).find('[data-selection-ajouter]').trigger('click')
    await flushPromises()
    const spec = await valider(w)
    expect(sousBarres(spec.bars!).map((s) => s.barre.segments.map((segment) => segment.cell)))
      .toEqual([
        [{ resource: 'acces', coordinates: { horizon: '10' } }],
        [{ resource: 'beta', coordinates: {} }],
      ])
  })

  it('clic ailleurs sur le padding d’une ligne du catalogue (le <li>, pas la liste) vide la sélection', async () => {
    const w = monterChoix()
    await ligne(w, 'Alpha').find('.choix-donnees__item').trigger('click')
    await flushPromises()
    await ligne(w, 'Beta').find('.choix-donnees__item').trigger('click', { ctrlKey: true })
    await flushPromises()
    expect(selectionBarre(w).text()).toContain('2 indicateurs sélectionnés')

    await ligne(w, 'Gamma').trigger('click')
    await flushPromises()
    expect(selectionBarre(w).exists()).toBe(false)
    expect(ligne(w, 'Alpha').find('[data-selection-multiple]').attributes('aria-pressed')).toBe('false')
  })

  it('clic ailleurs sur le padding d’une ligne de valeurs (le <li>) vide la sélection des valeurs', async () => {
    const w = monterChoix()
    await ligne(w, 'Accès aux équipements').find('.choix-donnees__item').trigger('click')
    await flushPromises()
    const valeur = (texte: string) => w.findAll('.choix-donnees__valeur').find((b) => b.text() === texte)!
    await valeur('5 min').trigger('click')
    await valeur('10 min').trigger('click', { ctrlKey: true })
    await flushPromises()
    expect(valeur('5 min').attributes('aria-pressed')).toBe('true')
    expect(valeur('10 min').attributes('aria-pressed')).toBe('true')

    const liVingt = w.findAll('.choix-donnees__ligne-valeur')
      .find((row) => row.find('.choix-donnees__valeur').text() === '20 min')!
    await liVingt.trigger('click')
    await flushPromises()
    expect(w.findAll('.choix-donnees__valeur').filter((b) => b.attributes('aria-pressed') === 'true'))
      .toHaveLength(0)
  })

  it('sélection masquée par l’onglet Couleur : Valider commet quand même les ticks en attente', async () => {
    const w = monterChoix()
    await tick(w, 'Alpha')
    await tick(w, 'Beta')
    expect(selectionBarre(w).text()).toContain('2 indicateurs sélectionnés')

    const ongletCouleur = w.findAll('button').find((b) => b.text().includes('Couleur'))
    expect(ongletCouleur, 'onglet Couleur').toBeTruthy()
    await ongletCouleur!.trigger('click')
    await flushPromises()
    // La barre de sélection est masquée en Couleur ; les ticks restent en attente côté panneau.
    expect(selectionBarre(w).exists()).toBe(false)

    const spec = await valider(w)
    expect(sousBarres(spec.bars!).map((s) => s.barre.segments.map((segment) => segment.cell.resource)))
      .toEqual([['alpha', 'beta']])
  })

  it('clic sur un titre de groupe du catalogue vide la sélection', async () => {
    const w = monterChoix()
    await tick(w, 'Alpha')
    await tick(w, 'Beta')
    expect(selectionBarre(w).text()).toContain('2 indicateurs sélectionnés')

    await w.find('.choix-donnees__theme').trigger('click')
    await flushPromises()
    expect(selectionBarre(w).exists()).toBe(false)
  })

  it('clic sur la recherche ne vide pas la sélection (elle est hors de la liste)', async () => {
    const w = monterChoix()
    await tick(w, 'Alpha')
    await tick(w, 'Beta')
    expect(selectionBarre(w).text()).toContain('2 indicateurs sélectionnés')

    await w.find('.choix-donnees__recherche input').trigger('click')
    await flushPromises()
    expect(selectionBarre(w).text()).toContain('2 indicateurs sélectionnés')
    expect(ligne(w, 'Alpha').find('[data-selection-multiple]').attributes('aria-pressed')).toBe('true')
  })

  it('commit du détail : l’ordre de PLUSIEURS autres ticks en attente est conservé', async () => {
    const w = monterChoix()
    await ligne(w, 'Accès aux équipements').find('.choix-donnees__item').trigger('click')
    await flushPromises()
    await tick(w, 'Beta')
    await tick(w, 'Gamma')
    await tick(w, 'Delta')
    expect(selectionBarre(w).text()).toContain('4 indicateurs sélectionnés')

    const cinq = w.findAll('.choix-donnees__valeur').find((b) => b.text() === '5 min')!
    await cinq.trigger('click')
    await flushPromises()
    await cinq.trigger('keydown', { key: 'Enter' })
    await flushPromises()

    expect(selectionBarre(w).text()).toContain('3 indicateurs sélectionnés')
    const titre = selectionBarre(w).attributes('title') ?? ''
    expect(titre.indexOf('Beta')).toBeGreaterThanOrEqual(0)
    expect(titre.indexOf('Beta')).toBeLessThan(titre.indexOf('Gamma'))
    expect(titre.indexOf('Gamma')).toBeLessThan(titre.indexOf('Delta'))

    await selectionBarre(w).find('[data-selection-ajouter]').trigger('click')
    await flushPromises()
    const spec = await valider(w)
    expect(sousBarres(spec.bars!).map((s) => s.barre.segments.map((segment) => segment.cell)))
      .toEqual([
        [{ resource: 'acces', coordinates: { horizon: '5' } }],
        [
          { resource: 'beta', coordinates: {} },
          { resource: 'gamma', coordinates: {} },
          { resource: 'delta', coordinates: {} },
        ],
      ])
  })

  it('refus d’un ajout du détail avec ZÉRO tick : le message est rendu, le dialogue reste ouvert', async () => {
    const specAnneau = figurePourPrereglage('anneau', 'commune')!
    specAnneau.anneau = {
      groupes: [{
        id: 'g1',
        rings: [
          { id: 'r1', parts: [{ cell: { resource: 'alpha', coordinates: {} }, territory: { kind: 'cahier' as const } }], tourComplet: { kind: 'somme' as const } },
          { id: 'r2', parts: [{ cell: { resource: 'beta', coordinates: {} }, territory: { kind: 'cahier' as const } }], tourComplet: { kind: 'somme' as const } },
        ],
      }],
      echelle: 'chacun-le-sien',
      tri: 'manuel',
    }
    const w = monterChoix({
      spec: specAnneau,
      prereglages: [FIGURE_PREREGLAGES.find((p) => p.id === 'anneau')!],
    })
    await flushPromises()

    // Cible = empiler sur r1, détail Alpha ouvert, puis aucun tick en attente.
    const empiler = w.findAll('[data-empiler-anneau]')
    expect(empiler.length, 'boutons Empiler de la toile').toBeGreaterThan(0)
    await empiler[0]!.trigger('click')
    await flushPromises()
    await ligne(w, 'Alpha').find('.choix-donnees__item').trigger('click')
    await flushPromises()
    expect(selectionBarre(w).text()).toContain('1 indicateur sélectionné')
    await selectionBarre(w).find('[data-selection-vider]').trigger('click')
    await flushPromises()
    expect(selectionBarre(w).exists()).toBe(false)

    // La cible r1 disparaît : l'ajout du détail sera refusé au Valider.
    await w.findAll('[data-retirer-anneau]')[0]!.trigger('click')
    await flushPromises()

    const boutonValider = w.findAll('button').find((b) => b.text().trim() === 'Valider')!
    await boutonValider.trigger('click')
    await flushPromises()

    expect(w.emitted('save')).toBeUndefined()
    const refus = w.find('[data-refus-ajout]')
    expect(refus.exists(), 'message de refus rendu même sans aucun tick').toBe(true)
    expect(refus.text()).toBe(FIGURE_ANNEAU_AJOUT_REFUSE_TEXT)
  })
})

describe('DataChooser — sélection des valeurs d’une coordonnée (#1578)', () => {
  async function ouvrirDetail(w: ReturnType<typeof monterChoix>) {
    await ligne(w, 'Accès aux équipements').find('.choix-donnees__item').trigger('click')
    await flushPromises()
  }
  function valeur(w: ReturnType<typeof monterChoix>, texte: string) {
    const bouton = w.findAll('.choix-donnees__valeur').find((b) => b.text() === texte)
    expect(bouton, `valeur ${texte}`).toBeTruthy()
    return bouton!
  }
  function ligneValeur(w: ReturnType<typeof monterChoix>, texte: string) {
    const li = w.findAll('.choix-donnees__ligne-valeur').find((row) => row.find('.choix-donnees__valeur').text() === texte)
    expect(li, `ligne valeur ${texte}`).toBeTruthy()
    return li!
  }

  it('clic seul, Ctrl, Maj, remplacement, clic ailleurs, tick tactile', () => avecTempsFictifs(async () => {
    const w = monterChoix()
    await ouvrirDetail(w)
    // La valeur par défaut (15 min) est présélectionnée.
    expect(valeur(w, '15 min').attributes('aria-pressed')).toBe('true')

    await valeur(w, '5 min').trigger('click')
    expect(valeur(w, '15 min').attributes('aria-pressed')).toBe('false')
    expect(valeur(w, '5 min').attributes('aria-pressed')).toBe('true')

    await valeur(w, '10 min').trigger('click', { metaKey: true })
    expect(valeur(w, '5 min').attributes('aria-pressed')).toBe('true')
    expect(valeur(w, '10 min').attributes('aria-pressed')).toBe('true')

    // Maj depuis l'ancre 10 vers 20 : la plage remplace la sélection.
    await valeur(w, '20 min').trigger('click', { shiftKey: true })
    expect(valeur(w, '5 min').attributes('aria-pressed')).toBe('false')
    expect(valeur(w, '10 min').attributes('aria-pressed')).toBe('true')
    expect(valeur(w, '15 min').attributes('aria-pressed')).toBe('true')
    expect(valeur(w, '20 min').attributes('aria-pressed')).toBe('true')

    // Clic simple sur une valeur déjà sélectionnée d'une sélection multiple :
    // la sélection reste entière avant la fenêtre de double-clic, puis se
    // réduit à cette valeur seule (#1578).
    await valeur(w, '15 min').trigger('click')
    expect(w.findAll('.choix-donnees__valeur').filter((b) => b.attributes('aria-pressed') === 'true')
      .map((b) => b.text())).toEqual(['10 min', '15 min', '20 min'])
    vi.advanceTimersByTime(500)
    await flushPromises()
    expect(w.findAll('.choix-donnees__valeur').filter((b) => b.attributes('aria-pressed') === 'true')
      .map((b) => b.text())).toEqual(['15 min'])
    // Clic simple sur une valeur non sélectionnée : elle seule reste sélectionnée, immédiatement.
    await valeur(w, '5 min').trigger('click')
    expect(w.findAll('.choix-donnees__valeur').filter((b) => b.attributes('aria-pressed') === 'true')
      .map((b) => b.text())).toEqual(['5 min'])

    // Clic ailleurs dans la liste vide la sélection des valeurs.
    await w.find('.choix-donnees__valeurs').trigger('click')
    await flushPromises()
    expect(w.findAll('.choix-donnees__valeur').filter((b) => b.attributes('aria-pressed') === 'true')).toHaveLength(0)

    // Le tick tactile bascule : un tap sur le tick ajoute 5 min à la sélection.
    await valeur(w, '15 min').trigger('click')
    await ligneValeur(w, '5 min').find('[data-selection-valeur]').trigger('click')
    await flushPromises()
    expect(valeur(w, '5 min').attributes('aria-pressed')).toBe('true')
    expect(valeur(w, '15 min').attributes('aria-pressed')).toBe('true')
    await ligneValeur(w, '15 min').find('[data-selection-valeur]').trigger('click')
    await flushPromises()
    expect(valeur(w, '15 min').attributes('aria-pressed')).toBe('false')
    expect(valeur(w, '5 min').attributes('aria-pressed')).toBe('true')
  }))

  it('double-clic sur une valeur commet la sélection en un changement ; Entrée aussi', async () => {
    const w = monterChoix()
    await ouvrirDetail(w)
    await valeur(w, '5 min').trigger('dblclick')
    await flushPromises()
    const spec = await valider(w)
    expect(sousBarres(spec.bars!)[0]!.barre.segments.map((s) => s.cell))
      .toEqual([{ resource: 'acces', coordinates: { horizon: '5' } }])

    const w2 = monterChoix()
    await ouvrirDetail(w2)
    await valeur(w2, '10 min').trigger('click')
    await valeur(w2, '10 min').trigger('keydown', { key: 'Enter' })
    await flushPromises()
    const spec2 = await valider(w2)
    expect(sousBarres(spec2.bars!)[0]!.barre.segments.map((s) => s.cell))
      .toEqual([{ resource: 'acces', coordinates: { horizon: '10' } }])
  })

  it('la Cellule retenue suit la valeur choisie au détail ; « Ajouter » commet ce que la barre montre (#1578)', async () => {
    const w = monterChoix()
    await ouvrirDetail(w)
    // La ligne sélectionnée porte d'abord le défaut (15 min).
    expect(selectionBarre(w).attributes('title')).toContain('15 min')
    await valeur(w, '5 min').trigger('click')
    await flushPromises()
    expect(selectionBarre(w).attributes('title')).toContain('5 min')
    expect(selectionBarre(w).attributes('title')).not.toContain('15 min')
    await selectionBarre(w).find('[data-selection-ajouter]').trigger('click')
    await flushPromises()
    const spec = await valider(w)
    expect(sousBarres(spec.bars!)[0]!.barre.segments.map((s) => s.cell))
      .toEqual([{ resource: 'acces', coordinates: { horizon: '5' } }])
  })

  it('Entrée sur la ligne commet aussi la valeur choisie au détail (#1578)', async () => {
    const w = monterChoix()
    await ouvrirDetail(w)
    await valeur(w, '10 min').trigger('click')
    await flushPromises()
    await ligne(w, 'Accès aux équipements').find('.choix-donnees__item').trigger('keydown', { key: 'Enter' })
    await flushPromises()
    const spec = await valider(w)
    expect(sousBarres(spec.bars!)[0]!.barre.segments.map((s) => s.cell))
      .toEqual([{ resource: 'acces', coordinates: { horizon: '10' } }])
  })

  it('double-clic réel sur une valeur garde la sélection multiple et la commet (#1578)', () => avecTempsFictifs(async () => {
    const w = monterChoix()
    await ouvrirDetail(w)
    await valeur(w, '5 min').trigger('click')
    await valeur(w, '10 min').trigger('click', { ctrlKey: true })
    const dix = valeur(w, '10 min')
    await dix.trigger('click', { detail: 1 })
    await dix.trigger('click', { detail: 2 })
    expect(valeur(w, '5 min').attributes('aria-pressed')).toBe('true')
    expect(valeur(w, '10 min').attributes('aria-pressed')).toBe('true')
    await dix.trigger('dblclick')
    await flushPromises()
    // Le double-clic a annulé la réduction différée : elle ne se produit jamais.
    vi.advanceTimersByTime(500)
    await flushPromises()
    const spec = await valider(w)
    expect(sousBarres(spec.bars!)[0]!.barre.segments.map((s) => s.cell)).toEqual([
      { resource: 'acces', coordinates: { horizon: '5' } },
      { resource: 'acces', coordinates: { horizon: '10' } },
    ])
  }))

  it('Espace bascule et Maj+Bas étend la sélection des valeurs', async () => {
    const w = monterChoix()
    await ouvrirDetail(w)
    await valeur(w, '10 min').trigger('click')
    await valeur(w, '15 min').trigger('keydown', { key: ' ' })
    expect(valeur(w, '10 min').attributes('aria-pressed')).toBe('true')
    expect(valeur(w, '15 min').attributes('aria-pressed')).toBe('true')
    await valeur(w, '10 min').trigger('keydown', { key: ' ' })
    expect(valeur(w, '10 min').attributes('aria-pressed')).toBe('false')
    expect(valeur(w, '15 min').attributes('aria-pressed')).toBe('true')

    await valeur(w, '10 min').trigger('click')
    await valeur(w, '10 min').trigger('keydown', { key: 'ArrowDown', shiftKey: true })
    expect(valeur(w, '10 min').attributes('aria-pressed')).toBe('true')
    expect(valeur(w, '15 min').attributes('aria-pressed')).toBe('true')
    expect(valeur(w, '20 min').attributes('aria-pressed')).toBe('false')
  })
})

/* ------------------------------------------------------------ toile : segments */

function segmentModele(key: string, cellLabel: string, value: number | null): FigureBarSegmentModel {
  return { key, cellLabel, value, reason: value === null ? 'Absence.' : null, unit: '%', fill: '#111111', fraction: value === null ? 0 : 1 }
}
function barreModele(id: string, segments: FigureBarSegmentModel[]): FigureBarModel {
  return {
    id, key: id, name: id, territory: { id: '22001', type: 'commune', nom: 'Commune A' },
    total: segments.every((s) => s.value === null) ? null : segments.reduce((somme, s) => somme + (s.value ?? 0), 0),
    missing: false, sourceIndex: 0, groupeId: 'g1', segments,
  }
}
function modeleToile(): FigureBarsModel {
  const barres = [
    barreModele('a', [segmentModele('a0', 'A0', 30), segmentModele('a1', 'A1', null), segmentModele('a2', 'A2', 20)]),
    barreModele('b', [segmentModele('b0', 'B0', 40)]),
  ]
  const groupes: FigureBarGroupModel[] = [{ id: 'g1', name: 'Groupe', defaultName: 'Groupe', barres, sourceIndex: 0, missing: false }]
  return {
    orientation: 'colonnes', sort: 'manuel', sortSousBarres: 'manuel', percentScale: false, inclineLabels: false,
    barWidth: 'moyenne', repere: null, nameSource: 'cellule', sharedName: '', unit: '%',
    minimum: 0, maximum: 100, ticks: [0, 50, 100], bars: barres, groupes,
    legend: [], emptyText: null, toutesIndisponibles: false,
  }
}
function specToile(): FigureBarsSpec {
  return {
    bars: [{ id: 'g1', barres: [
      { id: 'a', segments: [
        { cell: { resource: 'alpha', coordinates: {} }, territory: { kind: 'cahier' } },
        { cell: { resource: 'beta', coordinates: {} }, territory: { kind: 'cahier' } },
        { cell: { resource: 'gamma', coordinates: {} }, territory: { kind: 'cahier' } },
      ] },
      { id: 'b', segments: [{ cell: { resource: 'delta', coordinates: {} }, territory: { kind: 'cahier' } }] },
    ] }],
    orientation: 'colonnes', sort: 'manuel', percentScale: false, nameSource: 'cellule',
  }
}
function monterToile() {
  const wrapper = mount(BarresCanvas, {
    props: {
      conditionsDuCahier: LISTE_CONDITIONS_VIDE,
      spec: specToile(), modele: modeleToile(), reference: [], cahier: null, unite: '%',
      loading: false, cible: { kind: 'nouvelle' } as const,
    },
  })
  mounted.push(wrapper)
  return wrapper
}
function segmentsChoisis(wrapper: ReturnType<typeof monterToile>): string[] {
  return wrapper.findAll('.cahier-barres__segment--choisi')
    .map((segment) => `${segment.element.closest('[data-barre-id]')?.getAttribute('data-barre-id')}::${segment.attributes('data-segment-index')}`)
}

describe('BarresCanvas — sélection des segments au clic façon bureau (#1578)', () => {
  const rect = (wrapper: ReturnType<typeof monterToile>, barId: string, index: number) =>
    wrapper.find(`[data-barre-id="${barId}"] .cahier-barres__segment[data-segment-index="${index}"]`)

  it('clic : un segment seul ; Ctrl bascule ; un autre clic remplace', async () => {
    const w = monterToile()
    await rect(w, 'a', 0).trigger('click')
    expect(segmentsChoisis(w)).toEqual(['a::0'])
    expect(w.emitted('update:spec')).toBeUndefined()

    await rect(w, 'b', 0).trigger('click', { ctrlKey: true })
    expect(segmentsChoisis(w)).toEqual(['a::0', 'b::0'])
    await rect(w, 'a', 0).trigger('click', { ctrlKey: true })
    expect(segmentsChoisis(w)).toEqual(['b::0'])

    await rect(w, 'a', 2).trigger('click')
    expect(segmentsChoisis(w)).toEqual(['a::2'])
    expect(w.emitted('update:spec')).toBeUndefined()
  })

  it('Maj+clic remplit dans l’ordre dessiné en sautant les segments inéligibles', async () => {
    const w = monterToile()
    await rect(w, 'a', 0).trigger('click')
    await rect(w, 'a', 2).trigger('click', { shiftKey: true })
    // a::1 (valeur absente) est inéligible : sauté entre a::0 et a::2.
    expect(segmentsChoisis(w)).toEqual(['a::0', 'a::2'])

    await rect(w, 'b', 0).trigger('click', { shiftKey: true })
    expect(segmentsChoisis(w)).toEqual(['a::0', 'a::2', 'b::0'])
  })

  it('clic sur le vide de la toile vide la sélection ; la sélection n’écrit jamais la spec', async () => {
    const w = monterToile()
    await rect(w, 'a', 0).trigger('click')
    expect(segmentsChoisis(w)).toEqual(['a::0'])
    await w.find('.barres-canvas__dessin').trigger('click')
    expect(segmentsChoisis(w)).toEqual([])
    expect(w.emitted('update:spec')).toBeUndefined()
  })

  it('clavier sur un segment focusable : Espace bascule, Maj+Bas étend, Entrée ne casse rien ; la raison est portée (#1578)', async () => {
    const w = monterToile()
    const a0 = rect(w, 'a', 0)
    expect(a0.attributes('tabindex')).toBe('0')
    expect(a0.attributes('role')).toBe('button')
    expect(a0.attributes('aria-label')).toContain('A0')
    expect(a0.attributes('aria-label')).toContain('30')
    expect(a0.attributes('aria-pressed')).toBe('false')
    ;(a0.element as HTMLElement).focus()

    await a0.trigger('keydown', { key: ' ' })
    expect(segmentsChoisis(w)).toEqual(['a::0'])
    expect(rect(w, 'a', 0).attributes('aria-pressed')).toBe('true')
    await a0.trigger('keydown', { key: ' ' })
    expect(segmentsChoisis(w)).toEqual([])
    await a0.trigger('keydown', { key: ' ' })
    expect(segmentsChoisis(w)).toEqual(['a::0'])

    // Maj+Bas saute a::1 (valeur absente) et sélectionne a::2 ; le focus suit.
    await a0.trigger('keydown', { key: 'ArrowDown', shiftKey: true })
    expect(segmentsChoisis(w)).toEqual(['a::0', 'a::2'])
    await rect(w, 'a', 2).trigger('keydown', { key: 'ArrowDown', shiftKey: true })
    expect(segmentsChoisis(w)).toEqual(['a::0', 'a::2', 'b::0'])

    // Entrée passe par le modèle sans action de lot (#1577) et garde la sélection.
    await rect(w, 'b', 0).trigger('keydown', { key: 'Enter' })
    expect(segmentsChoisis(w)).toEqual(['a::0', 'a::2', 'b::0'])
    // Les flèches gauche/droite restent la navigation d'infobulle existante.
    await rect(w, 'a', 0).trigger('keydown', { key: 'ArrowRight' })
    expect(segmentsChoisis(w)).toEqual(['a::0', 'a::2', 'b::0'])

    // La raison du segment inéligible (valeur absente) est portée lisiblement.
    const raisons = w.find('[data-raisons-segments]')
    expect(raisons.exists()).toBe(true)
    expect(raisons.text()).toContain('A1')
    expect(raisons.text()).toContain('non disponible')
    expect(w.find('[data-barre-id="a"]').attributes('aria-label')).toContain('non disponible')
  })
})
