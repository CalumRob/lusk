/**
 * Copier-coller de figure entre Cahiers (#1654 revue) : le presse-papiers
 * porte les Conditions référencées par les expressions de la figure (et
 * l'identité du Cahier source). Collé dans le même Cahier avec les mêmes
 * lettres au même contenu, les lettres sont gardées ; sinon les Conditions
 * sont importées sous des lettres neuves et l'expression réécrite — jamais
 * de réattribution silencieuse à une autre Condition de même lettre, jamais
 * d'élargissement. Un collage = un pas d'annulation (figure + liste).
 *
 * Revue 2 : la charge du presse-papiers est validée en forme fermée (une
 * entrée hostile refuse tout), un collage de plusieurs figures est UNE passe
 * d'import, et une figure filtrée sans Conditions valides retombe en texte
 * comme une figure corrompue (#1646) — jamais liée à la lettre de même nom
 * de la cible.
 */
import { afterEach, describe, expect, it, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import { defineComponent, nextTick, ref, type Ref } from 'vue'
import { AllSelection, NodeSelection, TextSelection } from '@tiptap/pm/state'

import DocumentEditor from '../atelier/DocumentEditor.vue'
import { documentInvalidPath } from '@/cahier/document'
import type { CahierPage } from '@/cahier/cahier'
import { LISTE_CONDITIONS_VIDE, type ListeConditionsCahier } from '@/cahier/conditions/listeCahier'
import type { CahierFigureSpec } from '@/cahier/figure/types'

const VALEUR_A = {
  nom: 'Grosses communes',
  condition: {
    kind: 'valeur' as const,
    cellule: { resource: 'population', coordinates: {} },
    niveauMesure: 'commune' as const,
    condition: { kind: 'au-moins' as const, valeur: 20_000 },
  },
}
const LISTE_SOURCE: ListeConditionsCahier = { entrees: { A: VALEUR_A }, allouees: 1 }

/** La liste d'une cible dont la lettre A est une AUTRE Condition (niveau). */
const listeCibleAutreA = (): ListeConditionsCahier => ({
  entrees: { A: { condition: { kind: 'niveau', niveaux: ['region'] } } },
  allouees: 1,
})

const specAvecFiltre = (filtre?: string): CahierFigureSpec => ({
  prereglage: 'nuage', mark: 'point', rows: { kind: 'level', level: 'commune' },
  encodings: { x: { resource: 'population', coordinates: {} }, y: { resource: 'population', coordinates: {} } },
  display: {}, texts: {}, ...(filtre ? { filtre } : {}),
})
const SPEC_FILTREE = specAvecFiltre('A')

const noeudFigure = (id: string, spec: CahierFigureSpec) => ({
  type: 'figure',
  attrs: { spec, width: 'full', align: 'left', height: 'normal', id },
  content: [
    { type: 'figureTitle', attrs: { auto: false }, content: [{ type: 'text', text: `Titre ${id}` }] },
    { type: 'figureSubtitle', attrs: { auto: true } },
    { type: 'figureAxisX', attrs: { auto: true } },
    { type: 'figureAxisY', attrs: { auto: true } },
    { type: 'figureLegend', attrs: { auto: true } },
    { type: 'figureSource', attrs: { auto: true } },
  ],
})

const docAvecFigure = () => ({
  type: 'doc',
  content: [
    { type: 'paragraph', content: [{ type: 'text', text: 'Avant' }] },
    noeudFigure('fig-source', SPEC_FILTREE),
  ],
})

const docAvecFigures = (specs: Array<[string, CahierFigureSpec]>) => ({
  type: 'doc',
  content: [
    { type: 'paragraph', content: [{ type: 'text', text: 'Avant' }] },
    ...specs.map(([id, spec]) => noeudFigure(id, spec)),
    { type: 'paragraph', content: [{ type: 'text', text: 'Après' }] },
  ],
})

const docVide = () => ({
  type: 'doc',
  content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Cible' }] }],
})

const montages: Array<{ unmount: () => void }> = []
afterEach(() => { montages.splice(0).forEach((w) => w.unmount()) })

async function settle() {
  for (let i = 0; i < 4; i++) { await nextTick(); await new Promise((r) => setTimeout(r, 0)) }
}

interface OptionsMontage {
  /** Sans liste dans le contexte (la Règle de Page voyage seule). */
  sansListe?: boolean
  page?: Ref<CahierPage>
}

function monterEditeur(docInitial: unknown, listeRef: Ref<ListeConditionsCahier>, cahierId: string, options: OptionsMontage = {}) {
  const synchroniser = vi.fn((liste: ListeConditionsCahier, _regle: string | null) => { listeRef.value = liste })
  const ctx = {
    reference: ref<any>([]), cohorts: ref<any[]>([]), discovery: ref<any>([]),
    loading: ref(false), erreur: ref<string | null>(null), editable: ref(true),
    ...(options.sansListe ? {} : { conditionsDuCahier: listeRef }),
    cahierId: { value: cahierId },
    synchroniserConditions: synchroniser,
  }
  const doc = ref(docInitial as any)
  const emis: any[] = []
  const Harness = defineComponent({
    components: { DocumentEditor },
    setup() { return { doc } },
    methods: { surMiseAJour(valeur: unknown) { emis.push(JSON.parse(JSON.stringify(valeur))); doc.value = valeur } },
    template: '<DocumentEditor ref="ed" :model-value="doc" :editable="true" @update:modelValue="surMiseAJour" />',
  })
  const provide: Record<string, unknown> = { cahierFigureContext: ctx }
  if (options.page) provide.reglePageCourante = options.page
  const wrapper = mount(Harness, { global: { provide, stubs: { teleport: true } } })
  montages.push(wrapper)
  return { wrapper, doc, ctx, emis, synchroniser }
}

function figuresDe(doc: Ref<any>): Array<{ id: string; spec: CahierFigureSpec }> {
  const out: Array<{ id: string; spec: CahierFigureSpec }> = []
  const visite = (n: any) => {
    if (n?.type === 'figure') out.push({ id: n.attrs?.id, spec: n.attrs?.spec })
    for (const enfant of n?.content ?? []) visite(enfant)
  }
  visite(doc.value)
  return out
}

function pressePapiers() {
  const data = new Map<string, string>()
  return {
    data,
    clipboardData: {
      setData: (type: string, valeur: string) => { data.set(type, valeur) },
      getData: (type: string) => data.get(type) ?? '',
      clearData: () => { data.clear() },
      types: ['text/html', 'text/plain'],
    },
  }
}

function evenementPressePapier(type: 'copy' | 'paste', clipboardData: unknown): Event {
  const ev = new Event(type, { cancelable: true, bubbles: true })
  Object.defineProperty(ev, 'clipboardData', { value: clipboardData })
  return ev
}

const editeurDe = (editeur: ReturnType<typeof monterEditeur>) => (editeur.wrapper.findComponent(DocumentEditor).vm as any).editor

async function copierFigure(editeur: ReturnType<typeof monterEditeur>) {
  const ed = editeurDe(editeur)
  let posFigure = -1
  ed.state.doc.descendants((node: any, pos: number) => {
    if (node.type.name === 'figure' && posFigure < 0) posFigure = pos
    return true
  })
  expect(posFigure).toBeGreaterThanOrEqual(0)
  ed.view.dispatch(ed.state.tr.setSelection(NodeSelection.create(ed.state.doc, posFigure)))
  await settle()
  const pp = pressePapiers()
  ed.view.dom.dispatchEvent(evenementPressePapier('copy', pp.clipboardData))
  await settle()
  return pp
}

async function copierTout(editeur: ReturnType<typeof monterEditeur>) {
  const ed = editeurDe(editeur)
  ed.view.dispatch(ed.state.tr.setSelection(new AllSelection(ed.state.doc)))
  await settle()
  const pp = pressePapiers()
  ed.view.dom.dispatchEvent(evenementPressePapier('copy', pp.clipboardData))
  await settle()
  return pp
}

async function coller(editeur: ReturnType<typeof monterEditeur>, pp: ReturnType<typeof pressePapiers>) {
  const ed = editeurDe(editeur)
  ed.view.focus()
  ed.view.dispatch(ed.state.tr.setSelection(TextSelection.create(ed.state.doc, 1)))
  await settle()
  ed.view.dom.dispatchEvent(evenementPressePapier('paste', pp.clipboardData))
  await settle()
  return ed
}

/** Le HTML d'une copie dont la charge de Conditions est remplacée (ou retirée) — le presse-papiers d'un tiers. */
function avecCharge(html: string, charge: unknown | null): string {
  const parsed = new DOMParser().parseFromString(html, 'text/html')
  parsed.querySelectorAll('figure[data-conditions-ref]').forEach((figure) => {
    if (charge === null) figure.removeAttribute('data-conditions-ref')
    else figure.setAttribute('data-conditions-ref', typeof charge === 'string' ? charge : JSON.stringify(charge))
  })
  return parsed.body.innerHTML
}

const texteDe = (doc: Ref<any>): string => {
  const out: string[] = []
  const visite = (n: any) => {
    if (typeof n?.text === 'string') out.push(n.text)
    for (const enfant of n?.content ?? []) visite(enfant)
  }
  visite(doc.value)
  return out.join(' ')
}

describe('copier-coller de figure et Conditions du Cahier (#1654 revue)', () => {
  it('même Cahier, lettre intacte : le collage garde la lettre, la liste ne change pas', async () => {
    const listeSource = ref<ListeConditionsCahier>(JSON.parse(JSON.stringify(LISTE_SOURCE)))
    const source = monterEditeur(docAvecFigure(), listeSource, 'cahier-a')
    await settle()
    const pp = await copierFigure(source)
    expect(pp.data.get('text/html')).toContain('data-conditions-ref')

    // Même Cahier, contenu inchangé : un second éditeur sur la même liste.
    const listeCible = ref<ListeConditionsCahier>(JSON.parse(JSON.stringify(LISTE_SOURCE)))
    const cible = monterEditeur(docVide(), listeCible, 'cahier-a')
    await settle()
    await coller(cible, pp)

    const figures = figuresDe(cible.doc)
    expect(figures).toHaveLength(1)
    expect(figures[0]!.spec.filtre).toBe('A')
    expect(listeCible.value).toEqual(LISTE_SOURCE)
    // Rien ne fuit dans le document stocké de la cible.
    expect(JSON.stringify(cible.doc.value)).not.toContain('conditionsRef')
  })

  it('autre Cahier : les Conditions référencées sont importées sous des lettres neuves, l’expression réécrite', async () => {
    const listeSource = ref<ListeConditionsCahier>(JSON.parse(JSON.stringify(LISTE_SOURCE)))
    const source = monterEditeur(docAvecFigure(), listeSource, 'cahier-a')
    await settle()
    const pp = await copierFigure(source)

    const listeCible = ref<ListeConditionsCahier>(listeCibleAutreA())
    const cible = monterEditeur(docVide(), listeCible, 'cahier-b')
    await settle()
    const ed = await coller(cible, pp)

    const figures = figuresDe(cible.doc)
    expect(figures).toHaveLength(1)
    // Jamais réattribuée à la Condition A (niveau) de la cible : import en B.
    expect(figures[0]!.spec.filtre).toBe('B')
    expect(listeCible.value.entrees.A).toEqual({ condition: { kind: 'niveau', niveaux: ['region'] } })
    expect(listeCible.value.entrees.B).toEqual(VALEUR_A)
    expect(listeCible.value.allouees).toBe(2)

    // Un seul annuler retire la figure ET l'import : l'état de la liste revient
    // tel quel (compteur compris) — la lettre importée n'a plus aucune
    // expression qui la nomme, sa réutilisation ne peut rien réattribuer.
    ed.commands.undo()
    await settle()
    expect(figuresDe(cible.doc)).toHaveLength(0)
    expect(listeCible.value.entrees.B).toBeUndefined()
    expect(listeCible.value.allouees).toBe(1)
  })

  it('lettre changée depuis la copie (même Cahier) : jamais de réattribution silencieuse', async () => {
    const listeSource = ref<ListeConditionsCahier>(JSON.parse(JSON.stringify(LISTE_SOURCE)))
    const source = monterEditeur(docAvecFigure(), listeSource, 'cahier-a')
    await settle()
    const pp = await copierFigure(source)

    // Entre copie et collage, A a changé de seuil dans le Cahier.
    const listeCible = ref<ListeConditionsCahier>({
      entrees: {
        A: {
          nom: 'Grosses communes',
          condition: {
            kind: 'valeur',
            cellule: { resource: 'population', coordinates: {} },
            niveauMesure: 'commune',
            condition: { kind: 'au-moins', valeur: 50_000 },
          },
        },
      },
      allouees: 1,
    })
    const cible = monterEditeur(docVide(), listeCible, 'cahier-a')
    await settle()
    await coller(cible, pp)

    const figures = figuresDe(cible.doc)
    expect(figures).toHaveLength(1)
    expect(figures[0]!.spec.filtre).toBe('B')
    const aCible = listeCible.value.entrees.A!.condition
    expect(aCible.kind === 'valeur' && aCible.condition.kind === 'au-moins' ? aCible.condition.valeur : undefined).toBe(50_000)
    expect(listeCible.value.entrees.B).toEqual(VALEUR_A)
  })

  it('figure sans filtre : la copie ne porte aucune Condition et le collage insère la figure telle quelle', async () => {
    const listeSource = ref<ListeConditionsCahier>(JSON.parse(JSON.stringify(LISTE_SOURCE)))
    const source = monterEditeur(docAvecFigures([['fig-nue', specAvecFiltre()]]), listeSource, 'cahier-a')
    await settle()
    const pp = await copierFigure(source)
    const html = pp.data.get('text/html') ?? ''
    expect(html).toContain('data-cahier-figure')
    expect(html).not.toContain('data-conditions-ref')

    const listeCible = ref<ListeConditionsCahier>(listeCibleAutreA())
    const cible = monterEditeur(docVide(), listeCible, 'cahier-b')
    await settle()
    await coller(cible, pp)

    const figures = figuresDe(cible.doc)
    expect(figures).toHaveLength(1)
    expect(figures[0]!.spec.filtre).toBeUndefined()
    expect(listeCible.value).toEqual(listeCibleAutreA())
  })

  describe('charge du presse-papiers hostile (revue 2, bloquant)', () => {
    const conditionA = VALEUR_A.condition
    const chargesHostiles: Array<[string, unknown]> = [
      ['nom numérique', { cahierId: 'cahier-a', entrees: { A: { nom: 123, condition: conditionA } } }],
      ['condition nulle', { cahierId: 'cahier-a', entrees: { A: { condition: null } } }],
      ['kind inconnu', { cahierId: 'cahier-a', entrees: { A: { condition: { kind: 'bogus' } } } }],
      ['clé en trop dans l’entrée', { cahierId: 'cahier-a', entrees: { A: { condition: conditionA, extra: 1 } } }],
      ['clé en trop dans la condition', { cahierId: 'cahier-a', entrees: { A: { condition: { ...conditionA, extra: 1 } } } }],
      ['lettre en minuscule', { cahierId: 'cahier-a', entrees: { a: { condition: conditionA } } }],
      ['seuil invalide', { cahierId: 'cahier-a', entrees: { A: { condition: { ...conditionA, condition: { kind: 'au-moins', valeur: 'beaucoup' } } } } }],
      ['une entrée saine et une hostile', { cahierId: 'cahier-a', entrees: { A: VALEUR_A, B: { nom: 7, condition: conditionA } } }],
    ]

    it.each(chargesHostiles)('%s : aucun plantage, liste inchangée, document valide, figure retombée en texte', async (_nom, charge) => {
      const listeSource = ref<ListeConditionsCahier>(JSON.parse(JSON.stringify(LISTE_SOURCE)))
      const source = monterEditeur(docAvecFigure(), listeSource, 'cahier-a')
      await settle()
      const pp = await copierFigure(source)
      pp.data.set('text/html', avecCharge(pp.data.get('text/html') ?? '', charge))

      const erreurs: unknown[] = []
      const surErreur = (e: ErrorEvent) => { erreurs.push(e.error ?? e.message) }
      window.addEventListener('error', surErreur)
      try {
        const listeCible = ref<ListeConditionsCahier>(listeCibleAutreA())
        const cible = monterEditeur(docVide(), listeCible, 'cahier-b')
        await settle()
        await coller(cible, pp)

        expect(erreurs).toEqual([])
        expect(listeCible.value).toEqual(listeCibleAutreA())
        // La figure filtrée n'est jamais liée à la lettre A de la cible.
        expect(figuresDe(cible.doc)).toHaveLength(0)
        expect(texteDe(cible.doc)).toContain('Titre fig-source')
        expect(documentInvalidPath(cible.doc.value)).toBeNull()
        expect(JSON.stringify(cible.doc.value)).not.toContain('conditionsRef')
      } finally {
        window.removeEventListener('error', surErreur)
      }
    })
  })

  describe('collage sans Conditions référencées valides (revue 2)', () => {
    it('presse-papiers externe : la figure filtrée tombe en texte, la lettre A de la cible n’est jamais liée', async () => {
      const listeSource = ref<ListeConditionsCahier>(JSON.parse(JSON.stringify(LISTE_SOURCE)))
      const source = monterEditeur(docAvecFigure(), listeSource, 'cahier-a')
      await settle()
      const pp = await copierFigure(source)
      pp.data.set('text/html', avecCharge(pp.data.get('text/html') ?? '', null))
      expect(pp.data.get('text/html')).not.toContain('data-conditions-ref')

      const listeCible = ref<ListeConditionsCahier>(listeCibleAutreA())
      const cible = monterEditeur(docVide(), listeCible, 'cahier-a')
      await settle()
      await coller(cible, pp)

      expect(figuresDe(cible.doc)).toHaveLength(0)
      expect(texteDe(cible.doc)).toContain('Titre fig-source')
      expect(listeCible.value).toEqual(listeCibleAutreA())
      expect(documentInvalidPath(cible.doc.value)).toBeNull()
    })

    it('lettre absente de la charge (la Condition n’existait plus à la copie) : la figure tombe en texte', async () => {
      const spec = specAvecFiltre('A ET B')
      const listeSource = ref<ListeConditionsCahier>(JSON.parse(JSON.stringify(LISTE_SOURCE)))
      const source = monterEditeur(docAvecFigures([['fig-ab', spec]]), listeSource, 'cahier-a')
      await settle()
      const pp = await copierFigure(source)
      // La copie ne porte que A : B n'existe pas dans la liste source.
      expect(pp.data.get('text/html')).toContain('data-conditions-ref')

      const listeCible = ref<ListeConditionsCahier>({
        entrees: { ...JSON.parse(JSON.stringify(LISTE_SOURCE.entrees)), B: { condition: { kind: 'niveau', niveaux: ['region'] } } },
        allouees: 2,
      })
      const avant = JSON.parse(JSON.stringify(listeCible.value))
      const cible = monterEditeur(docVide(), listeCible, 'cahier-a')
      await settle()
      await coller(cible, pp)

      expect(figuresDe(cible.doc)).toHaveLength(0)
      expect(texteDe(cible.doc)).toContain('Titre fig-ab')
      expect(listeCible.value).toEqual(avant)
    })

    it('figure au filtre vide : le collage reste une figure, sans toucher la liste', async () => {
      const listeSource = ref<ListeConditionsCahier>(JSON.parse(JSON.stringify(LISTE_SOURCE)))
      const source = monterEditeur(docAvecFigures([['fig-nue', specAvecFiltre()]]), listeSource, 'cahier-a')
      await settle()
      const pp = await copierFigure(source)
      pp.data.set('text/html', avecCharge(pp.data.get('text/html') ?? '', null))

      const listeCible = ref<ListeConditionsCahier>(listeCibleAutreA())
      const cible = monterEditeur(docVide(), listeCible, 'cahier-b')
      await settle()
      await coller(cible, pp)

      expect(figuresDe(cible.doc)).toHaveLength(1)
      expect(listeCible.value).toEqual(listeCibleAutreA())
    })
  })

  it('plusieurs figures collées : une seule passe d’import, une lettre cible par Condition source (revue 2)', async () => {
    const listeSource = ref<ListeConditionsCahier>(JSON.parse(JSON.stringify(LISTE_SOURCE)))
    const source = monterEditeur(
      docAvecFigures([['fig-1', specAvecFiltre('A')], ['fig-2', specAvecFiltre('A')]]),
      listeSource,
      'cahier-a',
    )
    await settle()
    const pp = await copierTout(source)
    expect((pp.data.get('text/html') ?? '').match(/data-conditions-ref/g)).toHaveLength(2)

    const listeCible = ref<ListeConditionsCahier>(listeCibleAutreA())
    const cible = monterEditeur(docVide(), listeCible, 'cahier-b')
    await settle()
    const ed = await coller(cible, pp)

    const figures = figuresDe(cible.doc)
    expect(figures).toHaveLength(2)
    // Les deux figures partagent la Condition A de la source : UNE lettre cible.
    expect(figures.map((f) => f.spec.filtre)).toEqual(['B', 'B'])
    expect(Object.keys(listeCible.value.entrees)).toEqual(['A', 'B'])
    expect(listeCible.value.allouees).toBe(2)

    ed.commands.undo()
    await settle()
    expect(figuresDe(cible.doc)).toHaveLength(0)
    expect(listeCible.value.allouees).toBe(1)
  })
})

describe('document émis et synchronisation des attributs de session (revue 2)', () => {
  const docParagraphe = () => ({
    type: 'doc',
    content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Bonjour le monde' }] }],
  })

  it('aucun document émis ne porte les attributs de session du nœud racine', async () => {
    const liste = ref<ListeConditionsCahier>(JSON.parse(JSON.stringify(LISTE_SOURCE)))
    const page = ref<CahierPage>({ id: 'p1', title: 'P', document: docParagraphe() as never, regle: 'A' })
    const editeur = monterEditeur(docParagraphe(), liste, 'cahier-a', { page })
    await settle()
    const ed = editeurDe(editeur)
    ed.commands.insertContent('x')
    await settle()
    const vm = editeur.wrapper.findComponent(DocumentEditor).vm as any
    vm.appliquerConditionsEtRegle({ entrees: { ...LISTE_SOURCE.entrees, B: { condition: { kind: 'niveau', niveaux: ['region'] } } }, allouees: 2 }, 'B')
    await settle()
    ed.commands.undo()
    await settle()

    expect(editeur.emis.length).toBeGreaterThan(1)
    for (const doc of editeur.emis) {
      expect(doc.attrs?.conditions).toBeUndefined()
      expect(doc.attrs?.regle).toBeUndefined()
      expect(JSON.stringify(doc)).not.toContain('"conditions"')
    }
  })

  it('une Règle de Page changée seule, sans liste portée, est synchronisée vers le Cahier', async () => {
    const liste = ref<ListeConditionsCahier>(LISTE_CONDITIONS_VIDE)
    const page = ref<CahierPage>({ id: 'p1', title: 'P', document: docParagraphe() as never })
    const editeur = monterEditeur(docParagraphe(), liste, 'cahier-a', { page, sansListe: true })
    await settle()
    const ed = editeurDe(editeur)
    ed.view.dispatch(ed.state.tr.setDocAttribute('regle', 'A'))
    await settle()

    expect(editeur.synchroniser).toHaveBeenCalledTimes(1)
    expect(editeur.synchroniser).toHaveBeenCalledWith(LISTE_CONDITIONS_VIDE, 'A')
  })

  it('un document égal renvoyé par le parent hors de l’anneau d’échos ne réinitialise pas l’éditeur', async () => {
    const liste = ref<ListeConditionsCahier>(JSON.parse(JSON.stringify(LISTE_SOURCE)))
    const page = ref<CahierPage>({ id: 'p1', title: 'P', document: docParagraphe() as never, regle: 'A' })
    const editeur = monterEditeur(docParagraphe(), liste, 'cahier-a', { page })
    await settle()
    const ed = editeurDe(editeur)
    ed.view.dispatch(ed.state.tr.setSelection(TextSelection.create(ed.state.doc, 4, 9)))
    await settle()

    // Un objet neuf du contenu même de l'éditeur (sans ses attributs de
    // session) : aucune émission récente ne le porte, aucune identité commune.
    const { attrs: _session, ...contenu } = JSON.parse(JSON.stringify(ed.getJSON()))
    void _session
    expect(editeur.emis).toHaveLength(0)
    editeur.doc.value = contenu
    await settle()

    expect(ed.state.selection.from).toBe(4)
    expect(ed.state.selection.to).toBe(9)
  })
})
