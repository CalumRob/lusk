/**
 * Les options de Barres de la boîte à outils (#1369) : la part Barres dans la
 * section Données, et le Nuage qui garde ses rangées d'encodages.
 */
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { DOMWrapper, mount } from '@vue/test-utils'

import EditorToolbar from '@/atelier/EditorToolbar.vue'
import { PRESETS_ECHELLES, PRESETS_PALETTES_CATEGORIELLES } from '@/cahier/figure/echellesCouleur'
import { ENSEMBLES_CATEGORIELS, FAMILLES_ATOMES, atomeForte, atomePale, valeurAtome } from '@/couleurs/atomes'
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
      bars: [{ barres: [{ segments: [{ cell, territory: { kind: 'cahier' } }] }] }],
      orientation: 'colonnes', sort: 'manuel', percentScale: false,
      nameSource: 'cellule', ...bars,
    },
  }
}

const editor = { state: { selection: {} }, isActive: () => false, getAttributes: () => ({}) } as any

const hotes: HTMLElement[] = []
const montages: Array<{ unmount: () => void }> = []
function monter(spec: CahierFigureSpec, extra: Record<string, unknown> = {}) {
  const hote = document.createElement('div')
  document.body.appendChild(hote)
  hotes.push(hote)
  const wrapper = mount(EditorToolbar, {
    attachTo: hote,
    props: {
      editor, inTable: false, canUndo: false, canRedo: false, isBold: false, isItalic: false,
      isUnderline: false, isBullet: false, isOrdered: false, isFigure: true,
      figureAttrs: { spec }, figureDiscovery: discovery,
      ...extra,
    },
  })
  montages.push(wrapper)
  return wrapper
}

/** Les panneaux sont téléportés au body (#1391 retour) : on les lit dans le document. */
function panneauFindAll(sel: string) {
  return [...document.querySelectorAll(sel)].map((el) => new DOMWrapper(el as HTMLElement))
}
function panneauFind(sel: string) {
  const el = document.querySelector(sel)
  if (!el) throw new Error(`panneau introuvable : ${sel}`)
  return new DOMWrapper(el as HTMLElement)
}

/** L'union dédupliquée attendue dans la grille unique (#1458) : atomes, catégoriels, échelles. */
function tailleGrilleUnique(): number {
  const vus = new Set<string>()
  for (const famille of FAMILLES_ATOMES) for (const atome of famille.atomes) vus.add(atome.value.toLowerCase())
  for (const ensemble of ENSEMBLES_CATEGORIELS) for (const hex of ensemble.colors) vus.add(hex.toLowerCase())
  for (const preset of PRESETS_ECHELLES) for (const hex of preset.colors) vus.add(hex.toLowerCase())
  return vus.size
}
afterEach(() => {
  montages.splice(0).forEach((w) => w.unmount())
  hotes.splice(0).forEach((h) => h.remove())
})

beforeEach(() => {
  ;(window as any).matchMedia = (window as any).matchMedia || (() => ({ matches: false, addEventListener() {}, removeEventListener() {} }))
})

/** Ouvre une section de la boîte (toutes fermées par défaut depuis #1391 retour). */
async function ouvrirSection(w: ReturnType<typeof monter>, nom: string): Promise<void> {
  const bouton = w.findAll('button.ed-btn--section').find((b) => b.text().includes(nom))
  if (bouton) await bouton.trigger('click')
}

describe('EditorToolbar — Figure de Barres (#1369)', () => {
  const monteRacine = () => monter(specBarres())
  const monteRacineNuage = () => monter({
    prereglage: 'nuage', mark: 'point', rows: { kind: 'level', level: 'commune' },
    encodings: { x: cell, y: cell, colour: cell }, display: displayedByDefault(), texts: {},
  })

  it('au montage, aucune section n’est dépliée — Données comprise — et elles basculent indépendamment (#1391 retour)', async () => {
    const expandues = (w: ReturnType<typeof monter>) => w.findAll('button.ed-btn--section')
      .filter((b) => b.attributes('aria-expanded') === 'true')
      .map((b) => b.text().trim())
    const barres = monteRacine()
    expect(expandues(barres)).toEqual([])
    const nuage = monteRacineNuage()
    expect(expandues(nuage)).toEqual([])
    // Chaque section bascule indépendamment, sans en ouvrir d'autre.
    await ouvrirSection(barres, 'Barres')
    expect(expandues(barres)).toEqual(['Barres'])
    await ouvrirSection(barres, 'Données')
    expect(expandues(barres)).toEqual(['Données', 'Barres'])
    await ouvrirSection(barres, 'Ligne de repère')
    expect(expandues(barres)).toEqual(['Données', 'Barres', 'Ligne de repère'])
  })
  it('montre les options de barres et cache les rangées d’encodages ; plus de bouton « Modifier » texte (#1578)', async () => {
    const w = monter(specBarres())
    await ouvrirSection(w, 'Données')
    await ouvrirSection(w, 'Barres')
    await ouvrirSection(w, 'Ligne de repère')
    expect(w.find('[data-barres-modifier]').exists()).toBe(false)
    expect(w.find('[data-courbe-modifier]').exists()).toBe(false)
    expect(w.text()).not.toContain('Modifier les barres')
    expect(w.text()).not.toContain('Trier par valeur')
    expect(w.text()).toContain('Ligne de repère')
    expect(w.text()).toContain('Nom des barres')
    // #1539: sélecteur de source couleur retiré (Couleur = onglet du dialogue).
    expect(w.text()).not.toContain('Couleur des barres')
    expect(w.text()).not.toContain('X :')
    expect(w.text()).toContain('Échelle 0–100 %')
  })

  it('un seul bouton de figure : insérer sans figure sélectionnée, modifier la figure sélectionnée (#1578)', async () => {
    const sansFigure = monter(specBarres(), { isFigure: false, figureAttrs: null })
    const boutonInsertion = sansFigure.find('[data-figure-bouton]')
    expect(boutonInsertion.attributes('title')).toBe('Insérer une figure')
    expect(boutonInsertion.attributes('aria-label')).toBe('Insérer une figure')
    await boutonInsertion.trigger('click')
    expect(sansFigure.emitted('insertFigure')).toHaveLength(1)
    expect(sansFigure.emitted('editFigure')).toBeUndefined()

    for (const [nom, spec] of [
      ['Barres', specBarres()],
      ['Nuage', {
        prereglage: 'nuage', mark: 'point', rows: { kind: 'level', level: 'commune' },
        encodings: { x: cell, y: cell, colour: cell }, display: displayedByDefault(), texts: {},
      }],
    ] as const) {
      const w = monter(spec)
      const bouton = w.find('[data-figure-bouton]')
      expect(bouton.attributes('title'), `${nom} : infobulle`).toBe('Modifier la figure')
      expect(bouton.attributes('aria-label'), `${nom} : nom accessible`).toBe('Modifier la figure')
      await ouvrirSection(w, 'Données')
      expect(w.find('[data-barres-modifier]').exists(), `${nom} : pas de bouton texte Barres`).toBe(false)
      expect(w.find('[data-courbe-modifier]').exists(), `${nom} : pas de bouton texte Courbe`).toBe(false)
      await bouton.trigger('click')
      expect(w.emitted('editFigure'), `${nom} : ouvre la modification`).toHaveLength(1)
      expect(w.emitted('insertFigure')).toBeUndefined()
    }
  })

  it('bascule Lignes / Colonnes par boutons d’icônes nommés, sans aucun tri dans la boîte à outils (#1490)', async () => {
    const w = monter(specBarres())
    await ouvrirSection(w, 'Données')
    await ouvrirSection(w, 'Barres')
    await ouvrirSection(w, 'Ligne de repère')
    const lignes = w.find('[data-orientation-barres="lignes"]')
    expect(lignes.attributes('aria-label')).toBe('Lignes')
    expect(lignes.attributes('title')).toBe('Lignes')
    expect(lignes.find('svg').exists()).toBe(true)
    expect(lignes.text()).toBe('')
    await lignes.trigger('click')
    expect(w.emitted('setFigureBars')![0]).toEqual([{ orientation: 'lignes' }])
    expect(w.find('[data-orientation-barres="colonnes"]').attributes('aria-label')).toBe('Colonnes')
    // Les tris vivent dans l'onglet Barres de la modale, jamais dans la boîte à outils.
    expect(w.find('[data-tri]').exists()).toBe(false)
    expect(w.find('[data-tri-creneaux]').exists()).toBe(false)
    expect(w.find('[data-tri-sous-barres]').exists()).toBe(false)
    expect(w.text()).not.toContain('Trier par valeur')
    expect(w.text()).not.toContain('Inter-groupe')
    expect(w.text()).not.toContain('Intra-groupe')
  })

  it('la ligne de repère est éteinte par défaut ; la case l\'allume dans l\'axe de mesure, puis l\'éteint (#1369 r15)', async () => {
    const w = monter(specBarres())
    await ouvrirSection(w, 'Données')
    await ouvrirSection(w, 'Barres')
    await ouvrirSection(w, 'Ligne de repère')
    expect(w.find('[data-repere="valeur"]').exists()).toBe(false)
    expect(w.find('[data-repere="libelle"]').exists()).toBe(false)
    await w.setProps({ figureBarsAxis: { minimum: 0, maximum: 100 } })
    expect(w.find('[data-repere-bascule="y"]').attributes('aria-pressed')).toBe('false')
    await w.find('[data-repere-bascule="y"]').trigger('click')
    expect(w.emitted('setFigureBars')![0]).toEqual([{ reperes: { y: { value: 50, axis: 'y' } } }])
    const allumee = monter(specBarres({ reperes: { y: { value: 7 } } }))
    await ouvrirSection(allumee, 'Données')
    await ouvrirSection(allumee, 'Barres')
    await ouvrirSection(allumee, 'Ligne de repère')
    expect(allumee.find('[data-repere-bascule="y"]').attributes('aria-pressed')).toBe('true')
    await allumee.find('[data-repere-bascule="y"]').trigger('click')
    expect(allumee.emitted('setFigureBars')![0]).toEqual([{ reperes: { y: null } }])
  })

  it('allumée, la ligne montre la valeur avec l\'unité et un libellé avec son exemple', async () => {
    const w = monter(specBarres({ reperes: { y: { value: 7, label: 'Cible' } } }))
    await ouvrirSection(w, 'Données')
    await ouvrirSection(w, 'Barres')
    await ouvrirSection(w, 'Ligne de repère')
    expect(w.find('[data-repere-bascule="y"]').attributes('aria-pressed')).toBe('true')
    expect(w.text()).toContain('Valeur (%)')
    const champ = w.find('[data-repere="valeur"]')
    ;(champ.element as HTMLInputElement).value = '42'
    await champ.trigger('change')
    expect(w.emitted('setFigureBars')![0]).toEqual([{ reperes: { y: { value: 42, label: 'Cible', axis: 'y' } } }])
    const libelle = w.find('[data-repere="libelle"]')
    // Sans libellé écrit, aucun placeholder : le libellé naît vide (#1369).
    expect(libelle.attributes('placeholder')).toBeUndefined()
    expect((libelle.element as HTMLInputElement).value).toBe('Cible')
    ;(libelle.element as HTMLInputElement).value = 'But'
    await libelle.trigger('change')
    expect(w.emitted('setFigureBars')![1]).toEqual([{ reperes: { y: { value: 7, label: 'But', axis: 'y' } } }])
    // Vider le champ retire le libellé stocké : la ligne seule se dessine.
    ;(libelle.element as HTMLInputElement).value = '  '
    await libelle.trigger('change')
    expect(w.emitted('setFigureBars')!.at(-1)).toEqual([{ reperes: { y: { value: 7, axis: 'y' } } }])
  })

  it('un champ de valeur vidé ne retire pas la ligne et restaure la valeur (#1369)', async () => {
    const w = monter(specBarres({ reperes: { y: { value: 7 } } }))
    await ouvrirSection(w, 'Données')
    await ouvrirSection(w, 'Barres')
    await ouvrirSection(w, 'Ligne de repère')
    const champ = w.find('[data-repere="valeur"]')
    ;(champ.element as HTMLInputElement).value = ''
    await champ.trigger('change')
    expect(w.emitted('setFigureBars')).toBeUndefined()
    expect((champ.element as HTMLInputElement).value).toBe('7')
  })

  it('la valeur est un champ texte libre fr-FR : virgule et espaces commettent, le reste restaure (#1369)', async () => {
    const w = monter(specBarres({ reperes: { y: { value: 7, label: 'Cible' } } }))
    await ouvrirSection(w, 'Données')
    await ouvrirSection(w, 'Barres')
    await ouvrirSection(w, 'Ligne de repère')
    const champ = w.find('[data-repere="valeur"]')
    expect(champ.attributes('type')).toBe('text')
    expect(champ.attributes('inputmode')).toBe('decimal')
    ;(champ.element as HTMLInputElement).value = '1 234,5'
    await champ.trigger('change')
    expect(w.emitted('setFigureBars')![0]).toEqual([{ reperes: { y: { value: 1234.5, label: 'Cible', axis: 'y' } } }])
    const w2 = monter(specBarres({ reperes: { y: { value: 7 } } }))
    await ouvrirSection(w2, 'Données')
    await ouvrirSection(w2, 'Barres')
    await ouvrirSection(w2, 'Ligne de repère')
    const champ2 = w2.find('[data-repere="valeur"]')
    ;(champ2.element as HTMLInputElement).value = 'abc'
    await champ2.trigger('change')
    expect(w2.emitted('setFigureBars')).toBeUndefined()
    expect((champ2.element as HTMLInputElement).value).toBe('7')
  })

  it('la largeur des barres se règle en trois presets, Moyennes par défaut (#1369)', async () => {
    const w = monter(specBarres())
    await ouvrirSection(w, 'Données')
    await ouvrirSection(w, 'Barres')
    await ouvrirSection(w, 'Ligne de repère')
    expect(w.find('[data-largeur-barre="moyenne"]').attributes('aria-pressed')).toBe('true')
    await w.find('[data-largeur-barre="large"]').trigger('click')
    await w.find('[data-largeur-barre="fine"]').trigger('click')
    expect(w.emitted('setFigureBars')!.map((e) => (e[0] as any).barWidth)).toEqual(['large', 'fine'])
  })

  it('« Afficher » : les cinq textes pilotent la présence des nœuds, Points/Noms gardent leur drapeau (#1607)', async () => {
    const w = monter(specBarres(), {
      figureElements: { title: true, subtitle: false, axisTitles: true, legend: true, sources: true },
    })
    await ouvrirSection(w, 'Données')
    await ouvrirSection(w, 'Barres')
    await ouvrirSection(w, 'Ligne de repère')
    await w.findAll('button.ed-btn--section').find((b) => b.text().includes('Afficher'))!.trigger('click')
    expect(w.find('[data-afficher="title"]').attributes('aria-pressed')).toBe('true')
    expect(w.find('[data-afficher="subtitle"]').attributes('aria-pressed')).toBe('false')
    expect(w.findAll('[data-afficher] input[type="checkbox"]')).toHaveLength(0)
    await w.find('[data-afficher="title"]').trigger('click')
    expect(w.emitted('setFigureTextElement')![0]).toEqual([['figureTitle'], false])
    await w.find('[data-afficher="subtitle"]').trigger('click')
    expect(w.emitted('setFigureTextElement')!.at(-1)).toEqual([['figureSubtitle'], true])
    expect(w.find('[data-afficher="names"]').attributes('aria-pressed')).toBe('true')
    await w.find('[data-afficher="names"]').trigger('click')
    expect(w.emitted('setFigureDisplay')!.at(-1)).toEqual(['names', false])
  })

  it('le nom des barres se choisit par boutons segmentés, sans liste native (#1539: source couleur retirée, Couleur = encodage)', async () => {
    const w = monter(specBarres())
    await ouvrirSection(w, 'Données')
    await ouvrirSection(w, 'Barres')
    await ouvrirSection(w, 'Ligne de repère')
    expect(w.find('[data-section-barres] select').exists()).toBe(false)
    await w.find('[data-nom-source="territoire"]').trigger('click')
    expect(w.emitted('setFigureBars')![0]).toEqual([{ nameSource: 'territoire' }])
    // #1539: plus de sélecteur de source couleur (onglet Couleur du dialogue).
    expect(w.find('[data-couleur-source="territoire"]').exists()).toBe(false)
    expect(w.find('[data-nom-source="cellule"]').attributes('aria-pressed')).toBe('true')
  })

  it('la boîte à outils ne garde aucun contrôle de tri, même sous un tri actif (#1490)', async () => {
    const w = monter(specBarres({ sort: 'descendant' }))
    await ouvrirSection(w, 'Données')
    await ouvrirSection(w, 'Barres')
    await ouvrirSection(w, 'Ligne de repère')
    expect(w.find('[data-tri]').exists()).toBe(false)
    expect(w.find('[data-tri-creneaux]').exists()).toBe(false)
    expect(w.find('[data-tri-sous-barres]').exists()).toBe(false)
    expect(w.text()).not.toContain('Trier par valeur')
    expect(w.text()).not.toContain('Inter-groupe')
    expect(w.text()).not.toContain('Intra-groupe')
  })

  it('n’offre l’échelle 0–100 % que pour une unité « % »', async () => {
    const avecPourcent = monter(specBarres())
    await ouvrirSection(avecPourcent, 'Données')
    await ouvrirSection(avecPourcent, 'Barres')
    await ouvrirSection(avecPourcent, 'Ligne de repère')
    expect(avecPourcent.text()).toContain('Échelle 0–100 %')
    const sansPourcent = monter({
      ...specBarres(),
      bars: { ...specBarres().bars!, bars: [{ barres: [{ segments: [{ cell: { resource: 'densite', coordinates: {} }, territory: { kind: 'cahier' } }] }] }] },
    })
    await ouvrirSection(sansPourcent, 'Données')
    await ouvrirSection(sansPourcent, 'Barres')
    await ouvrirSection(sansPourcent, 'Ligne de repère')
    expect(sansPourcent.text()).not.toContain('Échelle 0–100 %')
  })

  it('la section Couleurs du Nuage sert les Barres : barre de palette, préréglages, couleur par catégorie (#1369)', async () => {
    const categories = [
      { key: 'cle-voiture', label: 'Voiture', color: '#111111' },
      { key: 'cle-velo', label: 'Vélo', color: '#222222' },
    ]
    const w = monter(specBarres(), { figureCategories: categories, figureColourType: 'categoriel' })
    await ouvrirSection(w, 'Données')
    await ouvrirSection(w, 'Barres')
    await ouvrirSection(w, 'Ligne de repère')
    expect(w.text()).toContain('Couleurs')
    await w.findAll('button.ed-btn--section').find((b) => b.text().includes('Couleurs'))!.trigger('click')
    // La barre de palette ouvre les ensembles catégoriels : rangées sans nom
    // visible (#1391), libellé technique en aria-label.
    await w.find('.ed-scale__barre').trigger('click')
    const pale10 = PRESETS_PALETTES_CATEGORIELLES.find((p) => p.id === 'pale10-alterne')!
    const bande = panneauFind('[data-palette-categorielle="pale10-alterne"]')
    expect(bande.attributes('aria-label')).toBe('Pâle alterné, 10 couleurs')
    expect(bande.text()).toBe('')
    await bande.trigger('click')
    expect(w.emitted('setFigureColours')!.at(-1)).toEqual([{
      scale: null,
      categories: {
        'cle-voiture': pale10.colors[0],
        'cle-velo': pale10.colors[1],
      },
    }])

    // « Personnalisé… » d'une catégorie passe par la pipette partagée.
    await w.findAll('.ed-btn--category').find((b) => b.text().includes('Voiture'))!.trigger('click')
    const personnalisee = panneauFind('[aria-label="Couleur de catégorie"] input[type="color"]')
    expect(personnalisee.exists()).toBe(true)
    ;(personnalisee.element as HTMLInputElement).value = '#abcdef'
    await personnalisee.trigger('change')
    expect(w.emitted('setFigureCategoryColor')!.at(-1)).toEqual(['cle-voiture', '#abcdef'])
    // Le panneau de catégorie est téléporté au body, ancré sur son bouton (#1391 retour).
    expect(panneauFind('[aria-label="Couleur de catégorie"]').exists()).toBe(true)
    expect(panneauFind('[aria-label="Couleur de catégorie"]').element.closest('.panneau-ancre')?.parentElement).toBe(document.body)
    // Une catégorie se colore aussi depuis n'importe quel atome accepté, dans la grille unique (#1458).
    const atomeChoisi = panneauFind('[aria-label="Couleur de catégorie"] [data-atome="mobilite-forte"]')
    expect(atomeChoisi.attributes('title')).toContain(valeurAtome('mobilite', 'forte')!)
    await atomeChoisi.trigger('click')
    expect(w.emitted('setFigureCategoryColor')!.at(-1)).toEqual(['cle-voiture', valeurAtome('mobilite', 'forte')])
  })

  it('le panneau de catégorie est compact et la grille unique colore la catégorie (#1458)', async () => {
    const categories = [
      { key: 'cle-voiture', label: 'Voiture', color: '#111111' },
      { key: 'cle-velo', label: 'Vélo', color: '#222222' },
    ]
    const w = monter(specBarres(), { figureCategories: categories, figureColourType: 'categoriel' })
    await ouvrirSection(w, 'Données')
    await ouvrirSection(w, 'Barres')
    await ouvrirSection(w, 'Ligne de repère')
    await w.findAll('button.ed-btn--section').find((b) => b.text().includes('Couleurs'))!.trigger('click')
    await w.findAll('.ed-btn--category').find((b) => b.text().includes('Voiture'))!.trigger('click')
    // Panneau resserré via ses modificateurs, et seulement lui.
    expect(panneauFind('.ed-panel--compact').exists()).toBe(true)
    expect(document.querySelector('.panneau-ancre--compact')).toBeTruthy()
    // La grille unique : atomes + catégoriels + échelles, dédupliqués par hex
    // (aucun doublon), sans colonnes de familles ni seconde table (#1458).
    const panneauCategorie = panneauFind('[aria-label="Couleur de catégorie"]')
    expect(panneauCategorie.findAll('.ed-atomes__famille')).toHaveLength(0)
    expect(panneauCategorie.findAll('.ed-category-atomes')).toHaveLength(0)
    expect(panneauCategorie.findAll('.presets-couleur')).toHaveLength(1)
    const pastilles = panneauFindAll('[aria-label="Couleur de catégorie"] [data-preset-color]')
    expect(pastilles).toHaveLength(tailleGrilleUnique())
    const hexes = pastilles.map((b) => b.attributes('data-preset-color')!.toLowerCase())
    expect(new Set(hexes).size).toBe(hexes.length)
    expect(hexes).toContain('#8e85c4')
    const presetChoisi = panneauFind('[aria-label="Couleur de catégorie"] [data-preset-color="#8E85C4"]')
    // #8E85C4 est un atome : l'infobulle porte son nom et son hex.
    expect(presetChoisi.attributes('title')).toContain('#8E85C4')
    // Preset seul : hex seul en infobulle.
    expect(panneauFind('[aria-label="Couleur de catégorie"] [data-preset-color="#93bebd"]').attributes('title')).toBe('#93bebd')
    await presetChoisi.trigger('click')
    expect(w.emitted('setFigureCategoryColor')!.at(-1)).toEqual(['cle-voiture', '#8E85C4'])
    w.unmount()
  })

  it('les panneaux de couleur sont DANS la section Couleurs ; divergent et Continu se règlent sur un Nuage numérique (#1369)', async () => {
    const nuageCouleur: CahierFigureSpec = {
      prereglage: 'nuage', mark: 'point', rows: { kind: 'level', level: 'commune' },
      encodings: { x: cell, y: cell, colour: cell }, display: displayedByDefault(), texts: {},
    }
    const w = monter(nuageCouleur, { figureColourType: 'numerique', figureColourDomain: { min: 0, max: 100 } })
    await ouvrirSection(w, 'Données')
    await ouvrirSection(w, 'Barres')
    await ouvrirSection(w, 'Ligne de repère')
    await w.findAll('button.ed-btn--section').find((b) => b.text().includes('Couleurs'))!.trigger('click')
    const sectionCouleurs = () => w.findAll('.ed-figure-section').find((s) => s.attributes('aria-label') === 'Couleurs')!
    await w.find('.ed-scale__barre').trigger('click')
    // Le panneau est téléporté au body (#1391 retour), ancré sur la barre Teintes.
    expect(panneauFindAll('.ed-panel--echelle')).toHaveLength(1)
    expect(panneauFind('.ed-panel--echelle').element.closest('.panneau-ancre')?.parentElement).toBe(document.body)

    // Séquentielle → divergente (#1391) : la chaîne Marque par défaut garde
    // ses bouts et reçoit le gris chaud au centre. Le panneau reste ouvert :
    // les arrêts se composent sur place.
    await panneauFind('[data-echelle-kind="divergente"]').trigger('click')
    const apresPreset = (w.emitted('setFigureColours')!.at(-1)![0] as any)
    expect(apresPreset.categories).toBeNull()
    expect(apresPreset.scale).toMatchObject({
      preset: 'chaine', kind: 'divergente', mode: 'classes',
      colors: [atomePale('#57726F'), '#cdccc7', atomeForte('#57726F')],
      center: { kind: 'milieu' },
    })
    expect(panneauFindAll('.ed-panel--echelle')).toHaveLength(1)

    await w.setProps({ figureAttrs: { spec: { ...nuageCouleur, colours: { scale: apresPreset.scale } } } })
    // Continu vit dans le sélecteur de classes : l'option ∞ (#1391 retour).
    await w.find('[data-classes-bouton]').trigger('click')
    await panneauFind('[data-classes-option="infini"]').trigger('click')
    const apresContinu = (w.emitted('setFigureColours')!.at(-1)![0] as any)
    expect(apresContinu.scale).toMatchObject({ preset: 'chaine', kind: 'divergente', mode: 'continu' })

    await w.setProps({ figureAttrs: { spec: { ...nuageCouleur, colours: { scale: apresContinu.scale } } } })
    await w.find('button.ed-reglages').trigger('click')
    await w.findAll('.ed-segmented button').find((b) => b.text().trim().startsWith('Zéro'))!.trigger('click')
    const apresCentre = (w.emitted('setFigureColours')!.at(-1)![0] as any)
    expect(apresCentre.scale).toMatchObject({ preset: 'chaine', kind: 'divergente', mode: 'continu', center: { kind: 'zero' } })
    // Aucun panneau de couleur dans le flux de la boîte : tous vivent au body, ancrés.
    const panneauxCouleur = document.querySelectorAll('.ed-panel--colors')
    for (const panneau of panneauxCouleur) {
      expect(panneau.closest('.panneau-ancre')?.parentElement).toBe(document.body)
    }
    expect(sectionCouleurs).toBeDefined()
  })

  it('« Étiquettes inclinées » n’existe qu’en Colonnes et émet son changement', async () => {
    const w = monter(specBarres())
    await ouvrirSection(w, 'Données')
    await ouvrirSection(w, 'Barres')
    await ouvrirSection(w, 'Ligne de repère')
    const bascule = w.find('[data-etiquettes-inclinees]')
    expect(bascule.attributes('aria-pressed')).toBe('false')
    await bascule.trigger('click')
    expect(w.emitted('setFigureBars')!.at(-1)).toEqual([{ inclineLabels: true }])
    const lignes = monter(specBarres({ orientation: 'lignes' }))
    await ouvrirSection(lignes, 'Données')
    await ouvrirSection(lignes, 'Barres')
    await ouvrirSection(lignes, 'Ligne de repère')
    expect(lignes.find('[data-etiquettes-inclinees]').exists()).toBe(false)
  })

  it('le Nuage garde ses rangées d’encodages et n’a pas d’options de barres', async () => {
    const nuage: CahierFigureSpec = {
      prereglage: 'nuage', mark: 'point', rows: { kind: 'level', level: 'commune' },
      encodings: { x: cell }, display: displayedByDefault(), texts: {},
    }
    const w = monter(nuage)
    await ouvrirSection(w, 'Données')
    await ouvrirSection(w, 'Barres')
    await ouvrirSection(w, 'Ligne de repère')
    expect(w.text()).toContain('X :')
    expect(w.text()).not.toContain('Trier par valeur')
    expect(w.text()).not.toContain('Inter-groupe')
    expect(w.text()).not.toContain('Intra-groupe')
  })

  it('les repères du Nuage se branchent dans la même section que les Barres, un bloc par axe (#1369 r15)', async () => {
    const nuage: CahierFigureSpec = {
      prereglage: 'nuage', mark: 'point', rows: { kind: 'level', level: 'commune' },
      encodings: { x: cell, y: cell }, display: displayedByDefault(), texts: {},
    }
    const w = monter(nuage, { figureYAxis: { minimum: 0, maximum: 100 }, figureXAxis: { minimum: 0, maximum: 200 } })
    await ouvrirSection(w, 'Données')
    await ouvrirSection(w, 'Barres')
    await ouvrirSection(w, 'Ligne de repère')
    expect(w.find('[data-section-repere]').exists()).toBe(true)
    const blocY = () => w.find('[data-repere-bloc="y"]')
    const blocX = () => w.find('[data-repere-bloc="x"]')
    expect(w.find('[data-repere-bascule="x"]').text()).toContain('Axe X')
    expect(w.find('[data-repere-bascule="y"]').text()).toContain('Axe Y')
    expect(blocX().exists()).toBe(false)
    await w.find('[data-repere-bascule="y"]').trigger('click')
    expect(w.emitted('setFigureRepere')![0]).toEqual(['y', { value: 50, axis: 'y' }])
    await w.setProps({ figureAttrs: { spec: { ...nuage, reperes: { y: { value: 50, axis: 'y' } } } } })
    expect(blocY().text()).toContain('Axe Y')
    const libelle = blocY().find('[data-repere="libelle"]')
    // Même largeur de champ que les autres valeurs numériques de la boîte.
    expect(blocY().find('[data-repere="valeur"]').classes()).not.toContain('ed-field__input--fluide')
    expect(libelle.attributes('placeholder')).toBeUndefined()
    ;(libelle.element as HTMLInputElement).value = 'Seuil'
    await libelle.trigger('change')
    expect(w.emitted('setFigureRepere')!.at(-1)).toEqual(['y', { value: 50, label: 'Seuil', axis: 'y' }])
  })

  it('les deux repères du Nuage sont indépendants : allumer X ne touche pas Y, éteindre Y laisse X (#1369 r15)', async () => {
    const nuage: CahierFigureSpec = {
      prereglage: 'nuage', mark: 'point', rows: { kind: 'level', level: 'commune' },
      encodings: { x: cell, y: cell }, display: displayedByDefault(), texts: {},
      reperes: { y: { value: 30, label: 'Seuil Y', axis: 'y' } },
    }
    const w = monter(nuage, {
      figureYAxis: { minimum: 0, maximum: 100 },
      figureXAxis: { minimum: 0, maximum: 200 },
    })
    await ouvrirSection(w, 'Données')
    await ouvrirSection(w, 'Barres')
    await ouvrirSection(w, 'Ligne de repère')
    expect(w.find('[data-repere-bascule="x"]').attributes('aria-pressed')).toBe('false')
    expect(w.find('[data-repere-bascule="y"]').attributes('aria-pressed')).toBe('true')
    await w.find('[data-repere-bascule="x"]').trigger('click')
    expect(w.emitted('setFigureRepere')!.at(-1)).toEqual(['x', { value: 100, axis: 'x' }])
    await w.setProps({ figureAttrs: { spec: { ...nuage, reperes: { y: { value: 30, label: 'Seuil Y', axis: 'y' }, x: { value: 100, axis: 'x' } } } } })
    await w.find('[data-repere-bascule="y"]').trigger('click')
    expect(w.emitted('setFigureRepere')!.at(-1)).toEqual(['y', null])
    // Les Barres n'ont qu'un bloc : celui de l'axe de mesure.
    const barres = monter(specBarres({ reperes: { y: { value: 7 } } }))
    await ouvrirSection(barres, 'Données')
    await ouvrirSection(barres, 'Barres')
    await ouvrirSection(barres, 'Ligne de repère')
    expect(barres.find('[data-repere-bloc="y"]').exists()).toBe(true)
    expect(barres.find('[data-repere-bloc="x"]').exists()).toBe(false)
  })

  it('un repère variable montre sa Cellule, se retire en fixe, et « Variable » ouvre le choix (#1369 r16)', async () => {
    const w = monter(specBarres({ reperes: { y: { cellule: cell, label: 'Cible' } } }), { figureBarsAxis: { minimum: 0, maximum: 100 } })
    await ouvrirSection(w, 'Données')
    await ouvrirSection(w, 'Barres')
    await ouvrirSection(w, 'Ligne de repère')
    const bloc = w.find('[data-repere-bloc="y"]')
    expect(bloc.text()).toContain('Accès en voiture')
    expect(bloc.find('[data-repere="valeur"]').exists()).toBe(false)
    expect(bloc.find('[data-repere-source="variable"]').attributes('aria-pressed')).toBe('true')
    expect(bloc.find('[data-repere-source="fixe"]').attributes('aria-pressed')).toBe('false')
    expect(bloc.find('[data-repere-source="fixe"]').text()).toBe('Fixe')
    await bloc.find('[data-repere-retirer]').trigger('click')
    expect(w.emitted('setFigureBars')!.at(-1)).toEqual([{ reperes: { y: { value: 50, label: 'Cible', axis: 'y' } } }])

    const fixe = monter(specBarres({ reperes: { y: { value: 7 } } }))
    await ouvrirSection(fixe, 'Données')
    await ouvrirSection(fixe, 'Barres')
    await ouvrirSection(fixe, 'Ligne de repère')
    await fixe.find('[data-repere-bloc="y"] [data-repere-source="variable"]').trigger('click')
    expect(fixe.emitted('choisirVariableRepere')![0]).toEqual(['y'])
    expect(fixe.emitted('setFigureBars')).toBeUndefined()
  })
})
