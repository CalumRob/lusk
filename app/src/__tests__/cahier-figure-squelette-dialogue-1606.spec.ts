/**
 * Le squelette partagé des dialogues de figure (#1606) : en-tête Type + bande
 * OngletsDonnees, grille du corps (toile pleine largeur puis liste / détail),
 * bascule liste ↔ détail sur téléphone avec retour, et pied d'actions.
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
      { typeLabel: 'Type', onglets, ariaLabelOnglets: 'Dimensions' },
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

  it('place la toile en tête pleine largeur puis liste et détail, et un pied hors du corps', () => {
    const w = monter({}, {
      toile: '<div class="toile-essai">Aperçu</div>',
      liste: '<div class="liste-essai">Liste</div>',
      detail: '<div class="detail-essai">Détail</div>',
      pied: '<div class="pied-essai">Actions</div>',
    })

    const corps = w.find('.choix-donnees__corps')
    expect(corps.exists()).toBe(true)
    expect(Array.from(corps.element.children).map((el) => el.classList[0])).toEqual([
      'choix-donnees__toile',
      'choix-donnees__gauche',
      'choix-donnees__droite',
    ])
    expect(corps.find('.choix-donnees__toile > .toile-essai').exists()).toBe(true)
    expect(corps.find('.choix-donnees__gauche .liste-essai').exists()).toBe(true)
    expect(corps.find('.choix-donnees__droite .detail-essai').exists()).toBe(true)
    expect(w.find('.choix-donnees__pied .pied-essai').exists()).toBe(true)
    expect(corps.find('.pied-essai').exists()).toBe(false)
  })

  it('la toile est un élément de grille pleine largeur possédé par le squelette, sans règle du consommateur', () => {
    const w = monter({}, {
      toile: '<div class="toile-essai">Aperçu de la Présentation</div>',
    })

    expect(w.find('.choix-donnees__corps > .choix-donnees__toile > .toile-essai').exists()).toBe(true)

    const css = readFileSync(resolve(process.cwd(), 'src/cahier/figure/dialogue/dialogueFigure.css'), 'utf8').replace(/\r\n/g, '\n')
    expect(css).toMatch(/\.choix-donnees__toile\s*\{\s*display:\s*contents;\s*\}/)
    const debutRegleToile = css.indexOf('.choix-donnees__toile > *')
    expect(debutRegleToile, 'règle pleine largeur de la toile').toBeGreaterThan(-1)
    const regleToile = css.slice(debutRegleToile, css.indexOf('}', debutRegleToile) + 1)
    expect(regleToile).toContain('.choix-donnees__toile > *')
    expect(regleToile).toContain('.choix-donnees__toile > .panneau-marque > *')
    expect(regleToile).toMatch(/grid-column:\s*1\s*\/\s*-1/)
    expect(regleToile).toMatch(/min-width:\s*0/)
  })

  it('sur téléphone, une seule colonne : liste ↔ détail et lien retour', async () => {
    stubPhone(true)
    const w = monter({ mobileStep: 'details', backLabel: 'Indicateur' }, {
      liste: '<div class="liste-essai">Liste</div>',
      detail: '<div class="detail-essai">Détail</div>',
    })

    expect(w.find('.choix-donnees__gauche').classes()).toContain('choix-donnees__pane--hidden-mobile')
    expect(w.find('.choix-donnees__droite').classes()).not.toContain('choix-donnees__pane--hidden-mobile')
    const retour = w.find('.choix-donnees__back')
    expect(retour.exists()).toBe(true)
    expect(retour.text()).toBe('← Indicateur')
    await retour.trigger('click')
    expect(w.emitted('back')).toHaveLength(1)

    await w.setProps({ mobileStep: 'list' })
    expect(w.find('.choix-donnees__gauche').classes()).not.toContain('choix-donnees__pane--hidden-mobile')
    expect(w.find('.choix-donnees__droite').classes()).toContain('choix-donnees__pane--hidden-mobile')
  })

  it('ne rend pas le lien retour sur bureau', () => {
    const w = monter({ mobileStep: 'list', backLabel: 'Indicateur' })
    expect(w.find('.choix-donnees__back').exists()).toBe(false)
  })

  it('mode plein : une vue pleine largeur sans colonnes liste / détail', () => {
    const w = monter({ mode: 'plein' }, {
      plein: '<section class="plein-essai">Filtre</section>',
      liste: '<div class="liste-essai">Liste</div>',
      detail: '<div class="detail-essai">Détail</div>',
    })

    expect(w.find('.choix-donnees__corps .plein-essai').exists()).toBe(true)
    expect(w.find('.choix-donnees__corps > .plein-essai').exists()).toBe(true)
    expect(w.find('.choix-donnees__gauche').exists()).toBe(false)
    expect(w.find('.choix-donnees__droite').exists()).toBe(false)
    expect(w.find('.liste-essai').exists()).toBe(false)
    expect(w.find('.detail-essai').exists()).toBe(false)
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

  it('émet clic-ailleurs sur un clic propre du corps ou d’une colonne', async () => {
    const w = monter({}, {
      liste: '<div class="liste-essai">Liste</div>',
      detail: '<div class="detail-essai">Détail</div>',
    })

    await w.find('.choix-donnees__corps').trigger('click')
    await w.find('.choix-donnees__gauche').trigger('click')
    await w.find('.choix-donnees__droite').trigger('click')
    expect(w.emitted('clic-ailleurs')).toHaveLength(3)
  })

  it('mode sections (#1663) : toile à gauche, colonne de sections à droite, sans bande d’onglets', async () => {
    const sections: OngletDonnee[] = [
      { id: 'donnees', label: 'Données', choix: 'Choix D', actif: true },
      { id: 'filtre', label: 'Population', choix: 'aucun', actif: false },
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

    // En-têtes : libellé + résumé d’une ligne, état ouvert porté par aria-expanded.
    const entetes = w.findAll('[data-onglet]')
    expect(entetes).toHaveLength(2)
    expect(entetes[0]!.text()).toContain('Données')
    expect(entetes[0]!.text()).toContain('Choix D')
    expect(entetes[0]!.attributes('aria-expanded')).toBe('true')
    expect(entetes[1]!.text()).toContain('Population')
    expect(entetes[1]!.attributes('aria-expanded')).toBe('false')
    expect(w.find('.corps-donnees').exists()).toBe(true)
    expect(w.find('.corps-filtre').exists()).toBe(false)

    // Ouvrir une seconde section : select émis, les deux corps restent rendus.
    await entetes[1]!.trigger('click')
    expect(w.emitted('select')?.[0]).toEqual(['filtre'])
    expect(w.find('.corps-donnees').exists()).toBe(true)
    expect(w.find('.corps-filtre').exists()).toBe(true)

    // Replier la section ouverte et active : son corps disparaît, sans nouveau select.
    // (L’hôte réel activerait la section au premier clic ; ici on pose l’état actif.)
    await w.setProps({
      sections: sections.map((s) => ({ ...s, actif: s.id === 'filtre' })),
    })
    await w.find('[data-onglet="filtre"]').trigger('click')
    expect(w.find('.corps-filtre').exists()).toBe(false)
    expect(w.emitted('select')).toHaveLength(1)

    const css = readFileSync(resolve(process.cwd(), 'src/cahier/figure/dialogue/dialogueFigure.css'), 'utf8').replace(/\r\n/g, '\n')
    expect(css).toMatch(/\.choix-donnees__corps--sections \{[^}]*grid-template-columns:/)
    expect(css).toMatch(/\.choix-donnees__sections-colonne \{[^}]*overflow-y: auto;/)
    expect(css).toContain('.choix-donnees__corps--sections { grid-template-columns: 1fr; grid-template-rows: minmax(0, 38%) minmax(0, 1fr); }')
  })

  it('mode sections sans toile (#1663) : pas de colonne de gauche, sections pleine largeur', () => {
    const w = mount(SqueletteDialogueFigure, {
      props: {
        mode: 'sections',
        sansToile: true,
        sections: [{ id: 'donnees', label: 'Données', choix: 'Choix D', actif: true }],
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
    expect(css).toContain('.choix-donnees__pane--hidden-mobile { display: none !important; }')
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
