/**
 * Les options de Barres de la boîte à outils (#1369) : la part Barres dans la
 * section Données, et le Nuage qui garde ses rangées d'encodages.
 */
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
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
    await ouvrirSection(barres, 'Ligne de repère')
    expect(expandues(barres)).toEqual(['Ligne de repère'])
    await ouvrirSection(barres, 'Données')
    expect(expandues(barres)).toEqual(['Données', 'Ligne de repère'])
    await ouvrirSection(barres, 'Couleurs')
    expect(expandues(barres)).toEqual(['Données', 'Ligne de repère'])
  })
  it('les sections Barres, Courbe, Mise en page et Couleurs ont quitté la boîte à outils (#1609, #1610)', async () => {
    const w = monter(specBarres())
    await ouvrirSection(w, 'Données')
    await ouvrirSection(w, 'Ligne de repère')
    expect(w.find('[data-barres-modifier]').exists()).toBe(false)
    expect(w.find('[data-courbe-modifier]').exists()).toBe(false)
    expect(w.text()).not.toContain('Modifier les barres')
    expect(w.text()).not.toContain('Trier par valeur')
    expect(w.text()).toContain('Ligne de repère')
    // Les sections et leurs contrôles ont rejoint le dialogue Présentation.
    expect(w.findAll('button.ed-btn--section').some((b) => /Barres|Courbes|Mise en page|Couleurs/.test(b.text()))).toBe(false)
    expect(w.find('.ed-scale__barre').exists()).toBe(false)
    expect(w.find('.ed-btn--category').exists()).toBe(false)
    expect(w.find('[data-orientation-barres]').exists()).toBe(false)
    expect(w.find('[data-largeur-barre]').exists()).toBe(false)
    expect(w.find('[data-nom-source]').exists()).toBe(false)
    expect(w.find('[data-echelle-pourcent]').exists()).toBe(false)
    expect(w.find('[data-etiquettes-inclinees]').exists()).toBe(false)
    expect(w.text()).not.toContain('Nom des barres')
    expect(w.text()).not.toContain('Échelle 0–100 %')
    expect(w.text()).not.toContain('Largeur des barres')
    // #1539: sélecteur de source couleur retiré (Couleur = onglet du dialogue).
    expect(w.text()).not.toContain('Couleur des barres')
    expect(w.text()).not.toContain('X :')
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

  it('« Présentation » remplace la section « Afficher » de la boîte à outils (#1608)', async () => {
    const w = monter(specBarres())
    await ouvrirSection(w, 'Données')
    await ouvrirSection(w, 'Barres')
    await ouvrirSection(w, 'Ligne de repère')
    expect(w.findAll('button.ed-btn--section').some((b) => b.text().includes('Afficher'))).toBe(false)
    expect(w.find('[data-afficher]').exists()).toBe(false)
    const presentation = w.find('[data-figure-presentation]')
    expect(presentation.exists()).toBe(true)
    expect(presentation.text()).toBe('Présentation')
    expect(presentation.attributes('aria-label')).toBe('Présentation')
    await presentation.trigger('click')
    expect(w.emitted('openPresentation')).toHaveLength(1)

    // Hors sélection de Figure, l'action n'existe pas.
    const sansFigure = monter(specBarres(), { isFigure: false, figureAttrs: null })
    expect(sansFigure.find('[data-figure-presentation]').exists()).toBe(false)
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

  it('« Étiquettes inclinées » a quitté la boîte à outils (rejoint la dimension Axes, #1611)', async () => {
    const w = monter(specBarres())
    await ouvrirSection(w, 'Données')
    await ouvrirSection(w, 'Ligne de repère')
    expect(w.find('[data-etiquettes-inclinees]').exists()).toBe(false)
    expect(w.text()).not.toContain('Étiquettes inclinées')
    // La source partagée (#1611) ne réintroduit aucun bouton dans la boîte :
    // l'inclinaison se règle dans le dialogue Présentation, dimension Axes.
    const partage = monter({ ...specBarres({ inclineLabels: false }), axes: { x: { inclineLabels: true } } })
    await ouvrirSection(partage, 'Données')
    await ouvrirSection(partage, 'Ligne de repère')
    expect(partage.find('[data-etiquettes-inclinees]').exists()).toBe(false)
    expect(partage.text()).not.toContain('Étiquettes inclinées')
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
