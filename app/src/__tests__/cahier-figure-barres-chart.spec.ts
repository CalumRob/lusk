/**
 * Le dessin partagé d'une Figure de Barres (#1369) : rendu du modèle, jamais
 * une règle de composition. Modifier et Aperçu montent le même composant.
 */
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { mount } from '@vue/test-utils'
import { nextTick } from 'vue'
import { describe, expect, it } from 'vitest'

import CahierBarChart from '@/cahier/figure/marks/CahierBarChart.vue'
import type { FigureBarGroupModel, FigureBarModel, FigureBarsModel } from '@/cahier/figure/barres/types'
import { LONGUEUR_MAX_LIBELLE, tronquerLibelle } from '@/cahier/figure/core/noms'
import type { CahierFigureSpec } from '@/cahier/figure/types'
import type { Territoire } from '@/payload/types'
import { cellKey } from '@/atelier/state'
import DocumentRenderer from '@/atelier/DocumentRenderer.vue'
import { domRect } from './helpers/domRect'

import { LISTE_CONDITIONS_VIDE } from '@/cahier/conditions/listeCahier'
/** Rend une largeur mesurée réelle à un composant dont la toile lit `clientWidth`. */
async function avecLargeur<T>(largeur: number, fn: () => Promise<T> | T): Promise<T> {
  const proto = HTMLElement.prototype as unknown as { clientWidth?: number }
  const desc = Object.getOwnPropertyDescriptor(proto, 'clientWidth')
  Object.defineProperty(proto, 'clientWidth', { configurable: true, get: () => largeur })
  try {
    return await fn()
  } finally {
    if (desc) Object.defineProperty(proto, 'clientWidth', desc)
    else delete proto.clientWidth
  }
}

/** `nombre` barres dont le nom fait exactement `longueur` caractères (plafond affiché). */
function barresEnNombre(nombre: number, longueur = LONGUEUR_MAX_LIBELLE): FigureBarModel[] {
  return Array.from({ length: nombre }, (_, i) => ({
    ...modele().bars[0]!, id: `b${i}`, key: `b${i}`, sourceIndex: i,
    name: `Territoire ${String(i).padStart(2, '0')} ${'é'.repeat(longueur)}`.slice(0, longueur),
  }))
}

async function monterBarres(bars: readonly FigureBarModel[], largeur: number, heightPx?: number) {
  return avecLargeur(largeur, async () => {
    const w = mount(CahierBarChart, {
      props: {
        bars: modele({ bars: [...bars] }),
        height: 'normal',
        ...(heightPx === undefined ? {} : { heightPx }),
      },
    })
    await nextTick()
    return w
  })
}

function modele(override: Partial<FigureBarsModel> = {}): FigureBarsModel {
  const fusionne: FigureBarsModel = {
    orientation: 'colonnes',
    sort: 'manuel',
    sortSousBarres: 'manuel',
    percentScale: false,
    inclineLabels: false,
    barWidth: 'moyenne',
    repere: null,
    nameSource: 'cellule',
    sharedName: '',
    unit: '%',
    minimum: 0,
    maximum: 100,
    ticks: [0, 50, 100],
    bars: [
      { id: 'b1', key: 'b1', name: 'Accès en voiture', territory: { id: '22001', type: 'commune', nom: 'Commune A' }, total: 50, missing: false, sourceIndex: 0,
        segments: [{ key: 's1', cellLabel: 'Accès en voiture', value: 50, reason: null, unit: '%', fill: '#111111', fraction: 1 }] },
      { id: 'b2', key: 'b2', name: 'Accès à vélo', territory: { id: '22001', type: 'commune', nom: 'Commune A' }, total: null, missing: true, sourceIndex: 1,
        segments: [{ key: 's2', cellLabel: 'Accès à vélo', value: null, reason: 'Valeur absente.', unit: '%', fill: '#222222', fraction: 0 }] },
    ],
    groupes: [],
    legend: [
      { key: 's1', label: 'Accès en voiture', color: '#111111', missing: false },
      { key: 's2', label: 'Accès à vélo', color: '#222222', missing: true },
    ],
    emptyText: null,
    toutesIndisponibles: false,
    ...override,
  }
  // Sans groupes explicites dans la surcharge : un créneau singleton par barre, comme la composition.
  if (!override.groupes) {
    fusionne.groupes = fusionne.bars.map((barre, i) => ({
      id: barre.groupeId ?? `groupe-${i}`,
      name: barre.name,
      defaultName: barre.defaultName ?? barre.name,
      customLabel: false,
      barres: [barre],
      sourceIndex: i,
      missing: barre.missing,
    }))
  }
  return fusionne
}

describe('CahierBarChart', () => {
  it('dessine un segment par valeur et garde la barre absente avec son nom', () => {
    const wrapper = mount(CahierBarChart, { props: { bars: modele() } })
    expect(wrapper.findAll('[data-segment]')).toHaveLength(1)
    expect(wrapper.find('[data-barre="1"]').attributes('data-indisponible')).toBe('')
    // Le nom d'une barre singleton est le libellé de son créneau (#1452).
    expect(wrapper.find('[data-nom-barre="b2"]').text()).toContain('Accès à vélo')
    expect(wrapper.find('[data-barre="1"]').text()).toContain('non disponible')
    expect(wrapper.find('[data-barre="0"]').attributes('data-total')).toBe('50')
  })

  it('le repère est dessiné APRès les barres (au-dessus des données), avant l’infobulle (#1369)', () => {
    const wrapper = mount(CahierBarChart, { props: { bars: modele({ repere: { value: 42, label: 'Moyenne', axis: 'y' } }) } })
    const svg = wrapper.find('svg').element
    const enfants = [...svg.children]
    const rangRepere = enfants.findIndex((el) => el.matches('[data-repere]') || el.querySelector('[data-repere]'))
    const rangsBarres = enfants
      .map((el, i) => (el.querySelector?.('[data-barre]') ? i : -1))
      .filter((i) => i >= 0)
    expect(rangRepere).toBeGreaterThan(Math.max(...rangsBarres))
    expect(wrapper.find('[data-repere]').exists()).toBe(true)
  })

  it('affiche le repère et la piste 0–100 % seulement quand ils existent', () => {
    const sans = mount(CahierBarChart, { props: { bars: modele() } })
    expect(sans.find('[data-repere]').exists()).toBe(false)
    expect(sans.find('[data-piste]').exists()).toBe(false)
    const avec = mount(CahierBarChart, { props: { bars: modele({ percentScale: true, repere: { value: 42, label: 'Moyenne', axis: 'y' } }) } })
    expect(avec.find('[data-repere]').text()).toContain('Moyenne')
    expect(avec.find('[data-piste="100"]').exists()).toBe(true)
  })

  it('en Lignes, les barres restent les mêmes', () => {
    const wrapper = mount(CahierBarChart, { props: { bars: modele({ orientation: 'lignes' }) } })
    expect(wrapper.attributes('data-orientation')).toBe('lignes')
    expect(wrapper.findAll('[data-barre]')).toHaveLength(2)
  })

  it('absent dans un Modèle quand rien n’est disponible, honnête dans le Cahier', () => {
    const vide = modele({ bars: [], toutesIndisponibles: true, emptyText: 'Données non disponibles pour ce territoire.' })
    const modeleVue = mount(CahierBarChart, { props: { bars: vide, mode: 'modele' } })
    expect(modeleVue.find('.cahier-barres').exists()).toBe(false)
    const lecteur = mount(CahierBarChart, { props: { bars: vide, mode: 'lecteur' } })
    expect(lecteur.text()).toContain('Données non disponibles pour ce territoire.')
  })

  it('enroule les noms sur plusieurs lignes au lieu de les couper', () => {
    const barres = Array.from({ length: 8 }, (_, i) => ({
      ...modele().bars[0]!, id: `b${i}`, key: `b${i}`, sourceIndex: i,
      name: 'Longueur du réseau à pied ou en transports en commun',
    }))
    const wrapper = mount(CahierBarChart, { props: { bars: modele({ bars: barres }) } })
    expect(wrapper.findAll('.cahier-barres__nom tspan').length).toBeGreaterThan(8)
  })

  it('en toile, une barre est un bouton : clic et clavier la sélectionnent par son id, + ajoute', async () => {
    const wrapper = mount(CahierBarChart, { props: { bars: modele(), interactive: true } })
    const barre = wrapper.find('[data-barre="0"]')
    expect(barre.attributes('role')).toBe('button')
    expect(barre.attributes('data-barre-id')).toBe('b1')
    await barre.trigger('click')
    expect(wrapper.emitted('selectBar')![0]).toEqual(['b1'])
    await barre.trigger('keydown', { key: 'Enter' })
    expect(wrapper.emitted('selectBar')![1]).toEqual(['b1'])
    await wrapper.find('[data-ajouter-axe]').trigger('click')
    expect(wrapper.emitted('addBar')).toHaveLength(1)
  })

  it('la surface interactive porte le curseur pointeur, l’étiquette éditable garde le curseur texte (#1452 revue)', () => {
    // Toile et page Modifier : surface interactive (barres, créneaux, intervalles).
    expect(mount(CahierBarChart, { props: { bars: modeleGroupe(), interactive: true } })
      .find('.cahier-barres').attributes('data-interactive')).toBe('')
    expect(mount(CahierBarChart, { props: { bars: modeleGroupe(), editableLabels: true } })
      .find('.cahier-barres').attributes('data-interactive')).toBe('')
    // Aperçu lecteur : aucune surface interactive, curseur par défaut conservé.
    expect(mount(CahierBarChart, { props: { bars: modeleGroupe() } })
      .find('.cahier-barres').attributes('data-interactive')).toBeUndefined()
    // La règle qui pointe le curseur sur toute la surface, et celle du texte éditable.
    const source = readFileSync(join(process.cwd(), 'src/cahier/figure/marks/CahierBarChart.vue'), 'utf8')
    expect(source).toContain('.cahier-barres[data-interactive] .cahier-barres__svg { cursor: pointer; }')
    expect(source).toContain('.cahier-barres__nom--editable { cursor: text; }')
  })

  it('un segment générateur écrit sélectionné teinte tous ses segments membres, pas les autres générateurs (#1488)', () => {
    const membre = (id: string, parent: string, nom: string, sourceIndex: number): FigureBarModel => ({
      id, key: id, name: nom, generatedBy: parent,
      territory: { id: id.split('::')[1]!, type: 'commune', nom },
      total: 50, missing: false, sourceIndex,
      segments: [{ key: `seg-${id}`, cellLabel: nom, value: 50, reason: null, unit: '%', fill: '#111111', fraction: 1 }],
    })
    const bars = [
      membre('b1::22001', 'b1', 'Commune A', 0),
      membre('b1::22002', 'b1', 'Commune B', 1),
      membre('b9::29001', 'b9', 'Commune C', 2),
    ]
    const wrapper = mount(CahierBarChart, {
      props: {
        bars: modele({ bars }), interactive: true, selectionSegments: true,
        selectedSegments: ['b1::0'],
      },
    })
    const membres = wrapper.findAll('[data-barre-id^="b1::"] .cahier-barres__segment')
    expect(membres).toHaveLength(2)
    expect(membres.every((m) => m.classes().includes('cahier-barres__segment--choisi'))).toBe(true)
    expect(membres.every((m) => m.attributes('data-segment-choisi') !== undefined)).toBe(true)
    const autres = wrapper.findAll('[data-barre-id^="b9::"] .cahier-barres__segment')
    expect(autres).toHaveLength(1)
    expect(autres.every((m) => !m.classes().includes('cahier-barres__segment--choisi'))).toBe(true)
    expect(autres.every((m) => m.attributes('data-segment-choisi') === undefined)).toBe(true)
  })

  it('selectedBars sur une barre parente génératrice teinte tous ses membres, pas les autres (#1488)', () => {
    const membre = (id: string, parent: string, nom: string, sourceIndex: number): FigureBarModel => ({
      id, key: id, name: nom, generatedBy: parent,
      territory: { id: id.split('::')[1]!, type: 'commune', nom },
      total: 50, missing: false, sourceIndex,
      segments: [{ key: `seg-${id}`, cellLabel: nom, value: 50, reason: null, unit: '%', fill: '#111111', fraction: 1 }],
    })
    const bars = [
      membre('b1::22001', 'b1', 'Commune A', 0),
      membre('b1::22002', 'b1', 'Commune B', 1),
      membre('b9::29001', 'b9', 'Commune C', 2),
    ]
    const wrapper = mount(CahierBarChart, {
      props: { bars: modele({ bars }), interactive: true, selectedBars: ['b1'] },
    })
    const groupes = wrapper.findAll('.cahier-barres__barre')
    const choisis = wrapper.findAll('.cahier-barres__barre--choisie')
    expect(groupes).toHaveLength(3)
    expect(choisis.map((g) => g.attributes('data-barre-id'))).toEqual(['b1::22001', 'b1::22002'])
    expect(wrapper.findAll('.cahier-barres__choix')).toHaveLength(2)
  })

  it('en toile, aucune infobulle ne gêne la sélection (#1452 revue)', async () => {
    const wrapper = mount(CahierBarChart, { props: { bars: modeleGroupe(), interactive: true, toile: true } })
    await wrapper.find('[data-barre="0"]').trigger('pointerenter', { pointerType: 'mouse' })
    expect(wrapper.find('.cahier-figure-tooltip').exists()).toBe(false)
    // Hors toile, la même figure garde son infobulle (page Modifier/lecteur).
    const page = mount(CahierBarChart, { props: { bars: modeleGroupe(), editableLabels: true } })
    await page.find('[data-barre="0"]').trigger('pointerenter', { pointerType: 'mouse' })
    expect(page.find('.cahier-figure-tooltip').exists()).toBe(true)
  })

  it('un appui avec un petit déplacement sélectionne, sans glisser ni aperçu (#1452 revue)', async () => {
    const wrapper = mount(CahierBarChart, { props: { bars: modeleGroupe(), interactive: true } })
    const svg = wrapper.find('.cahier-barres__svg').element as unknown as HTMLElement
    svg.getBoundingClientRect = () => domRect({ width: 640, height: 340 })
    await wrapper.find('[data-barre-id="b1"]').trigger('pointerdown', { pointerType: 'mouse', pointerId: 1, clientX: 200, clientY: 100 })
    await wrapper.find('.cahier-barres__svg').trigger('pointermove', { clientX: 202, clientY: 102 })
    expect(wrapper.find('[data-apercu="groupe"]').exists()).toBe(false)
    await wrapper.find('.cahier-barres__svg').trigger('pointerup', { clientX: 202, clientY: 102 })
    expect(wrapper.emitted('dropBar')).toBeUndefined()
    // Le clic qui suit l'appui reste une sélection ordinaire.
    await wrapper.find('[data-barre-id="b1"]').trigger('click')
    expect(wrapper.emitted('selectBar')!.at(-1)).toEqual(['b1'])
  })

  it('un glisser armé consomme le clic terminal : le dépôt ne désélectionne pas la barre ; un clic simple sélectionne ensuite', async () => {
    const wrapper = mount(CahierBarChart, { props: { bars: modeleGroupe(), interactive: true } })
    const svg = wrapper.find('.cahier-barres__svg').element as unknown as HTMLElement
    svg.getBoundingClientRect = () => domRect({ width: 640, height: 340 })
    await wrapper.find('[data-barre-id="b1"]').trigger('pointerdown', { pointerType: 'mouse', pointerId: 1, clientX: 200, clientY: 100 })
    await wrapper.find('.cahier-barres__svg').trigger('pointermove', { clientX: 339, clientY: 100 })
    await wrapper.find('.cahier-barres__svg').trigger('pointerup', { clientX: 339, clientY: 100 })
    expect(wrapper.emitted('dropBar')).toHaveLength(1)
    const avant = wrapper.emitted('selectBar')?.length ?? 0
    // Le clic synthétique qui suit le pointerup armé est consommé, sans émission.
    await wrapper.find('[data-barre-id="b1"]').trigger('click')
    expect(wrapper.emitted('selectBar')?.length ?? 0).toBe(avant)
    // Le clic simple suivant sélectionne normalement.
    await wrapper.find('[data-barre-id="b1"]').trigger('click')
    expect(wrapper.emitted('selectBar')!.at(-1)).toEqual(['b1'])
  })

  it('sous un tri, le glisser nomme les barres par leur id, jamais par leur place dessinée', async () => {
    const wrapper = mount(CahierBarChart, { props: { bars: modele({ sort: 'descendant' }), interactive: true } })
    const svg = wrapper.find('.cahier-barres__svg').element as unknown as HTMLElement
    svg.getBoundingClientRect = () => domRect({ width: 640, height: 340 })
    await wrapper.find('[data-barre="0"]').trigger('pointerdown', { pointerType: 'mouse', pointerId: 1 })
    await wrapper.find('.cahier-barres__svg').trigger('pointermove', { clientX: 600, clientY: 0 })
    await wrapper.find('.cahier-barres__svg').trigger('pointerup')
    // Au-delà du dernier créneau : le geste « hors figure après » de la barre glissée (#1452).
    expect(wrapper.emitted('dropBar')!.at(-1)).toEqual([{
      barId: 'b1', groupeCibleId: null, barreCibleId: null, zone: 'hors-apres', cote: null,
    }])
  })

  it('n\'imprime aucune valeur sur les barres : elle vit dans l\'infobulle partagée', async () => {
    const wrapper = mount(CahierBarChart, { props: { bars: modele() } })
    expect(wrapper.find('.cahier-barres__valeur').exists()).toBe(false)
    expect(wrapper.find('[data-barre="0"]').text()).not.toContain('50')
    expect(wrapper.find('.cahier-figure-tooltip').exists()).toBe(false)
    await wrapper.find('[data-barre="0"]').trigger('pointerenter', { pointerType: 'mouse' })
    const infobulle = wrapper.find('.cahier-figure-tooltip')
    expect(infobulle.exists()).toBe(true)
    expect(infobulle.text()).toContain('Accès en voiture')
    expect(infobulle.text()).toContain('50 %')
    await wrapper.find('[data-barre="0"]').trigger('pointerleave', { pointerType: 'mouse' })
    expect(wrapper.find('.cahier-figure-tooltip').exists()).toBe(false)
  })

  it('l\'infobulle d\'une pile liste ses segments et leur total ; une barre absente se dit non disponible', async () => {
    const pile = modele({ bars: [{
      key: 'p', id: 'p', name: 'Pile', territory: null, total: 70, missing: false, sourceIndex: 0,
      segments: [
        { key: 'a', cellLabel: 'Voiture', value: 50, reason: null, unit: '%', fill: '#111111', fraction: 0.7 },
        { key: 'b', cellLabel: 'Vélo', value: 20, reason: null, unit: '%', fill: '#222222', fraction: 0.3 },
      ],
    }, modele().bars[1]!] })
    const wrapper = mount(CahierBarChart, { props: { bars: pile } })
    await wrapper.find('[data-barre="0"]').trigger('pointerenter', { pointerType: 'mouse' })
    expect(wrapper.find('.cahier-figure-tooltip').text()).toContain('Total')
    expect(wrapper.find('.cahier-figure-tooltip').text()).toContain('70 %')
    await wrapper.find('[data-barre="1"]').trigger('pointerenter', { pointerType: 'mouse' })
    expect(wrapper.find('.cahier-figure-tooltip').text()).toContain('non disponible')
  })

  it('en Lignes, les barres sont dessinées horizontalement avec le cadre partagé', () => {
    const wrapper = mount(CahierBarChart, { props: { bars: modele({ orientation: 'lignes' }) } })
    const segment = wrapper.find('[data-segment]')
    expect(Number(segment.attributes('height'))).toBeGreaterThan(0)
    expect(Number(segment.attributes('width'))).toBeGreaterThan(Number(segment.attributes('height')) / 4)
    expect(wrapper.find('.cahier-figure-axes').exists()).toBe(true)
    expect(wrapper.find('.cahier-figure-axis-labels').exists()).toBe(true)
  })

  it('la légende n\'est plus dessinée ici : c\'est le texte de légende de la Figure', () => {
    const wrapper = mount(CahierBarChart, { props: { bars: modele() } })
    expect(wrapper.find('.cahier-barres__legende').exists()).toBe(false)
  })

  it('une hauteur explicite dessine un aperçu moitié moindre que la figure normale', () => {
    const normale = mount(CahierBarChart, { props: { bars: modele(), height: 'normal' } })
    const apercu = mount(CahierBarChart, { props: { bars: modele(), height: 'normal', heightPx: 170 } })
    expect(normale.find('svg').attributes('viewBox')).toContain('0 0 640 340')
    expect(apercu.find('svg').attributes('viewBox')).toContain('0 0 640 170')
  })

  it('sur la figure de la page (Modifier), l’étiquette s’édite sans mode toile', async () => {
    for (const orientation of ['colonnes', 'lignes'] as const) {
      const wrapper = mount(CahierBarChart, { props: { bars: modele({ orientation }), editableLabels: true } })
      await wrapper.find('[data-nom-barre="b2"]').trigger('click')
      const champ = wrapper.find('[data-edition-nom]')
      expect(champ.exists()).toBe(true)
      await champ.setValue('Vélo renommé')
      await champ.trigger('keydown', { key: 'Enter' })
      expect(wrapper.emitted('editBarLabel')!.at(-1)).toEqual(['b2', 'Vélo renommé'])
      expect(wrapper.emitted('selectBar')).toBeUndefined()
    }
  })

  it('un appui sur l’étiquette ne démarre pas le glisser de la barre (le clic arrive à l’édition)', async () => {
    const wrapper = mount(CahierBarChart, { props: { bars: modele(), interactive: true } })
    const etiquette = wrapper.find('[data-nom-barre="b1"]')
    await etiquette.trigger('pointerdown', { pointerType: 'mouse', pointerId: 1 })
    await etiquette.trigger('click')
    expect(wrapper.find('[data-edition-nom]').exists()).toBe(true)
    expect(wrapper.emitted('dropBar')).toBeUndefined()
  })

  it('la largeur réglée change l’épaisseur des barres, en Colonnes comme en Lignes (#1369)', () => {
    const largeurDe = (barWidth: 'fine' | 'moyenne' | 'large', orientation: 'colonnes' | 'lignes') => {
      const w = mount(CahierBarChart, { props: { bars: modele({ barWidth, orientation }) } })
      const segment = w.find('[data-segment]')
      return Number(segment.attributes(orientation === 'colonnes' ? 'width' : 'height'))
    }
    for (const orientation of ['colonnes', 'lignes'] as const) {
      expect(largeurDe('fine', orientation)).toBeLessThan(largeurDe('moyenne', orientation))
      expect(largeurDe('moyenne', orientation)).toBeLessThan(largeurDe('large', orientation))
    }
  })

  it('annonce sa boîte de titre tourné, celle de la géométrie réelle', () => {
    const wrapper = mount(CahierBarChart, { props: { bars: modele(), height: 'normal', yTitle: 'Unité' } })
    const boite = wrapper.emitted('geometry')!.at(-1)![0] as { plotHeight: number; bottomMargin: number }
    expect(boite.plotHeight).toBeGreaterThan(100)
    // #1613 round 3 : noms sur une ligne droite — la marge basse épouse
    // les étiquettes (18 + descente 3 + garde 3), plus le plancher 36.
    expect(boite.bottomMargin).toBe(24)
  })

  it('« Étiquettes inclinées » tourne les noms à −45° en Colonnes comme en Lignes (#1611)', () => {
    const incline = mount(CahierBarChart, { props: { bars: modele({ inclineLabels: true }) } })
    expect(incline.find('[data-nom-barre="b1"]').attributes('transform')).toContain('rotate(-45')
    const lignes = mount(CahierBarChart, { props: { bars: modele({ inclineLabels: true, orientation: 'lignes' }) } })
    expect(lignes.find('[data-nom-barre="b1"]').attributes('transform')).toContain('rotate(-45')
  })

  it('en lecteur, chaque étiquette dessinée porte son nom complet en aria-label (#1564)', () => {
    const wrapper = mount(CahierBarChart, { props: { bars: modele() } })
    expect(wrapper.find('[data-nom-barre="b1"]').attributes('aria-label')).toBe('Accès en voiture')
    const modeleVue = mount(CahierBarChart, { props: { bars: modele(), editableLabels: true } })
    expect(modeleVue.find('[data-nom-barre="b1"]').attributes('aria-label')).toContain('Accès en voiture')
  })

  it('l’infobulle ne répète pas le titre quand le nom est déjà le territoire (#1564)', async () => {
    const barre = {
      ...modele().bars[0]!,
      name: 'Commune A',
      territory: { id: '22001', type: 'commune', nom: 'Commune A' },
    }
    const wrapper = mount(CahierBarChart, {
      props: { bars: modele({ bars: [barre, modele().bars[1]!] }) },
    })
    await wrapper.find('[data-barre="0"]').trigger('pointerenter', { pointerType: 'mouse' })
    const infobulle = wrapper.find('.cahier-figure-tooltip')
    expect(infobulle.text()).toContain('Commune A')
    expect(infobulle.find('.cahier-figure-tooltip-subtitle').exists()).toBe(false)
  })

  it('sans noms (#1564) : aucun libellé dessiné, mais le nom reste dans l’infobulle', async () => {
    const wrapper = mount(CahierBarChart, { props: { bars: modele({ namesVisible: false }) } })
    expect(wrapper.findAll('.cahier-barres__nom')).toHaveLength(0)
    await wrapper.find('[data-barre="0"]').trigger('pointerenter', { pointerType: 'mouse' })
    expect(wrapper.find('.cahier-figure-tooltip').text()).toContain('Accès en voiture')
  })

  it('une surcharge de barre prime sur le défaut de figure, et une surcharge de créneau prime sur ses barres', () => {
    const barres = [{ ...modele().bars[0]!, showName: true }, modele().bars[1]!]
    const seule = mount(CahierBarChart, { props: { bars: modele({ namesVisible: false, bars: barres }) } })
    expect(seule.findAll('.cahier-barres__nom')).toHaveLength(1)
    expect(seule.find('[data-nom-barre="b1"]').exists()).toBe(true)
    const base = modele()
    const groupes = base.groupes.map((groupe, i) => (i === 0 ? { ...groupe, showName: false } : groupe))
    const masque = mount(CahierBarChart, { props: { bars: modele({ groupes, bars: barres }) } })
    expect(masque.find('[data-nom-barre="b1"]').exists()).toBe(false)
    expect(masque.find('[data-nom-barre="b2"]').exists()).toBe(true)
  })

  it('un nom très long est tronqué avec une ellipse, et son nom complet reste dans l’infobulle et le titre SVG', async () => {
    const long = 'Résidences principales dans la commune et ses alentours immédiats'
    const wrapper = mount(CahierBarChart, {
      props: { bars: modele({ bars: [{ ...modele().bars[0]!, name: long }, modele().bars[1]!] }) },
    })
    const etiquette = wrapper.find('[data-nom-barre="b1"]')
    const texteAffiche = etiquette.findAll('tspan').map((tspan) => tspan.text()).join(' ')
    expect(texteAffiche).toContain('…')
    expect(texteAffiche.length).toBeLessThan(long.length)
    expect(etiquette.find('title').text()).toBe(long)
    await wrapper.find('[data-barre="0"]').trigger('pointerenter', { pointerType: 'mouse' })
    expect(wrapper.find('.cahier-figure-tooltip').text()).toContain(long)
  })

  it('avec 61 barres dans un aperçu bas, les étiquettes inclinées restent dans la boîte de la figure', () => {
    const long = 'CA de la Presqu’île de Guérande'
    const barres = Array.from({ length: 61 }, (_, i) => ({
      ...modele().bars[0]!, id: `b${i}`, key: `b${i}`, sourceIndex: i, name: `${long} ${i}`,
    }))
    const wrapper = mount(CahierBarChart, {
      props: { bars: modele({ bars: barres, inclineLabels: true }), height: 'normal', heightPx: 170 },
    })
    const viewBox = wrapper.find('svg').attributes('viewBox')!.split(' ').map(Number)
    const largeur = viewBox[2]!
    const hauteur = viewBox[3]!
    const etiquettes = wrapper.findAll('.cahier-barres__nom')
    // Les étiquettes trop serrées sont éclaircies : aucune ne chevauche sa voisine.
    expect(etiquettes.length).toBeLessThan(61)
    expect(etiquettes.length).toBeGreaterThan(0)
    let tronquee = false
    const abscisses: number[] = []
    for (const etiquette of etiquettes) {
      const texte = etiquette.findAll('tspan').map((tspan) => tspan.text()).join('')
      if (texte.includes('…')) tronquee = true
      const x = Number(etiquette.attributes('x'))
      const y = Number(etiquette.attributes('y'))
      const transform = etiquette.attributes('transform') ?? ''
      if (transform.includes('rotate(-45')) {
        const longeurPx = texte.length * 7.4 * Math.SQRT1_2
        expect(x - longeurPx).toBeGreaterThanOrEqual(0)
        expect(y + longeurPx).toBeLessThanOrEqual(hauteur)
      }
      expect(x).toBeLessThanOrEqual(largeur)
      expect(etiquette.find('title').text()).toContain(long)
      abscisses.push(x)
    }
    abscisses.sort((a, b) => a - b)
    for (let i = 1; i < abscisses.length; i += 1) {
      expect((abscisses[i]! - abscisses[i - 1]!) * Math.SQRT1_2).toBeGreaterThanOrEqual(11)
    }
    // Chaque barre garde son nom complet en titre ou aria, même sans étiquette dessinée.
    const groupes = wrapper.findAll('[data-groupe]')
    expect(groupes).toHaveLength(61)
    for (const groupe of groupes) {
      expect(groupe.attributes('aria-label')).toContain(long)
      expect(groupe.find('title').text()).toContain(long)
    }
    const barresRendues = wrapper.findAll('.cahier-barres__barre')
    expect(barresRendues).toHaveLength(61)
    for (const barre of barresRendues) {
      expect(barre.attributes('aria-label')).toContain(long)
    }
    expect(tronquee).toBe(true)
  })

  it('en Lignes avec 61 barres, les noms restent dans la boîte de la figure', () => {
    const long = 'CA de la Presqu’île de Guérande et alentours'
    const barres = Array.from({ length: 61 }, (_, i) => ({
      ...modele().bars[0]!, id: `b${i}`, key: `b${i}`, sourceIndex: i, name: `${long} ${i}`,
    }))
    const wrapper = mount(CahierBarChart, {
      props: { bars: modele({ bars: barres, orientation: 'lignes' }), height: 'normal', heightPx: 170 },
    })
    const [, , , hauteur] = wrapper.find('svg').attributes('viewBox')!.split(' ').map(Number) as [number, number, number, number]
    const etiquettes = wrapper.findAll('.cahier-barres__nom')
    // Les étiquettes trop serrées sont éclaircies pour ne plus se chevaucher.
    expect(etiquettes.length).toBeLessThan(61)
    expect(etiquettes.length).toBeGreaterThan(0)
    const boites: Array<{ centre: number; hauteur: number; x: number; lignes: number }> = []
    for (const etiquette of etiquettes) {
      const x = Number(etiquette.attributes('x'))
      const y = Number(etiquette.attributes('y'))
      const lignes = etiquette.findAll('tspan')
      const plusLongue = Math.max(...lignes.map((ligne) => ligne.text().length))
      expect(x - plusLongue * 7.4).toBeGreaterThanOrEqual(0)
      expect(y + (lignes.length - 1) * 13).toBeLessThanOrEqual(hauteur)
      boites.push({
        centre: y - 4 + (lignes.length - 1) * 6.5,
        hauteur: (lignes.length - 1) * 13 + 11,
        x,
        lignes: lignes.length,
      })
    }
    boites.sort((a, b) => a.centre - b.centre)
    for (let i = 1; i < boites.length; i += 1) {
      expect(boites[i]!.centre - boites[i - 1]!.centre)
        .toBeGreaterThanOrEqual((boites[i]!.hauteur + boites[i - 1]!.hauteur) / 2)
    }
    for (const groupe of wrapper.findAll('[data-groupe]')) {
      expect(groupe.attributes('aria-label')).toContain(long)
      expect(groupe.find('title').text()).toContain(long)
    }
  })

  it('sur une figure large, les 61 noms de Colonnes sont tous dessinés, verticaux et sans chevauchement (#1564)', async () => {
    const noms = Array.from({ length: 61 }, (_, i) => `CA de la Presqu'île de Guérande ${i}`)
    const barres = noms.map((name, i) => ({
      ...modele().bars[0]!, id: `b${i}`, key: `b${i}`, sourceIndex: i, name,
    }))
    // Aperçu de dialogue (996 × 170) et figure de page / lecteur (1010 × 340).
    const cas = [
      { largeur: 996, hauteur: 170, heightPx: 170 },
      { largeur: 1010, hauteur: 340, heightPx: undefined },
    ] as const
    for (const { largeur, hauteur, heightPx } of cas) {
      const wrapper = await avecLargeur(largeur, async () => {
        const w = mount(CahierBarChart, {
          props: {
            bars: modele({ bars: barres }),
            height: 'normal',
            ...(heightPx === undefined ? {} : { heightPx }),
          },
        })
        await nextTick()
        return w
      })
      const viewBox = wrapper.find('svg').attributes('viewBox')!.split(' ').map(Number)
      expect(viewBox[2]).toBe(largeur)
      expect(viewBox[3]).toBe(hauteur)
      const etiquettes = wrapper.findAll('.cahier-barres__nom')
      // Aucun éclaircissement silencieux : les 61 EPCI ont leur nom.
      expect(etiquettes).toHaveLength(61)
      const abscisses: number[] = []
      for (const etiquette of etiquettes) {
        expect(etiquette.attributes('transform')).toContain('rotate(-90')
        const texte = etiquette.findAll('tspan').map((tspan) => tspan.text()).join('')
        expect(texte.endsWith('…')).toBe(true)
        expect(texte.length).toBeLessThanOrEqual(LONGUEUR_MAX_LIBELLE)
        expect(etiquette.find('title').text()).toMatch(/^CA de la Presqu'île de Guérande \d+$/)
        expect(etiquette.attributes('aria-label')).toMatch(/^CA de la Presqu'île de Guérande \d+$/)
        const x = Number(etiquette.attributes('x'))
        const y = Number(etiquette.attributes('y'))
        // Le nom vertical descend dans la marge du bas, jamais hors figure.
        expect(x - 11).toBeGreaterThanOrEqual(0)
        expect(y).toBeGreaterThan(0)
        expect(y + texte.length * 7.4).toBeLessThanOrEqual(hauteur)
        abscisses.push(x)
      }
      abscisses.sort((a, b) => a - b)
      for (let i = 1; i < abscisses.length; i += 1) {
        expect(abscisses[i]! - abscisses[i - 1]!).toBeGreaterThanOrEqual(11)
      }
      expect(wrapper.findAll('[data-groupe]')).toHaveLength(61)
      expect(wrapper.findAll('[data-barre]')).toHaveLength(61)
      expect(wrapper.find('[data-groupe]').attributes('aria-label')).toMatch(/^CA de la Presqu'île de Guérande \d+$/)
      wrapper.unmount()
    }
  })

  it('rotation automatique : 44 à 61 barres de 30 caractères dessinent tous les noms, contenus, en 996 et 1010 px (#1564)', async () => {
    const cas = [
      { largeur: 996, hauteur: 170, heightPx: 170 },
      { largeur: 1010, hauteur: 340, heightPx: undefined },
    ] as const
    for (const { largeur, hauteur, heightPx } of cas) {
      for (const nombre of [44, 45, 46, 48, 50, 51, 61]) {
        const barres = barresEnNombre(nombre)
        expect(barres[0]!.name).toHaveLength(LONGUEUR_MAX_LIBELLE)
        const wrapper = await monterBarres(barres, largeur, heightPx)
        const etiquettes = wrapper.findAll('.cahier-barres__nom')
        // La rotation choisie est celle qui tient réellement : aucun éclaircissement.
        expect(etiquettes, `${nombre} barres à ${largeur}px`).toHaveLength(nombre)
        expect(wrapper.findAll('[data-groupe]')).toHaveLength(nombre)
        for (const etiquette of etiquettes) {
          const texte = etiquette.findAll('tspan').map((tspan) => tspan.text()).join('')
          expect(texte.length).toBeGreaterThan(0)
          expect(texte.length).toBeLessThanOrEqual(LONGUEUR_MAX_LIBELLE)
          const x = Number(etiquette.attributes('x'))
          const y = Number(etiquette.attributes('y'))
          const transform = etiquette.attributes('transform') ?? ''
          if (transform.includes('rotate(-90')) {
            expect(x - 11).toBeGreaterThanOrEqual(0)
            expect(y + texte.length * 7.4).toBeLessThanOrEqual(hauteur)
          } else {
            expect(transform).toContain('rotate(-45')
            const longueur = texte.length * 7.4 * Math.SQRT1_2
            expect(x - longueur).toBeGreaterThanOrEqual(-0.5)
            expect(y + longueur).toBeLessThanOrEqual(hauteur + 0.5)
          }
        }
        wrapper.unmount()
      }
    }
  })

  it('invariant : en Colonnes automatiques, aucun nom n’est éclairci tant que le créneau vertical tient la hauteur de ligne (#1564)', async () => {
    const tailles = [30, 40, 44, 45, 46, 48, 50, 51, 55, 61, 68, 69, 70, 71]
    for (const [largeur, hauteur] of [[996, 170], [1010, 340]] as const) {
      for (const nombre of tailles) {
        const wrapper = await monterBarres(barresEnNombre(nombre), largeur, hauteur === 170 ? 170 : undefined)
        const etiquettes = wrapper.findAll('.cahier-barres__nom')
        // Créneau vertical réalisé = largeur utile (marge gauche de base 64, droite 26) / emplacements.
        const creneauVertical = (largeur - 64 - 26) / nombre
        if (creneauVertical >= 13) {
          expect(etiquettes, `${nombre} barres à ${largeur}px`).toHaveLength(nombre)
        } else {
          expect(etiquettes.length, `${nombre} barres à ${largeur}px`).toBeLessThan(nombre)
        }
        wrapper.unmount()
      }
    }
  })

  it('figure publiée (lecteur, DocumentRenderer) : les noms longs sont tronqués comme dans l’éditeur (#1564)', () => {
    const long1 = 'CC Auray Quiberon Terre Atlantique'
    const long2 = "CC de l'Oust à Brocéliande Communauté"
    const reference: Territoire[] = [
      { territoire: '22001', type: 'commune', nom: 'Commune A', departement: '22', epci: '200000001' },
      { territoire: '22002', type: 'commune', nom: 'Commune B', departement: '22', epci: '200000001' },
    ]
    const CELL = { resource: 'indicateur', coordinates: {} }
    const discovery = [{ resource_id: 'indicateur', label: 'Indicateur', unit: '', cellule: { coordinates: [] } }]
    const cohorts = [{
      key: `${cellKey(CELL)}|commune`, cell: CELL, level: 'commune',
      availability: { status: 'available' },
      values: [
        { territory: '22001', type: 'commune', nom: 'Commune A', value: 10, status: 'measured', sources: [] },
        { territory: '22002', type: 'commune', nom: 'Commune B', value: 20, status: 'measured', sources: [] },
      ],
    }]
    const spec = {
      prereglage: 'barres', mark: 'bar', rows: { kind: 'level', level: 'commune' },
      encodings: {}, display: { },
      texts: {},
      bars: {
        bars: [
          { id: 'g1', barres: [{ id: 'b1', segments: [{ cell: CELL, territory: { kind: 'fixed', type: 'commune', id: '22001' } }] }] },
          { id: 'g2', barres: [{ id: 'b2', segments: [{ cell: CELL, territory: { kind: 'fixed', type: 'commune', id: '22002' } }] }] },
        ],
        orientation: 'colonnes', sort: 'manuel', percentScale: false, nameSource: 'cellule',
        labels: { b1: long1, b2: long2 },
      },
    } as CahierFigureSpec
    const doc = {
      type: 'doc',
      content: [{ type: 'figure', attrs: { id: 'f1', spec, width: 'full', height: 'normal' }, content: [] }],
    } as any
    const wrapper = mount(DocumentRenderer, { props: { conditionsDuCahier: LISTE_CONDITIONS_VIDE, document: doc, reference, cohorts: cohorts as any, discovery: discovery as any } })
    for (const [barId, long] of [['b1', long1], ['b2', long2]] as const) {
      const etiquette = wrapper.find(`[data-nom-barre="${barId}"]`)
      const texte = etiquette.findAll('tspan').map((tspan) => tspan.text()).join(' ')
      expect(texte).toBe(tronquerLibelle(long))
      expect(texte.endsWith('…')).toBe(true)
      expect(etiquette.find('title').text()).toBe(long)
      expect(etiquette.attributes('aria-label')).toBe(long)
    }
    expect(wrapper.find('[data-barre="0"]').attributes('aria-label')).toBe(long1)
    wrapper.unmount()
  })

  it('avec 5 barres, toutes les étiquettes ordinaires sont dessinées (#1564)', () => {
    const barres = Array.from({ length: 5 }, (_, i) => ({
      ...modele().bars[0]!, id: `b${i}`, key: `b${i}`, sourceIndex: i, name: `Territoire ${i + 1}`,
    }))
    for (const orientation of ['colonnes', 'lignes'] as const) {
      const wrapper = mount(CahierBarChart, { props: { bars: modele({ bars: barres, orientation }) } })
      expect(wrapper.findAll('.cahier-barres__nom')).toHaveLength(5)
    }
  })

  it('inclinée, une étiquette longue est tronquée au maximum affiché : la marge du bas grandit pour la loger', () => {
    const long = 'Résidences principales dans la commune'
    const incline = mount(CahierBarChart, {
      props: {
        bars: modele({
          inclineLabels: true,
          bars: [{ ...modele().bars[0]!, name: long }, modele().bars[1]!],
        }),
      },
    })
    const etiquette = incline.find('[data-nom-barre="b1"]')
    const texte = etiquette.findAll('tspan').map((tspan) => tspan.text()).join('')
    expect(texte).toBe(tronquerLibelle(long))
    expect(texte.length).toBeLessThanOrEqual(LONGUEUR_MAX_LIBELLE)
    expect(texte.endsWith('…')).toBe(true)
    expect(etiquette.find('title').text()).toBe(long)
    const boite = incline.emitted('geometry')!.at(-1)![0] as { bottomMargin: number }
    expect(boite.bottomMargin).toBeGreaterThan(96)
  })

  it('clavier : Entrée commet et rend le focus à l’étiquette ; Échap l’annule et le rend ; « Automatique » aussi (#1598)', async () => {
    const personnalisee = modele({
      bars: [{ ...modele().bars[0]!, name: 'Nom écrit', defaultName: 'Accès en voiture', customLabel: true }, modele().bars[1]!],
    })
    const wrapper = mount(CahierBarChart, {
      attachTo: document.body,
      props: { bars: personnalisee, editableLabels: true },
    })
    try {
      const etiquette = wrapper.find('[data-nom-barre="b1"]')
      await etiquette.trigger('keydown', { key: 'Enter' })
      await nextTick()
      expect(wrapper.find('[data-edition-nom]').exists()).toBe(true)
      expect(document.activeElement).toBe(wrapper.find('[data-edition-nom]').element)
      await wrapper.find('[data-edition-nom]').setValue('Nouveau nom')
      await wrapper.find('[data-edition-nom]').trigger('keydown', { key: 'Enter' })
      await nextTick()
      expect(document.activeElement).toBe(etiquette.element)

      await etiquette.trigger('keydown', { key: 'Enter' })
      await nextTick()
      await wrapper.find('[data-edition-nom]').trigger('keydown', { key: 'Escape' })
      await nextTick()
      expect(document.activeElement).toBe(etiquette.element)

      await etiquette.trigger('keydown', { key: 'Enter' })
      await nextTick()
      await wrapper.find('[data-edition-auto]').trigger('click')
      await nextTick()
      expect(document.activeElement).toBe(etiquette.element)
    } finally {
      wrapper.unmount()
      document.body.innerHTML = ''
    }
  })

  it('en toile, cliquer le nom d’une barre l’édite sur place ; « auto » rend le nom automatique', async () => {
    const wrapper = mount(CahierBarChart, { props: { bars: modele(), interactive: true } })
    await wrapper.find('[data-nom-barre="b1"]').trigger('click')
    const champ = wrapper.find('[data-edition-nom]')
    expect(champ.exists()).toBe(true)
    await champ.setValue('Mon accès voiture')
    await champ.trigger('keydown', { key: 'Enter' })
    expect(wrapper.emitted('editBarLabel')!.at(-1)).toEqual(['b1', 'Mon accès voiture'])
    expect(wrapper.emitted('selectBar')!.at(-1)).toEqual(['b1'])

    const personnalisee = modele({
      bars: [{ ...modele().bars[0]!, name: 'Nom écrit', defaultName: 'Accès en voiture', customLabel: true }, modele().bars[1]!],
    })
    const vue = mount(CahierBarChart, { props: { bars: personnalisee, interactive: true } })
    await vue.find('[data-nom-barre="b1"]').trigger('click')
    expect(vue.find('[data-edition-auto]').text()).toBe('Automatique')
    await vue.find('[data-edition-auto]').trigger('click')
    expect(vue.emitted('editBarLabel')!.at(-1)).toEqual(['b1', null])
  })

  /* ------------------------------------------------ Barres groupées (#1452) */

  function sousBarre(id: string, nom: string, total: number | null, extra: Partial<FigureBarModel> = {}): FigureBarModel {
    return {
      id, key: id, name: nom, territory: { id: '22001', type: 'commune', nom: 'Commune A' },
      total, missing: total === null, sourceIndex: 0,
      segments: [{ key: `seg-${id}`, cellLabel: nom, value: total, reason: total === null ? 'Valeur absente.' : null, unit: '%', fill: '#111111', fraction: total === null ? 0 : 1 }],
      ...extra,
    }
  }

  function modeleGroupe(override: Partial<FigureBarsModel> = {}): FigureBarsModel {
    const b1 = sousBarre('b1', 'Voiture', 50, { groupeId: 'g1' })
    const b2 = sousBarre('b2', 'Vélo', 20, { groupeId: 'g1' })
    b2.segments[0]!.alpha = 45
    b2.segments[0]!.fill = 'color-mix(in srgb, #222222 45%, transparent)'
    const b3 = sousBarre('b3', 'Piéton', 30, { groupeId: 'g2' })
    const groupes: FigureBarGroupModel[] = [
      { id: 'g1', name: 'Mobilité douce', barres: [b1, b2], sourceIndex: 0, missing: false },
      { id: 'g2', name: 'Piéton', barres: [b3], sourceIndex: 1, missing: false },
    ]
    return {
      ...modele({ groupes, bars: [b1, b2, b3] }),
      ...override,
    }
  }

  it('un groupe dessine ses sous-barres côte à côte dans son créneau, avec son crochet (#1452)', () => {
    const wrapper = mount(CahierBarChart, { props: { bars: modeleGroupe() } })
    expect(wrapper.findAll('[data-groupe]')).toHaveLength(2)
    expect(wrapper.find('[data-groupe="g1"]').findAll('[data-barre-id]')).toHaveLength(2)
    expect(wrapper.findAll('[data-segment]')).toHaveLength(3)
    const [premier, second] = wrapper.find('[data-groupe="g1"]').findAll('[data-segment]')
    const x1 = Number(premier!.attributes('x'))
    const x2 = Number(second!.attributes('x'))
    expect(x2).toBeGreaterThan(x1)
    expect(x2).toBeGreaterThanOrEqual(x1 + Number(premier!.attributes('width')))
    // Le groupe forme une paire serrée au centre du créneau (le libellé du créneau y est centré).
    const milieuPaire = (x1 + Number(premier!.attributes('width')) / 2 + x2 + Number(second!.attributes('width')) / 2) / 2
    const centreCreneau = Number(wrapper.find('[data-nom-groupe="g1"]').attributes('x'))
    expect(Math.abs(milieuPaire - centreCreneau)).toBeLessThan(2)
    // Aucun crochet statique dans la figure rendue (#1452 revue) : seulement l'aperçu de glisser en toile.
    expect(wrapper.findAll('[data-crochet-groupe]')).toHaveLength(0)
    // Le libellé du créneau est celui du groupe, pas une répétition des sous-barres.
    expect(wrapper.find('[data-nom-groupe="g1"]').text()).toContain('Mobilité douce')
    expect(wrapper.find('[data-nom-barre="b3"]').text()).toContain('Piéton')
  })

  it('en Lignes, les sous-barres d’un groupe se dessinent en rangées dans le créneau (#1452)', () => {
    const wrapper = mount(CahierBarChart, { props: { bars: modeleGroupe({ orientation: 'lignes' }) } })
    expect(wrapper.findAll('[data-groupe]')).toHaveLength(2)
    const segments = wrapper.find('[data-groupe="g1"]').findAll('[data-segment]')
    expect(segments).toHaveLength(2)
    const y1 = Number(segments[0]!.attributes('y'))
    const y2 = Number(segments[1]!.attributes('y'))
    expect(y2).toBeGreaterThan(y1)
    expect(y2).toBeGreaterThanOrEqual(y1 + Number(segments[0]!.attributes('height')))
    expect(wrapper.find('[data-nom-groupe="g1"]').text()).toContain('Mobilité douce')
  })

  it('l’alpha d’un segment arrive au segment dessiné (#1452, #1489)', () => {
    const wrapper = mount(CahierBarChart, { props: { bars: modeleGroupe() } })
    const segment = wrapper.find('[data-barre-id="b2"] [data-segment]')
    expect(segment.attributes('fill')).toBe('color-mix(in srgb, #222222 45%, transparent)')
    expect(segment.attributes('data-alpha')).toBe('45')
    expect(wrapper.find('[data-barre-id="b1"] [data-segment]').attributes('data-alpha')).toBeUndefined()
  })

  it('le libellé d’un créneau multi-sous-barres s’édite par l’id du groupe (#1452)', async () => {
    const wrapper = mount(CahierBarChart, { props: { bars: modeleGroupe(), interactive: true } })
    await wrapper.find('[data-nom-groupe="g1"]').trigger('click')
    const champ = wrapper.find('[data-edition-nom]')
    expect(champ.exists()).toBe(true)
    await champ.setValue('Modes doux')
    await champ.trigger('keydown', { key: 'Enter' })
    expect(wrapper.emitted('editGroupLabel')!.at(-1)).toEqual(['g1', 'Modes doux'])
    // L'édition du créneau sélectionne sa première sous-barre dans la toile.
    expect(wrapper.emitted('selectBar')!.at(-1)).toEqual(['b1'])
  })

  it('un singleton portant un libellé de créneau s’édite comme un créneau, pas comme sa barre (#1452 revue)', async () => {
    const piegee = modele({
      groupes: [{
        id: 'g1', name: 'Libellé du créneau', defaultName: 'Nom de la barre', customLabel: true,
        barres: [sousBarre('b1', 'Nom de la barre', 50, { groupeId: 'g1' })], sourceIndex: 0, missing: false,
      }],
    })
    const wrapper = mount(CahierBarChart, { props: { bars: piegee, interactive: true } })
    await wrapper.find('[data-nom-groupe="g1"]').trigger('click')
    const champ = wrapper.find('[data-edition-nom]')
    expect(champ.exists()).toBe(true)
    await champ.setValue('   ')
    await champ.trigger('keydown', { key: 'Enter' })
    expect(wrapper.emitted('editGroupLabel')!.at(-1)).toEqual(['g1', null])
    expect(wrapper.emitted('editBarLabel')).toBeUndefined()
  })

  it('en Lignes, l’étiquette du créneau s’édite aussi par son id de groupe (#1452 revue)', async () => {
    const wrapper = mount(CahierBarChart, { props: { bars: modeleGroupe({ orientation: 'lignes' }), interactive: true } })
    await wrapper.find('[data-nom-groupe="g1"]').trigger('click')
    const champ = wrapper.find('[data-edition-nom]')
    expect(champ.exists()).toBe(true)
    await champ.setValue('Rangée doux')
    await champ.trigger('keydown', { key: 'Enter' })
    expect(wrapper.emitted('editGroupLabel')!.at(-1)).toEqual(['g1', 'Rangée doux'])
  })

  it('en toile, le crochet paraît sur le créneau visé pendant un glisser au centre — et seulement lui (#1452 revue)', async () => {
    const wrapper = mount(CahierBarChart, { props: { bars: modeleGroupe(), interactive: true, toile: true } })
    const svg = wrapper.find('.cahier-barres__svg').element as unknown as HTMLElement
    svg.getBoundingClientRect = () => domRect({ width: 640, height: 340 })
    expect(wrapper.findAll('[data-crochet-groupe]')).toHaveLength(0)
    await wrapper.find('[data-barre-id="b1"]').trigger('pointerdown', { pointerType: 'mouse', pointerId: 1 })
    await wrapper.find('.cahier-barres__svg').trigger('pointermove', { clientX: 339, clientY: 100 })
    expect(wrapper.findAll('[data-crochet-groupe]').map((n) => n.attributes('data-crochet-groupe'))).toEqual(['g2'])
    await wrapper.find('.cahier-barres__svg').trigger('pointerup')
    expect(wrapper.findAll('[data-crochet-groupe]')).toHaveLength(0)
  })

  it('dans son propre groupe, les bords extrêmes sont des réordonnancements vers la première/dernière place (#1452 revue)', async () => {
    const wrapper = mount(CahierBarChart, { props: { bars: modeleGroupe(), interactive: true } })
    const svg = wrapper.find('.cahier-barres__svg').element as unknown as HTMLElement
    svg.getBoundingClientRect = () => domRect({ width: 640, height: 340 })
    // 2 créneaux + « + » : créneau ≈ 183 px dès x=64. Moitié gauche de b1 (groupe g1) : x≈82.
    await wrapper.find('[data-barre-id="b2"]').trigger('pointerdown', { pointerType: 'mouse', pointerId: 1 })
    await wrapper.find('.cahier-barres__svg').trigger('pointermove', { clientX: 82, clientY: 100 })
    const frontiere = wrapper.find('[data-apercu="insertion-sous-barre"]')
    expect(frontiere.exists()).toBe(true)
    const xFrontiere = Number(frontiere.attributes('x1'))
    expect(xFrontiere).toBeGreaterThan(120)
    expect(xFrontiere).toBeLessThan(145)
    await wrapper.find('.cahier-barres__svg').trigger('pointerup')
    expect(wrapper.emitted('dropBar')!.at(-1)).toEqual([{
      barId: 'b2', groupeCibleId: 'g1', barreCibleId: 'b1', zone: 'centre', cote: 'avant',
    }])

    // Moitié droite de b2 (dernière de g1) : x≈229 → centre + après sur b2, jamais un dégagement.
    await wrapper.find('[data-barre-id="b1"]').trigger('pointerdown', { pointerType: 'mouse', pointerId: 1 })
    await wrapper.find('.cahier-barres__svg').trigger('pointermove', { clientX: 229, clientY: 100 })
    const frontiereFin = wrapper.find('[data-apercu="insertion-sous-barre"]')
    expect(frontiereFin.exists()).toBe(true)
    const xFin = Number(frontiereFin.attributes('x1'))
    expect(xFin).toBeGreaterThan(168)
    expect(xFin).toBeLessThan(192)
    await wrapper.find('.cahier-barres__svg').trigger('pointerup')
    expect(wrapper.emitted('dropBar')!.at(-1)).toEqual([{
      barId: 'b1', groupeCibleId: 'g1', barreCibleId: 'b2', zone: 'centre', cote: 'apres',
    }])
  })

  it('glisser une sous-barre : l’aperçu montre le crochet du créneau visé au centre, le trait aux bords (#1452)', async () => {
    const wrapper = mount(CahierBarChart, { props: { bars: modeleGroupe(), interactive: true } })
    const svg = wrapper.find('.cahier-barres__svg').element as unknown as HTMLElement
    svg.getBoundingClientRect = () => domRect({ width: 640, height: 340 })
    // 2 créneaux + « + » : créneau ≈ 183 px à partir de x=64. Centre du 2ᵉ créneau : x≈339.
    await wrapper.find('[data-barre-id="b1"]').trigger('pointerdown', { pointerType: 'mouse', pointerId: 1 })
    await wrapper.find('.cahier-barres__svg').trigger('pointermove', { clientX: 339, clientY: 100 })
    expect(wrapper.find('[data-apercu="groupe"]').exists()).toBe(true)
    expect(wrapper.emitted('dropBar')).toBeUndefined()
    // Hors toile (page), le même geste ne dessine jamais le crochet.
    const page = mount(CahierBarChart, { props: { bars: modeleGroupe(), editableLabels: true } })
    const svgPage = page.find('.cahier-barres__svg').element as unknown as HTMLElement
    svgPage.getBoundingClientRect = () => domRect({ width: 640, height: 340 })
    await page.find('[data-barre-id="b1"]').trigger('pointerdown', { pointerType: 'mouse', pointerId: 1 })
    await page.find('.cahier-barres__svg').trigger('pointermove', { clientX: 339, clientY: 100 })
    expect(page.findAll('[data-crochet-groupe]')).toHaveLength(0)
    // Bord avant du même créneau : trait d'insertion, toujours rien d'écrit.
    await wrapper.find('.cahier-barres__svg').trigger('pointermove', { clientX: 256, clientY: 100 })
    expect(wrapper.find('[data-apercu="insertion"]').exists()).toBe(true)
    await wrapper.find('.cahier-barres__svg').trigger('pointerup')
    expect(wrapper.emitted('dropBar')!.at(-1)).toEqual([{
      barId: 'b1', groupeCibleId: 'g2', barreCibleId: 'b3', zone: 'avant', cote: null,
    }])
  })

/**
 * Précision du pointeur (#1482) : la boîte rendue du SVG peut différer de
 * l'aspect du viewBox. `preserveAspectRatio` (xMidYMid meet par défaut)
 * centre alors le dessin et l'échelle uniforme ne vaut plus largeur/box.
 * Un repère visuel (position viewBox → pixels CSS) doit retomber sur le même
 * geste et la même ancre d'infobulle.
 */
describe('CahierBarChart — pointeur → viewBox sous letterboxing (#1482)', () => {
  function lireAncreX(wrapper: ReturnType<typeof mount>): number {
    const style = wrapper.find('.cahier-figure-tooltip').attributes('style') ?? ''
    const match = /--cahier-figure-tooltip-anchor-x:\s*([^;]+)/.exec(style)
    expect(match).not.toBeNull()
    return parseFloat(match![1]!)
  }

  it('en Colonnes, un glisser vers un repère visuel atteint le même créneau sous letterboxing', async () => {
    const wrapper = mount(CahierBarChart, { props: { bars: modeleGroupe(), interactive: true, toile: true } })
    const svg = wrapper.find('.cahier-barres__svg').element as unknown as HTMLElement
    // Boîte 640 × 200 pour un viewBox 640 × 340 : meet → échelle 10/17, marge gauche 131,76 px.
    svg.getBoundingClientRect = () => domRect({ width: 640, height: 200 })
    const echelle = 200 / 340
    const margeX = (640 - 640 * echelle) / 2
    // Repère visuel du point viewBox (428, 100) : dans le bord « après » du créneau g2 (≥ 430,67 en viewBox).
    const clientX = margeX + 428 * echelle
    const clientY = 100 * echelle
    await wrapper.find('[data-barre-id="b1"]').trigger('pointerdown', { pointerType: 'mouse', pointerId: 1, clientX, clientY: clientY + 10 })
    await wrapper.find('.cahier-barres__svg').trigger('pointermove', { clientX, clientY })
    await wrapper.find('.cahier-barres__svg').trigger('pointerup')
    expect(wrapper.emitted('dropBar')!.at(-1)).toEqual([{
      barId: 'b1', groupeCibleId: 'g2', barreCibleId: 'b3', zone: 'apres', cote: null,
    }])
  })

  it('en Lignes, l’axe des catégories suit l’échelle et l’origine verticales de la boîte, pas la largeur', async () => {
    const wrapper = mount(CahierBarChart, {
      props: { bars: modeleGroupe({ orientation: 'lignes' }), interactive: true, toile: true },
    })
    const svg = wrapper.find('.cahier-barres__svg').element as unknown as HTMLElement
    svg.getBoundingClientRect = () => domRect({ left: 20, top: 30, width: 640, height: 200 })
    const echelle = 200 / 340
    // Point viewBox y = 115 (début du créneau g2, zone « avant »), rendu dans la boîte.
    const clientX = 300
    const clientY = 30 + 115 * echelle
    await wrapper.find('[data-barre-id="b1"]').trigger('pointerdown', { pointerType: 'mouse', pointerId: 1, clientX, clientY: clientY - 10 })
    await wrapper.find('.cahier-barres__svg').trigger('pointermove', { clientX, clientY })
    await wrapper.find('.cahier-barres__svg').trigger('pointerup')
    expect(wrapper.emitted('dropBar')!.at(-1)).toEqual([{
      barId: 'b1', groupeCibleId: 'g2', barreCibleId: 'b3', zone: 'avant', cote: null,
    }])
  })

  it('l’infobulle s’ancre sur la barre rendue sous letterboxing, et lit preserveAspectRatio du SVG', async () => {
    const wrapper = mount(CahierBarChart, { props: { bars: modeleGroupe() } })
    const svg = wrapper.find('.cahier-barres__svg').element as unknown as HTMLElement
    svg.getBoundingClientRect = () => domRect({ width: 640, height: 200 })
    const segment = wrapper.find('[data-barre="0"] [data-segment]')
    const point = {
      x: Number(segment.attributes('x')) + Number(segment.attributes('width')) / 2,
      y: Number(segment.attributes('y')),
    }
    const echelle = 200 / 340
    const margeMeet = (640 - 640 * echelle) / 2
    await wrapper.find('[data-barre="0"]').trigger('pointerenter', { pointerType: 'mouse' })
    const ancreMeet = ((margeMeet + point.x * echelle) / 640) * 100
    expect(lireAncreX(wrapper)).toBeCloseTo(ancreMeet, 2)
    expect(ancreMeet).not.toBeCloseTo((point.x / 640) * 100, 2)

    await wrapper.find('[data-barre="0"]').trigger('pointerleave', { pointerType: 'mouse' })
    svg.setAttribute('preserveAspectRatio', 'xMaxYMid meet')
    await wrapper.find('[data-barre="0"]').trigger('pointerenter', { pointerType: 'mouse' })
    const margeDroite = 640 - 640 * echelle
    const ancreDroite = ((margeDroite + point.x * echelle) / 640) * 100
    expect(lireAncreX(wrapper)).toBeCloseTo(ancreDroite, 2)
    expect(ancreDroite).not.toBeCloseTo(ancreMeet, 2)
  })

  it('en toile, un clic à la position rendue d’une barre sélectionne exactement cette barre sous letterboxing', async () => {
    const wrapper = mount(CahierBarChart, { props: { bars: modeleGroupe(), interactive: true, toile: true } })
    const svg = wrapper.find('.cahier-barres__svg').element as unknown as HTMLElement
    svg.getBoundingClientRect = () => domRect({ width: 640, height: 200 })
    const echelle = 200 / 340
    const margeX = (640 - 640 * echelle) / 2
    const clic = async (vbX: number) => {
      svg.dispatchEvent(Object.assign(new Event('click', { bubbles: true }), {
        clientX: margeX + vbX * echelle,
        clientY: 100 * echelle,
      }))
      await wrapper.vm.$nextTick()
      return wrapper.emitted('selectBar')!.at(-1)
    }
    // 2 créneaux + « + » : créneau = 550/3 ; g1 [b1, b2] centré en 155,67 (pas 26 → b1 en 142,67), g2 [b3] centré en 339.
    const creneau = (640 - 64 - 26) / 3
    expect(await clic(64 + creneau * 0.5 - 13)).toEqual(['b1'])
    expect(await clic(64 + creneau * 1.5)).toEqual(['b3'])
  })
})

/**
 * Sous-barres groupées (#1482) : le pointeur vise les RECTANGLES DESSINÉS
 * (bloc centré d'épaisseurs et d'écarts), pas des parts égales du créneau.
 * À n >= 3 l'ancien découpage en parts égales envoyait le clic sur le centre
 * du premier rectangle vers la deuxième sous-barre.
 */
describe('CahierBarChart — sous-barres groupées : clic et glisser précis (#1482)', () => {
  function modeleGroupeN(n: number, override: Partial<FigureBarsModel> = {}): FigureBarsModel {
    const barres = Array.from({ length: n }, (_, i) =>
      sousBarre(`b${i + 1}`, `Sous-barre ${i + 1}`, 50 - i * 5, { groupeId: 'g1' }))
    const groupes: FigureBarGroupModel[] = [
      { id: 'g1', name: 'Groupe', defaultName: 'Groupe', barres, sourceIndex: 0, missing: false },
    ]
    return modele({ groupes, bars: barres, ...override })
  }

  function rectSegment(wrapper: ReturnType<typeof mount>, index: number) {
    const segment = wrapper.find(`[data-barre="${index}"] [data-segment]`)
    return {
      x: Number(segment.attributes('x')),
      y: Number(segment.attributes('y')),
      width: Number(segment.attributes('width')),
      height: Number(segment.attributes('height')),
    }
  }

  async function clicAttendu(
    wrapper: ReturnType<typeof mount>,
    svg: HTMLElement,
    clientX: number,
    clientY: number,
    idAttendu: string,
  ): Promise<void> {
    const avant = wrapper.emitted('selectBar')?.length ?? 0
    svg.dispatchEvent(Object.assign(new Event('click', { bubbles: true }), { clientX, clientY }))
    await wrapper.vm.$nextTick()
    const emissions = wrapper.emitted('selectBar') ?? []
    expect(emissions).toHaveLength(avant + 1)
    expect(emissions.at(-1)).toEqual([idAttendu])
  }

  it('en Colonnes, un clic dans chaque rectangle dessiné sélectionne exactement sa sous-barre (n = 2, 3, 4 ; fine/moyenne/large)', async () => {
    for (const barWidth of ['fine', 'moyenne', 'large'] as const) {
      for (const n of [2, 3, 4]) {
        const wrapper = mount(CahierBarChart, {
          props: { bars: modeleGroupeN(n, { barWidth }), interactive: true, toile: true },
        })
        const svg = wrapper.find('.cahier-barres__svg').element as unknown as HTMLElement
        svg.getBoundingClientRect = () => domRect({ width: 640, height: 340 })
        for (let index = 0; index < n; index++) {
          const rect = rectSegment(wrapper, index)
          for (const fraction of [0, 0.25, 0.5, 0.75, 1]) {
            await clicAttendu(
              wrapper,
              svg,
              rect.x + fraction * rect.width,
              rect.y + rect.height / 2,
              `b${index + 1}`,
            )
          }
        }
        wrapper.unmount()
      }
    }
  })

  it('en Lignes, un clic dans chaque rectangle dessiné sélectionne exactement sa sous-barre (n = 2, 3, 4 ; fine/moyenne/large)', async () => {
    for (const barWidth of ['fine', 'moyenne', 'large'] as const) {
      for (const n of [2, 3, 4]) {
        const wrapper = mount(CahierBarChart, {
          props: { bars: modeleGroupeN(n, { barWidth, orientation: 'lignes' }), interactive: true, toile: true },
        })
        const svg = wrapper.find('.cahier-barres__svg').element as unknown as HTMLElement
        svg.getBoundingClientRect = () => domRect({ width: 640, height: 340 })
        for (let index = 0; index < n; index++) {
          const rect = rectSegment(wrapper, index)
          for (const fraction of [0, 0.25, 0.5, 0.75, 1]) {
            await clicAttendu(
              wrapper,
              svg,
              rect.x + rect.width / 2,
              rect.y + fraction * rect.height,
              `b${index + 1}`,
            )
          }
        }
        wrapper.unmount()
      }
    }
  })

  it('un clic dans les rectangles groupés sélectionne la bonne sous-barre sous letterboxing', async () => {
    const wrapper = mount(CahierBarChart, {
      props: { bars: modeleGroupeN(3), interactive: true, toile: true },
    })
    const svg = wrapper.find('.cahier-barres__svg').element as unknown as HTMLElement
    // Boîte 640 × 200 pour un viewBox 640 × 340 : meet → échelle 10/17, marge gauche 131,76 px.
    svg.getBoundingClientRect = () => domRect({ width: 640, height: 200 })
    const echelle = 200 / 340
    const margeX = (640 - 640 * echelle) / 2
    for (let index = 0; index < 3; index++) {
      const rect = rectSegment(wrapper, index)
      for (const fraction of [0, 0.5, 1]) {
        const vbX = rect.x + fraction * rect.width
        const vbY = rect.y + rect.height / 2
        await clicAttendu(
          wrapper,
          svg,
          margeX + vbX * echelle,
          vbY * echelle,
          `b${index + 1}`,
        )
      }
    }
  })

  it('les zones de survol des sous-barres couvrent les rectangles dessinés étendus aux bords du créneau', () => {
    const wrapper = mount(CahierBarChart, {
      props: { bars: modeleGroupeN(3), interactive: true, toile: true },
    })
    const zones = wrapper.findAll('.cahier-barres__zone').map((node) => ({
      x: Number(node.attributes('x')),
      width: Number(node.attributes('width')),
    }))
    const rects = [0, 1, 2].map((index) => rectSegment(wrapper, index))
    const frontiere01 = (rects[0]!.x + rects[0]!.width + rects[1]!.x) / 2
    const frontiere12 = (rects[1]!.x + rects[1]!.width + rects[2]!.x) / 2
    expect(zones).toHaveLength(3)
    // Créneau 64..339 (largeur 550 / 2 emplacements avec « + »).
    expect(zones[0]!.x).toBeCloseTo(64, 6)
    expect(zones[0]!.x + zones[0]!.width).toBeCloseTo(frontiere01, 6)
    expect(zones[1]!.x).toBeCloseTo(frontiere01, 6)
    expect(zones[1]!.x + zones[1]!.width).toBeCloseTo(frontiere12, 6)
    expect(zones[2]!.x).toBeCloseTo(frontiere12, 6)
    expect(zones[2]!.x + zones[2]!.width).toBeCloseTo(339, 6)
  })

  it('glisser dans un créneau groupé vise la sous-barre du rectangle pointé : aperçu et dépôt', async () => {
    const wrapper = mount(CahierBarChart, {
      props: { bars: modeleGroupeN(3), interactive: true, toile: true },
    })
    const svg = wrapper.find('.cahier-barres__svg').element as unknown as HTMLElement
    svg.getBoundingClientRect = () => domRect({ width: 640, height: 340 })
    const rects = [0, 1, 2].map((index) => rectSegment(wrapper, index))

    // Source b3 ; cible le quart gauche du rectangle b1 (avant son centre) → frontière = bord gauche de b1.
    await wrapper.find('[data-barre-id="b3"]').trigger('pointerdown', {
      pointerType: 'mouse', pointerId: 1, clientX: rects[2]!.x + rects[2]!.width / 2, clientY: 100,
    })
    await wrapper.find('.cahier-barres__svg').trigger('pointermove', {
      clientX: rects[0]!.x + rects[0]!.width * 0.25, clientY: 100,
    })
    const frontiereAvant = wrapper.find('[data-apercu="insertion-sous-barre"]')
    expect(frontiereAvant.exists()).toBe(true)
    expect(Number(frontiereAvant.attributes('x1'))).toBeCloseTo(rects[0]!.x, 5)
    await wrapper.find('.cahier-barres__svg').trigger('pointerup')
    expect(wrapper.emitted('dropBar')!.at(-1)).toEqual([{
      barId: 'b3', groupeCibleId: 'g1', barreCibleId: 'b1', zone: 'centre', cote: 'avant',
    }])

    // Source b1 ; cible le quart droit du rectangle b3 (après son centre) → frontière = bord droit de b3.
    await wrapper.find('[data-barre-id="b1"]').trigger('pointerdown', {
      pointerType: 'mouse', pointerId: 1, clientX: rects[0]!.x + rects[0]!.width / 2, clientY: 100,
    })
    await wrapper.find('.cahier-barres__svg').trigger('pointermove', {
      clientX: rects[2]!.x + rects[2]!.width * 0.75, clientY: 100,
    })
    const frontiereApres = wrapper.find('[data-apercu="insertion-sous-barre"]')
    expect(frontiereApres.exists()).toBe(true)
    expect(Number(frontiereApres.attributes('x1'))).toBeCloseTo(rects[2]!.x + rects[2]!.width, 5)
    await wrapper.find('.cahier-barres__svg').trigger('pointerup')
    expect(wrapper.emitted('dropBar')!.at(-1)).toEqual([{
      barId: 'b1', groupeCibleId: 'g1', barreCibleId: 'b3', zone: 'centre', cote: 'apres',
    }])
  })

  it('glisser vers un autre créneau groupé dépose sur la sous-barre dont le rectangle est pointé', async () => {
    const source = sousBarre('b1', 'Source', 50, { groupeId: 'g1' })
    const cibles = [0, 1, 2].map((i) => sousBarre(`b${i + 2}`, `Cible ${i + 1}`, 40, { groupeId: 'g2' }))
    const groupes: FigureBarGroupModel[] = [
      { id: 'g1', name: 'Source', defaultName: 'Source', barres: [source], sourceIndex: 0, missing: false },
      { id: 'g2', name: 'Cible', defaultName: 'Cible', barres: cibles, sourceIndex: 1, missing: false },
    ]
    const wrapper = mount(CahierBarChart, {
      props: { bars: modele({ groupes, bars: [source, ...cibles] }), interactive: true, toile: true },
    })
    const svg = wrapper.find('.cahier-barres__svg').element as unknown as HTMLElement
    svg.getBoundingClientRect = () => domRect({ width: 640, height: 340 })
    const cible2 = rectSegment(wrapper, 3)
    await wrapper.find('[data-barre-id="b1"]').trigger('pointerdown', {
      pointerType: 'mouse', pointerId: 1, clientX: rectSegment(wrapper, 0).x, clientY: 100,
    })
    await wrapper.find('.cahier-barres__svg').trigger('pointermove', {
      clientX: cible2.x + cible2.width / 2, clientY: 100,
    })
    expect(wrapper.find('[data-apercu="groupe"]').exists()).toBe(true)
    await wrapper.find('.cahier-barres__svg').trigger('pointerup')
    expect(wrapper.emitted('dropBar')!.at(-1)).toEqual([{
      barId: 'b1', groupeCibleId: 'g2', barreCibleId: 'b4', zone: 'centre', cote: 'apres',
    }])
  })
})
})
