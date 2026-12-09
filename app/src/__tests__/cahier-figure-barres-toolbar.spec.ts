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
    expect(w.text()).toContain('Modifier les barres')
    expect(w.text()).toContain('Trier par valeur')
    expect(w.text()).toContain('Repère')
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

  it('écrit et retire le repère', async () => {
    const w = monter(specBarres())
    const champ = w.find('[data-repere="valeur"]')
    ;(champ.element as HTMLInputElement).value = '42'
    await champ.trigger('change')
    expect(w.emitted('setFigureBars')![0]).toEqual([{ repere: { value: 42 } }])
    const avec = monter(specBarres({ repere: { value: 7, label: 'Cible' } }))
    const libelle = avec.find('[data-repere="libelle"]')
    expect((libelle.element as HTMLInputElement).value).toBe('Cible')
    ;(libelle.element as HTMLInputElement).value = 'Objectif'
    await libelle.trigger('change')
    expect(avec.emitted('setFigureBars')![0]).toEqual([{ repere: { value: 7, label: 'Objectif' } }])
  })

  it('n’offre l’échelle 0–100 % que pour une unité « % »', () => {
    expect(monter(specBarres()).text()).toContain('Échelle 0–100 %')
    const sansPourcent = monter({
      ...specBarres(),
      bars: { ...specBarres().bars!, bars: [{ segments: [{ cell: { resource: 'densite', coordinates: {} }, territory: { kind: 'cahier' } }] }] },
    })
    expect(sansPourcent.text()).not.toContain('Échelle 0–100 %')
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
