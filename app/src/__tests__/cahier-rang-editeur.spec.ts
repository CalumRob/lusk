/**
 * Condition Rang — l'éditeur au clic et à la frappe (#1656, leçon #1654 :
 * les tests par programme ne voient pas l'interface cassée). Un nouvel
 * utilisateur crée un Rang depuis le sélecteur partagé, trouve dans l'ordre
 * Indicateur → Parmi → Comparaison, lit le résumé du groupe et « rang n sur
 * m », et voit Appliquer / Valider désactivés AVEC RAISON tant qu'un champ
 * manque ou que le « Parmi » ne s'analyse pas — dans le panneau de Règle de
 * Page comme dans l'éditeur de filtre de figure.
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
  { territoire: '53', type: 'region', nom: 'Bretagne', epci: null, departement: null },
] as Territoire[]
const territoireFocal = reference[0]!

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

/** Les trois étapes du Rang dans l'ordre du DOM : l'auteur les trouve dans cet ordre. */
function etapesRang(w: {
  findAll: (s: string) => Array<{ text: () => string; attributes: (name: string) => string | undefined }>
}): string[] {
  return w.findAll('[data-rang-etape]').map((n) => n.attributes('data-rang-etape')!)
}

describe('Condition Rang — panneau des Conditions de la Page, au clic (#1656)', () => {
  it('créer un Rang : Indicateur → Parmi → Comparaison, Appliquer désactivé avec raison tant qu’il manque un champ', async () => {
    const w = monterPanneau()
    await w.get('[data-conditions-page-ouvrir]').trigger('click')
    await w.get('[data-filtre-ajouter-condition]').trigger('click')
    await w.get('[data-condition-kind="rang"]').trigger('click')
    await attendre()
    // Les trois étapes, dans l'ordre, visibles dans le détail.
    expect(etapesRang(w)).toEqual(['indicateur', 'parmi', 'comparaison'])
    const texteDetail = w.get('[data-regle-detail]').text()
    expect(texteDetail.indexOf('Indicateur')).toBeLessThan(texteDetail.indexOf('Parmi'))
    expect(texteDetail.indexOf('Parmi')).toBeLessThan(texteDetail.indexOf('Comparaison'))
    // Frais : indicateur manquant → carte « Rang incomplet », raison nommée, Appliquer désactivé.
    expect(w.text()).toContain('Rang incomplet')
    expect(w.get('.regle-panneau__erreurs').text()).toContain('Choisissez un indicateur pour le rang B')
    expect(boutonAppliquerDesactive(w)).toBe(true)
    expect(w.emitted('appliquer')).toBeUndefined()

    // 1. L'indicateur, dans le sélecteur partagé.
    await w.get('[data-rang-choisir-indicateur]').trigger('click')
    await w.get('[data-filtre-choix-cellule="population"]').trigger('click')
    await attendre()
    expect(w.get('[data-rang-indicateur]').text()).toContain('Population')
    expect(w.get('.regle-panneau__erreurs').text()).toContain('Écrivez « Parmi » pour le rang B')
    expect(boutonAppliquerDesactive(w)).toBe(true)

    // 2. Le « Parmi » : une expression sur les lettres du Cahier (« A »).
    const champParmi = w.get('[data-rang-etape="parmi"] input[data-filtre-expression]')
    ;(champParmi.element as HTMLInputElement).value = 'A'
    await champParmi.trigger('input')
    await attendre()
    // Résumé du groupe : 4 retenues sur 6 candidates — jamais « en cours » quand les données sont là.
    const resume = w.get('[data-rang-resume-groupe]').text()
    expect(resume).not.toContain('Lecture en cours')
    expect(resume).toContain('4')
    expect(resume).toContain('6')
    // Lecture du focal dans le groupe : 100 ex æquo au rang 1 sur 4.
    expect(w.get('[data-rang-lecture]').text()).toContain('rang 1 sur 4')
    expect(w.text()).not.toContain('Rang incomplet')

    // 3. La comparaison : top 10 % par défaut (rang ≤ 0,4 : non) → 25 % (rang ≤ 1 : oui).
    const champValeur = w.get('[data-rang-comparaison-valeur]')
    ;(champValeur.element as HTMLInputElement).value = '25'
    await champValeur.trigger('input')
    await attendre()
    expect(boutonAppliquerDesactive(w)).toBe(false)
    await w.get('[data-conditions-page-appliquer]').trigger('click')
    const appliquee = w.emitted('appliquer')![0]![0] as { liste: ListeConditionsCahier }
    expect(appliquee.liste.entrees.B!.condition).toEqual({
      kind: 'rang',
      cellule: { resource: 'population', coordinates: {} },
      niveauMesure: 'commune',
      parmi: 'A',
      comparaison: { kind: 'top-pourcent', pourcentage: 25 },
    })
    w.unmount()
  })

  it('un « Parmi » qui ne s’analyse pas, ou qui renvoie au Rang lui-même : erreur visible, Appliquer désactivé', async () => {
    const w = monterPanneau()
    await w.get('[data-conditions-page-ouvrir]').trigger('click')
    await w.get('[data-filtre-ajouter-condition]').trigger('click')
    await w.get('[data-condition-kind="rang"]').trigger('click')
    await w.get('[data-rang-choisir-indicateur]').trigger('click')
    await w.get('[data-filtre-choix-cellule="population"]').trigger('click')
    await attendre()
    const champParmi = w.get('[data-rang-etape="parmi"] input[data-filtre-expression]')
    ;(champParmi.element as HTMLInputElement).value = 'A ET'
    await champParmi.trigger('input')
    await attendre()
    expect(w.get('[data-rang-etape="parmi"]').text()).toContain('incomplète')
    expect(boutonAppliquerDesactive(w)).toBe(true)
    expect(w.get('.regle-panneau__erreurs').text()).toMatch(/Parmi » du rang B ne se lit pas/)
    // Cycle direct : le Rang B se nomme lui-même dans son « Parmi ».
    ;(champParmi.element as HTMLInputElement).value = 'B'
    await champParmi.trigger('input')
    await attendre()
    expect(w.get('[data-rang-etape="parmi"]').text()).toMatch(/elle-même|lui-même/)
    expect(boutonAppliquerDesactive(w)).toBe(true)
    expect(w.emitted('appliquer')).toBeUndefined()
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
    await w.get('[data-filtre-ajouter-condition]').trigger('click')
    await w.get('[data-condition-kind="rang"]').trigger('click')
    await attendre()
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
    if (emissionsConditions?.length) liste = emissionsConditions.at(-1)![0] as ListeConditionsCahier
    const emissionsExpression = w.emitted('update:modelValue')
    if (emissionsExpression?.length) expression = emissionsExpression.at(-1)![0] as string
    await w.setProps({ conditions: liste, modelValue: expression })
    await attendre()
  }
  return { w, appliquerEmis, listeCourante: () => liste, expressionCourante: () => expression }
}

describe('Condition Rang — éditeur de filtre de figure, au clic (#1656)', () => {
  it('créer le Rang dans le filtre : l’indicateur, le « Parmi » et la comparaison se règlent dans cet ordre ; le Rang rejoint l’expression', async () => {
    const { w, appliquerEmis, listeCourante, expressionCourante } = monterFiltreEditor()
    await w.get('[data-filtre-ajouter-condition]').trigger('click')
    await w.get('[data-condition-kind="rang"]').trigger('click')
    await appliquerEmis()
    expect(etapesRang(w as never)).toEqual(['indicateur', 'parmi', 'comparaison'])
    // Créé dans la liste, INcomplet : la raison de la loi unique le nomme.
    expect(conditionsIncompletes(listeCourante()).map((i) => [i.lettre, i.motif])).toEqual([['B', 'indicateur']])
    expect(w.get('[data-filtre-detail]').text()).toContain('Choisissez un indicateur pour le rang B')

    await w.get('[data-rang-choisir-indicateur]').trigger('click')
    await w.get('[data-filtre-choix-cellule="population"]').trigger('click')
    await appliquerEmis()
    expect(w.get('[data-rang-indicateur]').text()).toContain('Population')

    const champParmi = w.get('[data-rang-etape="parmi"] input[data-filtre-expression]')
    ;(champParmi.element as HTMLInputElement).value = 'A'
    await champParmi.trigger('input')
    await appliquerEmis()
    expect(w.get('[data-rang-resume-groupe]').text()).toContain('4')
    expect(w.get('[data-rang-lecture]').text()).toContain('rang 1 sur 4')

    const champValeur = w.get('[data-rang-comparaison-valeur]')
    ;(champValeur.element as HTMLInputElement).value = '25'
    await champValeur.trigger('input')
    await appliquerEmis()
    expect(conditionsIncompletes(listeCourante())).toEqual([])
    expect(listeCourante().entrees.B!.condition).toMatchObject({
      kind: 'rang', parmi: 'A', comparaison: { kind: 'top-pourcent', pourcentage: 25 },
    })
    // Le Rang rejoint l'expression du filtre comme les autres kinds (#1656 portée).
    expect(expressionCourante()).toBe('B')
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
const boutonValider = (w: ReturnType<typeof monterDataChooser>) =>
  w.findAll('button').find((b) => b.text() === 'Valider')!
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
    // Créer le Rang depuis l'éditeur de filtre (le sélecteur partagé).
    await w.get('[data-filtre-ajouter-condition]').trigger('click')
    await w.get('[data-condition-kind="rang"]').trigger('click')
    await attendre()
    expect(etapesRang(w as never)).toEqual(['indicateur', 'parmi', 'comparaison'])
    expect((boutonValider(w).element as HTMLButtonElement).disabled).toBe(true)
    expect(raisonValider(w)).toBe('Choisissez un indicateur pour le rang B, ou retirez-le.')
    expect(w.emitted('save')).toBeUndefined()
    // Régler l'indicateur et le « Parmi » : la raison avance champ par champ.
    await w.get('[data-rang-choisir-indicateur]').trigger('click')
    await w.get('[data-filtre-choix-cellule="population"]').trigger('click')
    await attendre()
    expect(raisonValider(w)).toBe('Écrivez « Parmi » pour le rang B, ou retirez-le.')
    const champParmi = w.get('[data-rang-etape="parmi"] input[data-filtre-expression]')
    ;(champParmi.element as HTMLInputElement).value = 'A'
    await champParmi.trigger('input')
    await attendre()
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
    const specComise = w.emitted('save')!.at(-1)![0] as CahierFigureSpec
    expect(specComise.filtre).toBe('B')
    const listeComise = w.emitted('save')!.at(-1)![2] as ListeConditionsCahier
    expect(listeComise.entrees.B!.condition).toMatchObject({
      kind: 'rang', parmi: 'A', comparaison: { kind: 'top-pourcent', pourcentage: 25 },
    })
    // QUELLES communes la figure trace : la spec commise, résolue sur sa liste
    // et analysée par le moteur (même chemin que l'aperçu du dialogue), retient
    // exactement les deux ex æquo à 100 de l'EPCI du « Parmi ».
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
})
