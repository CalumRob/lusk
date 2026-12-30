/**
 * Condition Rang — l'éditeur au clic et à la frappe (#1656, leçon #1654 ;
 * décision UX propriétaire round 5) : le Rang n'est PAS un kind du sélecteur,
 * c'est l'alternative aux bornes d'une Condition d'indicateur. Parcours :
 * choisir l'indicateur (façon Valeur), basculer **Valeur | Rang**, puis —
 * en mode Rang — Parmi + Comparaison remplacent les glissières. Le retour
 * en mode Valeur repart de zéro (bornes/comparaison réinitialisées, même
 * lettre). Un Rang stocké s'ouvre en mode Rang.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { nextTick } from 'vue'

import { cellKey } from '@/atelier/state'
import type { AdmittedCohort } from '@/atelier/types'
import DataChooser from '@/cahier/figure/DataChooser.vue'
import FiltreEditor from '@/cahier/figure/filtre/FiltreEditor.vue'
import { FIGURE_PREREGLAGES } from '@/cahier/figure/prereglages'
import PanneauConditionsPage from '@/cahier/regles/PanneauConditionsPage.vue'
import {
  conditionsIncompletes, resoudreSpecFigure,
  type ListeConditionsCahier,
} from '@/cahier/conditions/listeCahier'
import { analyserFiltrePourCible } from '@/cahier/figure/core/filtre'
import { resoudreFiltre } from '@/cahier/figure/core/filtreNotions'
import { indexCohorts } from '@/cahier/figure/core/cohortes'
import type { CahierFigureSpec } from '@/cahier/figure/types'
import { displayedByDefault } from '@/cahier/figure/types'
import type { FigureDiscoveryResource } from '@/cahier/figure/discovery'
import type { Territoire } from '@/payload/types'
import { apiV2DepuisDecouverte, type FakeFetchV2 } from './helpers/v2ApiFixture'

const reference = [
  { territoire: '22001', type: 'commune', nom: 'Commune A', epci: '200000001', departement: '22' },
  { territoire: '22002', type: 'commune', nom: 'Commune B', epci: '200000001', departement: '22' },
  { territoire: '22003', type: 'commune', nom: 'Commune C', epci: '200000001', departement: '22' },
  { territoire: '22004', type: 'commune', nom: 'Commune D', epci: '200000001', departement: '22' },
  { territoire: '29001', type: 'commune', nom: 'Commune E', epci: '200000002', departement: '29' },
  { territoire: '29002', type: 'commune', nom: 'Commune F', epci: '200000002', departement: '29' },
  { territoire: '200000001', type: 'epci', nom: 'EPCI X', epci: null, departement: '22' },
  { territoire: '200000002', type: 'epci', nom: 'EPCI Y', epci: null, departement: '29' },
  { territoire: '22', type: 'departement', nom: 'Côtes-d’Armor', epci: null, departement: null },
  { territoire: '29', type: 'departement', nom: 'Finistère', epci: null, departement: null },
  { territoire: '53', type: 'region', nom: 'Bretagne', epci: null, departement: null },
] as Territoire[]
const premiereReference = reference[0]
if (!premiereReference) throw new Error('La référence de fixture doit contenir au moins un territoire')
const territoireFocal = premiereReference

/** La Condition d'une lettre dans une liste de fixture : garde nommée, jamais un `!`. */
function conditionDeLettre(liste: ListeConditionsCahier, lettre: string): ListeConditionsCahier['entrees'][string]['condition'] {
  const entree = liste.entrees[lettre]
  if (!entree) throw new Error(`Condition ${lettre} absente de la liste de fixture`)
  return entree.condition
}

const discovery: FigureDiscoveryResource[] = [
  {
    resource_id: 'population', label: 'Population', unit: 'hab.', theme_id: 'demographie',
    allowed_levels: ['commune', 'epci', 'region'], cellule: { coordinates: [], default_point: {} },
  },
]

const populationCell = { resource: 'population', coordinates: {} }
function cohortePopulation(): AdmittedCohort {
  const rows: Array<[string, number]> = [
    ['22001', 100], ['22002', 100], ['22003', 50], ['22004', 10], ['29001', 5], ['29002', 1],
  ]
  return {
    key: `${cellKey(populationCell)}|commune`, cell: populationCell, level: 'commune',
    availability: { status: 'available' },
    values: rows.map(([territory, value]) => ({
      territory, type: 'commune', nom: territory, value, status: 'measured', sources: [],
    })),
  } as AdmittedCohort
}

/** A = « EPCI 200000001 » : le groupe du Parmi comptera 4 communes. */
const listeAvecA: ListeConditionsCahier = {
  entrees: {
    A: {
      condition: {
        kind: 'attribut', attribut: 'epci', niveauMesure: 'commune', valeurs: ['200000001'],
      },
    },
  },
  allouees: 1,
}

async function attendre(): Promise<void> {
  for (let i = 0; i < 6; i += 1) { await flushPromises(); await nextTick() }
}
const boutonAppliquerDesactive = (w: ReturnType<typeof monterPanneau>): boolean =>
  (w.get('[data-conditions-page-appliquer]').element as HTMLButtonElement).disabled

function monterPanneau(conditionsDuCahier: ListeConditionsCahier = listeAvecA) {
  return mount(PanneauConditionsPage, {
    props: {
      regle: undefined,
      conditionsDuCahier,
      territoire: territoireFocal,
      reference,
      cohorts: [cohortePopulation()],
      discovery,
    },
  })
}

/** Les étapes du mode Rang dans l'ordre du DOM (l'indicateur est l'étape partagée amont). */
function etapesRang(w: {
  findAll: (s: string) => Array<{ text: () => string; attributes: (name: string) => string | undefined }>
}): string[] {
  return w.findAll('[data-rang-etape]').flatMap((n) => {
    const etape = n.attributes('data-rang-etape')
    return etape ? [etape] : []
  })
}

/** Crée une Condition Valeur population depuis le sélecteur partagé (étape indicateur commune). */
async function creerValeurPopulation(w: {
  get: (s: string) => { trigger: (e: string) => Promise<unknown> }
  find: (s: string) => { exists: () => boolean }
}): Promise<void> {
  await w.get('[data-filtre-ajouter-condition]').trigger('click')
  await w.get('[data-filtre-choix-cellule="population"]').trigger('click')
  await attendre()
}
/** Bascule le jugement de la Condition sélectionnée vers le mode Rang. */
async function basculerEnRang(w: {
  get: (s: string) => { trigger: (e: string) => Promise<unknown> }
}): Promise<void> {
  await w.get('[data-mode-juge="rang"]').trigger('click')
  await attendre()
}

/** Coche (ou décoche) une catégorie territoriale du « Parmi » (revue round 11). */
async function basculerCategorieParmi(w: {
  get: (s: string) => { setValue: (v: boolean) => Promise<void> }
}, cle: string, coche: boolean): Promise<void> {
  await w.get(`[data-rang-categorie="${cle}"]`).setValue(coche)
  await attendre()
}

describe('Condition Rang — panneau des Conditions de la Page, au clic (#1656)', () => {
  it('indicateur puis bascule Rang : Parmi territorial + Comparaison remplacent les bornes (vide = France, complète)', async () => {
    const w = monterPanneau()
    await w.get('[data-conditions-page-ouvrir]').trigger('click')
    // Le Rang n'est PAS une entrée du sélecteur de kind.
    await w.get('[data-filtre-ajouter-condition]').trigger('click')
    expect(w.find('[data-condition-kind="rang"]').exists()).toBe(false)
    await w.get('[data-filtre-choix-cellule="population"]').trigger('click')
    await attendre()
    // Mode Valeur par défaut : bornes présentes, bascule visible, Valeur active.
    expect(w.find('[data-filtre-borne-min]').exists()).toBe(true)
    expect(w.get('[data-mode-juge="valeur"]').attributes('aria-pressed')).toBe('true')
    expect(w.get('[data-mode-juge="rang"]').attributes('aria-pressed')).toBe('false')
    // Une borne posée : la Condition Valeur est complète.
    const champMin = w.get('[data-filtre-borne-min]')
    ;(champMin.element as HTMLInputElement).value = '60'
    await champMin.trigger('change')
    await attendre()
    expect(boutonAppliquerDesactive(w)).toBe(false)

    // Bascule Rang : l'indicateur est gardé, les bornes disparaissent.
    await basculerEnRang(w)
    expect(w.get('[data-mode-juge="rang"]').attributes('aria-pressed')).toBe('true')
    expect(w.find('[data-filtre-borne-min]').exists()).toBe(false)
    expect(etapesRang(w)).toEqual(['parmi', 'comparaison'])
    const texteDetail = w.get('[data-regle-detail]').text()
    expect(texteDetail).toContain('Population')
    expect(texteDetail.indexOf('Mesurée sur')).toBeGreaterThan(-1)
    expect(texteDetail.indexOf('Parmi')).toBeLessThan(texteDetail.indexOf('Comparaison'))
    // Aucune catégorie cochée = France entière : déjà complète (plus d’incomplétude de Parmi).
    expect(w.text()).not.toContain('Rang incomplet')
    expect(boutonAppliquerDesactive(w)).toBe(false)
    expect(w.get('[data-rang-resume-groupe]').text()).toContain('6')
    expect(w.get('[data-rang-lecture]').text()).toContain('rang 1 sur 6')

    // Le « Parmi » territorial : même EPCI que le focal (22001) → 4 communes sur 6.
    await basculerCategorieParmi(w, 'epci', true)
    // Résumé du groupe : 4 retenues sur 6 candidates — jamais « en cours » quand les données sont là.
    const resume = w.get('[data-rang-resume-groupe]').text()
    expect(resume).not.toContain('Lecture en cours')
    expect(resume).toContain('4')
    expect(resume).toContain('6')
    // Lecture du focal dans le groupe : 100 ex æquo au rang 1 sur 4.
    expect(w.get('[data-rang-lecture]').text()).toContain('rang 1 sur 4')
    expect(w.text()).not.toContain('Rang incomplet')

    // La comparaison : top 10 % par défaut (rang ≤ 0,4 : non) → 25 % (rang ≤ 1 : oui).
    const champValeur = w.get('[data-rang-comparaison-valeur]')
    ;(champValeur.element as HTMLInputElement).value = '25'
    await champValeur.trigger('input')
    await attendre()
    expect(boutonAppliquerDesactive(w)).toBe(false)
    await w.get('[data-conditions-page-appliquer]').trigger('click')
    const appliqueeBrute = w.emitted('appliquer')?.[0]?.[0]
    if (!appliqueeBrute) throw new Error('Appliquer doit émettre la liste commise')
    const appliquee = appliqueeBrute as { liste: ListeConditionsCahier }
    expect(conditionDeLettre(appliquee.liste, 'B')).toEqual({
      kind: 'rang',
      cellule: { resource: 'population', coordinates: {} },
      niveauMesure: 'commune',
      parmi: ['epci'],
      comparaison: { kind: 'top-pourcent', pourcentage: 25 },
    })
    w.unmount()
  })

  it('retour en mode Valeur : tout est réinitialisé (bornes libres, comparaison perdue), même lettre', async () => {
    const w = monterPanneau()
    await w.get('[data-conditions-page-ouvrir]').trigger('click')
    await creerValeurPopulation(w)
    await basculerEnRang(w)
    await basculerCategorieParmi(w, 'epci', true)
    expect(boutonAppliquerDesactive(w)).toBe(false)
    // Retour Valeur : les bornes reviennent libres (aucun seuil conservé).
    await w.get('[data-mode-juge="valeur"]').trigger('click')
    await attendre()
    expect(w.find('[data-rang-etape="parmi"]').exists()).toBe(false)
    expect(w.find('[data-filtre-borne-min]').exists()).toBe(true)
    expect(w.text()).toContain('Choisissez un seuil')
    expect(w.get('.regle-panneau__erreurs').text()).toContain('Posez une borne pour B')
    expect(boutonAppliquerDesactive(w)).toBe(true)
    w.unmount()
  })

  it('changer « Mesurée sur » sur un Rang : les catégories inapplicables au nouveau niveau tombent, celles qui restent ne se perdent pas', async () => {
    const w = monterPanneau()
    await w.get('[data-conditions-page-ouvrir]').trigger('click')
    await creerValeurPopulation(w)
    await basculerEnRang(w)
    await basculerCategorieParmi(w, 'epci', true)
    // Mesurée sur les EPCI : la catégorie EPCI ne s’y applique plus — elle tombe.
    await w.get('[data-filtre-niveau]').setValue('epci')
    await attendre()
    expect(w.find('[data-rang-categorie="epci"]').exists()).toBe(false)
    expect(w.find('[data-rang-categorie="departement"]').exists()).toBe(true)
    // Cocher Département (applicable aux deux niveaux) puis revenir aux communes :
    // département survit au retour, EPCI ne ressuscite pas silencieusement.
    await basculerCategorieParmi(w, 'departement', true)
    await w.get('[data-filtre-niveau]').setValue('commune')
    await attendre()
    expect((w.get('[data-rang-categorie="departement"]').element as HTMLInputElement).checked).toBe(true)
    expect((w.get('[data-rang-categorie="epci"]').element as HTMLInputElement).checked).toBe(false)
    await w.get('[data-conditions-page-appliquer]').trigger('click')
    const appliqueeBrute = w.emitted('appliquer')?.[0]?.[0]
    if (!appliqueeBrute) throw new Error('Appliquer doit émettre la liste commise')
    const appliquee = appliqueeBrute as { liste: ListeConditionsCahier }
    expect(conditionDeLettre(appliquee.liste, 'B')).toMatchObject({
      kind: 'rang', niveauMesure: 'commune', parmi: ['departement'],
    })
    w.unmount()
  })

  it('un Rang stocké s\'ouvre en mode Rang (Parmi et comparaison présents, aucune borne)', async () => {
    const listeAvecRang: ListeConditionsCahier = {
      entrees: {
        ...listeAvecA.entrees,
        C: {
          condition: {
            kind: 'rang', cellule: { resource: 'population', coordinates: {} },
            niveauMesure: 'commune', parmi: ['epci'],
            comparaison: { kind: 'top-pourcent', pourcentage: 25 },
          },
        },
      },
      allouees: 3,
    }
    const w = monterPanneau(listeAvecRang)
    await w.get('[data-conditions-page-ouvrir]').trigger('click')
    await w.get('[data-filtre-condition-lettre="C"]').trigger('click')
    await attendre()
    expect(w.get('[data-mode-juge="rang"]').attributes('aria-pressed')).toBe('true')
    expect(w.find('[data-filtre-borne-min]').exists()).toBe(false)
    expect((w.get('[data-rang-categorie="epci"]').element as HTMLInputElement).checked).toBe(true)
    expect(w.get('[data-rang-resume-groupe]').text()).toContain('4')
    w.unmount()
  })

  it('une Condition Territoire sans territoire choisi : raison nommée à Appliquer, bouton désactivé (motif territoire-manquant)', async () => {
    const listeTerritoireVide: ListeConditionsCahier = {
      entrees: { A: { condition: { kind: 'territoire', territoires: [] } } },
      allouees: 1,
    }
    const w = monterPanneau(listeTerritoireVide)
    await w.get('[data-conditions-page-ouvrir]').trigger('click')
    await attendre()
    expect(w.get('.regle-panneau__erreurs').text()).toContain('Choisissez au moins un territoire pour A, ou retirez-la.')
    expect(boutonAppliquerDesactive(w)).toBe(true)
    w.unmount()
  })

  it('aucune catégorie cochée = France entière : complète, applicable, résumé complet', async () => {
    const w = monterPanneau()
    await w.get('[data-conditions-page-ouvrir]').trigger('click')
    await creerValeurPopulation(w)
    await basculerEnRang(w)
    // Rien n’est coché : le groupe est le niveau mesuré entier (6 communes).
    expect(w.get('[data-rang-resume-groupe]').text()).toContain('6')
    expect(boutonAppliquerDesactive(w)).toBe(false)
    // Cocher puis décocher department/epci ramène à la France entière, toujours complète.
    await basculerCategorieParmi(w, 'epci', true)
    expect(w.get('[data-rang-resume-groupe]').text()).toContain('4')
    await basculerCategorieParmi(w, 'epci', false)
    expect(w.get('[data-rang-resume-groupe]').text()).toContain('6')
    expect(boutonAppliquerDesactive(w)).toBe(false)
    w.unmount()
  })

  it('le résumé du groupe dit « en cours » tant que les données manquent, jamais un compte faux', async () => {
    // Aucune cohorte, aucun drapeau de chargement : seul `donneesPresentes`
    // dans EditeurRang peut tenir le résumé à « en cours » — sans lui, des
    // comptes faux (0 retenue) s'afficheraient ici.
    const w = mount(PanneauConditionsPage, {
      props: {
        regle: undefined,
        conditionsDuCahier: listeAvecA,
        territoire: territoireFocal,
        reference,
        cohorts: [],
        discovery,
      },
    })
    await w.get('[data-conditions-page-ouvrir]').trigger('click')
    await creerValeurPopulation(w)
    await basculerEnRang(w)
    expect(w.get('[data-rang-resume-groupe]').text()).toContain('Lecture en cours')
    expect(w.get('[data-rang-resume-groupe]').text()).not.toContain('retenue')
    expect(w.get('[data-rang-lecture]').text()).toContain('Lecture en cours')
    w.unmount()
  })
})

/**
 * FiltreEditor en hôte minimal : l'hôte tient l'état (expression + liste)
 * comme DataChooser, sans dialogue — les événements sont rejoués en props.
 */
function monterFiltreEditor() {
  let liste: ListeConditionsCahier = listeAvecA
  let expression = ''
  const w = mount(FiltreEditor, {
    props: {
      modelValue: expression,
      conditions: liste,
      niveauLignes: 'commune' as const,
      mode: 'nuage' as const,
      discovery,
      reference,
      cohorts: [cohortePopulation()],
      territoire: territoireFocal,
    },
  })
  const appliquerEmis = async (): Promise<void> => {
    const emissionsConditions = w.emitted('update:conditions')
    const derniereListe = emissionsConditions?.at(-1)?.[0]
    if (derniereListe !== undefined) liste = derniereListe as ListeConditionsCahier
    const emissionsExpression = w.emitted('update:modelValue')
    const derniereExpression = emissionsExpression?.at(-1)?.[0]
    if (derniereExpression !== undefined) expression = derniereExpression as string
    await w.setProps({ conditions: liste, modelValue: expression })
    await attendre()
  }
  return { w, appliquerEmis, listeCourante: () => liste, expressionCourante: () => expression }
}

describe('Condition Rang — éditeur de filtre de figure, au clic (#1656)', () => {
  it('indicateur dans le filtre, bascule Rang : « Parmi » et comparaison remplacent les bornes ; la lettre rejoint l’expression', async () => {
    const { w, appliquerEmis, listeCourante, expressionCourante } = monterFiltreEditor()
    // Le sélecteur ne propose pas de kind Rang.
    await w.get('[data-filtre-ajouter-condition]').trigger('click')
    expect(w.find('[data-condition-kind="rang"]').exists()).toBe(false)
    await w.get('[data-filtre-choix-cellule="population"]').trigger('click')
    await appliquerEmis()
    // Valeur libre fraîche : bornes présentes, bascule sur Valeur.
    expect(w.find('[data-filtre-borne-min]').exists()).toBe(true)
    expect(w.get('[data-mode-juge="valeur"]').attributes('aria-pressed')).toBe('true')
    expect(expressionCourante()).toBe('B')

    await basculerEnRang(w)
    await appliquerEmis()
    expect(etapesRang(w as never)).toEqual(['parmi', 'comparaison'])
    expect(w.find('[data-filtre-borne-min]').exists()).toBe(false)
    expect(w.get('[data-mode-juge="rang"]').attributes('aria-pressed')).toBe('true')
    // L'indicateur est conservé par la bascule ; « Parmi » vide = France, déjà complet.
    expect(conditionsIncompletes(listeCourante())).toEqual([])
    expect(conditionDeLettre(listeCourante(), 'B')).toMatchObject({
      kind: 'rang', cellule: { resource: 'population' }, niveauMesure: 'commune', parmi: [],
    })

    await basculerCategorieParmi(w, 'epci', true)
    await appliquerEmis()
    expect(w.get('[data-rang-resume-groupe]').text()).toContain('4')
    expect(w.get('[data-rang-lecture]').text()).toContain('rang 1 sur 4')

    const champValeur = w.get('[data-rang-comparaison-valeur]')
    ;(champValeur.element as HTMLInputElement).value = '25'
    await champValeur.trigger('input')
    await appliquerEmis()
    expect(conditionsIncompletes(listeCourante())).toEqual([])
    expect(conditionDeLettre(listeCourante(), 'B')).toMatchObject({
      kind: 'rang', parmi: ['epci'], comparaison: { kind: 'top-pourcent', pourcentage: 25 },
    })
    // Le Rang rejoint l'expression du filtre comme les autres kinds (#1656 portée).
    expect(expressionCourante()).toBe('B')
    w.unmount()
  })

  it('changer « Mesurée sur » dans le Filtre : la catégorie inapplicable tombe de la liste stockée', async () => {
    const { w, appliquerEmis, listeCourante } = monterFiltreEditor()
    await creerValeurPopulation(w)
    await appliquerEmis()
    await basculerEnRang(w)
    await appliquerEmis()
    await basculerCategorieParmi(w, 'epci', true)
    await appliquerEmis()
    expect(conditionDeLettre(listeCourante(), 'B')).toMatchObject({ kind: 'rang', parmi: ['epci'] })
    await w.get('[data-filtre-niveau]').setValue('epci')
    await appliquerEmis()
    expect(conditionDeLettre(listeCourante(), 'B')).toMatchObject({ kind: 'rang', niveauMesure: 'epci', parmi: [] })
    expect(w.find('[data-rang-categorie="epci"]').exists()).toBe(false)
    await basculerCategorieParmi(w, 'departement', true)
    await appliquerEmis()
    expect(conditionDeLettre(listeCourante(), 'B')).toMatchObject({ kind: 'rang', parmi: ['departement'] })
    w.unmount()
  })
})

/* ------------------------------------------------ DataChooser : Valider */

const specNuage = (): CahierFigureSpec => ({
  prereglage: 'nuage', mark: 'point', rows: { kind: 'level', level: 'commune' },
  encodings: { x: { resource: 'population', coordinates: {} }, y: { resource: 'population', coordinates: {} } },
  display: displayedByDefault(), texts: {},
})
function fakeFetch(): FakeFetchV2 {
  return apiV2DepuisDecouverte({
    reference,
    decouverte: discovery,
    valeurs: {
      population: {
        parNiveau: {
          commune: [['22001', 100], ['22002', 100], ['22003', 50], ['22004', 10], ['29001', 5], ['29002', 1]],
          epci: [['200000001', 260], ['200000002', 6]],
          region: [['53', 99]],
        },
      },
    },
  })
}
const montages: Array<{ unmount: () => void }> = []
const hotes: HTMLElement[] = []
function monterDataChooser(conditionsDuCahier: ListeConditionsCahier) {
  const hote = document.createElement('div')
  document.body.appendChild(hote)
  hotes.push(hote)
  const w = mount(DataChooser, {
    attachTo: hote,
    props: {
      open: true, discovery, loading: false, error: null, level: 'commune', spec: specNuage(),
      targetEncoding: 'filtre', conditionsDuCahier, prereglages: FIGURE_PREREGLAGES, reference,
      territoire: territoireFocal,
    },
  })
  montages.push(w)
  return w
}
const boutonValider = (w: ReturnType<typeof monterDataChooser>) => {
  const bouton = w.findAll('button').find((b) => b.text() === 'Valider')
  if (!bouton) throw new Error('Le bouton Valider du dialogue doit exister')
  return bouton
}
const raisonValider = (w: ReturnType<typeof monterDataChooser>): string =>
  w.find('.choix-donnees__raison').exists() ? w.get('.choix-donnees__raison').text() : ''

beforeEach(() => {
  Object.defineProperty(window, 'matchMedia', {
    configurable: true, writable: true,
    value: (window as { matchMedia?: unknown }).matchMedia ?? (() => ({ matches: false, addEventListener() {}, removeEventListener() {} })),
  })
  vi.stubGlobal('fetch', fakeFetch())
})
afterEach(() => {
  montages.splice(0).forEach((m) => m.unmount())
  hotes.splice(0).forEach((h) => h.remove())
  vi.unstubAllGlobals()
})

describe('Condition Rang — dialogue de données : Valider désactivé avec raison (#1656)', () => {
  it('créer un Rang depuis le filtre de figure : Valider bloqué avec raison, puis la figure trace exactement les communes du rang', async () => {
    const w = monterDataChooser(listeAvecA)
    await attendre()
    // Indicateur d'abord (façon Valeur), puis bascule Rang.
    await creerValeurPopulation(w)
    expect((boutonValider(w).element as HTMLButtonElement).disabled).toBe(true)
    expect(raisonValider(w)).toBe('Posez une borne pour B, ou retirez-la.')
    expect(w.emitted('save')).toBeUndefined()
    await basculerEnRang(w)
    expect(etapesRang(w as never)).toEqual(['parmi', 'comparaison'])
    // « Parmi » vide = France entière : déjà complet, plus de raison à nommer.
    expect(raisonValider(w)).toBe('')
    // La carte du Rang nomme son niveau mesuré UNE fois (verbalisation du
    // registre) : jamais « mesurée sur le territoire — mesurée sur les communes ».
    expect(w.text()).not.toContain('mesurée sur le territoire — mesurée sur')
    await basculerCategorieParmi(w, 'epci', true)
    // Le résumé du groupe se calcule dans le dialogue de figure (les Cellules
    // du Rang entrent dans le plan de lecture) : 4 retenues sur 6 candidates.
    expect(w.get('[data-rang-resume-groupe]').text()).not.toContain('Lecture en cours')
    expect(w.get('[data-rang-resume-groupe]').text()).toContain('4')
    expect(w.get('[data-rang-lecture]').text()).toContain('rang 1 sur 4')
    // Complet : Valider se réactive. L'aperçu du filtre applique le Rang
    // (délai de 250 ms du dialogue) : top 10 % parmi les 4 de l'EPCI X ⇒
    // seuil 0,4 ⇒ aucune commune tracée.
    expect((boutonValider(w).element as HTMLButtonElement).disabled).toBe(false)
    await new Promise((resolve) => setTimeout(resolve, 500))
    await attendre()
    expect(w.get('[data-filtre-apercu]').text()).toContain('0 commune')
    // Comparaison 25 % ⇒ rang ≤ 1 ⇒ les deux ex æquo à 100 sont tracées.
    const champValeur = w.get('[data-rang-comparaison-valeur]')
    ;(champValeur.element as HTMLInputElement).value = '25'
    await champValeur.trigger('input')
    await new Promise((resolve) => setTimeout(resolve, 500))
    await attendre()
    expect(w.get('[data-filtre-apercu]').text()).toMatch(/2 communes/)
    await boutonValider(w).trigger('click')
    await attendre()
    const sauveBrut = w.emitted('save')?.at(-1)
    if (!sauveBrut) throw new Error('Valider doit émettre la spec et la liste commises')
    const specComise = sauveBrut[0] as CahierFigureSpec
    expect(specComise.filtre).toBe('B')
    const listeComise = sauveBrut[2] as ListeConditionsCahier
    expect(conditionDeLettre(listeComise, 'B')).toMatchObject({
      kind: 'rang', parmi: ['epci'], comparaison: { kind: 'top-pourcent', pourcentage: 25 },
    })
    // QUELLES communes la figure trace : la spec commise, résolue sur sa liste
    // et analysée par le moteur (même chemin que l'aperçu du dialogue), retient
    // exactement les deux ex æquo à 100 de l'EPCI du focal.
    const resolue = resoudreSpecFigure(specComise, listeComise)
    const { arbre } = resoudreFiltre(resolue.filtre)
    const ctxTrace = {
      reference, cohorts: indexCohorts([cohortePopulation()]), discovery, territoireFocal,
    }
    const tracees = reference
      .filter((t) => t.type === 'commune')
      .filter((ligne) => analyserFiltrePourCible(arbre, ligne, 'nuage', ctxTrace)
        .passants.some((t) => t.territoire === ligne.territoire))
      .map((t) => t.territoire)
    expect(tracees).toEqual(['22001', '22002'])
  })

  it('« top 1 » par département : chaque commune est classée dans SON département, la figure trace les têtes exactes', async () => {
    // Parmi territorial [departement] + rang au plus 1 : dept 22 → 22001 et 22002
    // ex æquo à 100 (rang 1 des deux) ; dept 29 → 29001 (5 devant 1).
    const w = monterDataChooser({ entrees: {}, allouees: 0 })
    await attendre()
    await creerValeurPopulation(w)
    await basculerEnRang(w)
    await basculerCategorieParmi(w, 'departement', true)
    // Le résumé suit le focal (22001, département 22) : 4 communes.
    expect(w.get('[data-rang-resume-groupe]').text()).toContain('4')
    const champKind = w.get('[data-rang-comparaison-kind]')
    ;(champKind.element as HTMLSelectElement).value = 'rang-max'
    await champKind.trigger('change')
    await attendre()
    const champValeur = w.get('[data-rang-comparaison-valeur]')
    ;(champValeur.element as HTMLInputElement).value = '1'
    await champValeur.trigger('input')
    await attendre()
    expect((boutonValider(w).element as HTMLButtonElement).disabled).toBe(false)
    await boutonValider(w).trigger('click')
    await attendre()
    const sauveBrut = w.emitted('save')?.at(-1)
    if (!sauveBrut) throw new Error('Valider doit émettre la spec et la liste commises')
    const specComise = sauveBrut[0] as CahierFigureSpec
    const listeComise = sauveBrut[2] as ListeConditionsCahier
    expect(conditionDeLettre(listeComise, 'A')).toMatchObject({
      kind: 'rang', parmi: ['departement'], comparaison: { kind: 'rang-max', rang: 1 },
    })
    const resolue = resoudreSpecFigure(specComise, listeComise)
    const { arbre } = resoudreFiltre(resolue.filtre)
    const ctxTrace = {
      reference, cohorts: indexCohorts([cohortePopulation()]), discovery, territoireFocal,
    }
    const tracees = reference
      .filter((t) => t.type === 'commune')
      .filter((ligne) => analyserFiltrePourCible(arbre, ligne, 'nuage', ctxTrace)
        .passants.some((t) => t.territoire === ligne.territoire))
      .map((t) => t.territoire)
    expect(tracees).toEqual(['22001', '22002', '29001'])
  })

  it('une Condition Territoire sans territoire choisi bloque Valider avec sa raison (motif territoire-manquant)', async () => {
    const listeTerritoireVide: ListeConditionsCahier = {
      entrees: { A: { condition: { kind: 'territoire', territoires: [] } } },
      allouees: 1,
    }
    const w = monterDataChooser(listeTerritoireVide)
    await attendre()
    expect((boutonValider(w).element as HTMLButtonElement).disabled).toBe(true)
    expect(raisonValider(w)).toBe('Choisissez au moins un territoire pour A, ou retirez-la.')
    expect(w.emitted('save')).toBeUndefined()
  })
})
