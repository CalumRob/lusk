/**
 * Revue propriétaire de la PR #1673 (live check du 2026-12-30) : le parcours
 * du lecteur, au clic et à la frappe SEULEMENT — jamais une Condition fabriquée
 * en code. Le dialogue de données est monté ouvert sur l'onglet Filtre ; on y
 * crée une Condition (« + Condition », variable, année), on pose une borne, on
 * valide. Les tests précédents construisaient les Conditions par programme ;
 * c'est pourquoi aucun ne voyait qu'une Valeur fraîche n'offrait aucune borne
 * (sa Cellule n'était jamais lue) ni qu'une lettre abandonnée restait prise.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { nextTick } from 'vue'

import DataChooser from '@/cahier/figure/DataChooser.vue'
import { FIGURE_PREREGLAGES } from '@/cahier/figure/prereglages'
import { ajouterCondition, LISTE_CONDITIONS_VIDE, type ListeConditionsCahier } from '@/cahier/conditions/listeCahier'
import type { CahierFigureSpec } from '@/cahier/figure/types'
import { displayedByDefault } from '@/cahier/figure/types'
import type { FigureDiscoveryResource } from '@/cahier/figure/discovery'
import type { Territoire } from '@/payload/types'
import { CAHIER_SCHEMA_VERSION, parseCahier } from '@/cahier/cahier'
import { createDeviceCahierStore } from '@/cahier/deviceStore'
import { apiV2DepuisDecouverte, type FakeFetchV2 } from './helpers/v2ApiFixture'

const reference = [
  { territoire: '22001', type: 'commune', nom: 'Commune A', epci: '200000001', departement: '22', classe_densite_code: '7', classe_densite_libelle_public: 'Rural dispersé', littoral_code: 'NC' },
  { territoire: '22002', type: 'commune', nom: 'Commune B', epci: '200000001', departement: '22', classe_densite_code: '1', classe_densite_libelle_public: 'Grande ville', littoral_code: 'C' },
  { territoire: '29001', type: 'commune', nom: 'Commune C', epci: '200000002', departement: '29', classe_densite_code: '7', classe_densite_libelle_public: 'Rural dispersé', littoral_code: 'NC' },
  { territoire: '200000001', type: 'epci', nom: 'EPCI X', epci: null, departement: '22' },
  { territoire: '200000002', type: 'epci', nom: 'EPCI Y', epci: null, departement: '29' },
  { territoire: '53', type: 'region', nom: 'Bretagne', epci: null, departement: null },
] as Territoire[]

const discovery: FigureDiscoveryResource[] = [
  { resource_id: 'population', label: 'Population', unit: 'hab.', theme_id: 'demographie', allowed_levels: ['commune', 'epci', 'region'], cellule: { coordinates: [], default_point: {} } },
  { resource_id: 'ind_x', label: 'Indicateur X', unit: '', theme_id: 'economie', allowed_levels: ['commune', 'epci'], cellule: { coordinates: [], default_point: {} } },
  { resource_id: 'ind_y', label: 'Indicateur Y', unit: '', theme_id: 'economie', allowed_levels: ['commune', 'epci'], cellule: { coordinates: [], default_point: {} } },
]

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
      { parNiveau: { commune: rows, region: [['53', 99]], epci: [['200000001', 35_000], ['200000002', 25_000]] } },
    ])),
  })
}

const specNuage = (): CahierFigureSpec => ({
  prereglage: 'nuage', mark: 'point', rows: { kind: 'level', level: 'commune' },
  encodings: { x: { resource: 'ind_x', coordinates: {} }, y: { resource: 'ind_y', coordinates: {} } },
  display: displayedByDefault(), texts: {},
})

const montages: Array<{ unmount: () => void }> = []
const hotes: HTMLElement[] = []
type Wrapper = ReturnType<typeof monter>
function monter(conditionsDuCahier: ListeConditionsCahier = LISTE_CONDITIONS_VIDE) {
  const hote = document.createElement('div')
  document.body.appendChild(hote)
  hotes.push(hote)
  const wrapper = mount(DataChooser, {
    attachTo: hote,
    props: {
      open: true, discovery, loading: false, error: null, level: 'commune', spec: specNuage(),
      targetEncoding: 'filtre', conditionsDuCahier, prereglages: FIGURE_PREREGLAGES, reference,
      territoire: reference[4]!,
    },
  })
  montages.push(wrapper)
  return wrapper
}
async function attendre(): Promise<void> {
  for (let i = 0; i < 6; i += 1) { await flushPromises(); await nextTick() }
}
const bouton = (w: Wrapper, texte: string) => w.findAll('button').find((b) => b.text() === texte)!
async function creerConditionPopulation(w: Wrapper): Promise<void> {
  await w.get('[data-filtre-ajouter-condition]').trigger('click')
  await w.get('[data-filtre-choix-cellule="population"]').trigger('click')
  await attendre()
}
async function poserBorneMinimum(w: Wrapper, valeur: string): Promise<void> {
  const champ = w.get('[data-filtre-borne-min]')
  ;(champ.element as HTMLInputElement).value = valeur
  await champ.trigger('change')
  await attendre()
}
const lettresDuBrouillon = async (w: Wrapper): Promise<string[]> => {
  await w.get('[data-filtre-toutes-conditions]').trigger('click')
  return w.findAll('[data-filtre-liste] .filtre-editeur__lettre').map((n) => n.text())
}
const expression = (w: Wrapper): string => (w.get('[data-filtre-expression]').element as HTMLInputElement).value
const listeSauvegardee = (w: Wrapper): ListeConditionsCahier => w.emitted('save')!.at(-1)![2] as ListeConditionsCahier

beforeEach(() => {
  Object.defineProperty(window, 'matchMedia', {
    configurable: true, writable: true,
    value: window.matchMedia ?? (() => ({ matches: false, addEventListener() {}, removeEventListener() {} })),
  })
  vi.stubGlobal('fetch', fakeFetch())
})
afterEach(() => {
  montages.splice(0).forEach((m) => m.unmount())
  hotes.splice(0).forEach((h) => h.remove())
  vi.unstubAllGlobals()
})

describe('créer une Condition de Valeur au clic (#1654, revue propriétaire BUG 1)', () => {
  it('« + Condition », population : le détail offre les bornes sur l\'étendue observée', async () => {
    const w = monter()
    await attendre()
    await creerConditionPopulation(w)
    // La Condition fraîche est montrée dans la liste de la figure.
    expect(w.find('[data-filtre-condition-lettre="A"]').exists()).toBe(true)
    // …et son détail offre l'étendue, les glissières et les champs Minimum / Maximum.
    expect(w.find('[data-filtre-etendue]').exists()).toBe(true)
    expect(w.find('[data-filtre-borne-min]').exists()).toBe(true)
    expect(w.find('[data-filtre-borne-max]').exists()).toBe(true)
    expect(w.text()).not.toContain('Aucune valeur lue')
  })

  it('créer, choisir la variable, poser une borne : le compte change ; Valider : la figure est filtrée', async () => {
    const w = monter()
    await attendre()
    await creerConditionPopulation(w)
    expect(w.find('[data-filtre-retenus]').exists()).toBe(false) // aucune borne : aucun compte, aucun effet
    await poserBorneMinimum(w, '20000')
    const retenus = w.get('[data-filtre-retenus]').text()
    expect(retenus).toMatch(/2/)
    expect(retenus).toMatch(/3/)
    expect(expression(w)).toBe('A')
    await bouton(w, 'Valider').trigger('click')
    const spec = w.emitted('save')!.at(-1)![0] as CahierFigureSpec
    expect(spec.filtre).toBe('A')
    const liste = listeSauvegardee(w)
    const a = liste.entrees.A!.condition
    expect(a).toMatchObject({ kind: 'valeur', condition: { kind: 'au-moins', valeur: 20_000 } })
    expect(a).not.toHaveProperty('libre')
  })

  it('la Condition créée sans borne est nommée par l\'expression : sans effet, mais visible dans la liste de la figure', async () => {
    const w = monter()
    await attendre()
    await creerConditionPopulation(w)
    expect(expression(w)).toBe('A')
    expect(w.text()).not.toContain('Aucune condition : la figure n’est pas filtrée')
    expect(w.text()).toContain('Sans effet tant qu’aucune borne n’est posée')
  })
})

describe('ouvrir une Condition du Cahier que la figure ne nomme pas (#1654, revue propriétaire BUG 1)', () => {
  it('« Modifier » depuis « Toutes les conditions » : sa Cellule est lue, les bornes sont offertes', async () => {
    const { liste } = ajouterCondition(LISTE_CONDITIONS_VIDE, {
      kind: 'valeur', cellule: { resource: 'population', coordinates: {} }, niveauMesure: 'commune',
      condition: { kind: 'au-moins', valeur: 0 }, libre: true,
    })
    const w = monter(liste)
    await attendre()
    await w.get('[data-filtre-toutes-conditions]').trigger('click')
    await w.get('[data-filtre-modifier-condition="A"]').trigger('click')
    await attendre()
    expect(expression(w)).toBe('') // la figure ne la nomme toujours pas
    expect(w.find('[data-filtre-borne-min]').exists()).toBe(true)
    expect(w.text()).not.toContain('Aucune valeur lue')
  })
})

describe('une seule zone de défilement dans l\'éditeur de filtre (#1654, revue propriétaire BUG 3)', () => {
  it('« + Condition » montre le sélecteur seul, sans défilement propre, et met le focus sur sa recherche', async () => {
    const w = monter()
    await attendre()
    await w.get('[data-filtre-ajouter-condition]').trigger('click')
    await attendre()
    const selecteur = w.get('[data-filtre-selecteur]')
    expect(selecteur.classes()).toContain('filtre-editeur__selecteur--integre')
    expect(w.find('[data-filtre-liste]').exists()).toBe(false)
    expect(document.activeElement).toBe(selecteur.get('input[type="search"]').element)
  })

  it('« Toutes les conditions du Cahier » montre la liste seule (aucun sélecteur dessous) et met le focus sur son titre', async () => {
    const w = monter()
    await attendre()
    await creerConditionPopulation(w)
    await w.get('[data-filtre-toutes-conditions]').trigger('click')
    await attendre()
    expect(w.find('[data-filtre-liste]').exists()).toBe(true)
    expect(w.find('[data-filtre-selecteur]').exists()).toBe(false)
    expect(document.activeElement).toBe(w.get('[data-filtre-liste-titre]').element)
    // Créer depuis la liste : le sélecteur remplace la liste, Annuler y revient sans rien créer.
    await w.get('[data-filtre-creer-condition]').trigger('click')
    expect(w.find('[data-filtre-liste]').exists()).toBe(false)
    expect(w.find('[data-filtre-selecteur]').exists()).toBe(true)
    await w.get('[data-filtre-selecteur-annuler]').trigger('click')
    expect(w.find('[data-filtre-selecteur]').exists()).toBe(false)
  })
})

describe('une lettre n\'est permanente qu\'une fois commise (#1654, revue propriétaire BUG 2)', () => {
  it('trois tentatives abandonnées (Annuler) : la quatrième Condition est A', async () => {
    for (let tentative = 0; tentative < 3; tentative += 1) {
      const w = monter()
      await attendre()
      await creerConditionPopulation(w)
      expect(w.find('[data-filtre-condition-lettre="A"]').exists()).toBe(true)
      await bouton(w, 'Annuler').trigger('click')
      expect(w.emitted('save')).toBeUndefined()
      w.unmount()
    }
    const w = monter()
    await attendre()
    await creerConditionPopulation(w)
    expect(w.find('[data-filtre-condition-lettre="A"]').exists()).toBe(true)
  })

  it('créer puis retirer la carte (×) avant Valider rend la lettre : la suivante est A, la liste commise reste vide', async () => {
    const w = monter()
    await attendre()
    await creerConditionPopulation(w)
    await w.get('[data-filtre-retirer-condition="A"]').trigger('click')
    expect(expression(w)).toBe('')
    expect(await lettresDuBrouillon(w)).toEqual([])
    await w.get('[data-filtre-ajouter-condition]').trigger('click')
    await w.get('[data-filtre-choix-cellule="population"]').trigger('click')
    await attendre()
    expect(w.find('[data-filtre-condition-lettre="A"]').exists()).toBe(true)
    expect(w.find('[data-filtre-condition-lettre="B"]').exists()).toBe(false)
  })

  it('créer puis supprimer dans « Toutes les conditions » avant Valider rend la lettre', async () => {
    const w = monter()
    await attendre()
    await creerConditionPopulation(w)
    await w.get('[data-filtre-retirer-condition="A"]').trigger('click')
    // × a déjà libéré A ; on recrée, puis on retire par la vue de liste (Condition encore nommée : refusée)
    await creerConditionPopulation(w)
    await w.get('[data-filtre-toutes-conditions]').trigger('click')
    await w.get('[data-filtre-supprimer-condition="A"]').trigger('click')
    expect(w.get('[data-filtre-liste] [role="alert"]').text()).toContain('A')
    // Retirée de l'expression (frappe), la suppression passe et A revient.
    const champ = w.get('[data-filtre-expression]')
    ;(champ.element as HTMLInputElement).value = ''
    await champ.trigger('input')
    await w.get('[data-filtre-supprimer-condition="A"]').trigger('click')
    expect(w.findAll('[data-filtre-liste] .filtre-editeur__lettre')).toHaveLength(0)
    await w.get('[data-filtre-ajouter-condition]').trigger('click')
    await w.get('[data-filtre-choix-cellule="population"]').trigger('click')
    await attendre()
    expect(w.find('[data-filtre-condition-lettre="A"]').exists()).toBe(true)
  })

  it('une lettre COMMISE (Valider) ne revient jamais : supprimée ensuite, la suivante est B', async () => {
    const w = monter()
    await attendre()
    await creerConditionPopulation(w)
    await poserBorneMinimum(w, '20000')
    await bouton(w, 'Valider').trigger('click')
    const commise = listeSauvegardee(w)
    expect(Object.keys(commise.entrees)).toEqual(['A'])
    expect(commise.allouees).toBe(1)

    // Le dialogue suivant s'ouvre sur la liste commise : A y est permanente.
    const w2 = monter(commise)
    await attendre()
    await w2.get('[data-filtre-toutes-conditions]').trigger('click')
    await w2.get('[data-filtre-supprimer-condition="A"]').trigger('click')
    expect(w2.findAll('[data-filtre-liste] .filtre-editeur__lettre')).toHaveLength(0)
    await w2.get('[data-filtre-ajouter-condition]').trigger('click')
    await w2.get('[data-filtre-choix-cellule="population"]').trigger('click')
    await attendre()
    expect(w2.find('[data-filtre-condition-lettre="B"]').exists()).toBe(true)
    expect(w2.find('[data-filtre-condition-lettre="A"]').exists()).toBe(false)
  })

  it('une Condition commise puis retirée de la figure reste dans « Toutes les conditions », « utilisée par » rien', async () => {
    const w = monter()
    await attendre()
    await creerConditionPopulation(w)
    await poserBorneMinimum(w, '20000')
    await bouton(w, 'Valider').trigger('click')
    const commise = listeSauvegardee(w)

    const w2 = monter(commise)
    await w2.setProps({ spec: { ...specNuage() } })
    await attendre()
    expect(await lettresDuBrouillon(w2)).toEqual(['A'])
  })
})

/** La liste commise de départ : A et B posées (attributs), la prochaine lettre est C. */
const COMMISE_AB: ListeConditionsCahier = {
  entrees: {
    A: { condition: { kind: 'attribut', attribut: 'classe-densite', niveauMesure: 'commune', valeurs: ['7'] } },
    B: { condition: { kind: 'attribut', attribut: 'classe-densite', niveauMesure: 'commune', valeurs: ['1'] } },
  },
  allouees: 2,
}
const valider = (w: Wrapper) => bouton(w, 'Valider')
const raison = (w: Wrapper): string => w.find('.choix-donnees__raison').text()
/** Le Cahier tel que l'Atelier le stocke : la liste émise par Valider, la spec émise dans une figure. */
function cahierStockePour(liste: ListeConditionsCahier, spec: CahierFigureSpec): unknown {
  return {
    schemaVersion: CAHIER_SCHEMA_VERSION, id: 'cahier-1654', title: 'Sans borne', conditions: liste,
    pages: [{ id: 'page-1', title: 'Page', document: { type: 'doc', content: [{ type: 'figure', attrs: { spec } }] } }],
  }
}
function stockageMemoire(): Storage {
  const donnees = new Map<string, string>()
  return {
    get length() { return donnees.size },
    clear: () => donnees.clear(),
    getItem: (cle) => donnees.get(cle) ?? null,
    key: (i) => [...donnees.keys()][i] ?? null,
    removeItem: (cle) => { donnees.delete(cle) },
    setItem: (cle, valeur) => { donnees.set(cle, String(valeur)) },
  }
}

describe('Valider refuse une Condition sans borne (#1654, revue de PR round 5 — perte de données)', () => {
  it('C sans borne : Valider désactivé, la raison nomme la lettre ; borne posée : Valider, le Cahier stocké se relit et survit au rechargement', async () => {
    const w = monter(COMMISE_AB)
    await attendre()
    await creerConditionPopulation(w)
    expect(w.find('[data-filtre-condition-lettre="C"]').exists()).toBe(true)
    // Aucune borne posée : on ne peut pas valider, et la raison est lisible à côté du bouton.
    expect(valider(w).attributes('disabled')).toBeDefined()
    expect(raison(w)).toBe('Posez une borne pour C, ou retirez-la.')
    expect(w.emitted('save')).toBeUndefined()
    await valider(w).trigger('click') // même un clic forcé ne sauve rien
    expect(w.emitted('save')).toBeUndefined()

    await poserBorneMinimum(w, '20000')
    expect(valider(w).attributes('disabled')).toBeUndefined()
    expect(w.find('.choix-donnees__raison').exists()).toBe(false)
    await valider(w).trigger('click')

    const spec = w.emitted('save')!.at(-1)![0] as CahierFigureSpec
    const liste = listeSauvegardee(w)
    expect(spec.filtre).toBe('C')
    const stocke = cahierStockePour(liste, spec)
    const relu = parseCahier(JSON.parse(JSON.stringify(stocke)))
    expect(relu.ok).toBe(true)
    // Rechargement : le magasin de l'appareil relit ce qu'il a écrit.
    const stockage = stockageMemoire()
    if (relu.ok) createDeviceCahierStore(stockage).save(relu.cahier)
    expect(createDeviceCahierStore(stockage).load('cahier-1654')?.conditions?.entrees.C).toBeDefined()
  })

  it('une Condition sans borne retirée de la figure bloque encore (elle est dans la liste) : « retirez-la » la supprime, Valider revient', async () => {
    const w = monter(COMMISE_AB)
    await attendre()
    await creerConditionPopulation(w)
    // L'expression est effacée à la main : C reste dans la liste, citée par aucune expression.
    await w.get('[data-filtre-expression]').setValue('A ET B')
    await attendre()
    expect(expression(w)).toBe('A ET B')
    expect(valider(w).attributes('disabled')).toBeDefined()
    expect(raison(w)).toBe('Posez une borne pour C, ou retirez-la.')
    await w.get('[data-filtre-toutes-conditions]').trigger('click')
    await w.get('[data-filtre-supprimer-condition="C"]').trigger('click')
    await attendre()
    expect(valider(w).attributes('disabled')).toBeUndefined()
  })

  it('deux Conditions sans borne : la raison les nomme toutes', async () => {
    const w = monter(COMMISE_AB)
    await attendre()
    await creerConditionPopulation(w)
    await creerConditionPopulation(w)
    expect(raison(w)).toBe('Posez une borne pour C et D, ou retirez-les.')
  })

  it('l\u2019en-tête et l\u2019expression disent « sans borne », jamais « aucun » (round 5, point 3)', async () => {
    const w = monter(COMMISE_AB)
    await attendre()
    await creerConditionPopulation(w)
    const entete = w.find('[data-onglet="filtre"] .choix-donnees__section-resume').text()
    expect(entete).toContain('C')
    expect(entete).toContain('sans borne')
    expect(entete).not.toMatch(/aucun/i)
  })
})
