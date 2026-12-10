/**
 * Les options de Barres de la boîte à outils (#1369) : la part Barres dans la
 * section Données, et le Nuage qui garde ses rangées d'encodages.
 */
import { beforeEach, describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'

import EditorToolbar from '@/atelier/EditorToolbar.vue'
import type { CahierFigureSpec } from '@/cahier/figure/types'
import { displayedByDefault } from '@/cahier/figure/types'

const discovery = [
  { resource_id: 'acces_voiture', label: 'Accès en voiture', unit: '%',
    cellule: { coordinates: [{ name: 'mode', values: [{ value: 'voiture', label: 'Voiture', unit: '%' }] }] } },
] as any

const cell = { resource: 'acces_voiture', coordinates: { mode: 'voiture' } }

function specBarres(bars: Partial<NonNullable<CahierFigureSpec['bars']>> = {}): CahierFigureSpec {
  return {
    prereglage: 'barres', mark: 'bar', rows: { kind: 'level', level: 'commune' }, encodings: {},
    display: displayedByDefault(), texts: {},
    bars: {
      bars: [{ segments: [{ cell, territory: { kind: 'cahier' } }] }],
      orientation: 'colonnes', sort: 'manuel', percentScale: false,
      nameSource: 'cellule', colourSource: 'cellule', ...bars,
    },
  }
}

const editor = { state: { selection: {} }, isActive: () => false, getAttributes: () => ({}) } as any

function monter(spec: CahierFigureSpec) {
  return mount(EditorToolbar, {
    props: {
      editor, inTable: false, canUndo: false, canRedo: false, isBold: false, isItalic: false,
      isUnderline: false, isBullet: false, isOrdered: false, isFigure: true,
      figureAttrs: { spec }, figureDiscovery: discovery,
    },
  })
}

beforeEach(() => {
  ;(window as any).matchMedia = (window as any).matchMedia || (() => ({ matches: false, addEventListener() {}, removeEventListener() {} }))
})

describe('EditorToolbar — Figure de Barres (#1369)', () => {
  it('montre les options de barres et cache les rangées d’encodages', () => {
    const w = monter(specBarres())
    expect(w.find('[data-barres-modifier]').text()).toBe('Modifier')
    expect(w.text()).not.toContain('Modifier les barres')
    expect(w.text()).toContain('Trier par valeur')
    expect(w.text()).toContain('Ligne de repère')
    expect(w.text()).toContain('Nom des barres')
    expect(w.text()).toContain('Couleur des barres')
    expect(w.text()).not.toContain('X :')
    expect(w.text()).toContain('Échelle 0–100 %')
  })

  it('bascule Lignes / Colonnes et le tri par valeur', async () => {
    const w = monter(specBarres())
    await w.findAll('button').find((b) => b.text() === 'Lignes')!.trigger('click')
    expect(w.emitted('setFigureBars')![0]).toEqual([{ orientation: 'lignes' }])
    await w.findAll('button').find((b) => b.text() === 'Décroissant')!.trigger('click')
    expect(w.emitted('setFigureBars')![1]).toEqual([{ sort: 'descendant' }])
  })

  it('la ligne de repère est éteinte par défaut ; la case l\'allume dans l\'axe, puis l\'éteint', async () => {
    const w = monter(specBarres())
    expect(w.find('[data-repere="valeur"]').exists()).toBe(false)
    expect(w.find('[data-repere="libelle"]').exists()).toBe(false)
    await w.setProps({ figureBarsAxis: { minimum: 0, maximum: 100 } })
    await w.find('[data-repere-actif]').setValue(true)
    expect(w.emitted('setFigureBars')![0]).toEqual([{ repere: { value: 50 } }])
    const allumee = monter(specBarres({ repere: { value: 7 } }))
    await allumee.find('[data-repere-actif]').setValue(false)
    expect(allumee.emitted('setFigureBars')![0]).toEqual([{ repere: null }])
  })

  it('allumée, la ligne montre la valeur avec l\'unité et un libellé avec son exemple', async () => {
    const w = monter(specBarres({ repere: { value: 7, label: 'Cible' } }))
    expect((w.find('[data-repere-actif]').element as HTMLInputElement).checked).toBe(true)
    expect(w.text()).toContain('Valeur (%)')
    const champ = w.find('[data-repere="valeur"]')
    ;(champ.element as HTMLInputElement).value = '42'
    await champ.trigger('change')
    expect(w.emitted('setFigureBars')![0]).toEqual([{ repere: { value: 42, label: 'Cible' } }])
    const libelle = w.find('[data-repere="libelle"]')
    expect(libelle.attributes('placeholder')).toBe('Objectif')
    expect((libelle.element as HTMLInputElement).value).toBe('Cible')
    ;(libelle.element as HTMLInputElement).value = 'But'
    await libelle.trigger('change')
    expect(w.emitted('setFigureBars')![1]).toEqual([{ repere: { value: 7, label: 'But' } }])
  })

  it('un champ de valeur vidé ne retire pas la ligne', async () => {
    const w = monter(specBarres({ repere: { value: 7 } }))
    const champ = w.find('[data-repere="valeur"]')
    ;(champ.element as HTMLInputElement).value = ''
    await champ.trigger('change')
    expect(w.emitted('setFigureBars')).toBeUndefined()
  })

  it('le nom et la couleur des barres se choisissent par boutons segmentés, sans liste native', async () => {
    const w = monter(specBarres())
    expect(w.find('[data-section-barres] select').exists()).toBe(false)
    await w.find('[data-nom-source="territoire"]').trigger('click')
    await w.find('[data-couleur-source="territoire"]').trigger('click')
    expect(w.emitted('setFigureBars')![0]).toEqual([{ nameSource: 'territoire' }])
    expect(w.emitted('setFigureBars')![1]).toEqual([{ colourSource: 'territoire' }])
    expect(w.find('[data-nom-source="cellule"]').attributes('aria-pressed')).toBe('true')
  })

  it('chaque mode de tri émet son changement', async () => {
    const w = monter(specBarres())
    for (const tri of ['descendant', 'ascendant', 'manuel']) await w.find(`[data-tri="${tri}"]`).trigger('click')
    expect(w.emitted('setFigureBars')!.map((e) => (e[0] as any).sort)).toEqual(['descendant', 'ascendant', 'manuel'])
  })

  it('n’offre l’échelle 0–100 % que pour une unité « % »', () => {
    expect(monter(specBarres()).text()).toContain('Échelle 0–100 %')
    const sansPourcent = monter({
      ...specBarres(),
      bars: { ...specBarres().bars!, bars: [{ segments: [{ cell: { resource: 'densite', coordinates: {} }, territory: { kind: 'cahier' } }] }] },
    })
    expect(sansPourcent.text()).not.toContain('Échelle 0–100 %')
  })

  it('« Étiquettes inclinées » n’existe qu’en Colonnes et émet son changement', async () => {
    const w = monter(specBarres())
    await w.find('[data-etiquettes-inclinees]').setValue(true)
    expect(w.emitted('setFigureBars')!.at(-1)).toEqual([{ inclineLabels: true }])
    const lignes = monter(specBarres({ orientation: 'lignes' }))
    expect(lignes.find('[data-etiquettes-inclinees]').exists()).toBe(false)
  })

  it('le Nuage garde ses rangées d’encodages et n’a pas d’options de barres', () => {
    const nuage: CahierFigureSpec = {
      prereglage: 'nuage', mark: 'point', rows: { kind: 'level', level: 'commune' },
      encodings: { x: cell }, display: displayedByDefault(), texts: {},
    }
    const w = monter(nuage)
    expect(w.text()).toContain('X :')
    expect(w.text()).not.toContain('Trier par valeur')
  })
})
