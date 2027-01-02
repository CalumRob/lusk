/**
 * Le squelette partagé des dialogues de figure (#1606) : en-tête Type + bande
 * OngletsDonnees (hors mode sections), mode sections (toile + tiroirs),
 * mode état, et pied d'actions. (L'ancien mode colonnes liste/détail est
 * supprimé en #1666 revue.)
 */
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'

import { h } from 'vue'

import { beforeEach, describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'

import SqueletteDialogueFigure from '@/cahier/figure/dialogue/SqueletteDialogueFigure.vue'
import type { OngletDonnee } from '@/cahier/figure/OngletsDonnees.vue'

const onglets: OngletDonnee[] = [
  { id: 'x', label: 'X', choix: 'Choix X', actif: true, retirerLabel: 'Retirer' },
  { id: 'y', label: 'Y', choix: 'Choisir', actif: false },
]

function stubPhone(matches: boolean): void {
  ;(window as any).matchMedia = () => ({ matches, addEventListener() {}, removeEventListener() {} })
}

beforeEach(() => {
  stubPhone(false)
})

function monter(
  props: Record<string, unknown> = {},
  slots: Record<string, string> = {},
) {
  return mount(SqueletteDialogueFigure, { props, slots })
}

describe('Squelette partagé des dialogues de figure (#1606)', () => {
  it('porte l’en-tête Type et la vraie bande OngletsDonnees, avec select / retirer', async () => {
    const w = monter(
      { mode: 'etat', typeLabel: 'Type', onglets, ariaLabelOnglets: 'Dimensions' },
      { type: '<button class="type-essai">Barres</button>' },
    )

    expect(w.find('.choix-donnees__entete').exists()).toBe(true)
    expect(w.find('.choix-donnees__type .choix-donnees__label').text()).toBe('Type')
    expect(w.find('.choix-donnees__types .type-essai').text()).toBe('Barres')

    const strip = w.find('.choix-donnees__strip')
    expect(strip.exists()).toBe(true)
    expect(strip.attributes('aria-label')).toBe('Dimensions')
    expect(strip.findAll('.choix-donnees__enc')).toHaveLength(2)
    expect(w.find('.choix-donnees__enc--actif').text()).toContain('X')

    await w.find('[data-onglet="x"]').trigger('click')
    expect(w.emitted('select')?.[0]).toEqual(['x'])

    const retirer = w.find('.choix-donnees__enc-retirer')
    expect(retirer.exists()).toBe(true)
    await retirer.trigger('click')
    expect(w.emitted('retirer')?.[0]).toEqual(['x'])
  })

  it('masque la ligne Type et la bande quand elles ne s’appliquent pas (mode variable)', () => {
    const w = monter()

    expect(w.find('.choix-donnees__entete').exists()).toBe(true)
    expect(w.find('.choix-donnees__types').exists()).toBe(false)
    expect(w.find('.choix-donnees__strip').exists()).toBe(false)
  })

  it('mode état : l’état remplace le corps et la toile, le pied reste', () => {
    const w = monter({ mode: 'etat' }, {
      etat: '<p class="etat-essai">Chargement</p>',
      toile: '<div class="toile-essai">Aperçu</div>',
      pied: '<div class="pied-essai">Actions</div>',
    })

    expect(w.find('.etat-essai').exists()).toBe(true)
    expect(w.find('.choix-donnees__corps').exists()).toBe(false)
    expect(w.find('.toile-essai').exists()).toBe(false)
    expect(w.find('.choix-donnees__pied .pied-essai').exists()).toBe(true)
  })

  it('émet clic-ailleurs sur un clic propre du corps ou d’une colonne (mode sections)', async () => {
    const w = monter({ mode: 'sections', sections: [{ id: 'donnees', label: 'Données', choix: 'Choix D', actif: true, ouvert: true }] }, {
      toile: '<div class="toile-essai">Toile</div>',
      section: '<div class="section-essai">Section</div>',
    })

    await w.find('.choix-donnees__corps--sections').trigger('click')
    await w.find('.choix-donnees__toile-gauche').trigger('click')
    await w.find('.choix-donnees__sections-colonne').trigger('click')
    expect(w.emitted('clic-ailleurs')).toHaveLength(3)
  })

  it('mode sections (#1663) : toile à gauche, colonne de sections à droite, sans bande d’onglets', async () => {
    const sections: OngletDonnee[] = [
      { id: 'donnees', label: 'Données', choix: 'Choix D', actif: true, ouvert: true, icone: 'donnees' },
      { id: 'filtre', label: 'Population', choix: 'aucun', actif: false, ouvert: false, icone: 'population' },
    ]
    const w = mount(SqueletteDialogueFigure, {
      props: { mode: 'sections', sections, typeLabel: 'Type', onglets },
      slots: {
        type: '<button class="type-essai">Barres</button>',
        toile: '<div class="toile-essai">Toile</div>',
        section: (p: { id: string }) => h('div', { class: `corps-${p.id}` }, p.id),
        pied: '<div class="pied-essai">Actions</div>',
      },
    })

    const corps = w.find('.choix-donnees__corps--sections')
    expect(corps.exists()).toBe(true)
    expect(Array.from(corps.element.children).map((el) => el.classList[0])).toEqual([
      'choix-donnees__toile-gauche',
      'choix-donnees__sections-colonne',
    ])
    expect(corps.find('.choix-donnees__toile-gauche .toile-essai').exists()).toBe(true)
    // La ligne Type reste en haut ; la bande d’onglets disparaît au profit des sections.
    expect(w.find('.choix-donnees__type .type-essai').text()).toBe('Barres')
    expect(w.find('.choix-donnees__strip').exists()).toBe(false)
    expect(w.find('.choix-donnees__pied .pied-essai').exists()).toBe(true)

    // En-têtes : icône, libellé + résumé d’une ligne, état ouvert piloté par l’hôte (`ouvert`).
    const entetes = w.findAll('[data-onglet]')
    expect(entetes).toHaveLength(2)
    expect(entetes[0]!.text()).toContain('Données')
    expect(entetes[0]!.text()).toContain('Choix D')
    expect(entetes[0]!.find('svg').exists()).toBe(true)
    expect(entetes[0]!.attributes('aria-expanded')).toBe('true')
    expect(entetes[1]!.text()).toContain('Population')
    expect(entetes[1]!.attributes('aria-expanded')).toBe('false')
    expect(w.find('.corps-donnees').exists()).toBe(true)
    expect(w.find('.corps-filtre').exists()).toBe(false)

    // Le squelette est piloté (#1663 revue) : un clic émet `select`, il n’ouvre
    // rien lui-même ; c’est l’hôte qui repose `ouvert` — plusieurs ouvertes alors.
    await entetes[1]!.trigger('click')
    expect(w.emitted('select')?.[0]).toEqual(['filtre'])
    expect(w.find('.corps-filtre').exists()).toBe(false)
    await w.setProps({
      sections: sections.map((s) => ({ ...s, ouvert: true, actif: s.id === 'filtre' })),
    })
    expect(w.find('.corps-donnees').exists()).toBe(true)
    expect(w.find('.corps-filtre').exists()).toBe(true)
    expect(w.find('[data-onglet="filtre"]').attributes('aria-expanded')).toBe('true')

    // Replier passe aussi par `select` : l’hôte décide, le squelette obéit au prop.
    await w.find('[data-onglet="filtre"]').trigger('click')
    expect(w.emitted('select')).toHaveLength(2)
    await w.setProps({
      sections: sections.map((s) => ({ ...s, ouvert: s.id === 'donnees', actif: s.id === 'filtre' })),
    })
    expect(w.find('.corps-filtre').exists()).toBe(false)

    const css = readFileSync(resolve(process.cwd(), 'src/cahier/figure/dialogue/dialogueFigure.css'), 'utf8').replace(/\r\n/g, '\n')
    expect(css).toMatch(/\.choix-donnees__corps--sections \{[^}]*grid-template-columns:/)
    expect(css).toMatch(/\.choix-donnees__sections-colonne \{[^}]*overflow-y: auto;/)
    expect(css).toContain('.choix-donnees__corps--sections { display: block; grid-template-columns: none; grid-template-rows: none; overflow-y: auto; overflow-x: hidden; }')
  })

  it('mode sections sans toile (#1663) : pas de colonne de gauche, sections pleine largeur', () => {
    const w = mount(SqueletteDialogueFigure, {
      props: {
        mode: 'sections',
        sansToile: true,
        sections: [{ id: 'donnees', label: 'Données', choix: 'Choix D', actif: true, ouvert: true }],
      },
      slots: {
        toile: '<div class="toile-essai">Toile</div>',
        section: (p: { id: string }) => h('div', { class: `corps-${p.id}` }, p.id),
      },
    })
    expect(w.find('.choix-donnees__toile-gauche').exists()).toBe(false)
    expect(w.find('.choix-donnees__sections-colonne').exists()).toBe(true)
    expect(w.find('.corps-donnees').exists()).toBe(true)
  })

  it('le CSS du squelette et du vocabulaire vit une seule fois, hors du dialogue Données', () => {
    const css = readFileSync(resolve(process.cwd(), 'src/cahier/figure/dialogue/dialogueFigure.css'), 'utf8').replace(/\r\n/g, '\n')
    expect(css).toContain('.choix-donnees { display: grid;')
    expect(css).toContain('@media (max-width: 760px) {')
    for (const selecteur of [
      '.choix-donnees__ligne', '.choix-donnees__liste', '.choix-donnees__bascule',
      '.choix-donnees__details', '.choix-donnees__item', '.choix-donnees__theme',
    ]) {
      expect(css, selecteur).toContain(selecteur)
    }

    const squelette = readFileSync(resolve(process.cwd(), 'src/cahier/figure/dialogue/SqueletteDialogueFigure.vue'), 'utf8')
    expect(squelette).toContain("import './dialogueFigure.css'")
    const chooser = readFileSync(resolve(process.cwd(), 'src/cahier/figure/DataChooser.vue'), 'utf8')
    expect(chooser).not.toContain('<style')
  })
})
