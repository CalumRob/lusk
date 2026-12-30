/**
 * Filtre de population — rangée Données et onglet Filtre du dialogue
 * (#1089 revue) : plus de bloc dans la boîte à outils. La rangée « Filtre »
 * des Données ouvre le dialogue sur l'onglet Filtre ; les conditions y sont
 * letterées, l'expression tapée verbatim, le compte vient du modèle composé.
 * Le client sémantique est doublé ; aucune requête réelle.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { defineComponent, nextTick, ref } from 'vue'

import EditorToolbar from '@/atelier/EditorToolbar.vue'
import DocumentEditor from '@/atelier/DocumentEditor.vue'
import { composeFigure } from '@/cahier/figure/grammar'
import DataChooser from '@/cahier/figure/DataChooser.vue'
import FiltreEditor from '@/cahier/figure/filtre/FiltreEditor.vue'
import { FIGURE_PREREGLAGES } from '@/cahier/figure/prereglages'
import type { Territoire } from '@/payload/types'
import type { CahierFigureSpec } from '@/cahier/figure/types'
import {
  LISTE_CONDITIONS_VIDE, resoudreSpecFigure, specStockeeAvecListeDepuisResolue,
  type ListeConditionsCahier,
} from '@/cahier/conditions/listeCahier'
import type { FiltreSpecData } from '@/cahier/figure/core/filtreNotions'
import { displayedByDefault } from '@/cahier/figure/types'
import { cellKey } from '@/atelier/state'
import { apiV2DepuisDecouverte, type FakeFetchV2 } from './helpers/v2ApiFixture'
import OngletTerritoire from '@/cahier/figure/territoire/OngletTerritoire.vue'
import { cleCibleSegment, idBarre, sousBarres } from '@/cahier/figure/barres/types'
import { parseCahier } from '@/cahier/cahier'

const reference: Territoire[] = [
  { territoire: '22001', type: 'commune', nom: 'Commune A', epci: '200000001', departement: '22', classe_densite_code: '7', classe_densite_libelle_public: 'Rural dispersé', littoral_code: 'NC' },
  { territoire: '22002', type: 'commune', nom: 'Commune B', epci: '200000001', departement: '22', classe_densite_code: '1', classe_densite_libelle_public: 'Grande ville', littoral_code: 'C' },
  { territoire: '29001', type: 'commune', nom: 'Commune C', epci: '200000002', departement: '29', classe_densite_code: '7', classe_densite_libelle_public: 'Rural dispersé', littoral_code: 'NC' },
  { territoire: '200000001', type: 'epci', nom: 'EPCI X', epci: null, departement: '22' },
  { territoire: '200000002', type: 'epci', nom: 'EPCI Y', epci: null, departement: '29' },
  { territoire: '53', type: 'region', nom: 'Bretagne', epci: null, departement: null },
] as Territoire[]

const discovery = [
  {
    resource_id: 'population', label: 'Population', unit: 'hab.', theme_id: 'demographie',
    allowed_levels: ['commune', 'epci', 'region'],
    cellule: { coordinates: [], default_point: {} },
  },
  {
    resource_id: 'ind_x', label: 'Indicateur X', unit: '', theme_id: 'economie',
    allowed_levels: ['commune', 'epci'],
    cellule: { coordinates: [], default_point: {} },
  },
  {
    resource_id: 'ind_y', label: 'Indicateur Y', unit: '', theme_id: 'economie',
    allowed_levels: ['commune', 'epci'],
    cellule: { coordinates: [], default_point: {} },
  },
] as any

const cellPop = { resource: 'population', coordinates: {} }
const filtreAB = {
  conditions: {
    A: { source: { kind: 'cellule' as const, cellule: cellPop, niveau: 'commune' as const }, condition: { kind: 'au-moins' as const, valeur: 20_000 } },
    B: { source: { kind: 'reference' as const, attribut: 'classe-densite', niveau: 'commune' as const }, condition: { kind: 'dans' as const, valeurs: ['7'] } },
  },
  expression: 'A ET B',
  auto: true,
}

function specNuage(filtre?: string): CahierFigureSpec {
  return {
    prereglage: 'nuage', mark: 'point', rows: { kind: 'level', level: 'commune' },
    encodings: { x: { resource: 'ind_x', coordinates: {} }, y: { resource: 'ind_y', coordinates: {} } },
    display: displayedByDefault(), texts: {},
    ...(filtre ? { filtre } : {}),
  }
}
function specBarres(filtre?: string): CahierFigureSpec {
  return {
    prereglage: 'barres', mark: 'bar', rows: { kind: 'level', level: 'region' },
    encodings: {}, display: displayedByDefault(), texts: {},
    bars: {
      bars: [{ barres: [{ segments: [{ cell: cellPop, territory: { kind: 'fixed' as const, type: 'region' as const, id: '53' } }] }] }],
      orientation: 'colonnes', sort: 'manuel', percentScale: false,
      nameSource: 'territoire',
    },
    ...(filtre ? { filtre } : {}),
  }
}

/** Le monde résolu (conditions par lettre du moteur) → forme stockée + liste du Cahier (#1654). */
const stockerFiltre = (filtre: FiltreSpecData) => specStockeeAvecListeDepuisResolue({
  prereglage: 'nuage', mark: 'point', rows: { kind: 'level', level: 'commune' },
  encodings: {}, display: displayedByDefault(), texts: {}, filtre,
})
const LISTE_AB = stockerFiltre(filtreAB).liste
const LISTE_A_POP = stockerFiltre({ conditions: { A: filtreAB.conditions.A }, expression: 'A', auto: true }).liste
const derniereListe = (w: any): ListeConditionsCahier => w.emitted('update:conditions')?.at(-1)?.[0] as ListeConditionsCahier
const derniereExpression = (w: any): string => (w.emitted('update:modelValue')?.at(-1)?.[0] as string | undefined) ?? ''

const editor = { state: { selection: {} }, isActive: () => false, getAttributes: () => ({}) } as any
const hotes: HTMLElement[] = []
const montages: Array<{ unmount: () => void }> = []
function monterBarre(spec: CahierFigureSpec) {
  const hote = document.createElement('div')
  document.body.appendChild(hote)
  hotes.push(hote)
  const wrapper = mount(EditorToolbar, {
    attachTo: hote,
    props: {
      editor, inTable: false, canUndo: false, canRedo: false, isBold: false, isItalic: false,
      isUnderline: false, isBullet: false, isOrdered: false, isFigure: true,
      figureAttrs: { spec }, figureDiscovery: discovery, figureReference: reference,
      conditionsDuCahier: spec.filtre ? LISTE_AB : LISTE_CONDITIONS_VIDE,
    },
  })
  montages.push(wrapper)
  return wrapper
}
async function ouvrirDonnees(w: ReturnType<typeof monterBarre>): Promise<void> {
  const bouton = w.findAll('button.ed-btn--section').find((b) => b.text().includes('Données'))!
  await bouton.trigger('click')
}

beforeEach(() => {
  ;(window as any).matchMedia = (window as any).matchMedia || (() => ({ matches: false, addEventListener() {}, removeEventListener() {} }))
  vi.stubGlobal('fetch', fakeFetch())
})
afterEach(() => {
  montages.splice(0).forEach((w) => w.unmount())
  hotes.splice(0).forEach((h) => h.remove())
  vi.unstubAllGlobals()
})

const VALEURS: Record<string, Array<[string, number]>> = {
  population: [['22001', 5_000], ['22002', 30_000], ['29001', 25_000]],
  ind_x: [['22001', 10], ['22002', 20], ['29001', 30]],
  ind_y: [['22001', 1], ['22002', 2], ['29001', 3]],
}
function fakeFetch(): FakeFetchV2 {
  return apiV2DepuisDecouverte({
    reference,
    decouverte: discovery,
    valeurs: Object.fromEntries(Object.entries(VALEURS).map(([id, rows]) => [
      id,
      {
        parNiveau: {
          commune: rows,
          region: [['53', 99]],
          epci: [['200000001', 35_000], ['200000002', 25_000]],
        },
      },
    ])),
  })
}
async function attendreAcquisitions(): Promise<void> {
  for (let i = 0; i < 5; i++) { await flushPromises(); await nextTick() }
}

function monterChoix(
  spec: CahierFigureSpec,
  targetEncoding: 'filtre' | 'x' | 'y' | 'size' | 'colour' | null = 'filtre',
  conditionsDuCahier?: ListeConditionsCahier,
  supplement?: Record<string, unknown>,
) {
  const wrapper = mount(DataChooser, {
    props: {
      open: true, discovery, loading: false, error: null,
      level: 'commune', spec, targetEncoding,
      conditionsDuCahier: conditionsDuCahier ?? (spec.filtre ? LISTE_AB : LISTE_CONDITIONS_VIDE),
      prereglages: FIGURE_PREREGLAGES, reference, territoire: reference[4]!,
      ...supplement,
    },
  })
  montages.push(wrapper)
  return wrapper
}
const boutonParTexte = (w: any, texte: string) =>
  w.findAll('button').find((b: any) => b.text() === texte)!

describe('rangée Filtre des Données (#1089 revue)', () => {
  it('sans filtre : « Filtre : aucun », le clic ouvre le dialogue sur l’onglet Filtre', async () => {
    const w = monterBarre(specNuage())
    await ouvrirDonnees(w)
    const ligne = w.find('[data-filtre-ligne]')
    expect(ligne.exists()).toBe(true)
    expect(ligne.text()).toContain('Filtre :')
    expect(ligne.text()).toContain('aucun')
    // Aucune section « Filtre » dans la boîte à outils.
    expect(w.findAll('button.ed-btn--section').some((b) => b.text().trim() === 'Filtre')).toBe(false)
    await ligne.trigger('click')
    expect(w.emitted('editFigure')?.at(-1)).toEqual(['filtre'])
  })

  it('avec filtre : le résumé est la verbalisation des conditions', async () => {
    const w = monterBarre(specNuage('A ET B'))
    await ouvrirDonnees(w)
    const ligne = w.find('[data-filtre-ligne]')
    expect(ligne.text()).toContain('Rural dispersé')
    expect(ligne.text()).toContain('Population')
  })

  it('Barres : la même rangée existe dans les Données', async () => {
    const w = monterBarre(specBarres('A ET B'))
    await ouvrirDonnees(w)
    expect(w.find('[data-filtre-ligne]').exists()).toBe(true)
    expect(w.find('[data-filtre-ligne]').text()).toContain('Rural dispersé')
  })

  it('Retirer : absent sans filtre ; avec filtre, présent et émet removeFigureFilter (Nuage et Barres)', async () => {
    const sans = monterBarre(specNuage())
    await ouvrirDonnees(sans)
    expect(sans.find('[aria-label="× Retirer Filtre"]').exists()).toBe(false)
    expect(sans.find('[data-filtre-ligne]').text()).toContain('aucun')

    const avec = monterBarre(specNuage('A ET B'))
    await ouvrirDonnees(avec)
    const retirer = avec.find('[aria-label="× Retirer Filtre"]')
    expect(retirer.exists()).toBe(true)
    expect(retirer.text()).toBe('× Retirer')
    await retirer.trigger('click')
    expect(avec.emitted('removeFigureFilter')).toBeTruthy()

    const barres = monterBarre(specBarres('A ET B'))
    await ouvrirDonnees(barres)
    expect(barres.find('[aria-label="× Retirer Filtre"]').exists()).toBe(true)
  })
})

describe('retrait du filtre par la rangée (#1089)', () => {
  async function attendreTicks(): Promise<void> {
    for (let i = 0; i < 4; i++) { await nextTick(); await new Promise((r) => setTimeout(r, 0)) }
  }
  async function monterDocumentFiltre(sousTitrePresent: boolean) {
    const spec: CahierFigureSpec = { ...specNuage('A ET B'), display: displayedByDefault() }
    const doc = {
      type: 'doc',
      content: [{
        type: 'figure',
        attrs: { id: 'fig-retrait', spec, width: 'full', align: 'left', height: 'normal' },
        content: [
          { type: 'figureTitle', attrs: { auto: true } },
          ...(sousTitrePresent ? [{ type: 'figureSubtitle', attrs: { auto: true } }] : []),
          { type: 'figureAxisX', attrs: { auto: true } },
          { type: 'figureAxisY', attrs: { auto: true } },
          { type: 'figureLegend', attrs: { auto: true } },
          { type: 'figureSource', attrs: { auto: true } },
        ],
      }],
    }
    const ctx = {
      reference: ref<any>(reference), cohorts: ref<any[]>([]), discovery: ref<any>(discovery),
      loading: ref(false), erreur: ref<string | null>(null), editable: ref(true),
      conditionsDuCahier: ref(LISTE_AB),
    }
    const docRef = ref(doc as any)
    const Harness = defineComponent({
      components: { DocumentEditor },
      setup() { return { docRef } },
      template: '<DocumentEditor ref="ed" :model-value="docRef" :editable="true" @update:modelValue="docRef = $event" />',
    })
    const wrapper = mount(Harness, { global: { provide: { cahierFigureContext: ctx }, stubs: { teleport: true } } })
    montages.push(wrapper)
    await attendreTicks()
    const ed = (wrapper.findComponent(DocumentEditor).vm as any).editor
    let posFigure = -1
    ed.state.doc.descendants((node: any, pos: number) => {
      if (node.type.name === 'figure') posFigure = pos
      return true
    })
    expect(posFigure).toBeGreaterThanOrEqual(0)
    ed.chain().focus().setNodeSelection(posFigure).run()
    await nextTick()
    const specFigure = (): CahierFigureSpec => {
      let trouvee: any = null
      ed.state.doc.descendants((node: any) => {
        if (node.type.name === 'figure') trouvee = node.attrs.spec
        return true
      })
      return trouvee as CahierFigureSpec
    }
    const enfantsFigure = (): string[] => {
      const types: string[] = []
      ed.state.doc.descendants((node: any) => {
        if (node.type.name === 'figure') node.forEach((child: any) => types.push(child.type.name))
        return true
      })
      return types
    }
    const texteSousTitre = (): string => {
      let texte = ''
      ed.state.doc.descendants((node: any) => {
        if (node.type.name === 'figureSubtitle') texte = node.textContent
        return true
      })
      return texte
    }
    return {
      ed,
      specFigure,
      enfantsFigure,
      texteSousTitre,
      retirer: () => (wrapper.findComponent(DocumentEditor).vm as any).toolbarActions.removeFigureFilter() as void,
    }
  }

  it('removeFigureFilter : filtre retiré, nœud de sous-titre présent vidé, undo restaure le filtre (#1607)', async () => {
    const { ed, specFigure, enfantsFigure, texteSousTitre, retirer } = await monterDocumentFiltre(true)
    retirer()
    await attendreTicks()
    expect(specFigure().filtre).toBeUndefined()
    expect(specFigure().display).toEqual({ points: false })
    expect(enfantsFigure()).toContain('figureSubtitle')
    expect(texteSousTitre()).toBe('')
    const modele = composeFigure({ spec: resoudreSpecFigure(specFigure(), LISTE_AB), reference, cohorts: [], discovery })
    expect(modele.filterInfo?.verbalisation ?? null).toBeNull()
    expect(modele.subtitle).toBeNull()
    expect(ed.can().undo()).toBe(true)
    ed.chain().focus().undo().run()
    await attendreTicks()
    expect(specFigure().filtre).toBe('A ET B')
    expect(specFigure().display).toEqual({ points: false })
  })

  it('removeFigureFilter sans nœud de sous-titre : aucun nœud créé, aucun drapeau (#1607)', async () => {
    const { specFigure, enfantsFigure, retirer } = await monterDocumentFiltre(false)
    retirer()
    await attendreTicks()
    expect(specFigure().filtre).toBeUndefined()
    expect(enfantsFigure()).not.toContain('figureSubtitle')
    expect(specFigure().display).toEqual({ points: false })
  })
})

describe('dialogue — onglet Filtre (#1089 revue)', () => {
  it('s’ouvre sur les conditions letterées avec leur niveau en texte, expression automatique', async () => {
    const w = monterChoix(specNuage('A ET B'))
    await attendreAcquisitions()
    expect(w.find('[data-filtre-condition-lettre="A"]').exists()).toBe(true)
    expect(w.find('[data-filtre-condition-lettre="B"]').exists()).toBe(true)
    expect(w.text()).toContain('mesurée sur les communes')
    expect((w.find('[data-filtre-expression]').element as HTMLInputElement).value).toBe('A ET B')
    // La rangée de l'onglet Nuage est là, à côté des encodages.
    expect(w.find('[data-filtre-onglet]').exists()).toBe(true)
  })

  it('« + Condition » ajoute C via le navigateur de variables ; l’expression auto suit', async () => {
    const w = monterChoix(specNuage('A ET B'))
    await attendreAcquisitions()
    await w.find('[data-filtre-ajouter-condition]').trigger('click')
    await w.find('[data-filtre-choix-reference="littoral"]').trigger('click')
    expect(w.find('[data-filtre-condition-lettre="C"]').exists()).toBe(true)
    expect((w.find('[data-filtre-expression]').element as HTMLInputElement).value).toBe('A ET B ET C')
    // Catégories comptées pour la condition de référence choisie.
    expect(w.find('[data-filtre-categorie="C"]').exists()).toBe(true)
  })

  it('expression tapée verbatim : Valider stocke le texte tel quel, auto:false', async () => {
    const w = monterChoix(specNuage('A ET B'))
    await attendreAcquisitions()
    await w.find('[data-filtre-ajouter-condition]').trigger('click')
    await w.find('[data-filtre-choix-reference="littoral"]').trigger('click')
    const champ = w.find('[data-filtre-expression]')
    ;(champ.element as HTMLInputElement).value = '(A et B) OR not C'
    await champ.trigger('input')
    await boutonParTexte(w, 'Valider').trigger('click')
    const sauvegarde = w.emitted('save')?.at(-1)?.[0] as CahierFigureSpec
    expect(sauvegarde).toBeTruthy()
    expect(sauvegarde.filtre).toBe('(A et B) OR not C')
    const listeSauvegardee = w.emitted('save')?.at(-1)?.[2] as ListeConditionsCahier
    expect(Object.keys(listeSauvegardee.entrees).sort()).toEqual(['A', 'B', 'C'])
  })

  it('expression invalide : erreur positionnée en ligne, Valider refusé', async () => {
    const w = monterChoix(specNuage('A ET B'))
    await attendreAcquisitions()
    const champ = w.find('[data-filtre-expression]')
    ;(champ.element as HTMLInputElement).value = 'A ET Z'
    await champ.trigger('input')
    const erreur = w.find('[data-filtre-erreur]')
    expect(erreur.exists()).toBe(true)
    expect(erreur.text()).toContain('Z')
    expect(erreur.text()).toMatch(/position/i)
    expect(boutonParTexte(w, 'Valider').attributes('disabled')).toBeDefined()
    expect(w.emitted('save')).toBeUndefined()
  })

  it('frappe expression et bornes : le plan de lecture ne bouge pas (aucune relecture)', async () => {
    const w = monterChoix(specNuage('A ET B'))
    await attendreAcquisitions()
    const fetchMock = (globalThis as any).fetch as any
    const appelsAvant = fetchMock.mock.calls.length
    expect(appelsAvant).toBeGreaterThan(0)
    const champ = w.find('[data-filtre-expression]')
    ;(champ.element as HTMLInputElement).value = '(A ET B) OU NON A'
    await champ.trigger('input')
    await w.find('[data-filtre-condition-lettre="A"]').trigger('click')
    const borne = w.find('[data-filtre-borne-min]')
    ;(borne.element as HTMLInputElement).value = '10000'
    await borne.trigger('change')
    await attendreAcquisitions()
    await new Promise((r) => setTimeout(r, 350))
    await attendreAcquisitions()
    expect(fetchMock.mock.calls.length).toBe(appelsAvant)
  })

  it('rafale de glissière : aucun fetch pendant le geste, plan inchangé après le commit', async () => {
    const w = monterChoix(specNuage('A ET B'))
    await attendreAcquisitions()
    const fetchMock = (globalThis as any).fetch as any
    const appelsAvant = fetchMock.mock.calls.length
    expect(appelsAvant).toBeGreaterThan(0)
    await w.find('[data-filtre-condition-lettre="A"]').trigger('click')
    const glissiere = w.find('[data-filtre-borne-min-glissiere]')
    for (const valeur of ['21000', '22000', '23000']) {
      ;(glissiere.element as HTMLInputElement).value = valeur
      await glissiere.trigger('input')
    }
    expect(fetchMock.mock.calls.length).toBe(appelsAvant)
    await new Promise((r) => setTimeout(r, 350))
    await attendreAcquisitions()
    await new Promise((r) => setTimeout(r, 350))
    expect(fetchMock.mock.calls.length).toBe(appelsAvant)
  })

  it('Annuler ne change rien : aucun save émis', async () => {
    const w = monterChoix(specNuage('A ET B'))
    await attendreAcquisitions()
    await w.find('[data-filtre-ajouter-condition]').trigger('click')
    await w.find('[data-filtre-choix-reference="littoral"]').trigger('click')
    await boutonParTexte(w, 'Annuler').trigger('click')
    expect(w.emitted('cancel')).toBeTruthy()
    expect(w.emitted('save')).toBeUndefined()
  })

  it('Barres : onglets toile | Filtre, le Filtre s’ouvre sur la rangée des Données', async () => {
    const w = monterChoix(specBarres('A ET B'))
    await attendreAcquisitions()
    expect(w.find('[data-onglet="toile"]').exists()).toBe(true)
    expect(w.find('[data-onglet="toile"]').text()).toContain('barre')
    expect(w.find('[data-filtre-onglet]').exists()).toBe(true)
    expect(w.find('[data-filtre-condition-lettre="A"]').exists()).toBe(true)
    expect(w.find('[data-filtre-effet]').text()).toContain('dans chaque barre')
  })

  it('Barres neuves (lignes aux communes) sur segment région : l’effet vise les membres de la barre', async () => {
    const spec = { ...specBarres('A ET B'), rows: { kind: 'level', level: 'commune' } as const }
    const w = monterChoix(spec)
    await attendreAcquisitions()
    expect(w.find('[data-filtre-effet]').text()).toContain('dans chaque barre')
    expect(w.find('[data-filtre-effet]').text()).not.toContain('Sans effet')
  })

  it('compte sous l’onglet = communes réellement dessinées par le modèle du brouillon', async () => {
    const w = monterChoix(specNuage('A'), 'filtre', LISTE_A_POP)
    await attendreAcquisitions()
    const apercu = w.find('[data-filtre-apercu]')
    expect(apercu.exists()).toBe(true)
    expect(apercu.text()).toContain('2 communes retenues sur 3')
  })
})

describe('niveau par défaut des figures neuves (#1089 revue J)', () => {
  it('insertion Barres (bascule de préréglage) : les lignes naissent aux communes', async () => {
    const w = mount(DataChooser, {
      props: {
        open: true, discovery, loading: false, error: null,
        level: 'commune', spec: null, targetEncoding: null,
        prereglages: FIGURE_PREREGLAGES, reference, territoire: reference[5]!,
      },
    })
    montages.push(w)
    await attendreAcquisitions()
    const typeBarres = w.findAll('button').find((b) => b.text() === 'Barres')!
    await typeBarres.trigger('click')
    await attendreAcquisitions()
    const item = w.findAll('.choix-donnees__item').find((b) => b.text().includes('Population'))!
    await item.trigger('click')
    await attendreAcquisitions()
    await boutonParTexte(w, 'Valider').trigger('click')
    const sauvegarde = w.emitted('save')?.at(-1)?.[0] as CahierFigureSpec
    expect(sauvegarde.rows.level).toBe('commune')
  })

  it('bascule Nuage ↔ Barres en insertion : les deux brouillons survivent, Valider ne commit que l’actif', async () => {
    const w = mount(DataChooser, {
      props: {
        open: true, discovery, loading: false, error: null,
        level: 'commune', spec: null, targetEncoding: 'x',
        prereglages: FIGURE_PREREGLAGES, reference, territoire: reference[5]!,
      },
    })
    montages.push(w)
    await attendreAcquisitions()
    const itemX = w.findAll('.choix-donnees__item').find((b) => b.text().includes('Indicateur X'))!
    await itemX.trigger('click')
    await w.find('.choix-donnees__niveau select').setValue('epci')
    await w.findAll('button').find((b) => b.text() === 'Barres')!.trigger('click')
    await attendreAcquisitions()
    const itemPop = w.findAll('.choix-donnees__item').find((b) => b.text().includes('Population'))!
    await itemPop.trigger('click')
    await attendreAcquisitions()
    // Un clic seul ne saute plus dans le brouillon (#1578).
    await w.find('[data-selection-multiple-barre] [data-selection-ajouter]').trigger('click')
    await attendreAcquisitions()
    await w.findAll('button').find((b) => b.text() === 'Nuage de points')!.trigger('click')
    await attendreAcquisitions()
    expect(w.find('[data-onglet="x"]').text()).toContain('Indicateur X')
    expect((w.find('.choix-donnees__niveau select').element as HTMLSelectElement).value).toBe('epci')
    await w.findAll('button').find((b) => b.text() === 'Barres')!.trigger('click')
    await attendreAcquisitions()
    expect(w.find('[data-onglet="toile"]').text()).toContain('1 barre')
    await boutonParTexte(w, 'Valider').trigger('click')
    const sauvegarde = w.emitted('save')?.at(-1)?.[0] as CahierFigureSpec
    expect(sauvegarde.mark).toBe('bar')
    expect(sauvegarde.bars?.bars).toHaveLength(1)
  })

  it('édition d’une Barres existante : le niveau stocké est conservé', async () => {
    const w = monterChoix(specBarres(), null)
    await attendreAcquisitions()
    const typeBarres = w.findAll('button').find((b) => b.text() === 'Barres')!
    await typeBarres.trigger('click')
    await attendreAcquisitions()
    await boutonParTexte(w, 'Valider').trigger('click')
    const sauvegarde = w.emitted('save')?.at(-1)?.[0] as CahierFigureSpec
    expect(sauvegarde.rows.level).toBe('region')
  })
})

describe('éditeur de condition — histogramme et « mesurée sur »', () => {
  function monterEditeur(filtre: FiltreSpecData, cohorts: any[] = []) {
    const convertie = stockerFiltre(filtre)
    const wrapper = mount(FiltreEditor, {
      props: {
        modelValue: convertie.spec.filtre ?? '', conditions: convertie.liste,
        niveauLignes: 'commune', mode: 'nuage',
        discovery, reference, cohorts,
      },
    })
    montages.push(wrapper)
    return wrapper
  }
  const cohortesPop: any[] = [{
    key: `${cellKey(cellPop)}|commune`, cell: cellPop, level: 'commune', availability: { status: 'available' },
    values: [
      { territory: '22001', type: 'commune', nom: 'A', value: 5_000, status: 'measured', sources: [] },
      { territory: '22002', type: 'commune', nom: 'B', value: 30_000, status: 'measured', sources: [] },
      { territory: '29001', type: 'commune', nom: 'C', value: 25_000, status: 'measured', sources: [] },
    ],
  }]

  it('borne tapée : le maximum resté au bout de l’étendue ne pose pas de borne haute (au-moins, décision 2026-12-28)', async () => {
    const w = monterEditeur({
      conditions: { A: filtreAB.conditions.A }, expression: 'A', auto: true,
    }, cohortesPop)
    expect(w.find('[data-filtre-etendue]').exists()).toBe(true)
    const min = w.find('[data-filtre-borne-min]')
    ;(min.element as HTMLInputElement).value = '10000'
    await min.trigger('change')
    expect(derniereListe(w).entrees.A!.condition).toEqual({ kind: 'valeur', cellule: cellPop, niveauMesure: 'commune', condition: { kind: 'au-moins', valeur: 10000 } })
  })

  it('demi-pas de glissière : une borne tapée à moins d’un demi-pas de l’extrémité vaut « au bout » (round 9)', async () => {
    // Étendue 5 000–30 000 : pas 250, demi-pas 125. 29 900 est à 100 du maximum.
    const w = monterEditeur({
      conditions: { A: filtreAB.conditions.A }, expression: 'A', auto: true,
    }, cohortesPop)
    expect(w.find('[data-filtre-etendue]').exists()).toBe(true)
    const taper = async (selecteur: string, valeur: string) => {
      const champ = w.find(selecteur)
      ;(champ.element as HTMLInputElement).value = valeur
      await champ.trigger('change')
    }
    // Maximum tapé à 29 900 (à l’intérieur du demi-pas de 30 000) : pas de borne haute.
    await taper('[data-filtre-borne-max]', '29900')
    let listeEmise = derniereListe(w)
    expect(listeEmise.entrees.A!.condition).toEqual({ kind: 'valeur', cellule: cellPop, niveauMesure: 'commune', condition: { kind: 'au-moins', valeur: 20000 } })
    // Parent réel répercute le brouillon, puis minimum tapé à 5 100 (à l’intérieur du demi-pas de 5 000) : libre.
    await w.setProps({ conditions: listeEmise })
    await taper('[data-filtre-borne-min]', '5100')
    listeEmise = derniereListe(w)
    expect(listeEmise.entrees.A!.condition).toMatchObject({ kind: 'valeur', libre: true })
  })

  it('glissière : rafale d’input sans émission, un seul commit après la pause', async () => {
    const w = monterEditeur({
      conditions: { A: filtreAB.conditions.A }, expression: 'A', auto: true,
    }, cohortesPop)
    const glissiere = w.find('[data-filtre-borne-min-glissiere]')
    for (const valeur of ['21000', '22000', '23000']) {
      ;(glissiere.element as HTMLInputElement).value = valeur
      await glissiere.trigger('input')
    }
    expect(w.emitted('update:modelValue')).toBeUndefined()
    // Le pouce suit la position locale pendant le geste, sans rien committer.
    expect((glissiere.element as HTMLInputElement).value).toBe('23000')
    await new Promise((r) => setTimeout(r, 350))
    const emis = w.emitted('update:conditions') ?? []
    expect(emis).toHaveLength(1)
    // Maximum inchangé au bout de l'étendue (30 000) : seuil « au moins » seul.
    expect(derniereListe(w).entrees.A!.condition)
      .toEqual({ kind: 'valeur', cellule: cellPop, niveauMesure: 'commune', condition: { kind: 'au-moins', valeur: 23000 } })
  })

  it('glissière : le change (relâchement) commit immédiatement, sans attendre la pause', async () => {
    const w = monterEditeur({
      conditions: { A: filtreAB.conditions.A }, expression: 'A', auto: true,
    }, cohortesPop)
    const glissiere = w.find('[data-filtre-borne-max-glissiere]')
    ;(glissiere.element as HTMLInputElement).value = '25000'
    await glissiere.trigger('input')
    expect(w.emitted('update:modelValue')).toBeUndefined()
    await glissiere.trigger('change')
    const emis = w.emitted('update:conditions') ?? []
    expect(emis).toHaveLength(1)
    expect(derniereListe(w).entrees.A!.condition)
      .toEqual({ kind: 'valeur', cellule: cellPop, niveauMesure: 'commune', condition: { kind: 'entre', minimum: 20_000, maximum: 25_000 } })
  })

  it('expression : maxlength 500 dans l’éditeur, Valider bloqué au-delà dans le dialogue (S3)', async () => {
    const w = monterEditeur({
      conditions: { A: filtreAB.conditions.A }, expression: 'A', auto: true,
    }, cohortesPop)
    expect(w.find('[data-filtre-expression]').attributes('maxlength')).toBe('500')

    const expression501 = `A${' ET A'.repeat(100)}`
    expect(expression501).toHaveLength(501)
    const bloque = monterChoix(specNuage(expression501), 'filtre', LISTE_A_POP)
    await attendreAcquisitions()
    expect(boutonParTexte(bloque, 'Valider').attributes('disabled')).toBeDefined()

    const expression497 = `A${' ET A'.repeat(99)}`
    const libre = monterChoix(specNuage(expression497), 'filtre', LISTE_A_POP)
    await attendreAcquisitions()
    expect(boutonParTexte(libre, 'Valider').attributes('disabled')).toBeUndefined()
  })

  it('borne tapée puis changement de condition dans les 250 ms : aucun commit sur la mauvaise condition', async () => {
    const w = monterEditeur({
      conditions: {
        A: filtreAB.conditions.A,
        B: { source: filtreAB.conditions.A.source, condition: { kind: 'au-moins', valeur: 5_000 } },
      },
      expression: 'A ET B', auto: true,
    }, cohortesPop)
    const min = w.find('[data-filtre-borne-min]')
    ;(min.element as HTMLInputElement).value = '9000'
    await min.trigger('input')
    await w.find('[data-filtre-condition-lettre="B"]').trigger('click')
    await new Promise((r) => setTimeout(r, 350))
    expect(w.emitted('update:conditions')).toBeUndefined()
    expect(w.emitted('update:modelValue')).toBeUndefined()
    // Sans changement de sélection, la même frappe committe normalement — sur B.
    const minB = w.find('[data-filtre-borne-min]')
    ;(minB.element as HTMLInputElement).value = '11000'
    await minB.trigger('input')
    await new Promise((r) => setTimeout(r, 350))
    const emis = w.emitted('update:conditions') ?? []
    expect(emis).toHaveLength(1)
    const listeEmise = derniereListe(w)
    expect(listeEmise.entrees.B!.condition).toEqual({ kind: 'valeur', cellule: cellPop, niveauMesure: 'commune', condition: { kind: 'au-moins', valeur: 11000 } })
    expect(listeEmise.entrees.A!.condition).toEqual({ kind: 'valeur', cellule: cellPop, niveauMesure: 'commune', condition: { kind: 'au-moins', valeur: 20000 } })
  })

  it('carte de condition : lettre et nom de variable sont de vrais boutons (S4)', async () => {
    const w = monterEditeur({
      conditions: { A: filtreAB.conditions.A }, expression: 'A', auto: true,
    }, cohortesPop)
    const variable = w.find('[data-filtre-choisir-variable="A"]')
    expect(variable.element.tagName).toBe('BUTTON')
    const lettre = w.find('[data-filtre-condition-lettre="A"]')
    expect(lettre.element.tagName).toBe('BUTTON')
    await variable.trigger('click')
    expect(w.find('.filtre-editeur__selecteur').exists()).toBe(true)
  })

  it('compte retenu de la condition seule : numérique affiché, suit la borne commitée', async () => {
    const w = monterEditeur({
      conditions: { A: filtreAB.conditions.A }, expression: 'A', auto: true,
    }, cohortesPop)
    expect(w.find('[data-filtre-retenus]').text()).toBe('Retient 2 communes sur 3')
    const min = w.find('[data-filtre-borne-min]')
    ;(min.element as HTMLInputElement).value = '26000'
    await min.trigger('change')
    await w.setProps({ conditions: derniereListe(w) })
    expect(w.find('[data-filtre-retenus]').text()).toBe('Retient 1 commune sur 3')
  })

  it('compte retenu : condition libre, aucun compte', async () => {
    const w = monterEditeur({
      conditions: { A: { ...filtreAB.conditions.A, libre: true } }, expression: 'A', auto: false,
    }, cohortesPop)
    expect(w.find('[data-filtre-retenus]').exists()).toBe(false)
  })

  it('condition « dans » vide : phrase d’effet inerte, aucun compte', async () => {
    const w = monterEditeur({
      conditions: { A: { source: { kind: 'reference', attribut: 'classe-densite', niveau: 'commune' }, condition: { kind: 'dans', valeurs: [] } } },
      expression: 'A', auto: true,
    }, [])
    expect(w.find('[data-filtre-effet]').text()).toBe('Sans effet tant qu’aucune catégorie n’est choisie.')
    expect(w.find('[data-filtre-retenus]').exists()).toBe(false)
  })

  it('compte retenu : niveau mesuré EPCI sur lignes communes, et condition de référence', async () => {
    const cohorteEpci: any[] = [{
      key: `${cellKey(cellPop)}|epci`, cell: cellPop, level: 'epci', availability: { status: 'available' },
      values: [
        { territory: '200000001', type: 'epci', nom: 'X', value: 35_000, status: 'measured', sources: [] },
        { territory: '200000002', type: 'epci', nom: 'Y', value: 25_000, status: 'measured', sources: [] },
      ],
    }]
    const w = monterEditeur({
      conditions: {
        A: { source: { kind: 'cellule', cellule: cellPop, niveau: 'epci' }, condition: { kind: 'au-moins', valeur: 30_000 } },
        B: filtreAB.conditions.B,
      },
      expression: 'A ET B', auto: true,
    }, [...cohortesPop, ...cohorteEpci])
    expect(w.find('[data-filtre-retenus]').text()).toBe('Retient 1 EPCI sur 2')
    await w.find('[data-filtre-condition-lettre="B"]').trigger('click')
    expect(w.find('[data-filtre-retenus]').text()).toBe('Retient 2 communes sur 3')
  })

  it('Barres : candidats = membres du segment départemental fixe, pas les lignes (S1)', async () => {
    const departement29: any = { territoire: '29', type: 'departement', nom: 'Finistère', epci: null, departement: null }
    const w = mount(FiltreEditor, {
      props: {
        modelValue: 'A', conditions: LISTE_A_POP,
        niveauLignes: 'commune', niveauSegment: 'departement', territoiresSegments: [departement29],
        mode: 'barres', discovery, reference, cohorts: cohortesPop,
      },
    })
    montages.push(w)
    // Seule 29001 (25 000 hab.) est membre du 29 : étendue et compte restreints au segment.
    expect(w.find('[data-filtre-etendue]').text()).toMatch(/min 25\s000 · médiane 25\s000 · max 25\s000/)
    expect(w.find('[data-filtre-retenus]').text()).toBe('Retient 1 commune sur 1')
    expect(w.find('[data-filtre-effet]').text()).toBe('Elle ne compte, dans chaque barre, que les communes qui la valident.')
  })

  it('Barres : segments de niveaux mixtes, candidats en union et phrase d’effet neutre (S1)', async () => {
    const departement29: any = { territoire: '29', type: 'departement', nom: 'Finistère', epci: null, departement: null }
    const region53 = reference.find((t) => t.territoire === '53')!
    const w = mount(FiltreEditor, {
      props: {
        modelValue: 'A', conditions: LISTE_A_POP,
        niveauLignes: 'commune', niveauSegment: null, territoiresSegments: [departement29, region53],
        mode: 'barres', discovery, reference, cohorts: cohortesPop,
      },
    })
    montages.push(w)
    expect(w.find('[data-filtre-effet]').text())
      .toBe('Dans les barres où elle s’applique, elle ne compte que les territoires qui la valident.')
    // Union {29001} ∪ {22001, 22002, 29001} = les 3 communes ; ≥ 20 000 en retient 2.
    expect(w.find('[data-filtre-retenus]').text()).toBe('Retient 2 communes sur 3')
  })

  it('« mesurée sur » limité aux niveaux publiés de la Cellule', async () => {
    const w = monterEditeur({
      conditions: { A: filtreAB.conditions.A }, expression: 'A', auto: true,
    }, cohortesPop)
    const select = w.find('[data-filtre-niveau]')
    const options = select.findAll('option').map((o) => o.text())
    expect(options).toEqual(['les communes', 'les EPCI', 'les régions'])
    await select.setValue('epci')
    expect(derniereListe(w).entrees.A!.condition).toMatchObject({ kind: 'valeur', niveauMesure: 'epci' })
  })

  it('condition numérique fraîche : libre (inert), une borne posée l’active en « au moins » (maximum au bout de l’étendue)', async () => {
    const w = monterEditeur({ conditions: {}, expression: '', auto: true }, cohortesPop)
    await w.find('[data-filtre-ajouter-condition]').trigger('click')
    await w.find('[data-filtre-choix-cellule="population"]').trigger('click')
    let listeEmise = derniereListe(w)
    expect(listeEmise.entrees.A!.condition).toMatchObject({ kind: 'valeur', libre: true })
    // Revue propriétaire (BUG 1/2) : la Condition fraîche est nommée dès sa création
    // (carte visible dans la liste de la figure, Cellule lue) ; libre, elle est inerte.
    expect(derniereExpression(w)).toBe('A')
    // Le parent réel répercute le brouillon émis.
    await w.setProps({ modelValue: 'A', conditions: listeEmise })
    const min = w.find('[data-filtre-borne-min]')
    ;(min.element as HTMLInputElement).value = '10000'
    await min.trigger('change')
    listeEmise = derniereListe(w)
    expect(listeEmise.entrees.A!.condition).toEqual({ kind: 'valeur', cellule: cellPop, niveauMesure: 'commune', condition: { kind: 'au-moins', valeur: 10000 } })
    expect(derniereExpression(w)).toBe('A')
  })

  it('clic sur le nom de la variable : le sélecteur s’ouvre dans le panneau de droite, sans lien séparé', async () => {
    const w = monterEditeur({
      conditions: { A: filtreAB.conditions.A, B: filtreAB.conditions.B }, expression: 'A ET B', auto: true,
    }, cohortesPop)
    expect(w.find('[data-filtre-changer-variable]').exists()).toBe(false)
    await w.find('[data-filtre-choisir-variable="B"]').trigger('click')
    expect(w.find('[data-filtre-detail] .filtre-editeur__selecteur').exists()).toBe(true)
    // La ligne reste la sélection ; la suppression est le petit × de la carte.
    const croix = w.find('[data-filtre-retirer-condition="B"]')
    expect(croix.text()).toBe('×')
    expect(croix.attributes('aria-label')).toContain('B')
    await croix.trigger('click')
    // La croix retire la lettre de l'expression de cette figure ; la Condition
    // reste dans la liste du Cahier (#1654).
    expect(derniereExpression(w)).toBe('A')
  })

  it('recherche du sélecteur : elle filtre aussi les attributs de référence', async () => {
    const w = monterEditeur({ conditions: {}, expression: '', auto: true }, cohortesPop)
    await w.find('[data-filtre-ajouter-condition]').trigger('click')
    const recherche = w.find('.filtre-editeur__selecteur input[type="search"]')
    await recherche.setValue('voiture')
    expect(w.findAll('[data-filtre-choix-reference]').length).toBe(0)
    expect(w.find('.filtre-editeur__references').exists()).toBe(false)
    await recherche.setValue('littoral')
    const references = w.findAll('[data-filtre-choix-reference]')
    expect(references.map((b) => b.attributes('data-filtre-choix-reference'))).toEqual(['littoral'])
  })

  it('étendue observée énoncée une fois (min · médiane · max), pas d’histogramme', async () => {
    const w = monterEditeur({
      conditions: { A: { source: filtreAB.conditions.A.source, condition: { kind: 'entre', minimum: 10_000, maximum: 30_000 } } },
      expression: 'A', auto: true,
    }, cohortesPop)
    expect(w.find('[data-filtre-histogramme]').exists()).toBe(false)
    expect(w.find('[data-filtre-etendue]').text()).toMatch(/min 5\s000 · médiane 25\s000 · max 30\s000/)
  })

  it('éco-activités : ressource sans coordonnées, cohorte arrivant après le montage (régression nommée, retour 3)', async () => {
    const discoveryEco = [...discovery, {
      resource_id: 'eco_activites', label: 'Part des éco-activités', unit: '%', theme_id: 'economie',
      allowed_levels: ['commune', 'epci', 'departement', 'region'],
      cellule: { coordinates: [], default_point: null },
    }] as any
    const celluleEco = { resource: 'eco_activites', coordinates: {} }
    const cohorteEco: any[] = [{
      key: `${cellKey(celluleEco)}|commune`, cell: celluleEco, level: 'commune', availability: { status: 'available' },
      values: [
        { territory: '22001', type: 'commune', nom: 'A', value: 12.5, status: 'measured', sources: [] },
        { territory: '22002', type: 'commune', nom: 'B', value: 34, status: 'measured', sources: [] },
        { territory: '29001', type: 'commune', nom: 'C', value: 22, status: 'measured', sources: [] },
      ],
    }]
    const w = mount(FiltreEditor, {
      props: {
        modelValue: 'A',
        conditions: { entrees: { A: { condition: { kind: 'valeur', cellule: celluleEco, niveauMesure: 'commune', condition: { kind: 'au-moins', valeur: 0 }, libre: true } } }, allouees: 1 },
        niveauLignes: 'commune', mode: 'nuage', discovery: discoveryEco, reference, cohorts: [],
      },
    })
    montages.push(w)
    expect(w.text()).toContain('Aucune valeur lue pour cette variable')
    await w.setProps({ cohorts: cohorteEco })
    expect(w.find('[data-filtre-etendue]').text()).toMatch(/min 12,5 · médiane 22 · max 34/)
  })

  it('cohorte qui arrive après coup : les valeurs apparaissent (cache jamais empoisonné par l’absence)', async () => {
    const w = monterEditeur({
      conditions: { A: { ...filtreAB.conditions.A, libre: true } },
      expression: 'A', auto: false,
    }, [])
    expect(w.text()).toContain('Aucune valeur lue pour cette variable')
    await w.setProps({ cohorts: cohortesPop })
    expect(w.find('[data-filtre-etendue]').exists()).toBe(true)
    expect(w.find('[data-filtre-etendue]').text()).toMatch(/médiane/)
  })

  it('lecture en cours : « Lecture en cours… » plutôt qu’aucune valeur pendant le chargement', async () => {
    const w = mount(FiltreEditor, {
      props: {
        modelValue: 'A', conditions: stockerFiltre({ conditions: { A: { ...filtreAB.conditions.A, libre: true } }, expression: 'A', auto: true }).liste,
        niveauLignes: 'commune', mode: 'nuage', discovery, reference, cohorts: [], chargement: true,
      },
    })
    montages.push(w)
    expect(w.find('[data-filtre-lecture]').text()).toBe('Lecture en cours…')
    expect(w.text()).not.toContain('Aucune valeur lue')
  })

  it('sélecteur : sa propre vue (titre, pas de réglages), clic immédiat, coordonnées au dernier choix', async () => {
    const discoveryCoords = [...discovery, {
      resource_id: 'avec_coords', label: 'Avec coordonnées', unit: '', theme_id: 'economie',
      allowed_levels: ['commune'],
      cellule: {
        coordinates: [
          { name: 'a', values: [{ value: '1', label: 'Un' }] },
          { name: 'b', values: [{ value: '2', label: 'Deux' }] },
        ],
        default_point: {},
      },
    }] as any
    const w = mount(FiltreEditor, {
      props: {
        modelValue: '', conditions: LISTE_CONDITIONS_VIDE,
        niveauLignes: 'commune', mode: 'nuage', discovery: discoveryCoords, reference, cohorts: [],
      },
    })
    montages.push(w)
    await w.find('[data-filtre-ajouter-condition]').trigger('click')
    // Vue propre : titre présent, aucun réglage de condition derrière.
    expect(w.find('.filtre-editeur__selecteur').text()).toContain('Choisir une variable')
    expect(w.find('[data-filtre-niveau]').exists()).toBe(false)
    await w.find('[data-filtre-choix-cellule="avec_coords"]').trigger('click')
    expect(w.emitted('update:conditions')).toBeUndefined()
    expect(w.emitted('update:modelValue')).toBeUndefined()
    await w.find('[data-filtre-coordonnee="a"]').setValue('1')
    expect(w.emitted('update:conditions')).toBeUndefined()
    expect(w.emitted('update:modelValue')).toBeUndefined()
    await w.find('[data-filtre-coordonnee="b"]').setValue('2')
    expect(derniereListe(w).entrees.A!.condition).toMatchObject({
      kind: 'valeur', cellule: { resource: 'avec_coords', coordinates: { a: '1', b: '2' } }, libre: true,
    })
    expect(w.find('.filtre-editeur__selecteur').exists()).toBe(false)
  })

  it('aide d’expression toujours visible sous le champ', async () => {
    const w = monterEditeur({ conditions: {}, expression: '', auto: true }, cohortesPop)
    expect(w.text()).toContain('ET/OU/NON ou AND/OR/NOT. Parenthèses acceptées.')
    expect(w.text()).toContain('Exemple : A ET (B OU NON C).')
  })

  it('phrase d’effet en langage plain pour un prédicat plus fin que les lignes', async () => {
    const w = monterEditeur({
      conditions: { A: { source: { kind: 'cellule', cellule: cellPop, niveau: 'commune' }, condition: { kind: 'au-moins', valeur: 1 } } },
      expression: 'A', auto: true,
    }, cohortesPop)
    // Nuage en communes, prédicat commune : inclusion des communes.
    expect(w.find('[data-filtre-effet]').text()).toContain('ne garde que les communes')
  })
})

describe('prédicat relatif au territoire dans l’éditeur (#1463)', () => {
  const communeA = reference.find((t) => t.territoire === '22001')!
  const listeRelatif = (valeurs: string[]): ListeConditionsCahier => ({
    entrees: { A: { condition: { kind: 'attribut', attribut: 'epci', niveauMesure: 'commune', valeurs } } },
    allouees: 1,
  })
  function monterRelatif(territoire: Territoire | null, valeurs: string[]) {
    const wrapper = mount(FiltreEditor, {
      props: {
        modelValue: 'A', conditions: listeRelatif(valeurs),
        niveauLignes: 'commune', mode: 'nuage',
        discovery, reference, cohorts: [], territoire,
      },
    })
    montages.push(wrapper)
    return wrapper
  }

  it('commune focale avec EPCI : l’entrée « Même EPCI que le territoire » existe et se coche comme une catégorie', async () => {
    const w = monterRelatif(communeA, [])
    const caseRelatif = w.find('[data-filtre-categorie="@territoire"]')
    expect(caseRelatif.exists()).toBe(true)
    expect(caseRelatif.element.closest('label')!.textContent).toContain('Même EPCI que le territoire')
    await caseRelatif.setValue(true)
    expect(derniereListe(w).entrees.A!.condition).toEqual({ kind: 'attribut', attribut: 'epci', niveauMesure: 'commune', valeurs: ['@territoire'] })
  })

  it('commune focale sans EPCI : pas d’entrée EPCI relative', () => {
    const sansEpci = { ...reference.find((t) => t.territoire === '29001')!, epci: null } as Territoire
    const w = monterRelatif(sansEpci, [])
    expect(w.find('[data-filtre-categorie="@territoire"]').exists()).toBe(false)
    // Les catégories fixes restent offertes.
    expect(w.find('[data-filtre-categorie="200000001"]').exists()).toBe(true)
  })

  it('territoire ouvert (focal null) : aucune entrée relative', () => {
    const w = monterRelatif(null, [])
    expect(w.find('[data-filtre-categorie="@territoire"]').exists()).toBe(false)
  })

  it('entrée relative déjà stockée : cochée, et le compte de condition inclut les relatifs', () => {
    // 22001 et 22002 partagent l’EPCI du focal : 2 retenues sur 3 communes.
    const w = monterRelatif(communeA, ['@territoire'])
    const caseRelatif = w.find('[data-filtre-categorie="@territoire"]')
    expect((caseRelatif.element as HTMLInputElement).checked).toBe(true)
    expect(w.find('[data-filtre-retenus]').text()).toBe('Retient 2 communes sur 3')
  })

  it('condition de référence fraîche : aucune catégorie pré-cochée, inerte tant qu’on ne coche rien (#1463 retour propriétaire)', async () => {
    const w = mount(FiltreEditor, {
      props: {
        modelValue: '', conditions: LISTE_CONDITIONS_VIDE,
        niveauLignes: 'commune', mode: 'nuage',
        discovery, reference, cohorts: [], territoire: communeA,
      },
    })
    montages.push(w)
    await w.find('[data-filtre-ajouter-condition]').trigger('click')
    await w.find('[data-filtre-choix-reference="epci"]').trigger('click')
    const listeFrais = derniereListe(w)
    expect(listeFrais.entrees.A!.condition).toMatchObject({ kind: 'attribut', valeurs: [] })
    // Rien de coché — ni fixe, ni relatif — et la condition dit son inertie, sans compte.
    await w.setProps({ modelValue: derniereExpression(w), conditions: listeFrais })
    const cases = w.findAll('[data-filtre-categorie]')
    expect(cases.length).toBeGreaterThan(1)
    for (const c of cases) expect((c.element as HTMLInputElement).checked).toBe(false)
    expect(w.find('[data-filtre-effet]').text()).toBe('Sans effet tant qu’aucune catégorie n’est choisie.')
    expect(w.find('[data-filtre-retenus]').exists()).toBe(false)
    // Cocher le relatif puis un fixe : l’union se construit par les coches, jamais avant.
    await w.find('[data-filtre-categorie="@territoire"]').setValue(true)
    expect(derniereListe(w).entrees.A!.condition).toMatchObject({ kind: 'attribut', valeurs: ['@territoire'] })
    await w.setProps({ conditions: derniereListe(w) })
    await w.find('[data-filtre-categorie="200000001"]').setValue(true)
    expect(derniereListe(w).entrees.A!.condition).toMatchObject({ kind: 'attribut', valeurs: ['@territoire', '200000001'] })
  })

  it('dialogue complet : DataChooser transmet le territoire du Cahier à l’éditeur', async () => {
    const spec = specNuage('A')
    const w = mount(DataChooser, {
      props: {
        open: true, discovery, loading: false, error: null,
        level: 'commune', spec, targetEncoding: 'filtre', conditionsDuCahier: listeRelatif([]),
        prereglages: FIGURE_PREREGLAGES, reference, territoire: communeA,
      },
    })
    montages.push(w)
    await attendreAcquisitions()
    expect(w.find('[data-filtre-categorie="@territoire"]').exists()).toBe(true)
  })
})

describe('liste du Cahier dans le dialogue (#1654 revue)', () => {
  it('vue de toute la liste : une Condition hors expression y est listée et utilisable', async () => {
    const w = mount(FiltreEditor, {
      props: {
        modelValue: 'A', conditions: LISTE_AB, niveauLignes: 'commune', mode: 'nuage',
        discovery, reference, cohorts: [],
      },
    })
    montages.push(w)
    await w.find('[data-filtre-toutes-conditions]').trigger('click')
    expect(w.find('[data-filtre-liste]').exists()).toBe(true)
    expect(w.find('[data-filtre-utiliser-condition="B"]').exists()).toBe(true)
    await w.find('[data-filtre-utiliser-condition="B"]').trigger('click')
    expect(derniereExpression(w)).toContain('B')
  })

  it('suppression : le brouillon courant prime sur l’usage committed de cette figure, les autres usages comptent', async () => {
    const w = monterChoix(specNuage(''), 'filtre', LISTE_AB, {
      clefFigure: 'p1:fig1',
      utilisationsConditions: {
        A: [{ clef: 'p1:fig1', libelle: 'Figure de la page « Données »' }],
        B: [
          { clef: 'p1:fig1', libelle: 'Figure de la page « Données »' },
          { clef: 'p2:fig9', libelle: 'Figure de la page « Autre »' },
        ],
      },
    })
    await attendreAcquisitions()
    await w.find('[data-filtre-toutes-conditions]').trigger('click')
    // A n'est plus utilisée par le brouillon (expression vide) et son seul usage
    // committed est cette figure : suppression autorisée.
    await w.find('[data-filtre-supprimer-condition="A"]').trigger('click')
    await attendreAcquisitions()
    expect(w.find('[data-filtre-supprimer-condition="A"]').exists()).toBe(false)
    // B reste utilisée par une autre figure : refus, usages listés.
    await w.find('[data-filtre-supprimer-condition="B"]').trigger('click')
    await attendreAcquisitions()
    expect(w.find('[data-filtre-supprimer-condition="B"]').exists()).toBe(true)
    expect(w.find('[data-filtre-liste]').text()).toContain('Autre')
  })

  it('suppression : un filtre de segment encore en brouillon compte comme un usage', async () => {
    const w = monterChoix(specBarres(''), null, LISTE_AB, {
      clefFigure: 'p1:fig1',
      utilisationsConditions: {},
    })
    await attendreAcquisitions()
    // Porter un filtre de segment 'B' dans le brouillon du panneau Barres.
    const ongletTerritoireBtn = w.findAll('button').find((b) => b.text().includes('Territoire'))!
    await ongletTerritoireBtn.trigger('click')
    await attendreAcquisitions()
    const territoireTab = w.findComponent(OngletTerritoire)
    expect(territoireTab.exists()).toBe(true)
    const barsRendus = territoireTab.props('bars') as Parameters<typeof sousBarres>[0]
    const sous = sousBarres(barsRendus)
    const cle = cleCibleSegment(idBarre(sous[0]!.barre, sous[0]!.indexPlat), 0)
    await territoireTab.vm.$emit('maj-portee-filtre', [cle])
    await attendreAcquisitions()
    await w.findAll('button').find((b) => b.text().includes('Filtre'))!.trigger('click')
    await attendreAcquisitions()
    const editor = w.findComponent(FiltreEditor)
    await editor.vm.$emit('update:modelValue', 'B')
    await attendreAcquisitions()
    // Retour en portée figure : le buffer de segment est commité au brouillon.
    await w.findAll('button').find((b) => b.text().includes('Figure entière'))!.trigger('click')
    await attendreAcquisitions()
    await w.find('[data-filtre-toutes-conditions]').trigger('click')
    await w.find('[data-filtre-supprimer-condition="B"]').trigger('click')
    await attendreAcquisitions()
    expect(w.find('[data-filtre-supprimer-condition="B"]').exists()).toBe(true)
    expect(w.find('[data-filtre-liste]').text()).toContain('un segment de cette figure')
  })

  it('supprimer une inutilisée, Valider, recharger : sa lettre n’est jamais réattribuée', async () => {
    const w = monterChoix(specNuage('A'), 'filtre', LISTE_AB)
    await attendreAcquisitions()
    await w.find('[data-filtre-toutes-conditions]').trigger('click')
    await w.find('[data-filtre-supprimer-condition="B"]').trigger('click')
    await attendreAcquisitions()
    await boutonParTexte(w, 'Valider').trigger('click')
    const sauvegarde = w.emitted('save')!.at(-1)!
    const listeSauvegardee = sauvegarde[2] as ListeConditionsCahier
    expect(Object.keys(listeSauvegardee.entrees)).toEqual(['A'])
    expect(listeSauvegardee.allouees).toBe(2)

    const w2 = monterChoix(sauvegarde[0] as CahierFigureSpec, 'filtre', listeSauvegardee)
    await attendreAcquisitions()
    await w2.find('[data-filtre-ajouter-condition]').trigger('click')
    await w2.find('[data-filtre-choix-cellule="population"]').trigger('click')
    await attendreAcquisitions()
    const editor2 = w2.findComponent(FiltreEditor)
    const liste2 = editor2.emitted('update:conditions')!.at(-1)![0] as ListeConditionsCahier
    expect(Object.keys(liste2.entrees).sort()).toEqual(['A', 'C'])
  })

  it('brouillon ⇔ stockage : Valider puis recharger redonne la même expression et le même seuil', async () => {
    const w = monterChoix(specNuage('A'), 'filtre', LISTE_A_POP)
    await attendreAcquisitions()
    await w.find('[data-filtre-condition-lettre="A"]').trigger('click')
    const borne = w.find('[data-filtre-borne-min]')
    ;(borne.element as HTMLInputElement).value = '10000'
    await borne.trigger('change')
    await attendreAcquisitions()
    await boutonParTexte(w, 'Valider').trigger('click')
    const sauvegarde = w.emitted('save')!.at(-1)!
    const specSauvee = sauvegarde[0] as CahierFigureSpec
    const listeSauvee = sauvegarde[2] as ListeConditionsCahier
    expect(specSauvee.filtre).toBe('A')

    const relu = parseCahier({
      schemaVersion: 3, id: 'cahier-roundtrip', title: 'Aller-retour', conditions: listeSauvee,
      pages: [{
        id: 'p1', title: 'Page',
        document: { type: 'doc', content: [{ type: 'figure', attrs: { spec: specSauvee } }] },
      }],
    })
    expect(relu.ok).toBe(true)
    if (!relu.ok) return
    const w2 = monterChoix(specSauvee, 'filtre', relu.cahier.conditions)
    await attendreAcquisitions()
    expect((w2.find('[data-filtre-expression]').element as HTMLInputElement).value).toBe('A')
    await w2.find('[data-filtre-condition-lettre="A"]').trigger('click')
    expect((w2.find('[data-filtre-borne-min]').element as HTMLInputElement).value).toBe('10000')
  })

  it('coordonnée manquante permanente : le détail dit l’incomplétude au lieu de « pour l’instant » (#1654 revue)', async () => {
    const discoveryAnnee = [...discovery, {
      resource_id: 'pop_annee', label: 'Population datée', unit: 'hab.', theme_id: 'demographie',
      allowed_levels: ['commune', 'epci'],
      cellule: { coordinates: [{ name: 'annee', label: 'Année', values: [{ value: '2023', label: '2023' }] }], default_point: {} },
    }] as any
    const w = mount(FiltreEditor, {
      props: {
        modelValue: 'A',
        conditions: {
          entrees: { A: { condition: { kind: 'valeur', cellule: { resource: 'pop_annee', coordinates: {} }, niveauMesure: 'commune', condition: { kind: 'au-moins', valeur: 1 } } } },
          allouees: 1,
        },
        niveauLignes: 'commune', mode: 'nuage', discovery: discoveryAnnee, reference, cohorts: [],
      },
    })
    montages.push(w)
    expect(w.find('[data-filtre-incomplet]').exists()).toBe(true)
    expect(w.find('[data-filtre-incomplet]').text()).toContain('Année')
    expect(w.text()).not.toContain('pour l’instant')
  })
})
