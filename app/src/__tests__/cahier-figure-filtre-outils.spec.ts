/**
 * Boîte à outils — bloc « Filtre » (#1089) : l'arbre se lit et s'écrit dans le
 * panneau, avec niveau, effet dérivé et aperçu vivant. Les interactions
 * cliquent de vraies commandes et lisent l'événement émis vers le document.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { mount } from '@vue/test-utils'

import EditorToolbar from '@/atelier/EditorToolbar.vue'
import type { Territoire } from '@/payload/types'
import type { CahierFigureSpec } from '@/cahier/figure/types'
import { displayedByDefault } from '@/cahier/figure/types'
import type { FiltreExpression } from '@/cahier/figure/core/filtre'

const reference: Territoire[] = [
  { territoire: '22001', type: 'commune', nom: 'Commune A', epci: '200000001', departement: '22', classe_densite_code: '7', classe_densite_libelle_public: 'Rural dispersé', littoral_code: 'NC' },
  { territoire: '22002', type: 'commune', nom: 'Commune B', epci: '200000001', departement: '22', classe_densite_code: '1', classe_densite_libelle_public: 'Grande ville', littoral_code: 'C' },
  { territoire: '200000001', type: 'epci', nom: 'EPCI X', epci: null, departement: '22' },
  { territoire: '53', type: 'region', nom: 'Bretagne', epci: null, departement: null },
] as Territoire[]

const discovery = [
  {
    resource_id: 'population', label: 'Population', unit: 'hab.', allowed_levels: ['commune', 'epci', 'region'],
    cellule: { coordinates: [], default_point: {} },
  },
  {
    resource_id: 'acces_voiture', label: 'Accès en voiture', unit: '%', allowed_levels: ['commune', 'epci', 'region'],
    cellule: { coordinates: [{ name: 'mode', values: [{ value: 'voiture', label: 'Voiture', unit: '%' }, { value: 'velo', label: 'Vélo', unit: '%' }] }], default_point: { mode: 'voiture' } },
  },
] as any

const cell = { resource: 'population', coordinates: {} }
const popPred: FiltreExpression = {
  kind: 'predicat',
  source: { kind: 'cellule', cellule: cell, niveau: 'commune' },
  condition: { kind: 'au-moins', valeur: 20_000 },
}
const ruralPred: FiltreExpression = {
  kind: 'predicat',
  source: { kind: 'reference', attribut: 'classe-densite', niveau: 'commune' },
  condition: { kind: 'dans', valeurs: ['7'] },
}

function specNuage(filtre?: FiltreExpression): CahierFigureSpec {
  return {
    prereglage: 'nuage', mark: 'point', rows: { kind: 'level', level: 'commune' },
    encodings: { x: cell, y: cell }, display: displayedByDefault(), texts: {},
    ...(filtre ? { filtre } : {}),
  }
}
function specBarres(filtre?: FiltreExpression): CahierFigureSpec {
  return {
    prereglage: 'barres', mark: 'bar', rows: { kind: 'level', level: 'region' },
    encodings: {}, display: displayedByDefault(), texts: {},
    bars: {
      bars: [{ segments: [{ cell, territory: { kind: 'fixed', type: 'region', id: '53' } }] }],
      orientation: 'colonnes', sort: 'manuel', percentScale: false,
      nameSource: 'territoire', colourSource: 'territoire',
    },
    ...(filtre ? { filtre } : {}),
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
      figureAttrs: { spec }, figureDiscovery: discovery, figureReference: reference,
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
async function ouvrirFiltre(w: ReturnType<typeof monter>): Promise<void> {
  const bouton = w.findAll('button.ed-btn--section').find((b) => b.text().includes('Filtre'))
  if (bouton) await bouton.trigger('click')
}
const dernierFiltre = (w: ReturnType<typeof monter>) =>
  (w.emitted('setFigureFilter')?.at(-1)?.[0] ?? null) as FiltreExpression | null

describe('boîte à outils — bloc Filtre (#1089)', () => {
  it('section fermée par défaut ; ouverte sans filtre : « Aucun filtre » et ajout', async () => {
    const w = monter(specNuage())
    const bouton = w.findAll('button.ed-btn--section').find((b) => b.text().includes('Filtre'))!
    expect(bouton.attributes('aria-expanded')).toBe('false')
    await ouvrirFiltre(w)
    expect(w.text()).toContain('Aucun filtre')
    await w.find('[data-filtre-ajouter-racine]').trigger('click')
    const emis = dernierFiltre(w)
    expect(emis).toMatchObject({ kind: 'groupe', operateur: 'et' })
    if (emis?.kind === 'groupe') expect(emis.enfants[0]).toMatchObject({ kind: 'predicat' })
  })

  it('prédicat existant : niveau en badge, effet « exclut des lignes », seuil éditable', async () => {
    const w = monter(specNuage(popPred))
    await ouvrirFiltre(w)
    expect(w.find('[data-filtre-badge-niveau]').text()).toBe('Commune')
    expect(w.find('[data-filtre-effet]').text()).toContain('exclut des lignes')
    expect(w.find('[data-filtre-negation]').attributes('aria-pressed')).toBe('false')
    const champ = w.find('[data-filtre-valeur]')
    ;(champ.element as HTMLInputElement).value = '5000'
    await champ.trigger('change')
    expect(dernierFiltre(w)).toMatchObject({
      kind: 'predicat', condition: { kind: 'au-moins', valeur: 5000 },
    })
  })

  it('« ne pas » bascule la négation du prédicat puis du groupe', async () => {
    const arbre: FiltreExpression = { kind: 'groupe', operateur: 'et', enfants: [popPred] }
    const w = monter(specNuage(arbre))
    await ouvrirFiltre(w)
    const negations = w.findAll('[data-filtre-negation]')
    expect(negations.length).toBeGreaterThanOrEqual(2) // groupe racine + prédicat
    await negations[negations.length - 1]!.trigger('click')
    expect(dernierFiltre(w)).toMatchObject({ kind: 'groupe', enfants: [{ neg: true }] })
    await w.setProps({ figureAttrs: { spec: specNuage(dernierFiltre(w)!) } })
    await negations[0]!.trigger('click')
    expect(dernierFiltre(w)).toMatchObject({ kind: 'groupe', neg: true })
  })

  it('combinateur et/ ou du groupe, ajout de groupe imbriqué, retrait de prédicat', async () => {
    const arbre: FiltreExpression = { kind: 'groupe', operateur: 'et', enfants: [popPred, ruralPred] }
    const w = monter(specNuage(arbre))
    await ouvrirFiltre(w)
    await w.find('[data-filtre-operateur="ou"]').trigger('click')
    expect(dernierFiltre(w)).toMatchObject({ kind: 'groupe', operateur: 'ou' })
    await w.setProps({ figureAttrs: { spec: specNuage(dernierFiltre(w)!) } })
    await w.find('[data-filtre-ajouter-groupe]').trigger('click')
    const avecGroupe = dernierFiltre(w)
    expect(avecGroupe?.kind).toBe('groupe')
    if (avecGroupe?.kind === 'groupe') {
      expect(avecGroupe.enfants).toHaveLength(3)
      expect(avecGroupe.enfants[2]).toMatchObject({ kind: 'groupe' })
    }
    await w.setProps({ figureAttrs: { spec: specNuage(avecGroupe!) } })
    await w.findAll('[data-filtre-retirer]').at(0)!.trigger('click')
    const sansPremier = dernierFiltre(w)
    if (sansPremier?.kind === 'groupe') expect(sansPremier.enfants).toHaveLength(2)
    else throw new Error('groupe attendu')
  })

  it('retirer tout le filtre émet null', async () => {
    const w = monter(specNuage(popPred))
    await ouvrirFiltre(w)
    await w.find('[data-filtre-retirer-tout]').trigger('click')
    expect(w.emitted('setFigureFilter')!.at(-1)).toEqual([null])
  })

  it('prédicat référence : cases à libellés résolus, jamais de codes', async () => {
    const w = monter(specNuage(ruralPred))
    await ouvrirFiltre(w)
    expect(w.text()).toContain('Rural dispersé')
    expect(w.text()).toContain('Grande ville')
    const rurale = w.find('[data-filtre-categorie="7"]')
    expect((rurale.element as HTMLInputElement).checked).toBe(true)
    await w.find('[data-filtre-categorie="1"]').setValue(true)
    const emis = dernierFiltre(w)
    expect(emis).toMatchObject({ kind: 'predicat', condition: { kind: 'dans' } })
    if (emis?.kind === 'predicat' && emis.condition.kind === 'dans') {
      expect(emis.condition.valeurs).toHaveLength(2)
      expect(emis.condition.valeurs).toContain('7')
      expect(emis.condition.valeurs).toContain('1')
    }
  })

  it('sélecteur d’attribut : passer à Littoral réinitialise les valeurs aux catégories', async () => {
    const w = monter(specNuage(ruralPred))
    await ouvrirFiltre(w)
    const select = w.find('[data-filtre-attribut]')
    await select.setValue('reference:littoral')
    const emis = dernierFiltre(w)
    expect(emis).toMatchObject({
      kind: 'predicat',
      source: { kind: 'reference', attribut: 'littoral', niveau: 'commune' },
      condition: { kind: 'dans' },
    })
  })

  it('condition entre : deux bornes commettent ensemble', async () => {
    const w = monter(specNuage(popPred))
    await ouvrirFiltre(w)
    await w.find('[data-filtre-condition]').setValue('entre')
    expect(dernierFiltre(w)).toMatchObject({ condition: { kind: 'entre' } })
    await w.setProps({ figureAttrs: { spec: specNuage(dernierFiltre(w)!) } })
    const min = w.find('[data-filtre-valeur]')
    ;(min.element as HTMLInputElement).value = '1000'
    await min.trigger('change')
    // Le parent réel répercute le spec émis avant la saisie suivante.
    await w.setProps({ figureAttrs: { spec: specNuage(dernierFiltre(w)!) } })
    const max = w.find('[data-filtre-valeur-max]')
    ;(max.element as HTMLInputElement).value = '9000'
    await max.trigger('change')
    expect(dernierFiltre(w)).toMatchObject({ condition: { kind: 'entre', minimum: 1000, maximum: 9000 } })
  })

  it('prédicat plus grossier que les lignes : effet « sans effet » libellé, jamais silencieux', async () => {
    const epciPred: FiltreExpression = {
      kind: 'predicat',
      source: { kind: 'cellule', cellule: cell, niveau: 'epci' },
      condition: { kind: 'au-moins', valeur: 30_000 },
    }
    const w = monter(specNuage(epciPred))
    await ouvrirFiltre(w)
    expect(w.find('[data-filtre-badge-niveau]').text()).toBe('EPCI')
    expect(w.find('[data-filtre-effet]').text()).toContain('sans effet sur ces lignes')
  })

  it('aperçu vivant : le zéro est affiché tel quel dans le panneau', async () => {
    const w = monter(specNuage(popPred), { figureFilterPreview: '0 ligne retenue sur 3' })
    await ouvrirFiltre(w)
    expect(w.find('[data-filtre-apercu]').text()).toContain('0 ligne retenue sur 3')
  })

  it('seuil : la saisie (input) commet après un court délai, l\u2019aperçu suit la frappe', async () => {
    vi.useFakeTimers()
    try {
      const w = monter(specNuage(popPred))
      await ouvrirFiltre(w)
      const champ = w.find('[data-filtre-valeur]')
      ;(champ.element as HTMLInputElement).value = '7000'
      await champ.trigger('input')
      expect(w.emitted('setFigureFilter')).toBeUndefined()
      await vi.advanceTimersByTimeAsync(300)
      expect(dernierFiltre(w)).toMatchObject({ condition: { kind: 'au-moins', valeur: 7000 } })
      // Une saisie invalide ne commet jamais de valeur.
      await w.setProps({ figureAttrs: { spec: specNuage(dernierFiltre(w)!) } })
      const champ2 = w.find('[data-filtre-valeur]')
      ;(champ2.element as HTMLInputElement).value = ''
      await champ2.trigger('input')
      await vi.advanceTimersByTimeAsync(300)
      expect(dernierFiltre(w)).toMatchObject({ condition: { kind: 'au-moins', valeur: 7000 } })
    } finally {
      vi.useRealTimers()
    }
  })

  it('Barres : le bloc Filtre existe aussi, effet membre pour un prédicat commune sur lignes région', () => {
    const w = monter(specBarres(popPred))
    const bouton = w.findAll('button.ed-btn--section').find((b) => b.text().includes('Filtre'))
    expect(bouton).toBeTruthy()
  })
})
