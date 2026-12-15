/**
 * Tous les sélecteurs de couleur de la boîte à outils offrent le même jeu
 * que les variables (#1468) : la grille unique PresetsCouleur (#1458) —
 * 80 pastilles dédupliquées, infobulles d'atomes, contour sur la couleur
 * courante de l'hôte — dans les panneaux couleur du texte, surlignage,
 * remplissage et bordure de cellule, et couleur du repère de la Figure.
 * Le clic émet exactement ce qu'émettait l'ancienne pastille prédéfinie
 * (même emit, même fermeture : la bordure ne referme pas), et les actions
 * « Aucune » / « Aucun » / « Par défaut » ainsi que la pipette native
 * « Personnalisée… » restent là.
 */
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { DOMWrapper, mount } from '@vue/test-utils'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

import EditorToolbar from '@/atelier/EditorToolbar.vue'
import type { CahierFigureSpec } from '@/cahier/figure/types'
import { displayedByDefault } from '@/cahier/figure/types'
import { ATOMES, valeurAtome } from '@/couleurs/atomes'

const cell = { resource: 'acces_voiture', coordinates: { mode: 'voiture' } }

/** Une Figure sans encodage Couleur : la section Couleurs porte le repère seul. */
function specSansCouleur(): CahierFigureSpec {
  return {
    prereglage: 'nuage', mark: 'point', rows: { kind: 'level', level: 'commune' },
    encodings: { x: cell, y: cell }, display: displayedByDefault(), texts: {},
  }
}

function editeurCellule(attrs: Record<string, unknown> = {}) {
  return {
    state: { selection: { forEachCell: (fn: (node: { attrs?: Record<string, unknown> }) => void) => fn({ attrs }) } },
    isActive: () => false, getAttributes: () => ({}),
  } as any
}

const hotes: HTMLElement[] = []
const montages: Array<{ unmount: () => void }> = []
function monter(extra: Record<string, unknown> = {}, editor: unknown = editeurCellule()) {
  const hote = document.createElement('div')
  document.body.appendChild(hote)
  hotes.push(hote)
  const wrapper = mount(EditorToolbar, {
    attachTo: hote,
    props: {
      editor, inTable: false, canUndo: false, canRedo: false, isBold: false,
      isItalic: false, isUnderline: false, isBullet: false, isOrdered: false,
      ...extra,
    },
  })
  montages.push(wrapper)
  return wrapper
}
afterEach(() => {
  montages.splice(0).forEach((w) => w.unmount())
  hotes.splice(0).forEach((h) => h.remove())
})
beforeEach(() => {
  ;(window as any).matchMedia = (window as any).matchMedia || (() => ({ matches: false, addEventListener() {}, removeEventListener() {} }))
})

/** Les panneaux sont téléportés au body (#1391 retour) : on les lit dans le document. */
function panneau(label: string): DOMWrapper<Element> {
  const el = [...document.querySelectorAll('.panneau-ancre .ed-panel')]
    .find((e) => e.getAttribute('aria-label') === label)
  if (!el) throw new Error(`panneau introuvable : ${label}`)
  return new DOMWrapper(el as HTMLElement)
}
function panneauFerme(label: string): boolean {
  return ![...document.querySelectorAll('.panneau-ancre .ed-panel')]
    .some((e) => e.getAttribute('aria-label') === label)
}

/** La grille unique attendue dans le panneau : une seule, 80 pastilles, aucune ancienne pastille. */
function grilleUnique(label: string): DOMWrapper<Element> {
  const p = panneau(label)
  expect(p.findAll('.presets-couleur')).toHaveLength(1)
  expect(p.findAll('[data-preset-color]')).toHaveLength(80)
  expect(p.findAll('.ed-swatch')).toHaveLength(0)
  const mobilitePale = p.find('[data-atome="mobilite-pale"]')
  const atome = ATOMES.find((a) => a.id === 'mobilite-pale')!
  expect(mobilitePale.attributes('title')).toBe(atome.ariaLabel)
  expect(mobilitePale.attributes('aria-label')).toBe(atome.ariaLabel)
  return p
}

/** La pastille soulignée est celle de la couleur courante de l'hôte (insensible à la casse). */
function contourSelection(p: DOMWrapper<Element>, hexMinuscule: string) {
  const cible = p.find(`[data-preset-color="${hexMinuscule}"]`)
  expect(cible.exists()).toBe(true)
  expect(cible.attributes('style')).toContain('outline-color: var(--accent-primary')
  for (const autre of p.findAll('[data-preset-color]')) {
    if (autre.attributes('data-preset-color')!.toLowerCase() !== hexMinuscule) {
      expect(autre.attributes('style')).not.toContain('outline-color: var(--accent-primary')
    }
  }
}

async function cliquerMobilitePale(p: DOMWrapper<Element>): Promise<string> {
  const pastille = p.find('[data-atome="mobilite-pale"]')
  const hex = pastille.attributes('data-preset-color')!
  expect(hex).toBe(valeurAtome('mobilite', 'pale'))
  await pastille.trigger('click')
  return hex
}

function boutonTexte(p: DOMWrapper<Element>, texte: string) {
  const bouton = p.findAll('button').find((b) => b.text().trim() === texte)
  if (!bouton) throw new Error(`bouton introuvable : ${texte}`)
  return bouton
}

async function pipette(p: DOMWrapper<Element>, valeur: string) {
  const input = p.find('input[type="color"]')
  expect(input.exists()).toBe(true)
  ;(input.element as HTMLInputElement).value = valeur
  await input.trigger('change')
}

describe('boîte à outils — couleur du texte : grille unique (#1468)', () => {
  it('80 pastilles PresetsCouleur, contour sur la couleur courante ; le clic émet setTextColor et referme', async () => {
    const w = monter({ textColor: '#93BEBD' })
    await w.find('button[aria-label="Couleur du texte"]').trigger('click')
    const p = grilleUnique('Couleur du texte')
    contourSelection(p, '#93bebd')
    const hex = await cliquerMobilitePale(p)
    expect(w.emitted('setTextColor')).toEqual([[hex]])
    expect(panneauFerme('Couleur du texte')).toBe(true)
  })

  it('« Aucune » émet null et referme ; « Personnalisée… » émet la valeur de la pipette', async () => {
    const w = monter({ textColor: null })
    await w.find('button[aria-label="Couleur du texte"]').trigger('click')
    const p = grilleUnique('Couleur du texte')
    await pipette(p, '#abcdef')
    expect(w.emitted('setTextColor')).toEqual([['#abcdef']])
    await boutonTexte(p, 'Aucune').trigger('click')
    expect(w.emitted('setTextColor')).toEqual([['#abcdef'], [null]])
    expect(panneauFerme('Couleur du texte')).toBe(true)
  })
})

describe('boîte à outils — surlignage : grille unique (#1468)', () => {
  it('80 pastilles PresetsCouleur, contour sur la couleur courante ; le clic émet setHighlight et referme', async () => {
    const w = monter({ highlightColor: '#93BEBD' })
    await w.find('button[aria-label="Surlignage"]').trigger('click')
    const p = grilleUnique('Surlignage')
    contourSelection(p, '#93bebd')
    const hex = await cliquerMobilitePale(p)
    expect(w.emitted('setHighlight')).toEqual([[hex]])
    expect(panneauFerme('Surlignage')).toBe(true)
  })

  it('« Aucun » émet null et referme ; « Personnalisée… » émet la valeur de la pipette', async () => {
    const w = monter({ highlightColor: null })
    await w.find('button[aria-label="Surlignage"]').trigger('click')
    const p = grilleUnique('Surlignage')
    await pipette(p, '#fedcba')
    expect(w.emitted('setHighlight')).toEqual([['#fedcba']])
    await boutonTexte(p, 'Aucun').trigger('click')
    expect(w.emitted('setHighlight')).toEqual([['#fedcba'], [null]])
    expect(panneauFerme('Surlignage')).toBe(true)
  })
})

describe('boîte à outils — couleur du repère de la Figure : grille unique (#1468)', () => {
  async function ouvrirPanneauRepere(w: ReturnType<typeof monter>) {
    const section = w.findAll('button.ed-btn--section').find((b) => b.text().includes('Couleurs'))!
    await section.trigger('click')
    await w.find('button[aria-label="Couleur du repère"]').trigger('click')
  }

  it('80 pastilles PresetsCouleur, contour sur la couleur courante ; le clic émet setFigureMarkColor et referme', async () => {
    const w = monter({
      isFigure: true, figureAttrs: { spec: specSansCouleur() }, figureDiscovery: [],
      figureMarkColor: '#93BEBD',
    })
    await ouvrirPanneauRepere(w)
    const p = grilleUnique('Couleur du repère')
    contourSelection(p, '#93bebd')
    const hex = await cliquerMobilitePale(p)
    expect(w.emitted('setFigureMarkColor')).toEqual([[hex]])
    expect(panneauFerme('Couleur du repère')).toBe(true)
  })

  it('« Par défaut » émet null et referme ; « Personnalisée… » émet la valeur de la pipette', async () => {
    const w = monter({
      isFigure: true, figureAttrs: { spec: specSansCouleur() }, figureDiscovery: [],
      figureMarkColor: null,
    })
    await ouvrirPanneauRepere(w)
    const p = grilleUnique('Couleur du repère')
    await pipette(p, '#123456')
    expect(w.emitted('setFigureMarkColor')).toEqual([['#123456']])
    await boutonTexte(p, 'Par défaut').trigger('click')
    expect(w.emitted('setFigureMarkColor')).toEqual([['#123456'], [null]])
    expect(panneauFerme('Couleur du repère')).toBe(true)
  })
})

describe('boîte à outils — cellule : grille unique (#1468)', () => {
  it('remplissage : 80 pastilles, contour sur le fond courant ; le clic émet setCell background et referme', async () => {
    const w = monter({ inTable: true }, editeurCellule({ background: '#93BEBD' }))
    await w.find('button[aria-label="Remplissage"]').trigger('click')
    const p = grilleUnique('Remplissage')
    contourSelection(p, '#93bebd')
    const hex = await cliquerMobilitePale(p)
    expect(w.emitted('setCell')).toEqual([['background', hex]])
    expect(panneauFerme('Remplissage')).toBe(true)
  })

  it('remplissage : « Aucune » émet null et referme ; « Personnalisée… » émet la pipette', async () => {
    const w = monter({ inTable: true }, editeurCellule())
    await w.find('button[aria-label="Remplissage"]').trigger('click')
    const p = grilleUnique('Remplissage')
    await pipette(p, '#abcdef')
    expect(w.emitted('setCell')).toEqual([['background', '#abcdef']])
    await boutonTexte(p, 'Aucune').trigger('click')
    expect(w.emitted('setCell')).toEqual([['background', '#abcdef'], ['background', null]])
    expect(panneauFerme('Remplissage')).toBe(true)
  })

  it('bordure : 80 pastilles, contour sur la couleur courante ; le clic émet setCell borderColor SANS refermer', async () => {
    const w = monter({ inTable: true }, editeurCellule({ borderColor: '#93BEBD' }))
    await w.find('button[aria-label="Bordure"]').trigger('click')
    const p = grilleUnique('Bordure')
    contourSelection(p, '#93bebd')
    const hex = await cliquerMobilitePale(p)
    expect(w.emitted('setCell')).toEqual([['borderColor', hex]])
    // Comportement historique de ce panneau : choisir une couleur de bordure
    // ne referme pas, pour pouvoir ajuster largeur et côtés ensuite.
    expect(panneauFerme('Bordure')).toBe(false)
  })

  it('bordure : « Aucune » émet null et referme ; « Personnalisée… » émet la pipette', async () => {
    const w = monter({ inTable: true }, editeurCellule())
    await w.find('button[aria-label="Bordure"]').trigger('click')
    const p = grilleUnique('Bordure')
    await pipette(p, '#fedcba')
    expect(w.emitted('setCell')).toEqual([['borderColor', '#fedcba']])
    await boutonTexte(p, 'Aucune').trigger('click')
    expect(w.emitted('setCell')).toEqual([['borderColor', '#fedcba'], ['borderColor', null]])
    expect(panneauFerme('Bordure')).toBe(true)
  })
})

describe('boîte à outils — aucune seconde liste de presets (#1468)', () => {
  it('l’EditorToolbar ne référence plus COULEURS_PREDEFINIES ni ses groupes', () => {
    const source = readFileSync(join(process.cwd(), 'src/atelier/EditorToolbar.vue'), 'utf8')
    expect(source).not.toContain('COULEURS_PREDEFINIES')
    expect(source).not.toContain('GROUPES_COULEURS_PREDEFINIES')
    expect(source).not.toContain('palettesCouleurs')
  })
})
