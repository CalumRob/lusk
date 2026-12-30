/**
 * Règle de Modèle et étiquette « S’applique si » (#1655, ADR-0060 décisions
 * 2–4) : `Cahier.regle` au format fermé, évaluée par l’Évaluation du Cahier
 * comme les Règles de Page ; le panneau partagé de Règle sert les deux
 * portées (Page près du titre, Modèle dans l’en-tête) ; les Conditions
 * relatives au territoire n’y sont pas proposées.
 */
import { flushPromises, mount } from '@vue/test-utils'
import { defineComponent, effectScope, h, nextTick, ref } from 'vue'
import { createMemoryHistory, createRouter } from 'vue-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import {
  CAHIER_SCHEMA_VERSION, CLEF_REGLE_MODELE, expressionsDuCahier, parseCahier, utilisationsConditionsDuCahier,
  type Cahier, type CahierPage,
} from '../cahier/cahier'
import {
  EVALUATION_REFERENCE_ECHEC_TEXT, EVALUATION_REGLE_MODELE_ECHEC_TEXT, FIGURE_RETENTER_LABEL,
  REGLE_MODELE_BANDEAU_ATELIER_TEXT, REGLE_MODELE_PUBLIE_TEXT, REGLE_MODELE_RETIRER_LABEL,
  REGLE_NOUVELLE_CONDITION_LABEL, REGLE_PANNEAU_AIDE_MODELE_TEXT, REGLE_CONDITION_RELATIVE_EXCLUE_TEXT,
  regleAppliqueSiLabel,
} from '../cahier/content'
import type { ListeConditionsCahier } from '../cahier/conditions/listeCahier'
import PanneauConditionsPage from '../cahier/regles/PanneauConditionsPage.vue'
import { cleIndexCohorte } from '../cahier/figure/core/cohortes'
import { contexteEvaluationRegles } from '../cahier/regles/visibilitePage'
import { conditionRelativeAuTerritoire } from '../cahier/regles/registreConditions'
import type { ConditionTerritoire } from '../cahier/regles/types'
import { useRegleModele } from '../cahier/regles/useRegleModele'
import { copieReferencePublie, identiteContenu, materialiserCopie } from '../cahier/publication'
import { createDeviceCahierStore } from '../cahier/deviceStore'
import { decodeCahierFragment, encodeCahierFragment } from '../cahier/fragment'
import DocumentEditor from '../atelier/DocumentEditor.vue'
import { LISTE_CONDITIONS_VIDE } from '../cahier/conditions/listeCahier'
import DetailCondition from '../cahier/conditions/DetailCondition.vue'
import { routes } from '@/router'
import AtelierView from '@/views/AtelierView.vue'
import CahierPublieView from '@/views/CahierPublieView.vue'
import { atelierDiscoveryFixture, atelierReferenceFixture } from './helpers/atelierFixtures'
import { creerApiV2Fixture } from './helpers/v2ApiFixture'

const territoireCommune = atelierReferenceFixture.find((t) => t.territoire === '22001')!
const territoireRegion = atelierReferenceFixture.find((t) => t.type === 'region')!

const LISTE_NIVEAU_REGION: ListeConditionsCahier = {
  entrees: { A: { condition: { kind: 'niveau', niveaux: ['region'] } } },
  allouees: 1,
}

const pageP1 = (): CahierPage => ({
  id: 'p1',
  title: 'Page une',
  document: { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Bonjour' }] }] } as CahierPage['document'],
})

function cahierBrut(extra: Record<string, unknown> = {}): unknown {
  return {
    schemaVersion: CAHIER_SCHEMA_VERSION,
    id: 'c-modele',
    title: 'Modèle test',
    pages: [pageP1()],
    territoire: null,
    ...extra,
  }
}

describe('règle de Modèle — format fermé (parseCahier)', () => {
  it('accepte une Règle de Modèle saine sur la liste du Cahier et la conserve', () => {
    const resultat = parseCahier(cahierBrut({ regle: 'A', conditions: LISTE_NIVEAU_REGION }))
    expect(resultat.ok).toBe(true)
    if (!resultat.ok) return
    expect(resultat.cahier.regle).toBe('A')
    expect(resultat.cahier.conditions).toEqual(LISTE_NIVEAU_REGION)
  })

  it('expression vide ou absente : aucune Règle de Modèle', () => {
    for (const extra of [{}, { regle: '' }, { regle: '   ' }]) {
      const resultat = parseCahier(cahierBrut({ conditions: LISTE_NIVEAU_REGION, ...extra }))
      expect(resultat.ok).toBe(true)
      if (!resultat.ok) return
      expect(resultat.cahier.regle).toBeUndefined()
    }
  })

  it('refuse une lettre inconnue, nommée par le chemin regle', () => {
    const resultat = parseCahier(cahierBrut({ regle: 'B', conditions: LISTE_NIVEAU_REGION }))
    expect(resultat.ok).toBe(false)
    if (resultat.ok) return
    expect(resultat.detail).toContain('regle')
    expect(resultat.detail).toContain('B')
  })

  it('refuse une expression illisible et une valeur non textuelle', () => {
    const illisible = parseCahier(cahierBrut({ regle: 'A ET', conditions: LISTE_NIVEAU_REGION }))
    expect(illisible.ok).toBe(false)
    const numerique = parseCahier(cahierBrut({ regle: 42, conditions: LISTE_NIVEAU_REGION }))
    expect(numerique.ok).toBe(false)
    if (!numerique.ok) expect(numerique.detail).toBe('regle')
  })
})

describe('règle de Modèle — copie publiée et usages', () => {
  const publie = (): Cahier => ({
    schemaVersion: CAHIER_SCHEMA_VERSION,
    id: 'c-publie',
    title: 'Modèle publié',
    territoire: null,
    regle: 'A',
    conditions: LISTE_NIVEAU_REGION,
    pages: [pageP1()],
  })

  it('materialiserCopie garde les Conditions et la Règle du fichier publié', () => {
    const reference = copieReferencePublie(publie(), 'a'.repeat(64), { nouvelId: () => 'c-copie' })
    expect(reference.regle).toBeUndefined()
    expect(reference.conditions).toBeUndefined()
    const materiel = materialiserCopie(reference, publie(), { nouvelId: () => 'c-materiel' })
    expect(materiel.regle).toBe('A')
    expect(materiel.conditions).toEqual(LISTE_NIVEAU_REGION)
    expect(parseCahier(materiel).ok).toBe(true)
  })

  it('les usages de la liste nomment la Règle du Modèle (refus de suppression)', () => {
    const usages = utilisationsConditionsDuCahier(publie())
    expect(usages.A).toEqual([{ clef: CLEF_REGLE_MODELE, libelle: 'Règle du modèle « Modèle publié »' }])
    expect(expressionsDuCahier(publie()).some((source) => source.clef === CLEF_REGLE_MODELE)).toBe(true)
  })
})

describe('règle de Modèle — évaluation (useRegleModele)', () => {
  function monter(regle: string | undefined, territoire: typeof territoireCommune | null, enAttente = false) {
    const scope = effectScope()
    const etat = scope.run(() => useRegleModele({
      regle: () => regle,
      territoire: () => territoire,
      contexte: () => contexteEvaluationRegles({
        reference: atelierReferenceFixture, cohorts: [], discovery: atelierDiscoveryFixture, territoire,
        conditions: LISTE_NIVEAU_REGION,
      }),
      conditions: () => LISTE_NIVEAU_REGION,
      enAttente: () => enAttente,
    }))!
    return { scope, etat }
  }

  it('Non pour une commune (Règle Région) : non appliquée, réglée', () => {
    const { etat } = monter('A', territoireCommune)
    expect(etat.resultat.value.kind).toBe('evaluee')
    expect(etat.nonAppliquee.value).toBe(true)
    expect(etat.texte.value).toContain('S’applique si')
    expect(etat.texte.value).toContain('Région')
  })

  it('Oui pour la Région : appliquée ; sans territoire : rien n’est évalué', () => {
    expect(monter('A', territoireRegion).etat.nonAppliquee.value).toBe(false)
    const sans = monter('A', null)
    expect(sans.etat.resultat.value).toEqual({ kind: 'sans-territoire' })
    expect(sans.etat.nonAppliquee.value).toBe(false)
    expect(sans.etat.enAttente.value).toBe(false)
  })

  it('en attente de lecture : jamais déclarée non appliquée', () => {
    const { etat } = monter('A', territoireCommune, true)
    expect(etat.enAttente.value).toBe(true)
    expect(etat.nonAppliquee.value).toBe(false)
  })

  it('expression vide : aucune Règle, jamais non appliquée', () => {
    const { etat } = monter(undefined, territoireCommune)
    expect(etat.nonAppliquee.value).toBe(false)
    expect(etat.texte.value).toBeNull()
  })

  it('regleAppliqueSiLabel compose l’étiquette : texte verbalise, vide ou blanc invite', () => {
    expect(regleAppliqueSiLabel('Commune ou EPCI')).toBe('S’applique si : Commune ou EPCI')
    expect(regleAppliqueSiLabel(null)).toBe('S’applique si…')
    expect(regleAppliqueSiLabel(undefined)).toBe('S’applique si…')
    expect(regleAppliqueSiLabel('   ')).toBe('S’applique si…')
    expect(regleAppliqueSiLabel('')).toBe('S’applique si…')
  })
})

const densiteCell = { resource: 'densite', coordinates: { annee: '2022' } }
const cohorteDensite = [{
  key: cleIndexCohorte(densiteCell, 'commune'), cell: densiteCell, level: 'commune',
  availability: { status: 'available' },
  values: [
    { territory: '22001', type: 'commune', nom: 'A', value: 10, status: 'measured', sources: [] },
    { territory: '22002', type: 'commune', nom: 'B', value: 100, status: 'measured', sources: [] },
    { territory: '22003', type: 'commune', nom: 'C', value: 200, status: 'measured', sources: [] },
  ],
}] as never

describe('étiquette « S’applique si » — panneau partagé, portée Modèle (UI)', () => {
  it('le déclencheur dit « S’applique si… », le dialogue combine les lettres et crée une Condition bornée', async () => {
    const wrapper = mount(PanneauConditionsPage, {
      props: {
        portee: 'modele',
        regle: null,
        territoire: territoireCommune,
        reference: atelierReferenceFixture,
        cohorts: cohorteDensite,
        discovery: atelierDiscoveryFixture,
      },
    })
    const declencheur = wrapper.get('[data-regle-modele-ouvrir]')
    expect(declencheur.text()).toBe('S’applique si…')
    await declencheur.trigger('click')

    expect(wrapper.get('.cahier-dialog__title').text()).toBe('S’applique si…')
    expect(wrapper.text()).toContain(REGLE_PANNEAU_AIDE_MODELE_TEXT)
    // Une seule zone de défilement : le sélecteur est intégré au dialogue.
    await wrapper.get('[data-filtre-ajouter-condition]').trigger('click')
    expect(wrapper.get('[data-filtre-ajouter-condition]').text()).toBe(REGLE_NOUVELLE_CONDITION_LABEL)
    const selecteur = wrapper.get('[data-filtre-selecteur]')
    expect(selecteur.classes()).toContain('filtre-editeur__selecteur--integre')

    await wrapper.get('[data-filtre-choix-cellule="densite"]').trigger('click')
    expect(wrapper.text()).toContain('Choisissez un seuil')
    const appliquer = () => wrapper.get('[data-regle-appliquer]').element as HTMLButtonElement
    expect(appliquer().disabled).toBe(true)

    const borneMin = wrapper.get('[data-filtre-borne-min]') as never as { element: HTMLInputElement }
    borneMin.element.value = '50'
    await wrapper.get('[data-filtre-borne-min]').trigger('change')
    await wrapper.get('[data-filtre-expression]').setValue('A')
    expect(appliquer().disabled).toBe(false)
    await wrapper.get('[data-regle-appliquer]').trigger('click')

    const emis = wrapper.emitted('appliquer')!
    expect(emis).toHaveLength(1)
    const application = emis[0]![0] as { expression?: string; liste: ListeConditionsCahier }
    expect(application.expression).toBe('A')
    expect(application.liste.entrees.A!.condition).toEqual({
      kind: 'valeur', cellule: densiteCell, niveauMesure: 'commune',
      condition: { kind: 'au-moins', valeur: 50 } },
    )
  })

  it('avec une Règle : le déclencheur la verbalise, « Retirer la règle de ce modèle » la retire', async () => {
    const wrapper = mount(PanneauConditionsPage, {
      props: {
        portee: 'modele',
        regle: 'A',
        conditionsDuCahier: LISTE_NIVEAU_REGION,
        territoire: territoireCommune,
        reference: atelierReferenceFixture,
        cohorts: [],
        discovery: atelierDiscoveryFixture,
      },
    })
    expect(wrapper.get('[data-regle-modele-ouvrir]').text()).toContain('S’applique si : Région')
    await wrapper.get('[data-regle-modele-ouvrir]').trigger('click')
    expect(wrapper.get('[data-regle-modele-retirer]').text()).toBe(REGLE_MODELE_RETIRER_LABEL)
    await wrapper.get('[data-regle-modele-retirer]').trigger('click')
    const application = wrapper.emitted('appliquer')![0]![0] as { expression?: string }
    expect(application.expression).toBeUndefined()
  })

  it('Condition relative : jamais proposée dans une Règle, et son usage dans l’expression bloque l’application', async () => {
    const liste: ListeConditionsCahier = {
      entrees: {
        A: { condition: { kind: 'attribut', attribut: 'epci', niveauMesure: 'commune', valeurs: ['200000001'] } },
        B: { condition: { kind: 'attribut', attribut: 'classe-densite', niveauMesure: 'commune', valeurs: ['@territoire'] } },
      },
      allouees: 2,
    }
    const wrapper = mount(PanneauConditionsPage, {
      props: {
        portee: 'modele',
        regle: 'B',
        conditionsDuCahier: liste,
        territoire: territoireCommune,
        reference: atelierReferenceFixture,
        cohorts: [],
        discovery: atelierDiscoveryFixture,
      },
    })
    await wrapper.get('[data-regle-modele-ouvrir]').trigger('click')
    // La première lettre (A) est sélectionnée au montage : passer à B, la relative.
    await wrapper.get('[data-filtre-condition-lettre="B"]').trigger('click')
    // L’entrée relative n’est pas proposée comme case à cocher dans le détail…
    expect(wrapper.find('[data-filtre-categorie="@territoire"]').exists()).toBe(false)
    expect(wrapper.text()).not.toContain('Même EPCI que le territoire')
    expect(wrapper.get('[data-regle-appliquer]').element.hasAttribute('disabled')).toBe(true)
    expect(wrapper.text()).toContain(REGLE_CONDITION_RELATIVE_EXCLUE_TEXT)
  })
})

/* ------------------------------------------------- session éditeur / annulation */

describe('règle de Modèle — session de l’éditeur, un pas d’annulation (UI)', () => {
  it('appliquer la Règle de Modèle puis Annuler la retire ; aucun document émis ne porte regleModele', async () => {
    const liste = ref<ListeConditionsCahier>(JSON.parse(JSON.stringify(LISTE_NIVEAU_REGION)))
    const regleModeleRef = ref<string | null>(null)
    const synchroniser = vi.fn((..._args: unknown[]) => undefined)
    const ctx = {
      reference: ref(atelierReferenceFixture), cohorts: ref([]), discovery: ref(atelierDiscoveryFixture),
      loading: ref(false), editable: ref(true), conditionsDuCahier: liste,
      cahierId: { value: 'c-modele' }, synchroniserConditions: synchroniser,
    }
    const docInitial = { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Texte' }] }] }
    const doc = ref<unknown>(docInitial)
    const emis: Array<{ attrs?: Record<string, unknown> }> = []
    const Harness = defineComponent({
      components: { DocumentEditor },
      setup() { return { doc } },
      methods: { surMiseAJour(valeur: unknown) { emis.push(valeur as { attrs?: Record<string, unknown> }); doc.value = valeur } },
      template: '<DocumentEditor ref="ed" :model-value="doc" :editable="true" @update:modelValue="surMiseAJour" />',
    })
    const wrapper = mount(Harness, {
      global: {
        provide: {
          cahierFigureContext: ctx,
          regleModeleCourante: regleModeleRef,
        },
        stubs: { teleport: true },
      },
    })
    for (let i = 0; i < 6; i++) { await nextTick(); await new Promise((r) => setTimeout(r, 0)) }
    const vm = wrapper.findComponent(DocumentEditor).vm as unknown as {
      appliquerConditionsEtRegle: (liste: ListeConditionsCahier, regle: string | null, regleModele?: string | null) => void
      editor: { commands: { undo: () => void } }
    }
    vm.appliquerConditionsEtRegle(LISTE_NIVEAU_REGION, null, 'A')
    for (let i = 0; i < 4; i++) { await nextTick(); await new Promise((r) => setTimeout(r, 0)) }
    expect(synchroniser.mock.calls.at(-1)).toEqual([LISTE_NIVEAU_REGION, null, 'A'])

    vm.editor.commands.undo()
    for (let i = 0; i < 4; i++) { await nextTick(); await new Promise((r) => setTimeout(r, 0)) }
    expect(synchroniser.mock.calls.at(-1)?.[2]).toBeNull()
    for (const docEmis of emis) {
      expect(docEmis.attrs?.regleModele).toBeUndefined()
      expect(docEmis.attrs?.conditions).toBeUndefined()
    }
    wrapper.unmount()
  })
})

/* ------------------------------------------------------------- Atelier intégré */

class ResizeObserverMock { observe() {} unobserve() {} disconnect() {} }

let wrappers: Array<{ unmount: () => void }> = []

async function stabiliser(wrapper: { vm: { $nextTick: () => Promise<void> } }): Promise<void> {
  for (let i = 0; i < 10; i++) { await flushPromises(); await wrapper.vm.$nextTick() }
}

async function attendreQue(condition: () => boolean, tours = 60): Promise<void> {
  for (let i = 0; i < tours; i++) {
    await flushPromises()
    if (condition()) return
    await new Promise((r) => setTimeout(r, 60))
  }
  // Revue round 7 : un timeout qui ne lève pas laisse passer les assertions
  // suivantes à vide — l'attente doit échouer franchement.
  if (!condition()) throw new Error(`attendreQue : condition non remplie après ${tours} tours`)
}

/** Le Cahier stocké sous `id`, ou l'échec nommé (jamais d'assertion `!`). */
function cahierStockeOuErreur(store: ReturnType<typeof createDeviceCahierStore>, id: string): Cahier {
  const cahier = store.load(id)
  if (!cahier) throw new Error(`Cahier stocké introuvable : ${id}`)
  return cahier
}

async function monterAtelier(cahier: Cahier) {
  createDeviceCahierStore(window.localStorage).save(cahier)
  const router = createRouter({ history: createMemoryHistory(), routes })
  await router.push('/atelier#' + await encodeCahierFragment(cahier))
  await router.isReady()
  const Hote = defineComponent({ setup() { return () => h(AtelierView) } })
  const wrapper = mount(Hote, { global: { plugins: [router] } })
  wrappers.push(wrapper)
  await stabiliser(wrapper)
  return wrapper
}

function cahierAtelier(extra: Partial<Cahier> = {}): Cahier {
  return {
    schemaVersion: CAHIER_SCHEMA_VERSION,
    id: 'c-modele-ui',
    title: 'Modèle UI',
    territoire: { type: 'commune', id: '22001', nom: 'Commune A' },
    pages: [pageP1()],
    ...extra,
  } as Cahier
}

beforeEach(() => {
  wrappers = []
  vi.stubGlobal('ResizeObserver', ResizeObserverMock)
  window.localStorage.clear()
})

afterEach(async () => {
  for (const w of wrappers.splice(0)) { try { w.unmount() } catch { /* déjà démonté */ } }
  await flushPromises()
  vi.unstubAllGlobals()
  window.localStorage.clear()
})

describe('règle de Modèle — Atelier intégré (événements utilisateur)', () => {
  it('Modèle Région sur une commune : bandeau visible, étiquette présente, pages toujours éditables', async () => {
    vi.stubGlobal('fetch', creerApiV2Fixture({ reference: atelierReferenceFixture, ressources: [] }))
    const wrapper = await monterAtelier(cahierAtelier({ regle: 'A', conditions: LISTE_NIVEAU_REGION }))
    await attendreQue(() => wrapper.text().includes(REGLE_MODELE_BANDEAU_ATELIER_TEXT))
    expect(wrapper.text()).toContain(REGLE_MODELE_BANDEAU_ATELIER_TEXT)
    expect(wrapper.get('[data-regle-modele-ouvrir]').text()).toContain('S’applique si : Région')
    // Le bandeau ne retire rien : la Page reste là, en Modifier comme en Aperçu.
    expect(wrapper.find('[data-page="p1"]').exists()).toBe(true)
  })

  it('création complète au clic : + Nouvelle condition bornée, expression, Appliquer, bandeau ; rechargement ; Annuler retire tout', { timeout: 60_000 }, async () => {
    vi.stubGlobal('fetch', creerApiV2Fixture({
      reference: atelierReferenceFixture,
      ressources: [{
        id: 'population', unit: 'hab.', composable: true,
        parNiveau: { commune: [['22001', 5_000], ['22002', 30_000], ['29001', 25_000]] },
      }],
    }))
    const wrapper = await monterAtelier(cahierAtelier())
    expect(wrapper.get('[data-regle-modele-ouvrir]').text()).toBe('S’applique si…')
    await wrapper.get('[data-regle-modele-ouvrir]').trigger('click')
    await stabiliser(wrapper)
    await wrapper.get('[data-filtre-ajouter-condition]').trigger('click')
    await stabiliser(wrapper)
    await wrapper.get('[data-filtre-choix-cellule="population"]').trigger('click')
    await attendreQue(() => wrapper.find('[data-filtre-borne-min]').exists())
    expect(wrapper.text()).toContain('Choisissez un seuil')
    const borneMin = wrapper.get('[data-filtre-borne-min]') as never as { element: HTMLInputElement }
    borneMin.element.value = '20000'
    await wrapper.get('[data-filtre-borne-min]').trigger('change')
    await stabiliser(wrapper)
    await wrapper.get('[data-filtre-expression]').setValue('A')
    await stabiliser(wrapper)
    expect((wrapper.get('[data-regle-appliquer]').element as HTMLButtonElement).disabled).toBe(false)
    await wrapper.get('[data-regle-appliquer]').trigger('click')
    await attendreQue(() => wrapper.text().includes(REGLE_MODELE_BANDEAU_ATELIER_TEXT))
    expect(wrapper.get('[data-regle-modele-ouvrir]').text()).toContain('S’applique si')

    // Persistance appareil (fragment et stockage de l’appareil portent la Règle).
    const store = createDeviceCahierStore(window.localStorage)
    await attendreQue(() => store.load('c-modele-ui')?.regle === 'A')
    const entreeA = cahierStockeOuErreur(store, 'c-modele-ui').conditions?.entrees.A
    if (!entreeA) throw new Error('Condition A stockée introuvable après Appliquer')
    expect(entreeA.condition.kind).toBe('valeur')

    // Annuler (boîte à outils, même chemin que Ctrl+Z), dans CETTE session
    // d’édition : un pas retire Règle et liste, et le Cahier au repos suit.
    await attendreQue(() => Boolean(wrapper.findAll('button').find((b) => b.attributes('title') === 'Annuler' && !(b.element as HTMLButtonElement).disabled)))
    const boutonAnnuler = wrapper.findAll('button').find((b) => b.attributes('title') === 'Annuler' && !(b.element as HTMLButtonElement).disabled)!
    await boutonAnnuler.trigger('click')
    await attendreQue(() => wrapper.get('[data-regle-modele-ouvrir]').text() === 'S’applique si…')
    expect(wrapper.text()).not.toContain(REGLE_MODELE_BANDEAU_ATELIER_TEXT)

    // Rechargement : l’annulation a persisté (aucune Règle, aucune Condition).
    await attendreQue(() => store.load('c-modele-ui')?.regle === undefined)
    const reluApresAnnulation = cahierStockeOuErreur(store, 'c-modele-ui')
    expect(reluApresAnnulation.conditions?.entrees.A).toBeUndefined()
    wrapper.unmount()
    wrappers = wrappers.filter((w) => w !== wrapper)
    const recharge = await monterAtelier(reluApresAnnulation)
    expect(recharge.get('[data-regle-modele-ouvrir]').text()).toBe('S’applique si…')
    expect(recharge.text()).not.toContain(REGLE_MODELE_BANDEAU_ATELIER_TEXT)
  })

  it('étiquette de Page : « S’applique si » près du titre ouvre le même éditeur et Appliquer masque en Aperçu', async () => {
    vi.stubGlobal('fetch', creerApiV2Fixture({ reference: atelierReferenceFixture, ressources: [] }))
    const wrapper = await monterAtelier(cahierAtelier({ conditions: LISTE_NIVEAU_REGION }))
    const declencheurPage = wrapper.get('[data-page="p1"] [data-conditions-page-ouvrir]')
    expect(declencheurPage.text()).toBe('S’applique si…')
    await declencheurPage.trigger('click')
    await stabiliser(wrapper)
    await wrapper.get('[data-filtre-expression]').setValue('A')
    await wrapper.get('[data-conditions-page-appliquer]').trigger('click')
    await stabiliser(wrapper)
    // Modifier : page estompée avec sa Règle verbalisée.
    expect(wrapper.find('[data-page="p1"]').classes()).toContain('atelier-page--estompee-regle')
    expect(wrapper.find('[data-page="p1"]').text()).toContain('S’applique si : Région')
    // Aperçu : absente.
    const apercu = wrapper.findAll('button').find((b) => b.text().includes('Aperçu'))
    await apercu!.trigger('click')
    await stabiliser(wrapper)
    expect(wrapper.text()).toContain('Aucune page ne s’applique à ce territoire.')
  })
})

/* ------------------------------------------------------------- Cahier publié */

async function monterPublie(cahier: Cahier, fetchBase: (url: string) => Promise<Response>) {
  const identite = await identiteContenu(cahier)
  vi.stubGlobal('fetch', async (url: unknown) => {
    const chaine = String(url)
    if (chaine.includes(`/cahiers/${identite}.json`)) {
      return new Response(JSON.stringify(cahier), { status: 200, headers: { 'content-type': 'application/json' } })
    }
    return fetchBase(chaine)
  })
  const router = createRouter({ history: createMemoryHistory(), routes })
  await router.push(`/cahiers/${identite}`)
  await router.isReady()
  const wrapper = mount(CahierPublieView, { props: { identite }, global: { plugins: [router] } })
  wrappers.push(wrapper)
  await attendreQue(() => wrapper.text().includes('Modèle publié') && !wrapper.text().includes('Chargement du cahier'))
  return wrapper
}

function publieModele(extra: Partial<Cahier>): Cahier {
  const resultat = parseCahier({
    schemaVersion: CAHIER_SCHEMA_VERSION,
    id: 'c-publie-modele',
    title: 'Modèle publié',
    territoire: { type: 'commune', id: '22001', nom: 'Commune A' },
    pages: [{ id: 'p1', title: 'Page publiée', document: { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Contenu publié' }] }] } }],
    ...extra,
  })
  if (!resultat.ok) throw new Error('fixture invalide')
  return resultat.cahier
}

describe('règle de Modèle — Cahier publié ouvert directement (UI)', () => {
  it('Règle Non : le message remplace les Pages ; Règle Oui : les Pages paraissent', async () => {
    const baseNon = creerApiV2Fixture({ reference: atelierReferenceFixture, ressources: [] }) as (url: string) => Promise<Response>
    const non = await monterPublie(publieModele({ regle: 'A', conditions: LISTE_NIVEAU_REGION }), baseNon)
    await attendreQue(() => non.text().includes(REGLE_MODELE_PUBLIE_TEXT))
    expect(non.text()).toContain(REGLE_MODELE_PUBLIE_TEXT)
    expect(non.text()).not.toContain('Contenu publié')
    non.unmount()

    const oui = await monterPublie(publieModele({
      regle: 'A',
      conditions: { entrees: { A: { condition: { kind: 'niveau', niveaux: ['commune'] } } }, allouees: 1 },
    }), baseNon)
    await attendreQue(() => oui.text().includes('Contenu publié'))
    expect(oui.text()).not.toContain(REGLE_MODELE_PUBLIE_TEXT)
    expect(oui.text()).toContain('Contenu publié')
  })

  it('lecture de la Règle encore en vol : aucun message, les Pages gardent leur place ; Non réglé : le message arrive', { timeout: 30_000 }, async () => {
    const base = creerApiV2Fixture({
      reference: atelierReferenceFixture,
      ressources: [{
        id: 'population', unit: 'hab.', composable: true,
        parNiveau: { commune: [['22001', 5_000], ['22002', 30_000]] },
      }],
    }) as (url: string) => Promise<Response>
    const enAttente: Array<{ url: string; resoudre: (reponse: Response) => void }> = []
    const fetchDiffere = (url: string): Promise<Response> => {
      if (url.startsWith('/api/v2/values/population')) {
        return new Promise<Response>((resoudre) => { enAttente.push({ url, resoudre }) })
      }
      return base(url)
    }
    const liste: ListeConditionsCahier = {
      entrees: {
        A: { condition: { kind: 'valeur', cellule: { resource: 'population', coordinates: {} }, niveauMesure: 'commune', condition: { kind: 'au-moins', valeur: 20_000 } } },
      },
      allouees: 1,
    }
    const wrapper = await monterPublie(publieModele({ regle: 'A', conditions: liste }), fetchDiffere)
    await attendreQue(() => enAttente.length > 0)
    expect(wrapper.text()).not.toContain(REGLE_MODELE_PUBLIE_TEXT)
    expect(wrapper.text()).toContain('Contenu publié')

    for (const attente of enAttente.splice(0)) attente.resoudre(await base(attente.url))
    await attendreQue(() => wrapper.text().includes(REGLE_MODELE_PUBLIE_TEXT))
    expect(wrapper.text()).not.toContain('Contenu publié')
  })
})

/* ------------------------------------------- retrait / annulation (revue #1677) */

const LISTE_POP_20K: ListeConditionsCahier = {
  entrees: {
    A: { condition: { kind: 'valeur', cellule: { resource: 'population', coordinates: {} }, niveauMesure: 'commune', condition: { kind: 'au-moins', valeur: 20_000 } } },
  },
  allouees: 1,
}

describe('règle de Modèle — retrait et annulation seuls, liste inchangée (Atelier intégré)', () => {
  it('« Retirer la règle de ce modèle » sans toucher la liste : plus de Règle en stockage, après rechargement aussi', async () => {
    vi.stubGlobal('fetch', creerApiV2Fixture({ reference: atelierReferenceFixture, ressources: [] }))
    const wrapper = await monterAtelier(cahierAtelier({ regle: 'A', conditions: LISTE_NIVEAU_REGION }))
    await wrapper.get('[data-regle-modele-ouvrir]').trigger('click')
    await stabiliser(wrapper)
    await wrapper.get('[data-regle-modele-retirer]').trigger('click')
    const store = createDeviceCahierStore(window.localStorage)
    await attendreQue(() => store.load('c-modele-ui')?.regle === undefined)
    // La liste, elle, n’a pas bougé : seule la Règle a disparu.
    expect(cahierStockeOuErreur(store, 'c-modele-ui').conditions).toEqual(LISTE_NIVEAU_REGION)
    expect(wrapper.get('[data-regle-modele-ouvrir]').text()).toBe('S’applique si…')
    const relu = cahierStockeOuErreur(store, 'c-modele-ui')
    wrapper.unmount()
    wrappers = wrappers.filter((w) => w !== wrapper)
    const recharge = await monterAtelier(relu)
    expect(recharge.get('[data-regle-modele-ouvrir]').text()).toBe('S’applique si…')
    expect(recharge.text()).not.toContain(REGLE_MODELE_BANDEAU_ATELIER_TEXT)
  })

  it('expression vidée puis Appliquer : plus de Règle en stockage', async () => {
    vi.stubGlobal('fetch', creerApiV2Fixture({ reference: atelierReferenceFixture, ressources: [] }))
    const wrapper = await monterAtelier(cahierAtelier({ regle: 'A', conditions: LISTE_NIVEAU_REGION }))
    await wrapper.get('[data-regle-modele-ouvrir]').trigger('click')
    await stabiliser(wrapper)
    await wrapper.get('[data-filtre-expression]').setValue('')
    await wrapper.get('[data-regle-appliquer]').trigger('click')
    const store = createDeviceCahierStore(window.localStorage)
    await attendreQue(() => store.load('c-modele-ui')?.regle === undefined)
    expect(wrapper.get('[data-regle-modele-ouvrir]').text()).toBe('S’applique si…')
  })

  it('Ctrl+Z (boîte à outils) d’un retrait seul : la Règle précédente revient et se stocke', async () => {
    vi.stubGlobal('fetch', creerApiV2Fixture({ reference: atelierReferenceFixture, ressources: [] }))
    const wrapper = await monterAtelier(cahierAtelier({ regle: 'A', conditions: LISTE_NIVEAU_REGION }))
    await wrapper.get('[data-regle-modele-ouvrir]').trigger('click')
    await stabiliser(wrapper)
    await wrapper.get('[data-regle-modele-retirer]').trigger('click')
    const store = createDeviceCahierStore(window.localStorage)
    await attendreQue(() => store.load('c-modele-ui')?.regle === undefined)
    await attendreQue(() => Boolean(wrapper.findAll('button').find((b) => b.attributes('title') === 'Annuler' && !(b.element as HTMLButtonElement).disabled)))
    const boutonAnnuler = wrapper.findAll('button').find((b) => b.attributes('title') === 'Annuler' && !(b.element as HTMLButtonElement).disabled)!
    await boutonAnnuler.trigger('click')
    await attendreQue(() => store.load('c-modele-ui')?.regle === 'A')
    expect(wrapper.get('[data-regle-modele-ouvrir]').text()).toContain('S’applique si : Région')
    await attendreQue(() => wrapper.text().includes(REGLE_MODELE_BANDEAU_ATELIER_TEXT))
  })
})

/* --------------------------------------- échec de lecture de la Règle (revue #1677) */

describe('règle de Modèle — échec de lecture : ni bandeau ni message Non, erreur et Réessayer', () => {
  const basePop = () => creerApiV2Fixture({
    reference: atelierReferenceFixture,
    ressources: [{
      id: 'population', unit: 'hab.', composable: true,
      parNiveau: { commune: [['22001', 5_000], ['22002', 30_000], ['29001', 25_000]] },
    }],
  })

  it('Atelier : la lecture de la Règle bloquée en 503 montre l’échec et Réessayer, jamais le bandeau ; débloquée, Non revient', { timeout: 60_000 }, async () => {
    const base = basePop()
    let bloque = true
    const fetchBloque = (async (url: unknown) => {
      if (bloque && String(url).startsWith('/api/v2/values/population')) {
        return new Response(JSON.stringify({ detail: 'boom' }), { status: 503, headers: { 'content-type': 'application/json' } })
      }
      return base(String(url))
    }) as never
    vi.stubGlobal('fetch', fetchBloque)
    const wrapper = await monterAtelier(cahierAtelier({ regle: 'A', conditions: LISTE_POP_20K }))
    await attendreQue(() => wrapper.text().includes(EVALUATION_REGLE_MODELE_ECHEC_TEXT))
    expect(wrapper.text()).not.toContain(REGLE_MODELE_BANDEAU_ATELIER_TEXT)
    const zoneModele = wrapper.get('.atelier-regle-modele')
    expect(zoneModele.text()).toContain(EVALUATION_REGLE_MODELE_ECHEC_TEXT)
    expect(zoneModele.findAll('button').some((b) => b.text().includes(FIGURE_RETENTER_LABEL))).toBe(true)

    bloque = false
    const bouton = zoneModele.findAll('button').find((b) => b.text().includes(FIGURE_RETENTER_LABEL))!
    await bouton.trigger('click')
    await attendreQue(() => wrapper.text().includes(REGLE_MODELE_BANDEAU_ATELIER_TEXT))
  })

  it('Cahier publié : la lecture bloquée montre l’échec et Réessayer, jamais « Ce modèle ne s’applique pas » ; débloquée, le message Non arrive', { timeout: 60_000 }, async () => {
    const base = basePop() as (url: string) => Promise<Response>
    let bloque = true
    const fetchPublie = async (url: string): Promise<Response> => {
      if (bloque && url.startsWith('/api/v2/values/population')) {
        return new Response(JSON.stringify({ detail: 'boom' }), { status: 503, headers: { 'content-type': 'application/json' } })
      }
      return base(url)
    }
    const wrapper = await monterPublie(publieModele({ regle: 'A', conditions: LISTE_POP_20K }), fetchPublie)
    await attendreQue(() => wrapper.text().includes(EVALUATION_REGLE_MODELE_ECHEC_TEXT))
    expect(wrapper.text()).not.toContain(REGLE_MODELE_PUBLIE_TEXT)
    expect(wrapper.findAll('button').some((b) => b.text().includes(FIGURE_RETENTER_LABEL))).toBe(true)

    bloque = false
    const bouton = wrapper.findAll('button').find((b) => b.text().includes(FIGURE_RETENTER_LABEL))!
    await bouton.trigger('click')
    await attendreQue(() => wrapper.text().includes(REGLE_MODELE_PUBLIE_TEXT))
    expect(wrapper.text()).not.toContain(EVALUATION_REGLE_MODELE_ECHEC_TEXT)
  })
})

/* ---------------------------------- Condition relative refusée au stockage (revue #1677) */

describe('règle — une Condition relative au territoire citée est refusée par le validateur fermé', () => {
  const LISTE_RELATIVE: ListeConditionsCahier = {
    entrees: {
      A: { condition: { kind: 'attribut', attribut: 'epci', niveauMesure: 'commune', valeurs: ['@territoire'] } },
    },
    allouees: 1,
  }

  it('Règle de Modèle citant la Condition relative : fichier refusé, chemin regle', () => {
    const resultat = parseCahier(cahierBrut({ regle: 'A', conditions: LISTE_RELATIVE }))
    expect(resultat.ok).toBe(false)
    if (resultat.ok) return
    expect(resultat.detail).toContain('regle')
    expect(resultat.detail).toContain(REGLE_CONDITION_RELATIVE_EXCLUE_TEXT)
  })

  it('Règle de Page citant la Condition relative : fichier refusé, chemin pages[0].regle', () => {
    const brut = cahierBrut({ conditions: LISTE_RELATIVE }) as { pages: Array<Record<string, unknown>> }
    brut.pages[0]!.regle = 'A'
    const resultat = parseCahier(brut)
    expect(resultat.ok).toBe(false)
    if (resultat.ok) return
    expect(resultat.detail).toContain('pages[0].regle')
  })

  it('la même Condition relative reste légitime dans la liste (un Filtre peut la citer)', () => {
    const resultat = parseCahier(cahierBrut({ conditions: LISTE_RELATIVE }))
    expect(resultat.ok).toBe(true)
  })
})

/* ---------------- Condition Territoire (#1665) dans les Règles : pas relative (intégration round 7) */

describe('Condition Territoire — jamais relative au sens de l’ADR-0060 décision 3', () => {
  const CONDITION_TERRITOIRE: ConditionTerritoire = { kind: 'territoire', territoires: [{ type: 'commune', territoire: '22001' }] }
  const LISTE_TERRITOIRE: ListeConditionsCahier = {
    entrees: { A: { condition: { ...CONDITION_TERRITOIRE } } },
    allouees: 1,
  }

  it('le prédicat unique ne la dit pas relative (identité propre, jamais « même que le territoire »)', () => {
    expect(conditionRelativeAuTerritoire({ ...CONDITION_TERRITOIRE })).toBe(false)
  })

  it('citée par la Règle de Modèle : fichier accepté par le validateur fermé', () => {
    const resultat = parseCahier(cahierBrut({ regle: 'A', conditions: LISTE_TERRITOIRE }))
    expect(resultat.ok).toBe(true)
  })

  it('le sélecteur du panneau l’offre, y compris pendant le chargement des métadonnées', async () => {
    const wrapper = mount(PanneauConditionsPage, {
      props: {
        portee: 'page',
        regle: null,
        territoire: territoireCommune,
        reference: [],
        cohorts: [],
        discovery: [],
        metadonneesEnChargement: true,
      },
    })
    await wrapper.get('[data-conditions-page-ouvrir]').trigger('click')
    await wrapper.get('[data-filtre-ajouter-condition]').trigger('click')
    expect(wrapper.find('[data-condition-kind="territoire"]').exists()).toBe(true)
    expect(wrapper.find('[data-metadonnees-chargement]').exists()).toBe(true)
  })

  it('Règle de Modèle = la lettre Territoire (commune 22001 dans la liste) : Oui, les Pages gardent leurs Règles', { timeout: 60_000 }, async () => {
    vi.stubGlobal('fetch', creerApiV2Fixture({ reference: atelierReferenceFixture, ressources: [] }))
    const liste: ListeConditionsCahier = {
      entrees: {
        A: { condition: { kind: 'niveau', niveaux: ['commune'] } },
        B: { condition: { kind: 'attribut', attribut: 'littoral', niveauMesure: 'commune', valeurs: ['C'] } },
        C: { condition: { ...CONDITION_TERRITOIRE } },
      },
      allouees: 3,
    }
    const pages: CahierPage[] = [
      { ...pageP1(), id: 'p1', title: 'Page une', regle: 'A ET B' },
      { ...pageP1(), id: 'p2', title: 'Page deux', regle: 'A ET NON B' },
    ]
    const wrapper = await monterAtelier(cahierAtelier({ regle: 'C', conditions: liste, pages }))
    await attendreQue(() => wrapper.find('[data-page="p1"]').exists())
    await stabiliser(wrapper)
    expect(wrapper.text()).not.toContain(REGLE_MODELE_BANDEAU_ATELIER_TEXT)
    expect(wrapper.find('[data-page="p1"]').classes()).not.toContain('atelier-page--estompee-regle')
    const lienP2 = wrapper.findAll('[data-sommaire-id="p2"] a').at(-1)
    if (!lienP2) throw new Error('Lien sommaire p2 introuvable')
    await lienP2.trigger('click')
    await stabiliser(wrapper)
    expect(wrapper.find('[data-page="p2"]').classes()).toContain('atelier-page--estompee-regle')
  })
})

/* ------------------------------- échec de la référence territoriale (revue round 2) */

describe('règle de Modèle — échec de la référence territoriale : l’échec prime sur Non, des deux côtés', () => {
  const fetchReferenceBloquee = (bloque: { valeur: boolean }) => {
    const base = creerApiV2Fixture({
      reference: atelierReferenceFixture,
      ressources: [{
        id: 'population', unit: 'hab.', composable: true,
        parNiveau: { commune: [['22001', 5_000], ['22002', 30_000], ['29001', 25_000]] },
      }],
    })
    return async (url: string): Promise<Response> => {
      if (bloque.valeur && url.startsWith('/api/v2/targets/')) {
        return new Response(JSON.stringify({ detail: 'boom' }), { status: 503, headers: { 'content-type': 'application/json' } })
      }
      return base(url)
    }
  }

  it('Cahier publié : référence bloquée → erreur de référence + Réessayer, jamais « Ce modèle ne s’applique pas » ; débloquée → verdict Non', { timeout: 60_000 }, async () => {
    const bloque = { valeur: true }
    const wrapper = await monterPublie(publieModele({ regle: 'A', conditions: LISTE_POP_20K }), fetchReferenceBloquee(bloque))
    await attendreQue(() => wrapper.text().includes(EVALUATION_REFERENCE_ECHEC_TEXT))
    await stabiliser(wrapper)
    await attendreQue(() => wrapper.text().includes(EVALUATION_REFERENCE_ECHEC_TEXT))
    await stabiliser(wrapper)
    expect(wrapper.text()).toContain(EVALUATION_REFERENCE_ECHEC_TEXT)
    expect(wrapper.text()).not.toContain(REGLE_MODELE_PUBLIE_TEXT)
    expect(wrapper.findAll('button').some((b) => b.text().includes(FIGURE_RETENTER_LABEL))).toBe(true)
    bloque.valeur = false
    const bouton = wrapper.findAll('button').find((b) => b.text().includes(FIGURE_RETENTER_LABEL))
    if (!bouton) throw new Error('Bouton Réessayer introuvable (Cahier publié)')
    await bouton.trigger('click')
    await attendreQue(() => wrapper.text().includes(REGLE_MODELE_PUBLIE_TEXT))
  })

  it('Atelier : référence bloquée → l’encadré d’en-tête montre l’échec de référence + Réessayer, jamais le bandeau Non ; débloquée → bandeau', { timeout: 60_000 }, async () => {
    const bloque = { valeur: true }
    vi.stubGlobal('fetch', fetchReferenceBloquee(bloque))
    const wrapper = await monterAtelier(cahierAtelier({ regle: 'A', conditions: LISTE_POP_20K }))
    const zone = wrapper.get('.atelier-regle-modele')
    await attendreQue(() => zone.text().includes(EVALUATION_REFERENCE_ECHEC_TEXT))
    await stabiliser(wrapper)
    await attendreQue(() => zone.text().includes(EVALUATION_REFERENCE_ECHEC_TEXT))
    await stabiliser(wrapper)
    expect(zone.text()).toContain(EVALUATION_REFERENCE_ECHEC_TEXT)
    expect(wrapper.text()).not.toContain(REGLE_MODELE_BANDEAU_ATELIER_TEXT)
    bloque.valeur = false
    const bouton = zone.findAll('button').find((b) => b.text().includes(FIGURE_RETENTER_LABEL))
    if (!bouton) throw new Error('Bouton Réessayer introuvable (encadré Atelier)')
    await bouton.trigger('click')
    await attendreQue(() => wrapper.text().includes(REGLE_MODELE_BANDEAU_ATELIER_TEXT))
  })
})

/* ----------------------- échec de Règle de Modèle affiché une seule fois (revue round 3) */

describe('règle de Modèle — échec affiché une fois même quand l’Aperçu est vide', () => {
  it('Aperçu sans Page applicable + échec de la Règle de Modèle : le message d’échec n’apparaît qu’une fois', { timeout: 60_000 }, async () => {
    const base = creerApiV2Fixture({
      reference: atelierReferenceFixture,
      ressources: [{
        id: 'population', unit: 'hab.', composable: true,
        parNiveau: { commune: [['22001', 5_000], ['22002', 30_000], ['29001', 25_000]] },
      }],
    })
    vi.stubGlobal('fetch', async (url: unknown) => {
      if (String(url).startsWith('/api/v2/values/population')) {
        return new Response(JSON.stringify({ detail: 'boom' }), { status: 503, headers: { 'content-type': 'application/json' } })
      }
      return base(String(url))
    })
    const liste: ListeConditionsCahier = {
      entrees: {
        A: { condition: { kind: 'niveau', niveaux: ['region'] } },
        B: { condition: { kind: 'valeur', cellule: { resource: 'population', coordinates: {} }, niveauMesure: 'commune', condition: { kind: 'au-moins', valeur: 20_000 } } },
      },
      allouees: 2,
    }
    const pageReglee = { ...pageP1(), regle: 'A' }
    const wrapper = await monterAtelier(cahierAtelier({ regle: 'B', conditions: liste, pages: [pageReglee] }))
    await attendreQue(() => wrapper.get('.atelier-regle-modele').text().includes(EVALUATION_REGLE_MODELE_ECHEC_TEXT))
    const apercu = wrapper.findAll('button').find((b) => b.text().includes('Aperçu'))
    if (!apercu) throw new Error('Bouton Aperçu introuvable')
    await apercu.trigger('click')
    await stabiliser(wrapper)
    await attendreQue(() => wrapper.text().includes('Aucune page ne s’applique'))
    await stabiliser(wrapper)
    const occurrences = wrapper.text().split(EVALUATION_REGLE_MODELE_ECHEC_TEXT).length - 1
    expect(occurrences).toBe(1)
  })
})

/* -------- sélecteur sans référence chargée : l’ouverture charge les métadonnées (revue rounds 6-7) */

describe('panneau de Règle — ouvrir le panneau déclenche le chargement référence/catalogue', () => {
  it('unité : l’ouverture appelle assurerMetadonnees (le seul seam), les deux portées', async () => {
    for (const portee of ['page', 'modele'] as const) {
      const assurerMetadonnees = vi.fn(async () => undefined)
      const wrapper = mount(PanneauConditionsPage, {
        props: {
          portee,
          regle: null,
          territoire: territoireCommune,
          reference: [],
          cohorts: [],
          discovery: [],
          assurerMetadonnees,
        },
      })
      await wrapper.get(portee === 'modele' ? '[data-regle-modele-ouvrir]' : '[data-conditions-page-ouvrir]').trigger('click')
      expect(assurerMetadonnees).toHaveBeenCalledTimes(1)
    }
  })

  it('Atelier intégré, Cahier neuf sans figure ni Règle : les Attributs apparaissent dans le sélecteur après ouverture', { timeout: 60_000 }, async () => {
    vi.stubGlobal('fetch', creerApiV2Fixture({ reference: atelierReferenceFixture, ressources: [] }))
    const cahierNeuf = cahierAtelier({
      conditions: LISTE_CONDITIONS_VIDE,
      pages: [{ ...pageP1(), id: 'p1', title: 'Page une' }],
    })
    const wrapper = await monterAtelier(cahierNeuf)
    await wrapper.get('[data-page="p1"] [data-conditions-page-ouvrir]').trigger('click')
    await stabiliser(wrapper)
    await wrapper.get('[data-filtre-ajouter-condition]').trigger('click')
    await attendreQue(() => wrapper.find('[data-filtre-choix-reference="littoral"]').exists())
    await stabiliser(wrapper)
    expect(wrapper.find('[data-condition-kind="niveau"]').exists()).toBe(true)
    expect(wrapper.find('[data-filtre-choix-reference="littoral"]').exists()).toBe(true)
    expect(wrapper.find('[data-filtre-choix-reference="epci"]').exists()).toBe(true)
  })
})

/* -------- états des métadonnées dans le sélecteur : jamais moins d'options en silence (revue round 7, DESIGN absence states) */

describe('sélecteur de Condition — métadonnées en chargement ou en échec visibles', () => {
  it('unité : en chargement, « Chargement… » puis les Attributs à l’arrivée', async () => {
    const wrapper = mount(PanneauConditionsPage, {
      props: {
        portee: 'page',
        regle: null,
        territoire: territoireCommune,
        reference: [],
        cohorts: [],
        discovery: [],
        metadonneesEnChargement: true,
      },
    })
    await wrapper.get('[data-conditions-page-ouvrir]').trigger('click')
    await wrapper.get('[data-filtre-ajouter-condition]').trigger('click')
    expect(wrapper.find('[data-metadonnees-chargement]').exists()).toBe(true)
    expect(wrapper.find('[data-metadonnees-chargement]').text()).toContain('Chargement…')
    expect(wrapper.find('[data-filtre-choix-reference="littoral"]').exists()).toBe(false)

    await wrapper.setProps({ metadonneesEnChargement: false, reference: atelierReferenceFixture })
    await flushPromises()
    expect(wrapper.find('[data-metadonnees-chargement]').exists()).toBe(false)
    expect(wrapper.find('[data-filtre-choix-reference="littoral"]').exists()).toBe(true)
  })

  it('unité : en échec, message + « Réessayer » qui retente, puis les Attributs', async () => {
    const reessayerMetadonnees = vi.fn()
    const wrapper = mount(PanneauConditionsPage, {
      props: {
        portee: 'page',
        regle: null,
        territoire: territoireCommune,
        reference: [],
        cohorts: [],
        discovery: [],
        erreurReference: EVALUATION_REFERENCE_ECHEC_TEXT,
        reessayerMetadonnees,
      },
    })
    await wrapper.get('[data-conditions-page-ouvrir]').trigger('click')
    await wrapper.get('[data-filtre-ajouter-condition]').trigger('click')
    expect(wrapper.find('[data-metadonnees-echec]').exists()).toBe(true)
    expect(wrapper.find('[data-metadonnees-echec]').text()).toContain(EVALUATION_REFERENCE_ECHEC_TEXT)
    await wrapper.get('[data-metadonnees-reessayer]').trigger('click')
    expect(reessayerMetadonnees).toHaveBeenCalledTimes(1)

    await wrapper.setProps({ erreurReference: null, reference: atelierReferenceFixture })
    await flushPromises()
    expect(wrapper.find('[data-metadonnees-echec]').exists()).toBe(false)
    expect(wrapper.find('[data-filtre-choix-reference="littoral"]').exists()).toBe(true)
  })

  it('Atelier intégré : référence retardée — « Chargement… » dans le sélecteur, puis les Attributs sans rouvrir', { timeout: 60_000 }, async () => {
    const fixture = creerApiV2Fixture({ reference: atelierReferenceFixture, ressources: [] })
    const porteReference: { liberer: (() => void) | null } = { liberer: null }
    const porte = new Promise<void>((resolve) => { porteReference.liberer = resolve })
    vi.stubGlobal('fetch', async (entree: string | URL | Request) => {
      if (String(entree).startsWith('/api/v2/targets/tous_territoires')) await porte
      return fixture(entree)
    })
    const cahierNeuf = cahierAtelier({
      conditions: LISTE_CONDITIONS_VIDE,
      pages: [{ ...pageP1(), id: 'p1', title: 'Page une' }],
    })
    const wrapper = await monterAtelier(cahierNeuf)
    await wrapper.get('[data-page="p1"] [data-conditions-page-ouvrir]').trigger('click')
    await stabiliser(wrapper)
    await wrapper.get('[data-filtre-ajouter-condition]').trigger('click')
    await attendreQue(() => wrapper.find('[data-metadonnees-chargement]').exists())
    expect(wrapper.find('[data-filtre-choix-reference="littoral"]').exists()).toBe(false)

    if (!porteReference.liberer) throw new Error('Porte de fixture de référence non armée')
    porteReference.liberer()
    await attendreQue(() => wrapper.find('[data-filtre-choix-reference="littoral"]').exists())
    await stabiliser(wrapper)
    expect(wrapper.find('[data-metadonnees-chargement]').exists()).toBe(false)
  })

  it('Atelier intégré : référence en échec — message + « Réessayer » dans le sélecteur, puis les Attributs', { timeout: 60_000 }, async () => {
    const fixture = creerApiV2Fixture({ reference: atelierReferenceFixture, ressources: [] })
    let tentativesReference = 0
    vi.stubGlobal('fetch', async (entree: string | URL | Request) => {
      if (String(entree).startsWith('/api/v2/targets/tous_territoires')) {
        tentativesReference += 1
        if (tentativesReference === 1) throw new TypeError('réseau indisponible (fixture)')
      }
      return fixture(entree)
    })
    const cahierNeuf = cahierAtelier({
      conditions: LISTE_CONDITIONS_VIDE,
      pages: [{ ...pageP1(), id: 'p1', title: 'Page une' }],
    })
    const wrapper = await monterAtelier(cahierNeuf)
    await wrapper.get('[data-page="p1"] [data-conditions-page-ouvrir]').trigger('click')
    await stabiliser(wrapper)
    await wrapper.get('[data-filtre-ajouter-condition]').trigger('click')
    await attendreQue(() => wrapper.find('[data-metadonnees-echec]').exists())
    expect(wrapper.find('[data-metadonnees-echec]').text()).toContain(EVALUATION_REFERENCE_ECHEC_TEXT)
    await wrapper.get('[data-metadonnees-reessayer]').trigger('click')
    await attendreQue(() => wrapper.find('[data-filtre-choix-reference="littoral"]').exists())
    await stabiliser(wrapper)
    expect(wrapper.find('[data-metadonnees-echec]').exists()).toBe(false)
    expect(tentativesReference).toBeGreaterThanOrEqual(2)
  })
})

/* --------------------- DetailCondition : une seule façon de proposer le relatif (revue round 3) */

describe('DetailCondition — l’offre relative se dit d’une seule façon', () => {
  const propsBase = {
    lettre: 'A',
    titreLigne: 'EPCI',
    modeDetail: 'categories' as const,
    attributKey: 'epci',
    reference: atelierReferenceFixture,
    niveau: 'commune' as const,
    niveauxOptions: ['commune' as const],
    valeurs: ['@territoire'],
    territoireFocal: territoireCommune,
  }

  it('Filtre (défaut) : l’entrée relative est proposée et cochée pour une Condition relative', () => {
    const wrapper = mount(DetailCondition, { props: propsBase })
    const caseRelative = wrapper.get('[data-filtre-categorie="@territoire"]')
    expect((caseRelative.element as HTMLInputElement).checked).toBe(true)
  })

  it('Règle (proposerRelatif=false) : l’entrée relative n’est jamais proposée', () => {
    const wrapper = mount(DetailCondition, { props: { ...propsBase, proposerRelatif: false } })
    expect(wrapper.find('[data-filtre-categorie="@territoire"]').exists()).toBe(false)
  })
})

/* ----------------- scénario propriétaire : Règles de Page + Règle de Modèle (revue round 5) */

describe('règle de Modèle — scénario propriétaire : deux Règles de Page puis une Règle de Modèle Niveau commune', () => {
  const LISTE_PROPRIO: ListeConditionsCahier = {
    entrees: {
      A: { condition: { kind: 'niveau', niveaux: ['commune'] } },
      B: { condition: { kind: 'attribut', attribut: 'littoral', niveauMesure: 'commune', valeurs: ['C'] } },
    },
    allouees: 2,
  }
  const pagesProprio = (): CahierPage[] => [
    { ...pageP1(), id: 'p1', title: 'Page grands centres', regle: 'A ET B' },
    { ...pageP1(), id: 'p2', title: 'Page hors grands centres', regle: 'A ET NON B' },
  ]

  async function allerPage(wrapper: Awaited<ReturnType<typeof monterAtelier>>, id: string) {
    const vers = wrapper.findAll(`[data-sommaire-id="${id}"] a`)
    const lien = vers.at(-1)
    if (!lien) throw new Error(`Lien sommaire introuvable : ${id}`)
    await lien.trigger('click')
    await stabiliser(wrapper)
  }

  it('après ajout de la Règle de Modèle (Niveau commune, Oui), chaque Page garde l’état de SA Règle', { timeout: 60_000 }, async () => {
    vi.stubGlobal('fetch', creerApiV2Fixture({ reference: atelierReferenceFixture, ressources: [] }))
    const wrapper = await monterAtelier(cahierAtelier({ conditions: LISTE_PROPRIO, pages: pagesProprio() }))
    // Avant la Règle de Modèle : p1 (A ET B, commune littorale) visible, p2 (A ET NON B) estompée.
    expect(wrapper.find('[data-page="p1"]').classes()).not.toContain('atelier-page--estompee-regle')
    await allerPage(wrapper, 'p2')
    expect(wrapper.find('[data-page="p2"]').classes()).toContain('atelier-page--estompee-regle')

    // Ajout de la Règle de Modèle par l’en-tête, affiché sur la Page 2 : Condition Niveau = Commune (C), expression « C ».
    await wrapper.get('[data-regle-modele-ouvrir]').trigger('click')
    await stabiliser(wrapper)
    await wrapper.get('[data-filtre-ajouter-condition]').trigger('click')
    await stabiliser(wrapper)
    await wrapper.get('[data-condition-kind="niveau"]').trigger('click')
    await stabiliser(wrapper)
    await wrapper.get('[data-filtre-expression]').setValue('C')
    await wrapper.get('[data-regle-appliquer]').trigger('click')
    const store = createDeviceCahierStore(window.localStorage)
    await attendreQue(() => store.load('c-modele-ui')?.regle === 'C')
    await stabiliser(wrapper)

    const stocke = cahierStockeOuErreur(store, 'c-modele-ui')
    expect(Object.keys(stocke.conditions?.entrees ?? {}).sort()).toEqual(['A', 'B', 'C'])
    expect(stocke.pages.find((p) => p.id === 'p1')?.regle).toBe('A ET B')
    expect(stocke.pages.find((p) => p.id === 'p2')?.regle).toBe('A ET NON B')
    expect(wrapper.text()).not.toContain(REGLE_MODELE_BANDEAU_ATELIER_TEXT)

    // Comportement attendu : RIEN ne change pour les Pages (la Règle de Modèle est Oui).
    expect(wrapper.find('[data-page="p2"]').classes()).toContain('atelier-page--estompee-regle')
    await allerPage(wrapper, 'p1')
    expect(wrapper.find('[data-page="p1"]').classes()).not.toContain('atelier-page--estompee-regle')
  })

  it('expression du Modèle = lettre Niveau existante (aucune Condition créée) : les Pages gardent leurs Règles', { timeout: 60_000 }, async () => {
    vi.stubGlobal('fetch', creerApiV2Fixture({ reference: atelierReferenceFixture, ressources: [] }))
    const wrapper = await monterAtelier(cahierAtelier({ conditions: LISTE_PROPRIO, pages: pagesProprio() }))
    await wrapper.get('[data-regle-modele-ouvrir]').trigger('click')
    await stabiliser(wrapper)
    await wrapper.get('[data-filtre-expression]').setValue('A')
    await wrapper.get('[data-regle-appliquer]').trigger('click')
    const store = createDeviceCahierStore(window.localStorage)
    await attendreQue(() => store.load('c-modele-ui')?.regle === 'A')
    await stabiliser(wrapper)
    const stocke = cahierStockeOuErreur(store, 'c-modele-ui')
    expect(Object.keys(stocke.conditions?.entrees ?? {}).sort()).toEqual(['A', 'B'])
    expect(stocke.pages.find((p) => p.id === 'p1')?.regle).toBe('A ET B')
    expect(stocke.pages.find((p) => p.id === 'p2')?.regle).toBe('A ET NON B')
    expect(wrapper.find('[data-page="p1"]').classes()).not.toContain('atelier-page--estompee-regle')
    await allerPage(wrapper, 'p2')
    expect(wrapper.find('[data-page="p2"]').classes()).toContain('atelier-page--estompee-regle')
  })

  it('scénario exact : Règles de Page appliquées par le panneau dans la session, puis Règle de Modèle par l’en-tête', { timeout: 60_000 }, async () => {
    vi.stubGlobal('fetch', creerApiV2Fixture({ reference: atelierReferenceFixture, ressources: [] }))
    const pagesNues = pagesProprio().map(({ regle: _regle, ...sansRegle }) => sansRegle)
    const wrapper = await monterAtelier(cahierAtelier({ conditions: LISTE_PROPRIO, pages: pagesNues }))

    // Page 1 : « A ET B » par son panneau.
    await wrapper.get('[data-page="p1"] [data-conditions-page-ouvrir]').trigger('click')
    await stabiliser(wrapper)
    await wrapper.get('[data-filtre-expression]').setValue('A ET B')
    await wrapper.get('[data-conditions-page-appliquer]').trigger('click')
    await stabiliser(wrapper)
    // Page 2 : « A ET NON B » par son panneau.
    await allerPage(wrapper, 'p2')
    await wrapper.get('[data-page="p2"] [data-conditions-page-ouvrir]').trigger('click')
    await stabiliser(wrapper)
    await wrapper.get('[data-filtre-expression]').setValue('A ET NON B')
    await wrapper.get('[data-conditions-page-appliquer]').trigger('click')
    await stabiliser(wrapper)
    const store = createDeviceCahierStore(window.localStorage)
    await attendreQue(() => store.load('c-modele-ui')?.pages.find((p) => p.id === 'p2')?.regle === 'A ET NON B')
    expect(wrapper.find('[data-page="p2"]').classes()).toContain('atelier-page--estompee-regle')
    await allerPage(wrapper, 'p1')
    expect(wrapper.find('[data-page="p1"]').classes()).not.toContain('atelier-page--estompee-regle')

    // Puis la Règle de Modèle par l’en-tête : Nouvelle condition Niveau (= C), expression « C ».
    await wrapper.get('[data-regle-modele-ouvrir]').trigger('click')
    await stabiliser(wrapper)
    await wrapper.get('[data-filtre-ajouter-condition]').trigger('click')
    await stabiliser(wrapper)
    await wrapper.get('[data-condition-kind="niveau"]').trigger('click')
    await stabiliser(wrapper)
    await wrapper.get('[data-filtre-expression]').setValue('C')
    await wrapper.get('[data-regle-appliquer]').trigger('click')
    await attendreQue(() => store.load('c-modele-ui')?.regle === 'C')
    await stabiliser(wrapper)

    const stocke = cahierStockeOuErreur(store, 'c-modele-ui')
    expect(Object.keys(stocke.conditions?.entrees ?? {}).sort()).toEqual(['A', 'B', 'C'])
    expect(stocke.pages.find((p) => p.id === 'p1')?.regle).toBe('A ET B')
    expect(stocke.pages.find((p) => p.id === 'p2')?.regle).toBe('A ET NON B')
    expect(wrapper.find('[data-page="p1"]').classes()).not.toContain('atelier-page--estompee-regle')
    await allerPage(wrapper, 'p2')
    expect(wrapper.find('[data-page="p2"]').classes()).toContain('atelier-page--estompee-regle')
  })

  it('depuis zéro : conditions créées dans les panneaux de Page, puis Règle de Modèle — les Pages gardent leurs Règles', { timeout: 60_000 }, async () => {
    vi.stubGlobal('fetch', creerApiV2Fixture({ reference: atelierReferenceFixture, ressources: [] }))
    const pagesNues = pagesProprio().map(({ regle: _regle, ...sansRegle }) => sansRegle)
    const wrapper = await monterAtelier(cahierAtelier({ pages: pagesNues }))
    // Ouverture du sélecteur de territoire : charge la référence (comme en direct).
    await wrapper.get('[data-territoire-declencheur]').trigger('click')
    await stabiliser(wrapper)
    const itemCommune = wrapper.findAll('button').filter((b) => b.text().includes('Commune A')).at(-1)
    if (!itemCommune) throw new Error('Territoire Commune A introuvable dans le menu')
    await itemCommune.trigger('click')
    await stabiliser(wrapper)

    // Page 1 : créer A (Niveau commune) et B (littoral C) dans le panneau, expression « A ET B ».
    await wrapper.get('[data-page="p1"] [data-conditions-page-ouvrir]').trigger('click')
    await stabiliser(wrapper)
    await wrapper.get('[data-filtre-ajouter-condition]').trigger('click')
    await stabiliser(wrapper)
    await wrapper.get('[data-condition-kind="niveau"]').trigger('click')
    await stabiliser(wrapper)
    await wrapper.get('[data-filtre-ajouter-condition]').trigger('click')
    await stabiliser(wrapper)
    await wrapper.get('[data-filtre-choix-reference="littoral"]').trigger('click')
    await stabiliser(wrapper)
    await wrapper.get('[data-filtre-categorie="C"]').setValue(true)
    await stabiliser(wrapper)
    await wrapper.get('[data-filtre-expression]').setValue('A ET B')
    await wrapper.get('[data-conditions-page-appliquer]').trigger('click')
    await stabiliser(wrapper)
    const storeP1 = createDeviceCahierStore(window.localStorage)
    await attendreQue(() => storeP1.load('c-modele-ui')?.pages.find((p) => p.id === 'p1')?.regle === 'A ET B')
    expect(storeP1.load('c-modele-ui')?.pages.find((p) => p.id === 'p1')?.regle).toBe('A ET B')

    // Page 2 : « A ET NON B » avec les mêmes lettres.
    await allerPage(wrapper, 'p2')
    await wrapper.get('[data-page="p2"] [data-conditions-page-ouvrir]').trigger('click')
    await stabiliser(wrapper)
    await wrapper.get('[data-filtre-expression]').setValue('A ET NON B')
    await wrapper.get('[data-conditions-page-appliquer]').trigger('click')
    await stabiliser(wrapper)
    const store = createDeviceCahierStore(window.localStorage)
    await attendreQue(() => store.load('c-modele-ui')?.pages.find((p) => p.id === 'p2')?.regle === 'A ET NON B')
    expect(wrapper.find('[data-page="p2"]').classes()).toContain('atelier-page--estompee-regle')

    // Règle de Modèle par l’en-tête, toujours affiché sur la Page 2 : nouvelle Condition Niveau commune (C), expression « C ».
    await wrapper.get('[data-regle-modele-ouvrir]').trigger('click')
    await stabiliser(wrapper)
    await wrapper.get('[data-filtre-ajouter-condition]').trigger('click')
    await stabiliser(wrapper)
    await wrapper.get('[data-condition-kind="niveau"]').trigger('click')
    await stabiliser(wrapper)
    await wrapper.get('[data-filtre-expression]').setValue('C')
    await wrapper.get('[data-regle-appliquer]').trigger('click')
    await attendreQue(() => store.load('c-modele-ui')?.regle === 'C')
    await stabiliser(wrapper)

    const stocke = cahierStockeOuErreur(store, 'c-modele-ui')
    expect(Object.keys(stocke.conditions?.entrees ?? {}).sort()).toEqual(['A', 'B', 'C'])
    expect(stocke.pages.find((p) => p.id === 'p1')?.regle).toBe('A ET B')
    expect(stocke.pages.find((p) => p.id === 'p2')?.regle).toBe('A ET NON B')
    expect(wrapper.find('[data-page="p2"]').classes()).toContain('atelier-page--estompee-regle')
    await allerPage(wrapper, 'p1')
    expect(wrapper.find('[data-page="p1"]').classes()).not.toContain('atelier-page--estompee-regle')
  })

  it('avec une figure sur la Page 1 : l’ajout de la Règle de Modèle ne grise pas les Pages', { timeout: 60_000 }, async () => {
    vi.stubGlobal('fetch', creerApiV2Fixture({
      reference: atelierReferenceFixture,
      ressources: [{
        id: 'population', unit: 'hab.', composable: true,
        parNiveau: { commune: [['22001', 5_000], ['22002', 30_000], ['29001', 25_000]] },
      }],
    }))
    const figure = {
      type: 'figure',
      attrs: {
        spec: {
          prereglage: 'nuage', mark: 'point', rows: { kind: 'level', level: 'commune' },
          encodings: { x: { resource: 'population', coordinates: {} }, y: { resource: 'population', coordinates: {} } },
          display: {}, texts: {},
        },
        width: 'full', align: 'left', height: 'normal', id: 'fig-p1',
      },
      content: [
        { type: 'figureTitle', attrs: { auto: false }, content: [{ type: 'text', text: 'Figure p1' }] },
        { type: 'figureSubtitle', attrs: { auto: true } },
        { type: 'figureAxisX', attrs: { auto: true } },
        { type: 'figureAxisY', attrs: { auto: true } },
        { type: 'figureLegend', attrs: { auto: true } },
        { type: 'figureSource', attrs: { auto: true } },
      ],
    }
    const pagesAvecFigure = pagesProprio()
    const premierePageSource = pagesAvecFigure[0]
    if (!premierePageSource) throw new Error('Page source introuvable pour semer la figure')
    pagesAvecFigure[0] = {
      ...premierePageSource,
      document: { type: 'doc', content: [figure, { type: 'paragraph', content: [{ type: 'text', text: 'Après la figure' }] }] } as CahierPage['document'],
    }
    const wrapper = await monterAtelier(cahierAtelier({ conditions: LISTE_PROPRIO, pages: pagesAvecFigure }))
    await attendreQue(() => !wrapper.find('[data-page="p1"]').classes().includes('atelier-page--estompee-regle') && wrapper.find('[data-page="p1"]').text().includes('Figure p1'))
    await allerPage(wrapper, 'p2')
    expect(wrapper.find('[data-page="p2"]').classes()).toContain('atelier-page--estompee-regle')
    await allerPage(wrapper, 'p1')

    await wrapper.get('[data-regle-modele-ouvrir]').trigger('click')
    await stabiliser(wrapper)
    await wrapper.get('[data-filtre-ajouter-condition]').trigger('click')
    await stabiliser(wrapper)
    await wrapper.get('[data-condition-kind="niveau"]').trigger('click')
    await stabiliser(wrapper)
    await wrapper.get('[data-filtre-expression]').setValue('C')
    await wrapper.get('[data-regle-appliquer]').trigger('click')
    const store = createDeviceCahierStore(window.localStorage)
    await attendreQue(() => store.load('c-modele-ui')?.regle === 'C')
    await stabiliser(wrapper)
    await attendreQue(() => wrapper.find('[data-page="p1"]').text().includes('Figure p1'))
    await stabiliser(wrapper)

    const stocke = cahierStockeOuErreur(store, 'c-modele-ui')
    expect(Object.keys(stocke.conditions?.entrees ?? {}).sort()).toEqual(['A', 'B', 'C'])
    expect(stocke.pages.find((p) => p.id === 'p1')?.regle).toBe('A ET B')
    expect(stocke.pages.find((p) => p.id === 'p2')?.regle).toBe('A ET NON B')
    expect(wrapper.find('[data-page="p1"]').classes()).not.toContain('atelier-page--estompee-regle')
    await allerPage(wrapper, 'p2')
    expect(wrapper.find('[data-page="p2"]').classes()).toContain('atelier-page--estompee-regle')
  })

  it('copie en référence ouverte dans l’Atelier : Règle de Modèle ajoutée depuis l’Aperçu, les Pages gardent leurs Règles après matérialisation', { timeout: 60_000 }, async () => {
    const publie = publieModele({ conditions: LISTE_PROPRIO, pages: pagesProprio() })
    const identite = await identiteContenu(publie)
    const base = creerApiV2Fixture({ reference: atelierReferenceFixture, ressources: [] })
    vi.stubGlobal('fetch', async (url: unknown) => {
      const chaine = String(url)
      if (chaine.includes(`/cahiers/${identite}.json`)) {
        return new Response(JSON.stringify(publie), { status: 200, headers: { 'content-type': 'application/json' } })
      }
      return base(chaine)
    })
    const reference = copieReferencePublie(publie, identite, { nouvelId: () => 'c-copie-ref' })
    const router = createRouter({ history: createMemoryHistory(), routes })
    await router.push('/atelier' + await encodeCahierFragment(reference))
    await router.isReady()
    const Hote = defineComponent({ setup() { return () => h(AtelierView) } })
    const wrapper = mount(Hote, { global: { plugins: [router] } })
    wrappers.push(wrapper)
    await stabiliser(wrapper)
    await attendreQue(() => wrapper.text().includes('Modèle publié'))

    // Aperçu (forme de référence) : ajout de la Règle de Modèle depuis l’en-tête, sans éditeur.
    expect(wrapper.find('.ProseMirror').exists()).toBe(false)
    await wrapper.get('[data-regle-modele-ouvrir]').trigger('click')
    await stabiliser(wrapper)
    await wrapper.get('[data-filtre-ajouter-condition]').trigger('click')
    await stabiliser(wrapper)
    await wrapper.get('[data-condition-kind="niveau"]').trigger('click')
    await stabiliser(wrapper)
    await wrapper.get('[data-filtre-expression]').setValue('C')
    await wrapper.get('[data-regle-appliquer]').trigger('click')
    await stabiliser(wrapper)

    const modifier = wrapper.findAll('button').find((b) => b.text() === 'Modifier')
    if (!modifier) throw new Error('Bouton Modifier introuvable')
    await modifier.trigger('click')
    await stabiliser(wrapper)
    await attendreQue(() => wrapper.find('.ProseMirror').exists())
    await stabiliser(wrapper)
    await new Promise((resolve) => setTimeout(resolve, 900))
    await stabiliser(wrapper)

    const relu = (await decodeCahierFragment(router.currentRoute.value.hash)).cahier
    expect(Object.keys(relu.conditions?.entrees ?? {}).sort()).toEqual(['A', 'B', 'C'])
    expect(relu.regle).toBe('C')
    expect(relu.pages.find((p) => p.id === 'p1')?.regle).toBe('A ET B')
    expect(relu.pages.find((p) => p.id === 'p2')?.regle).toBe('A ET NON B')
    expect(wrapper.find('[data-page="p1"]').classes()).not.toContain('atelier-page--estompee-regle')
    await allerPage(wrapper, 'p2')
    expect(wrapper.find('[data-page="p2"]').classes()).toContain('atelier-page--estompee-regle')
  })

  it('variante Valeur + application depuis l’Aperçu : les états de Pages survivent à la Règle de Modèle', { timeout: 60_000 }, async () => {
    vi.stubGlobal('fetch', creerApiV2Fixture({
      reference: atelierReferenceFixture,
      ressources: [{
        id: 'population', unit: 'hab.', composable: true,
        parNiveau: { commune: [['22001', 5_000], ['22002', 30_000], ['29001', 25_000]] },
      }],
    }))
    const listeValeur: ListeConditionsCahier = {
      entrees: {
        A: { condition: { kind: 'niveau', niveaux: ['commune'] } },
        B: { condition: { kind: 'valeur', cellule: { resource: 'population', coordinates: {} }, niveauMesure: 'commune', condition: { kind: 'au-moins', valeur: 20_000 } } },
      },
      allouees: 2,
    }
    const wrapper = await monterAtelier(cahierAtelier({ conditions: listeValeur, pages: pagesProprio() }))
    // B (pop ≥ 20 000) est Non pour 22001 (5 000) : p1 masquée, p2 visible.
    await attendreQue(() => wrapper.find('[data-page="p1"]').classes().includes('atelier-page--estompee-regle'))
    await stabiliser(wrapper)
    expect(wrapper.find('[data-page="p1"]').classes()).toContain('atelier-page--estompee-regle')

    // Passage en Aperçu, puis Règle de Modèle ajoutée depuis l’en-tête (sans éditeur monté).
    const apercu = wrapper.findAll('button').find((b) => b.text().includes('Aperçu'))
    if (!apercu) throw new Error('Bouton Aperçu introuvable')
    await apercu.trigger('click')
    await stabiliser(wrapper)
    await wrapper.get('[data-regle-modele-ouvrir]').trigger('click')
    await stabiliser(wrapper)
    await wrapper.get('[data-filtre-ajouter-condition]').trigger('click')
    await stabiliser(wrapper)
    await wrapper.get('[data-condition-kind="niveau"]').trigger('click')
    await stabiliser(wrapper)
    await wrapper.get('[data-filtre-expression]').setValue('C')
    await wrapper.get('[data-regle-appliquer]').trigger('click')
    const store = createDeviceCahierStore(window.localStorage)
    await attendreQue(() => store.load('c-modele-ui')?.regle === 'C')
    await stabiliser(wrapper)
    const stocke = cahierStockeOuErreur(store, 'c-modele-ui')
    expect(Object.keys(stocke.conditions?.entrees ?? {}).sort()).toEqual(['A', 'B', 'C'])
    expect(stocke.pages.find((p) => p.id === 'p1')?.regle).toBe('A ET B')

    const modifier = wrapper.findAll('button').find((b) => b.text() === 'Modifier')
    if (!modifier) throw new Error('Bouton Modifier introuvable')
    await modifier.trigger('click')
    await stabiliser(wrapper)
    await attendreQue(() => wrapper.find('[data-page="p1"]').classes().includes('atelier-page--estompee-regle'))
    expect(wrapper.find('[data-page="p1"]').classes()).toContain('atelier-page--estompee-regle')
    await allerPage(wrapper, 'p2')
    expect(wrapper.find('[data-page="p2"]').classes()).not.toContain('atelier-page--estompee-regle')
    expect(wrapper.text()).not.toContain(REGLE_MODELE_BANDEAU_ATELIER_TEXT)
  })

  it('bascule de territoire EPCI → commune avec Règle de Modèle : les verdicts de Pages se recalculent', { timeout: 60_000 }, async () => {
    vi.stubGlobal('fetch', creerApiV2Fixture({ reference: atelierReferenceFixture, ressources: [] }))
    const liste: ListeConditionsCahier = {
      entrees: { ...LISTE_PROPRIO.entrees, C: { condition: { kind: 'niveau', niveaux: ['commune'] } } },
      allouees: 3,
    }
    const wrapper = await monterAtelier(cahierAtelier({
      territoire: { type: 'epci', id: '200000001', nom: 'EPCI X' },
      regle: 'C',
      conditions: liste,
      pages: pagesProprio(),
    }))
    // Sur l’EPCI : A (Niveau commune) est Non → les deux Pages sont masquées, estompées en Modifier.
    expect(wrapper.find('[data-page="p1"]').classes()).toContain('atelier-page--estompee-regle')

    // Bascule vers la commune 22001 par le sélecteur de territoire (menu téléporté au body).
    await wrapper.get('[data-territoire-declencheur]').trigger('click')
    await stabiliser(wrapper)
    await wrapper.get('.bouton-comparaison__champ').setValue('Commune A')
    let itemCommune: ReturnType<typeof wrapper.findAll>[number] | undefined
    for (let tour = 0; tour < 40 && !itemCommune; tour += 1) {
      await new Promise((resolve) => setTimeout(resolve, 60))
      await flushPromises()
      itemCommune = wrapper.findAll('[role="menuitem"]').find((el) => el.text().includes('Commune A'))
    }
    if (!itemCommune) throw new Error('Item Commune A introuvable dans le menu territoire')
    await itemCommune.trigger('click')
    await stabiliser(wrapper)
    await attendreQue(() => wrapper.text().includes('Commune A'))
    await stabiliser(wrapper)

    // Sur la commune : p1 (A ET B) redevient visible, p2 (A ET NON B) reste estompée.
    expect(wrapper.find('[data-page="p1"]').classes()).not.toContain('atelier-page--estompee-regle')
    await allerPage(wrapper, 'p2')
    expect(wrapper.find('[data-page="p2"]').classes()).toContain('atelier-page--estompee-regle')
    expect(wrapper.text()).not.toContain(REGLE_MODELE_BANDEAU_ATELIER_TEXT)
  })

  it('Règle de Modèle Non (Niveau région sur une commune) : bandeau, et les Pages gardent chacune leur Règle', async () => {
    vi.stubGlobal('fetch', creerApiV2Fixture({ reference: atelierReferenceFixture, ressources: [] }))
    const liste: ListeConditionsCahier = {
      entrees: {
        ...LISTE_PROPRIO.entrees,
        C: { condition: { kind: 'niveau', niveaux: ['region'] } },
      },
      allouees: 3,
    }
    const wrapper = await monterAtelier(cahierAtelier({ regle: 'C', conditions: liste, pages: pagesProprio() }))
    await attendreQue(() => wrapper.text().includes(REGLE_MODELE_BANDEAU_ATELIER_TEXT))
    expect(wrapper.text()).toContain(REGLE_MODELE_BANDEAU_ATELIER_TEXT)
    expect(wrapper.find('[data-page="p1"]').classes()).not.toContain('atelier-page--estompee-regle')
    await allerPage(wrapper, 'p2')
    expect(wrapper.find('[data-page="p2"]').classes()).toContain('atelier-page--estompee-regle')
  })
})

/* --------------------------------------- puce d’une Condition Niveau (revue round 2) */

describe('panneau de Règle — la puce d’une Condition Niveau ne s’invente aucun niveau mesuré', () => {
  it('Niveau Région sur une commune : « Région · Non », sans « sur le territoire » inventé ; Valeur garde sa phrase mesurée', async () => {
    const liste: ListeConditionsCahier = {
      entrees: {
        A: { condition: { kind: 'niveau', niveaux: ['region'] } },
        B: { condition: { kind: 'valeur', cellule: { resource: 'densite', coordinates: { annee: '2022' } }, niveauMesure: 'epci', condition: { kind: 'au-moins', valeur: 50 } } },
      },
      allouees: 2,
    }
    const wrapper = mount(PanneauConditionsPage, {
      props: {
        portee: 'modele',
        regle: 'A',
        conditionsDuCahier: liste,
        territoire: territoireCommune,
        reference: atelierReferenceFixture,
        cohorts: [],
        discovery: atelierDiscoveryFixture,
      },
    })
    await wrapper.get('[data-regle-modele-ouvrir]').trigger('click')
    const carteDe = (lettre: string) => {
      const carte = wrapper.findAll('li')
        .find((li) => li.find(`[data-filtre-condition-lettre="${lettre}"]`).exists())
      if (!carte) throw new Error(`Carte de Condition introuvable : ${lettre}`)
      return carte
    }
    expect(carteDe('A').text()).toContain('Région · Non')
    expect(carteDe('A').text()).not.toContain('sur le territoire')
    expect(carteDe('B').text()).toContain('sur son EPCI')
  })
})
