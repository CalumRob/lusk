/**
 * Copier-coller de figure entre Cahiers (#1654 revue) : le presse-papiers
 * porte les Conditions référencées par les expressions de la figure (et
 * l'identité du Cahier source). Collé dans le même Cahier avec les mêmes
 * lettres au même contenu, les lettres sont gardées ; sinon les Conditions
 * sont importées sous des lettres neuves et l'expression réécrite — jamais
 * de réattribution silencieuse à une autre Condition de même lettre, jamais
 * d'élargissement. Un collage = un pas d'annulation (figure + liste).
 */
import { afterEach, describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import { defineComponent, nextTick, ref, type Ref } from 'vue'
import { NodeSelection, TextSelection } from '@tiptap/pm/state'

import DocumentEditor from '../atelier/DocumentEditor.vue'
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

const SPEC_FILTREE: CahierFigureSpec = {
  prereglage: 'nuage', mark: 'point', rows: { kind: 'level', level: 'commune' },
  encodings: { x: { resource: 'population', coordinates: {} }, y: { resource: 'population', coordinates: {} } },
  display: {}, texts: {}, filtre: 'A',
}

const docAvecFigure = () => ({
  type: 'doc',
  content: [
    { type: 'paragraph', content: [{ type: 'text', text: 'Avant' }] },
    {
      type: 'figure',
      attrs: { spec: SPEC_FILTREE, width: 'full', align: 'left', height: 'normal', id: 'fig-source' },
      content: [
        { type: 'figureTitle', attrs: { auto: true } },
        { type: 'figureSubtitle', attrs: { auto: true } },
        { type: 'figureAxisX', attrs: { auto: true } },
        { type: 'figureAxisY', attrs: { auto: true } },
        { type: 'figureLegend', attrs: { auto: true } },
        { type: 'figureSource', attrs: { auto: true } },
      ],
    },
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

function monterEditeur(docInitial: unknown, listeRef: Ref<ListeConditionsCahier>, cahierId: string) {
  const ctx = {
    reference: ref<any>([]), cohorts: ref<any[]>([]), discovery: ref<any>([]),
    loading: ref(false), erreur: ref<string | null>(null), editable: ref(true),
    conditionsDuCahier: listeRef,
    cahierId: { value: cahierId },
    synchroniserConditions: (liste: ListeConditionsCahier) => { listeRef.value = liste },
  }
  const doc = ref(docInitial as any)
  const Harness = defineComponent({
    components: { DocumentEditor },
    setup() { return { doc } },
    template: '<DocumentEditor ref="ed" :model-value="doc" :editable="true" @update:modelValue="doc = $event" />',
  })
  const wrapper = mount(Harness, { global: { provide: { cahierFigureContext: ctx }, stubs: { teleport: true } } })
  montages.push(wrapper)
  return { wrapper, doc, ctx }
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
      types: ['text/html', 'text/plain'],
    },
  }
}

function evenementPressePapier(type: 'copy' | 'paste', clipboardData: unknown): Event {
  const ev = new Event(type, { cancelable: true, bubbles: true })
  Object.defineProperty(ev, 'clipboardData', { value: clipboardData })
  return ev
}

async function copierFigure(editeur: ReturnType<typeof monterEditeur>) {
  const ed = (editeur.wrapper.findComponent(DocumentEditor).vm as any).editor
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

async function coller(editeur: ReturnType<typeof monterEditeur>, pp: ReturnType<typeof pressePapiers>) {
  const ed = (editeur.wrapper.findComponent(DocumentEditor).vm as any).editor
  ed.view.focus()
  ed.view.dispatch(ed.state.tr.setSelection(TextSelection.create(ed.state.doc, 1)))
  await settle()
  ed.view.dom.dispatchEvent(evenementPressePapier('paste', pp.clipboardData))
  await settle()
  return ed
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

    const listeCible = ref<ListeConditionsCahier>({
      entrees: {
        A: { condition: { kind: 'niveau', niveaux: ['region'] } },
      },
      allouees: 1,
    })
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

  it('presse-papiers sans Conditions référencées : aucune condition importée pour une figure sans filtre', async () => {
    const listeSource = ref<ListeConditionsCahier>(JSON.parse(JSON.stringify(LISTE_SOURCE)))
    const source = monterEditeur(docVide(), listeSource, 'cahier-a')
    await settle()
    const ed = (source.wrapper.findComponent(DocumentEditor).vm as any).editor
    const pp = pressePapiers()
    ed.view.dom.dispatchEvent(evenementPressePapier('copy', pp.clipboardData))
    await settle()
    expect(pp.data.get('text/html') ?? '').not.toContain('data-conditions-ref')
    expect(LISTE_CONDITIONS_VIDE.entrees).toEqual({})
  })
})
