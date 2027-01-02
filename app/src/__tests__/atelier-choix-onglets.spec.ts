/**
 * Choix en « Modifier » (#1657, ADR-0060 décision 6) : un cadre mince, un
 * onglet par Branche ; l'onglet par défaut suit le territoire (la Branche
 * qui s'applique, marquée) ; changer d'onglet ne change pas ce que voit le
 * lecteur ; les outils de la boîte (« Insérer un choix », « Mettre sous
 * condition », Branche…) vivent dans la boîte et le document produit reste
 * toujours valide (validateur ⇔ schéma, collage et tableau compris).
 */
import { afterEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { DOMParser, type Slice } from '@tiptap/pm/model'
import type { Editor, JSONContent } from '@tiptap/core'
import type { EditorView } from '@tiptap/pm/view'
import { defineComponent, nextTick, ref, type Ref } from 'vue'

import DocumentEditor from '@/atelier/DocumentEditor.vue'
import EditorToolbar from '@/atelier/EditorToolbar.vue'
import { documentInvalidPath, type CahierDocument, type CahierNode } from '@/cahier/document'
import type { ListeConditionsCahier } from '@/cahier/conditions/listeCahier'
import { contexteEvaluationRegles } from '@/cahier/regles/visibilitePage'
import { projeterDocumentChoix } from '@/cahier/regles/projectionChoix'
import { isRecord } from '@/payload/semanticRows'
import type { Territoire } from '@/payload/types'
import { atelierReferenceFixture } from './helpers/atelierFixtures'

/** Valeur requise d'un tableau ou d'une recherche — jamais un `!` (revue r3). */
function requis<T>(valeur: T | null | undefined, message = 'introuvable'): T {
  if (valeur === null || valeur === undefined) throw new Error(message)
  return valeur
}

type PasteHandler = (view: EditorView, event: ClipboardEvent, slice: Slice) => boolean | void

const LISTE: ListeConditionsCahier = {
  entrees: {
    A: { nom: 'Commune', condition: { kind: 'niveau', niveaux: ['commune'] } },
  },
  allouees: 1,
}
const commune = requis(atelierReferenceFixture.find((t) => t.territoire === '22001'), 'commune fixture')
const region = requis(atelierReferenceFixture.find((t) => t.type === 'region'), 'région fixture')

const texte = (t: string): CahierNode => ({ type: 'paragraph', content: [{ type: 'text', text: t }] })
const docAvecChoix = (): CahierDocument => ({
  type: 'doc',
  content: [
    texte('Avant'),
    {
      type: 'choix',
      content: [
        { type: 'branche', attrs: { expression: 'A' }, content: [texte('Cas commune')] },
        { type: 'branche', attrs: { nom: 'Grand cas' }, content: [texte('Autre cas')] },
        { type: 'branche', content: [texte('Repli')] },
      ],
    },
    texte('Après'),
  ],
})

const montages: Array<{ unmount: () => void }> = []
afterEach(() => { montages.splice(0).forEach((w) => w.unmount()) })

async function settle() {
  for (let i = 0; i < 3; i++) await nextTick()
  await new Promise((r) => setTimeout(r, 0))
}

interface Montage {
  wrapper: ReturnType<typeof mount>
  ed: Editor
  vm: InstanceType<typeof DocumentEditor>
  doc: Ref<CahierDocument>
  territoire: Ref<Territoire>
  /** L'état réglé des faits, pilotable par les tests de règlement tardif (r4). */
  faits: Ref<boolean>
  /** Nombre d'émissions `update:modelValue` reçues par le harnais. */
  emissions: Ref<number>
}

interface OptionsMontage {
  faitsRegles?: boolean
  liste?: ListeConditionsCahier
}

async function monterEditeur(docInitial: CahierDocument, territoireInitial: Territoire = commune, options: OptionsMontage = {}): Promise<Montage> {
  const requeteMedia = {
    matches: false,
    media: '',
    onchange: null,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
    addListener: () => undefined,
    removeListener: () => undefined,
    dispatchEvent: () => false,
  }
  Object.defineProperty(window, 'matchMedia', { value: () => requeteMedia, configurable: true })
  const doc = ref<CahierDocument>(docInitial)
  const territoire = ref<Territoire>(territoireInitial)
  const faits = ref(options.faitsRegles ?? true)
  const emissions = ref(0)
  const Harness = defineComponent({
    components: { DocumentEditor },
    setup() {
      return {
        doc,
        surMaj(nouveauDoc: CahierDocument) { emissions.value += 1; doc.value = nouveauDoc },
      }
    },
    template: '<DocumentEditor ref="ed" :model-value="doc" :editable="true" @update:modelValue="surMaj" />',
  })
  const contexteFigure = {
    reference: ref(atelierReferenceFixture),
    cohorts: ref([]),
    discovery: ref([]),
    loading: ref(false),
    editable: ref(true),
    conditionsDuCahier: ref(options.liste ?? LISTE),
    cahierId: ref('cahier-choix-test'),
    territoire,
    faitsRegles: () => ({ referenceReglee: faits.value, celluleReglee: () => faits.value }),
    demanderLectures: async () => undefined,
  }
  const wrapper = mount(Harness, {
    global: {
      stubs: { teleport: true },
      provide: {
        cahierFigureContext: contexteFigure,
        cahierTerritoire: territoire,
        conditionsCahier: contexteFigure.conditionsDuCahier,
        utilisationsConditions: ref({}),
        reglePageCourante: ref({ id: 'page-1', title: 'Page', document: docInitial }),
        regleModeleCourante: ref(null),
        appliquerReglePage: () => undefined,
        appliquerRegleModele: () => undefined,
      },
    },
  })
  montages.push(wrapper)
  await settle()
  const vm = wrapper.findComponent(DocumentEditor).vm
  const ed = vm.editor
  if (!ed) throw new Error('éditeur non prêt')
  return { wrapper, ed, vm, doc, territoire, faits, emissions }
}

/** Normalise comme le stockage émis par l'éditeur (attributs null et contenus vides omis). */
function normalise(valeur: unknown): unknown {
  if (Array.isArray(valeur)) return valeur.map(normalise)
  if (isRecord(valeur)) {
    const copie: Record<string, unknown> = {}
    for (const [cle, v] of Object.entries(valeur)) {
      if (v === null) continue
      copie[cle] = normalise(v)
    }
    if (Array.isArray(copie.content) && copie.content.length === 0) delete copie.content
    if (isRecord(copie.attrs) && Object.keys(copie.attrs).length === 0) delete copie.attrs
    return copie
  }
  return valeur
}

function positionsBranche(ed: Editor): Array<{ pos: number; text: string }> {
  const out: Array<{ pos: number; text: string }> = []
  ed.state.doc.descendants((node, pos) => {
    if (node.type.name === 'branche') out.push({ pos, text: node.textContent })
    return true
  })
  return out
}

function choixDansCellule(ed: Editor): number {
  let n = 0
  ed.state.doc.descendants((node) => {
    if ((node.type.name === 'tableCell' || node.type.name === 'tableHeader') && JSON.stringify(node.toJSON()).includes('"choix"')) n += 1
    return true
  })
  return n
}

describe('Choix — onglets en Modifier', () => {
  it('un onglet par Branche ; l’onglet de la Branche qui s’applique au territoire est actif et marqué', async () => {
    const { wrapper } = await monterEditeur(docAvecChoix())
    const onglets = wrapper.findAll('[data-choix-onglet]')
    expect(onglets).toHaveLength(3)
    const actif = wrapper.find('[data-choix-onglet][aria-selected="true"]')
    expect(actif.exists()).toBe(true)
    expect(actif.attributes('data-branche-appliquee')).toBeDefined()
    const autres = onglets.filter((o) => o.attributes('aria-selected') !== 'true')
    for (const o of autres) {
      expect(o.text()).not.toContain('pas la Branche de ce territoire')
      expect(o.attributes('aria-label')).toContain('pas la Branche de ce territoire')
    }
    // Seule la Branche active est montrée dans le cadre (CSS du cadre, jamais
    // le DOM ProseMirror : `data-onglet-actif` + règle qui masque les autres).
    const branchesDom = wrapper.findAll('[data-branche]')
    expect(branchesDom).toHaveLength(3)
    const cadre = wrapper.find('.cahier-choix')
    expect(cadre.attributes('data-onglet-actif')).toBe('0')
    expect([...document.querySelectorAll('style[data-cahier-choix-masquage]')].some((s) => s.textContent?.includes(':not(:nth-child(1))'))).toBe(true)
    expect(requis(branchesDom[0], 'branche DOM').text()).toContain('Cas commune')
  })

  it('changer d’onglet montre l’autre Branche sans changer le document émis ni la projection lecteur', async () => {
    const { wrapper, doc } = await monterEditeur(docAvecChoix())
    const avant = JSON.stringify(doc.value)
    const ctx = contexteEvaluationRegles({ reference: atelierReferenceFixture, cohorts: [], discovery: [], territoire: commune })
    const projeteAvant = JSON.stringify(projeterDocumentChoix(doc.value, commune, ctx, LISTE))
    const onglets = wrapper.findAll('[data-choix-onglet]')
    await requis(onglets[1], 'onglet 2').trigger('click')
    await settle()
    expect(wrapper.find('[data-choix-onglet][aria-selected="true"]').text()).toContain('Grand cas')
    expect(wrapper.find('.cahier-choix').attributes('data-onglet-actif')).toBe('1')
    expect([...document.querySelectorAll('style[data-cahier-choix-masquage]')].some((s) => s.textContent?.includes(':not(:nth-child(2))'))).toBe(true)
    // Aucune transaction : le document stocké est inchangé, la vue lecteur identique.
    expect(JSON.stringify(doc.value)).toBe(avant)
    expect(JSON.stringify(projeterDocumentChoix(doc.value, commune, ctx, LISTE))).toBe(projeteAvant)
  })

  it('l’onglet suit le territoire : région → « Sinon » devient l’onglet actif marqué', async () => {
    const { wrapper, territoire } = await monterEditeur(docAvecChoix())
    expect(wrapper.find('[data-choix-onglet][aria-selected="true"]').attributes('data-branche-appliquee')).toBeDefined()
    territoire.value = region
    await settle()
    const actif = wrapper.find('[data-choix-onglet][aria-selected="true"]')
    expect(actif.text()).toContain('Sinon')
    expect(actif.attributes('data-branche-appliquee')).toBeDefined()
  })

  it('la règle d’une Branche se montre en mots sur son onglet ; « Sinon » n’a pas de règle éditable', async () => {
    const { wrapper } = await monterEditeur(docAvecChoix())
    await flushPromises()
    await settle()
    // Le panneau partagé est chargé en différé (dev seulement) : son déclencheur porte la règle en mots.
    await vi.waitFor(() => {
      const textes = wrapper.findAll('[data-choix-regle]').map((r) => r.text())
      expect(textes.some((t) => t.includes('Commune'))).toBe(true)
    }, { timeout: 3000 })
    const sinon = requis(wrapper.findAll('[data-choix-onglet]')[2], 'onglet 3')
    expect(sinon.findAll('[data-choix-regle]')).toHaveLength(0)
    expect(sinon.text()).toContain('Sinon')
  })

  it('règle des onglets (revue r5) : inactive en LETTRES sous l’onglet, active en mots sur sa ligne pleine largeur ; le changement d’onglet les échange', async () => {
    const { wrapper } = await monterEditeur(docAvecChoix())
    await flushPromises()
    await settle()
    const regleActive = () => wrapper.find('[data-choix-regle-active]')
    const reglesOnglets = () => wrapper.findAll('[data-choix-regle-onglet]')
    await vi.waitFor(() => { expect(reglesOnglets()).toHaveLength(1) }, { timeout: 3000 })
    // Branche 0 appliquée et active : sa règle est en mots, sur la ligne pleine largeur.
    expect(regleActive().exists()).toBe(true)
    expect(regleActive().text()).toContain('Commune')
    expect(regleActive().find('[data-choix-regle]').exists()).toBe(true)
    // Branche 1 inactive (sans expression dans la fixture) : « Règle à compléter » sous l'onglet.
    const inactive = requis(reglesOnglets()[0], 'règle inactive')
    expect(inactive.text()).toBe('Règle à compléter')
    expect(inactive.attributes('title')).toContain('Règle à compléter')
    // Basculer sur l'onglet 2 : les deux formes s'échangent.
    await requis(wrapper.findAll('[data-choix-onglet]')[1], 'onglet 2').trigger('click')
    await settle()
    expect(regleActive().text()).toContain('Règle à compléter')
    const devenuesInactives = requis(reglesOnglets()[0], 'règles inactives après bascule')
    expect(devenuesInactives.text()).toBe('A')
    expect(devenuesInactives.attributes('title')).toContain('Commune')
    expect(reglesOnglets()).toHaveLength(1)
    // Le nom ACCESSIBLE de l'onglet inactif porte la verbalisation complète (r6) :
    // le `title` du span voisin ne suffit pas à un lecteur d'écran.
    const ongletInactif = requis(wrapper.findAll('[data-choix-onglet]')[0], 'onglet 1')
    expect(ongletInactif.attributes('aria-label')).toContain('A · Commune')
  })
})

describe('Choix — boîte à outils et opérations (parité validateur ⇔ schéma)', () => {
  it('Insérer un choix puis ajouter/renommer/déplacer/retirer une Branche : document toujours valide', async () => {
    const { wrapper, ed, vm, doc } = await monterEditeur({ type: 'doc', content: [texte('Alpha')] })
    const valide = () => expect(documentInvalidPath(doc.value)).toBeNull()
    ed.commands.setTextSelection(3)
    vm.toolbarActions.insertChoix()
    await settle()
    valide()
    expect(JSON.stringify(doc.value)).toContain('"choix"')
    // Curseur dans la première Branche, puis opérations.
    const premiere = requis(positionsBranche(ed)[0], 'première branche')
    ed.commands.setTextSelection(premiere.pos + 2)
    await settle()
    expect(vm.toolbarState.choix ?? null).toMatchObject({ indexBranche: 0, totalBranches: 2, estSinon: false })
    vm.toolbarActions.ajouterBranche()
    await settle()
    valide()
    expect(vm.toolbarState.choix?.totalBranches).toBe(3)
    vm.toolbarActions.renommerBranche('Rurales')
    await settle()
    valide()
    expect(JSON.stringify(doc.value)).toContain('Rurales')
    vm.toolbarActions.deplacerBranche(1)
    await settle()
    valide()
    vm.toolbarActions.retirerBranche()
    await settle()
    valide()
    expect(JSON.stringify(doc.value)).not.toContain('Rurales')
    // « Sinon » ne se retire jamais et ne se déplace pas.
    const branches = positionsBranche(ed)
    ed.commands.setTextSelection(requis(branches.at(-1), 'dernière branche').pos + 2)
    await settle()
    expect(vm.toolbarState.choix?.estSinon).toBe(true)
    vm.toolbarActions.retirerBranche()
    await settle()
    valide()
    expect(positionsBranche(ed)).toHaveLength(2)
    wrapper.unmount()
  })

  it('Mettre sous condition : la sélection devient la première Branche', async () => {
    const { ed, vm, doc } = await monterEditeur({
      type: 'doc',
      content: [texte('Alpha'), texte('Beta')],
    })
    ed.commands.setTextSelection({ from: 1, to: 6 })
    vm.toolbarActions.mettreSousCondition()
    await settle()
    expect(documentInvalidPath(doc.value)).toBeNull()
    expect(JSON.stringify(doc.value)).toContain('Alpha')
    const projete = projeterDocumentChoix(doc.value, commune, contexteEvaluationRegles({ reference: atelierReferenceFixture, cohorts: [], discovery: [], territoire: commune }), LISTE)
    // Branche incomplète (aucune expression) : jamais montrée au lecteur.
    expect(JSON.stringify(projete)).not.toContain('Alpha')
  })

  it('un Choix ne s’insère ni ne se colle dans une Branche ni dans une cellule', async () => {
    const { ed, vm, doc } = await monterEditeur(docAvecChoix())
    const avant = JSON.stringify(doc.value)
    const premiere = requis(positionsBranche(ed)[0], 'première branche')
    ed.commands.setTextSelection(premiere.pos + 2)
    vm.toolbarActions.insertChoix()
    await settle()
    // Refus de la commande elle-même : aucun Choix imbriqué produit.
    expect(documentInvalidPath(doc.value)).toBeNull()
    expect(JSON.stringify(doc.value)).toBe(avant)
    // Et le schéma refuse l'imbrication (garde filterTransaction) : une
    // insertion directe dans une Branche ne produit jamais de Choix imbriqué
    // ni de document invalide (ProseMirror scinde les ancêtres plutôt que
    // d'imbriquer — le contrat du validateur tient dans tous les cas).
    ed.commands.insertContentAt(premiere.pos + 1, {
      type: 'choix',
      content: [
        { type: 'branche', content: [{ type: 'paragraph' }] },
        { type: 'branche', content: [] },
      ],
    })
    await settle()
    expect(documentInvalidPath(doc.value)).toBeNull()
    expect(choixDansCellule(ed)).toBe(0)
    let imbriques = 0
    ed.state.doc.descendants((node, _pos, parent) => {
      if (node.type.name === 'choix' && parent?.type.name !== 'doc') imbriques += 1
      return true
    })
    expect(imbriques).toBe(0)
  })

  it('boîte à outils : boutons du Choix intégrés, émettent les actions, refus nommé en tableau', async () => {
    // Vrai éditeur monté (aucun stub forcé) : la boîte reçoit son instance.
    const { ed: edReel } = await monterEditeur(docAvecChoix())
    const w = mount(EditorToolbar, {
      props: {
        editor: edReel, inTable: false, canUndo: false, canRedo: false,
        isBold: false, isItalic: false, isUnderline: false, isBullet: false, isOrdered: false,
        choix: null,
      },
    })
    montages.push(w)
    await w.find('[data-choix-inserer]').trigger('click')
    expect(w.emitted('insertChoix')).toBeTruthy()
    await w.find('[data-choix-mettre-sous-condition]').trigger('click')
    expect(w.emitted('mettreSousCondition')).toBeTruthy()

    const w2 = mount(EditorToolbar, {
      props: {
        editor: edReel, inTable: false, canUndo: false, canRedo: false,
        isBold: false, isItalic: false, isUnderline: false, isBullet: false, isOrdered: false,
        choix: null,
        choixRefus: 'Impossible dans un tableau.',
      },
    })
    montages.push(w2)
    expect(w2.find('[data-choix-inserer]').attributes('disabled')).toBeDefined()

    const w3 = mount(EditorToolbar, {
      props: {
        editor: edReel, inTable: false, canUndo: false, canRedo: false,
        isBold: false, isItalic: false, isUnderline: false, isBullet: false, isOrdered: false,
        choix: { indexBranche: 1, totalBranches: 3, estSinon: false, nom: 'Rurales' },
      },
    })
    montages.push(w3)
    expect(w3.find('[data-choix-contexte]').exists()).toBe(true)
    await w3.find('[data-choix-ajouter-branche]').trigger('click')
    expect(w3.emitted('addBranche')).toBeTruthy()
    await w3.find('[data-choix-retirer-branche]').trigger('click')
    expect(w3.emitted('removeBranche')).toBeTruthy()
    await w3.find('[data-choix-monter-branche]').trigger('click')
    expect(w3.emitted('moveBranche')).toEqual([[-1]])
    const nom = w3.find('[data-choix-nom-branche]')
    await nom.setValue('Nouvelles')
    expect(w3.emitted('renameBranche')).toEqual([['Nouvelles']])
  })

  it('boîte à outils (revue r5) : le contexte Choix tient dans la colonne ~210 px — boutons icônes labellisés, champ fluide, libellés complets dans le titre', async () => {
    const { ed: edReel } = await monterEditeur(docAvecChoix())
    const w = mount(EditorToolbar, {
      props: {
        editor: edReel, inTable: false, canUndo: false, canRedo: false,
        isBold: false, isItalic: false, isUnderline: false, isBullet: false, isOrdered: false,
        choix: { indexBranche: 1, totalBranches: 3, estSinon: false, nom: 'Rurales' },
      },
    })
    montages.push(w)
    const contexte = w.find('[data-choix-contexte]')
    // Rangée d'actions en boutons icônes (grille de l'outil), jamais de libellés texte pleine largeur.
    const actions = contexte.find('[data-choix-actions]')
    expect(actions.exists()).toBe(true)
    for (const sel of ['[data-choix-ajouter-branche]', '[data-choix-monter-branche]', '[data-choix-descendre-branche]', '[data-choix-retirer-branche]']) {
      const bouton = contexte.find(sel)
      expect(bouton.exists(), sel).toBe(true)
      expect(bouton.attributes('aria-label'), sel).toBeTruthy()
      expect(bouton.attributes('title'), sel).toBeTruthy()
      expect(bouton.text().trim(), sel).toBe('')
      expect(actions.find(sel).exists(), sel).toBe(true)
    }
    // Le champ reste éditable et porte le style commun des champs de la boîte
    // (`.ed-field__input` + `--fluide`), jamais une classe maison sans bordure (r6).
    const champ = contexte.find('[data-choix-nom-branche]')
    expect(champ.classes()).toContain('ed-field__input')
    expect(champ.classes()).toContain('ed-field__input--fluide')
    expect(champ.classes()).not.toContain('ed-choix-nom')
    expect(champ.attributes('aria-label')).toBeTruthy()
    await champ.setValue('Nouvelles')
    expect(w.emitted('renameBranche')).toEqual([['Nouvelles']])
    // « Insérer un choix » / « Mettre sous condition » : boutons icônes de 32 px avec libellé complet en titre (insécable jamais).
    for (const sel of ['[data-choix-inserer]', '[data-choix-mettre-sous-condition]']) {
      const bouton = w.find(sel)
      expect(bouton.classes(), sel).toContain('ed-btn')
      expect(bouton.classes(), sel).not.toContain('ed-btn--text')
    }
  })
})

describe('Choix — aller-retour éditeur et collage', () => {
  it('le document émis par l’éditeur se recharge à l’identique (normalisé) et valide', async () => {
    const { doc } = await monterEditeur(docAvecChoix())
    expect(documentInvalidPath(doc.value)).toBeNull()
    const emis = normalise(doc.value)
    const relu: CahierDocument = JSON.parse(JSON.stringify(doc.value))
    const second = await monterEditeur(relu)
    expect(normalise(second.doc.value)).toEqual(emis)
  })

  it('copie puis collage d’un Choix dans le même Cahier : Branches et expressions conservées, valide', async () => {
    const { ed, doc } = await monterEditeur({ type: 'doc', content: [texte('Début'), texte('Fin')] })
    const choixJson: JSONContent = JSON.parse(JSON.stringify(requis(docAvecChoix().content?.[1], 'choix fixture')))
    ed.commands.setTextSelection(1)
    ed.commands.insertContent(choixJson)
    await settle()
    expect(documentInvalidPath(doc.value)).toBeNull()
    const avantCollage = JSON.stringify(doc.value).length
    // Sélection du Choix entier, copie sérialisée par ProseMirror, puis collage à la fin.
    let posChoix = -1
    ed.state.doc.descendants((node, pos) => {
      if (node.type.name === 'choix' && posChoix < 0) posChoix = pos
      return true
    })
    const noeudChoix = requis(ed.state.doc.nodeAt(posChoix), 'nœud choix')
    const slice = ed.state.doc.slice(posChoix, posChoix + noeudChoix.nodeSize)
    const { dom } = ed.view.serializeForClipboard(slice)
    const parsed = DOMParser.fromSchema(ed.schema).parseSlice(dom)
    const fin = ed.state.doc.content.size - 1
    ed.commands.setTextSelection(fin)
    const gere = ed.view.someProp('handlePaste', (f: PasteHandler) => f(ed.view, new ClipboardEvent('paste'), parsed))
    await settle()
    expect(documentInvalidPath(doc.value)).toBeNull()
    expect(JSON.stringify(doc.value).length).toBeGreaterThan(avantCollage)
    // Assertion composée (revue) : le collage a produit exactement un second
    // Choix, expressions et Branches conservées, sans perte ni doublon.
    expect(gere).toBe(true)
    const choixEmis: Array<Record<string, unknown>> = []
    const collecte = (noeud: unknown): void => {
      if (!isRecord(noeud)) return
      if (noeud.type === 'choix') choixEmis.push(noeud)
      if (Array.isArray(noeud.content)) noeud.content.forEach(collecte)
    }
    collecte(doc.value)
    const branchesDe = (choix: Record<string, unknown>): Array<Record<string, unknown>> =>
      Array.isArray(choix.content) ? choix.content.filter(isRecord) : []
    const attrsDe = (noeud: Record<string, unknown>): Record<string, unknown> =>
      isRecord(noeud.attrs) ? noeud.attrs : {}
    expect(choixEmis).toHaveLength(2)
    for (const choix of choixEmis) {
      const branches = branchesDe(choix)
      expect(branches).toHaveLength(3)
      expect(attrsDe(requis(branches[0], 'branche 1')).expression).toBe('A')
      expect(attrsDe(requis(branches[1], 'branche 2')).nom).toBe('Grand cas')
      expect(attrsDe(requis(branches[2], 'branche 3')).expression ?? null).toBeNull()
    }
    expect(positionsBranche(ed)).toHaveLength(6)
  })
})

describe('Choix — revue r3 : Branche vide, territoire et sélection, collage des blocs fermés', () => {
  const docSinonVide = (): CahierDocument => ({
    type: 'doc',
    content: [
      texte('Avant'),
      {
        type: 'choix',
        content: [
          { type: 'branche', attrs: { expression: 'A' }, content: [texte('Cas commune')] },
          { type: 'branche', attrs: { nom: 'Grand cas' }, content: [texte('Autre cas')] },
          { type: 'branche', content: [] },
        ],
      },
      texte('Après'),
    ],
  })

  it('cliquer l’onglet « Sinon » vide pose le curseur DANS cette Branche : la boîte l’édite, l’onglet tient', async () => {
    const { wrapper, ed, vm, doc } = await monterEditeur(docSinonVide())
    await requis(wrapper.findAll('[data-choix-onglet]')[2], 'onglet 3').trigger('click')
    await settle()
    // La Branche montrée est celle qui tient la sélection — « Sinon » vide comprise.
    expect(wrapper.find('[data-choix-onglet][aria-selected="true"]').text()).toContain('Sinon')
    expect(vm.toolbarState.choix ?? null).toMatchObject({ indexBranche: 2, estSinon: true })
    vm.toolbarActions.renommerBranche('Repli nommé')
    await settle()
    expect(JSON.stringify(doc.value)).toContain('Repli nommé')
    // Retirer « Sinon » reste refusé, et l'onglet montré ne bascule pas ailleurs.
    vm.toolbarActions.retirerBranche()
    await settle()
    // L'onglet montré reste le troisième (son libellé est désormais son nom).
    expect(requis(wrapper.findAll('[data-choix-onglet]')[2], 'onglet 3').attributes('aria-selected')).toBe('true')
    expect(vm.toolbarState.choix ?? null).toMatchObject({ indexBranche: 2, estSinon: true })
    expect(positionsBranche(ed)).toHaveLength(3)
    expect(documentInvalidPath(doc.value)).toBeNull()
  })

  it('changer de territoire déplace aussi la sélection dans la Branche appliquée', async () => {
    const { wrapper, ed, vm, territoire } = await monterEditeur(docAvecChoix())
    // Curseur manuel dans la première Branche, onglet « Sinon » montré par clic.
    await requis(wrapper.findAll('[data-choix-onglet]')[2], 'onglet 3').trigger('click')
    await settle()
    expect(vm.toolbarState.choix?.indexBranche).toBe(2)
    territoire.value = region
    await settle()
    // Région : aucune Branche Oui → « Sinon » appliquée ; la sélection y est entrée.
    expect(vm.toolbarState.choix ?? null).toMatchObject({ indexBranche: 2, estSinon: true })
    territoire.value = commune
    await settle()
    // Commune : la Branche 0 s'applique ; sélection et onglet la rejoignent ensemble.
    expect(vm.toolbarState.choix?.indexBranche).toBe(0)
    expect(wrapper.find('[data-choix-onglet][aria-selected="true"]').attributes('data-branche-appliquee')).toBeDefined()
    void ed
  })

  const figureJson = {
    type: 'figure',
    attrs: {
      id: 'fig-source',
      spec: {
        prereglage: 'nuage', mark: 'point',
        rows: { kind: 'level', level: 'commune' },
        encodings: { x: { resource: 'population', coordinates: {} } },
        display: {}, texts: {},
        filtre: 'A',
      },
    },
  }

  /**
   * Colle par un vrai événement paste sur le DOM de l'éditeur : le chemin
   * complet de main (sanitize, parse contextuel PM, notre `handlePaste`,
   * défaut PM s'il décline) — Figure, Tableau et Image comme sur main.
   */
  async function collerViaPressePapiers(ed: import('@tiptap/core').Editor, from: number, to: number): Promise<void> {
    const slice = ed.state.doc.slice(from, to)
    const { dom, text } = ed.view.serializeForClipboard(slice)
    const html = dom.outerHTML
    const evenement = new Event('paste', { bubbles: true, cancelable: true })
    Object.defineProperty(evenement, 'clipboardData', {
      value: {
        getData: (type: string) => (type === 'text/html' ? html : type === 'text/plain' ? text : ''),
        types: ['text/html', 'text/plain'],
      },
    })
    ed.view.dom.dispatchEvent(evenement)
  }

  function compterType(ed: import('@tiptap/core').Editor, type: string): number {
    let n = 0
    ed.state.doc.descendants((node) => { if (node.type.name === type) n += 1; return true })
    return n
  }

  it('collage d’un bloc fermé (Figure, Tableau, Image) : comportement de main conservé', async () => {
    const docBlocs: CahierDocument = {
      type: 'doc',
      content: [
        texte('Alpha'),
        figureJson,
        {
          type: 'table',
          content: [{ type: 'tableRow', content: [{ type: 'tableCell', content: [texte('Cellule copiée')] }] }],
        },
        { type: 'image', attrs: { src: null, alt: '', width: 'full' } },
        texte('Fin'),
      ],
    }
    const { ed, doc } = await monterEditeur(docBlocs)
    const positions = new Map<string, { from: number; to: number }>()
    ed.state.doc.descendants((node, pos) => {
      if (['figure', 'table', 'image'].includes(node.type.name) && !positions.has(node.type.name)) {
        positions.set(node.type.name, { from: pos, to: pos + node.nodeSize })
      }
      // descendre partout : les nœuds suivants sont des frères, pas des enfants
      return true
    })
    for (const type of ['figure', 'table', 'image'] as const) {
      const plage = requis(positions.get(type), `plage ${type}`)
      const fin = ed.state.doc.content.size - 1
      ed.commands.setTextSelection(fin)
      await collerViaPressePapiers(ed, plage.from, plage.to)
      await settle()
      expect(documentInvalidPath(doc.value)).toBeNull()
      expect(compterType(ed, type), `${type}: ${JSON.stringify(doc.value)}`).toBe(2)
    }
    expect(JSON.stringify(doc.value)).toContain('Cellule copiée')
  })

  it('collage d’un slice partiel (texte puis Figure) : fusion et Figure conservées', async () => {
    const docPartiel: CahierDocument = {
      type: 'doc',
      content: [texte('Alpha Beta'), figureJson, texte('Fin')],
    }
    const { ed, doc } = await monterEditeur(docPartiel)
    let debutTexte = -1
    let finFigure = -1
    ed.state.doc.descendants((node, pos) => {
      if (node.isText && debutTexte < 0 && node.text?.startsWith('Alpha')) debutTexte = pos + node.text.indexOf('Beta')
      if (node.type.name === 'figure') finFigure = pos + node.nodeSize
      return true
    })
    const fin = ed.state.doc.content.size - 1
    ed.commands.setTextSelection(fin)
    await collerViaPressePapiers(ed, debutTexte, finFigure)
    await settle()
    expect(documentInvalidPath(doc.value)).toBeNull()
    expect(compterType(ed, 'figure')).toBe(2)
    expect(JSON.stringify(doc.value)).toContain('Beta')
  })
})

describe('Choix — revue r4 : un clic d’onglet n’édite pas, un territoire ne vole pas le curseur', () => {
  const docSinonVideR4 = (): CahierDocument => ({
    type: 'doc',
    content: [
      texte('Avant'),
      {
        type: 'choix',
        content: [
          { type: 'branche', attrs: { expression: 'A' }, content: [texte('Cas commune')] },
          { type: 'branche', attrs: { nom: 'Grand cas' }, content: [texte('Autre cas')] },
          { type: 'branche', content: [] },
        ],
      },
      texte('Après'),
    ],
  })

  // Une Condition « valeur » dépend de la référence territoriale : ses faits
  // non réglés mettent le Choix en attente (une Condition « niveau » n'en
  // dépend jamais — le règlement tardif ne se jouerait pas).
  const LISTE_TARD: ListeConditionsCahier = {
    entrees: {
      A: { nom: 'Population', condition: { kind: 'valeur', cellule: { resource: 'population', coordinates: {} }, niveauMesure: 'commune', condition: { kind: 'au-moins', valeur: 1 } } },
    },
    allouees: 1,
  }

  function posTexte(ed: Editor, texteCherche: string): number {
    let trouve = -1
    ed.state.doc.descendants((node, pos) => {
      if (node.isText && node.text === texteCherche && trouve < 0) trouve = pos + 1
      return true
    })
    return requis(trouve >= 0 ? trouve : undefined, `texte ${texteCherche}`)
  }

  it('clic sur l’onglet « Sinon » vide sans frappe : ni annulation, ni émission, document stocké identique ; la frappe est UN pas d’annulation', async () => {
    const { wrapper, ed, vm, doc, emissions } = await monterEditeur(docSinonVideR4())
    const avantJson = JSON.stringify(doc.value)
    const avantEmissions = emissions.value
    const undoAvant = ed.can().undo()
    await requis(wrapper.findAll('[data-choix-onglet]')[2], 'onglet 3').trigger('click')
    await settle()
    // Le curseur est bien DANS « Sinon » (la boîte l'édite, l'onglet tient)…
    expect(wrapper.find('[data-choix-onglet][aria-selected="true"]').text()).toContain('Sinon')
    expect(vm.toolbarState.choix ?? null).toMatchObject({ indexBranche: 2, estSinon: true })
    // …mais rien d'autre n'a bougé : pas d'émission vers le parent (donc ni
    // « modifié » ni sauvegarde), pas de pas d'annulation, octet pour octet.
    expect(emissions.value).toBe(avantEmissions)
    expect(JSON.stringify(doc.value)).toBe(avantJson)
    expect(ed.can().undo()).toBe(undoAvant)
    // La frappe (transaction d'insertion de texte que ProseMirror produit)
    // écrit dans la Branche et voyage en UN seul pas d'annulation.
    ed.view.dispatch(ed.state.tr.insertText('Texte du repli', ed.state.selection.from, ed.state.selection.to))
    await settle()
    expect(JSON.stringify(doc.value)).toContain('Texte du repli')
    expect(ed.can().undo()).toBe(true)
    ed.commands.undo()
    await settle()
    expect(JSON.stringify(doc.value)).not.toContain('Texte du repli')
    expect(normalise(doc.value)).toEqual(normalise(JSON.parse(avantJson)))
    expect(ed.can().undo()).toBe(undoAvant)
    expect(documentInvalidPath(doc.value)).toBeNull()
  })

  it('territoire : curseur HORS du Choix — l’onglet bascule, le curseur ne bouge pas', async () => {
    const { wrapper, ed, vm, territoire } = await monterEditeur(docAvecChoix())
    ed.commands.setTextSelection(posTexte(ed, 'Après'))
    await settle()
    const selAvant = { from: ed.state.selection.from, to: ed.state.selection.to }
    territoire.value = region
    await settle()
    expect(wrapper.find('[data-choix-onglet][aria-selected="true"]').text()).toContain('Sinon')
    expect({ from: ed.state.selection.from, to: ed.state.selection.to }).toEqual(selAvant)
    expect(vm.toolbarState.choix ?? null).toBeNull()
  })

  it('territoire : curseur déjà dans la Branche appliquée — il ne bouge pas d’un cran', async () => {
    const { wrapper, ed, vm, territoire } = await monterEditeur(docAvecChoix())
    ed.commands.setTextSelection(requis(positionsBranche(ed)[0], 'branche 1').pos + 3)
    await settle()
    const selAvant = { from: ed.state.selection.from, to: ed.state.selection.to }
    territoire.value = requis(atelierReferenceFixture.find((t) => t.territoire === '22002'), 'commune B')
    await settle()
    const actif = wrapper.find('[data-choix-onglet][aria-selected="true"]')
    expect(actif.attributes('data-branche-appliquee')).toBeDefined()
    expect(actif.text()).toContain('Branche 1')
    expect({ from: ed.state.selection.from, to: ed.state.selection.to }).toEqual(selAvant)
    expect(vm.toolbarState.choix?.indexBranche).toBe(0)
  })

  it('faits réglés TARD : l’auteur a quitté le Choix entre-temps — le règlement ne ramène pas le curseur', async () => {
    const { wrapper, ed, vm, territoire, faits } = await monterEditeur(docAvecChoix(), commune, { faitsRegles: false, liste: LISTE_TARD })
    ed.commands.setTextSelection(requis(positionsBranche(ed)[0], 'branche 1').pos + 2)
    territoire.value = region
    await settle()
    // Pendant l'attente, l'auteur pose son curseur dans « Après », hors du Choix.
    ed.commands.setTextSelection(posTexte(ed, 'Après'))
    await settle()
    const selAvant = { from: ed.state.selection.from, to: ed.state.selection.to }
    faits.value = true
    await settle()
    const actif = wrapper.find('[data-choix-onglet][aria-selected="true"]')
    expect(actif.text()).toContain('Sinon')
    expect(actif.attributes('data-branche-appliquee')).toBeDefined()
    expect({ from: ed.state.selection.from, to: ed.state.selection.to }).toEqual(selAvant)
    expect(vm.toolbarState.choix ?? null).toBeNull()
  })

  it('faits réglés TARD : le curseur est resté dans le Choix — il suit la Branche appliquée', async () => {
    const { wrapper, ed, vm, territoire, faits } = await monterEditeur(docAvecChoix(), commune, { faitsRegles: false, liste: LISTE_TARD })
    ed.commands.setTextSelection(requis(positionsBranche(ed)[0], 'branche 1').pos + 2)
    territoire.value = region
    await settle()
    faits.value = true
    await settle()
    expect(wrapper.find('[data-choix-onglet][aria-selected="true"]').text()).toContain('Sinon')
    expect(vm.toolbarState.choix ?? null).toMatchObject({ indexBranche: 2, estSinon: true })
    const sinon = requis(positionsBranche(ed)[2], 'branche Sinon')
    const noeudSinon = requis(ed.state.doc.nodeAt(sinon.pos), 'nœud Sinon')
    expect(ed.state.selection.from).toBeGreaterThan(sinon.pos)
    expect(ed.state.selection.from).toBeLessThan(sinon.pos + noeudSinon.nodeSize)
  })
})

describe('Choix — revue : aucun chrome d’édition en production', () => {
  it('le schéma éditeur n’enregistre la vue d’onglets du Choix qu’en développement', async () => {
    vi.stubEnv('DEV', false)
    vi.resetModules()
    try {
      const mod = await import('@/atelier/editorSchema')
      const extensions = mod.extensionsCahier()
      const choix = extensions.find((e) => e.name === 'choix')
      expect(choix).toBeTruthy()
      // L'enregistrement de la vue, lu par garde de type, rend null hors DEV.
      const ajouterVue = (entree: unknown): (() => unknown) | undefined => {
        if (!isRecord(entree) || !isRecord(entree.config)) return undefined
        const fabrique: unknown = entree.config.addNodeView
        return typeof fabrique === 'function' ? () => fabrique() : undefined
      }
      expect(ajouterVue(choix)?.()).toBeNull()
    } finally {
      vi.unstubAllEnvs()
      vi.resetModules()
    }
  })
})

describe('Choix — revue : onglet édité, territoire, destinations', () => {
  it('cliquer un onglet fait de sa Branche celle que la boîte à outils édite (renommer/déplacer/retirer)', async () => {
    const { wrapper, ed, vm, doc } = await monterEditeur(docAvecChoix())
    // Curseur initial ailleurs (fin du document), aucun clic dans le contenu.
    ed.commands.setTextSelection(requis(positionsBranche(ed)[0], 'première branche').pos + 2)
    await settle()
    await requis(wrapper.findAll('[data-choix-onglet]')[1], 'onglet 2').trigger('click')
    await settle()
    // La sélection a suivi l'onglet : une seule source de vérité pour la Branche éditée.
    expect(vm.toolbarState.choix?.indexBranche).toBe(1)
    vm.toolbarActions.renommerBranche('Branche montrée')
    await settle()
    expect(JSON.stringify(doc.value)).toContain('Branche montrée')
    expect(requis(positionsBranche(ed)[1], 'deuxième branche').text).toContain('Autre cas')
    vm.toolbarActions.deplacerBranche(-1)
    await settle()
    expect(documentInvalidPath(doc.value)).toBeNull()
    expect(positionsBranche(ed).map((b) => b.text)).toEqual(['Autre cas', 'Cas commune', 'Repli'])
    expect(vm.toolbarState.choix?.indexBranche).toBe(0)
    vm.toolbarActions.retirerBranche()
    await settle()
    expect(documentInvalidPath(doc.value)).toBeNull()
    expect(positionsBranche(ed).map((b) => b.text)).toEqual(['Cas commune', 'Repli'])
  })

  it('changer de territoire ramène toujours l’onglet à la Branche appliquée, même si elle ne change pas', async () => {
    const { wrapper, territoire } = await monterEditeur(docAvecChoix())
    await requis(wrapper.findAll('[data-choix-onglet]')[2], 'onglet 3').trigger('click')
    await settle()
    expect(wrapper.find('[data-choix-onglet][aria-selected="true"]').text()).toContain('Sinon')
    // Autre commune : la Branche appliquée reste la même (0), l'onglet manuel ne tient pas.
    territoire.value = requis(atelierReferenceFixture.find((t) => t.territoire === '22002'), 'commune B fixture')
    await settle()
    const actif = wrapper.find('[data-choix-onglet][aria-selected="true"]')
    expect(actif.attributes('data-branche-appliquee')).toBeDefined()
    expect(actif.text()).toContain('Branche 1')
  })

  it('seule la Branche appliquée est marquée visiblement ; les autres gardent l’information en nom accessible ; « Sinon » sans ligne de règle', async () => {
    const { wrapper } = await monterEditeur(docAvecChoix())
    const onglets = wrapper.findAll('[data-choix-onglet]')
    for (const [i, o] of onglets.entries()) {
      if (i === 0) {
        expect(o.text()).toContain('S’applique à ce territoire')
      } else {
        expect(o.text()).not.toContain('pas la Branche de ce territoire')
        expect(o.attributes('aria-label')).toContain('pas la Branche de ce territoire')
      }
    }
    const sinon = requis(onglets[2], 'onglet 3')
    expect(sinon.text().split('Sinon')).toHaveLength(2)
    expect(sinon.findAll('[data-choix-regle]')).toHaveLength(0)
  })

  it('destination interdite unifiée : item de liste refusé à l’insertion, au validateur et à la boîte', async () => {
    const docListe: CahierDocument = {
      type: 'doc',
      content: [{
        type: 'bulletList',
        content: [{ type: 'listItem', content: [texte('Dans la liste')] }],
      }],
    }
    expect(documentInvalidPath(docListe)).toBeNull()
    const docAvecChoixEnListe: CahierDocument = {
      type: 'doc',
      content: [{
        type: 'bulletList',
        content: [{
          type: 'listItem',
          content: [{ type: 'choix', content: [
            { type: 'branche', attrs: { expression: 'A' }, content: [texte('X')] },
            { type: 'branche', content: [] },
          ] }],
        }],
      }],
    }
    expect(documentInvalidPath(docAvecChoixEnListe)).not.toBeNull()
    const { ed, vm, doc } = await monterEditeur(docListe)
    let posTexte = -1
    ed.state.doc.descendants((n, pos) => { if (n.isText && posTexte < 0) posTexte = pos + 1; return true })
    ed.commands.setTextSelection(posTexte)
    await settle()
    // Refus nommé pour sa vraie raison (revue) : item de liste, pas un Choix imbriqué.
    expect(vm.toolbarState.choixRefus).toContain('liste')
    const avant = JSON.stringify(doc.value)
    vm.toolbarActions.insertChoix()
    await settle()
    expect(JSON.stringify(doc.value)).toBe(avant)
  })

  it('coller un Choix sur une sélection non vide en cellule interdite n’efface pas la sélection', async () => {
    const docTable: CahierDocument = {
      type: 'doc',
      content: [
        texte('Avant'),
        {
          type: 'table',
          content: [{
            type: 'tableRow',
            content: [{ type: 'tableCell', content: [texte('Texte de la cellule')] }],
          }],
        },
      ],
    }
    const { ed, doc } = await monterEditeur(docTable)
    // Fabrique le fragment Choix sérialisé comme un presse-papiers externe le porterait.
    const choixJson: JSONContent = JSON.parse(JSON.stringify(requis(docAvecChoix().content?.[1], 'choix fixture')))
    ed.commands.setTextSelection(1)
    ed.commands.insertContent(choixJson)
    await settle()
    let posChoix = -1
    ed.state.doc.descendants((node, pos) => {
      if (node.type.name === 'choix' && posChoix < 0) posChoix = pos
      return true
    })
    const noeudChoix = requis(ed.state.doc.nodeAt(posChoix), 'nœud choix')
    const slice = ed.state.doc.slice(posChoix, posChoix + noeudChoix.nodeSize)
    const { dom } = ed.view.serializeForClipboard(slice)
    const parsed = DOMParser.fromSchema(ed.schema).parseSlice(dom)
    // Sélectionne le texte de la cellule (non vide), puis colle.
    let debutCellule = -1
    let finCellule = -1
    ed.state.doc.descendants((n, pos) => {
      if (n.type.name === 'tableCell') { debutCellule = pos + 2; finCellule = pos + n.nodeSize - 2 }
      return true
    })
    ed.commands.setTextSelection({ from: debutCellule, to: finCellule })
    const selAvant = { from: ed.state.selection.from, to: ed.state.selection.to }
    const gere = ed.view.someProp('handlePaste', (f: PasteHandler) => f(ed.view, new ClipboardEvent('paste'), parsed))
    await settle()
    expect(gere).toBe(true)
    // La sélection visée n'a pas été effacée par un slice vidé de son Choix.
    expect({ from: ed.state.selection.from, to: ed.state.selection.to }).toEqual(selAvant)
    expect(JSON.stringify(doc.value)).toContain('Texte de la cellule')
    expect(choixDansCellule(ed)).toBe(0)
    expect(documentInvalidPath(doc.value)).toBeNull()
  })
})
