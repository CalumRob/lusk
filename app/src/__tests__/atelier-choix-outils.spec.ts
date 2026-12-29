import { describe, expect, it, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import { defineComponent, nextTick, ref } from 'vue'

vi.mock('@/cahier/figure/grammar', () => ({
  composeFigure: () => ({ level: 'commune', title: 'T', subtitle: '', axes: { x: { title: 'X', unit: '' }, y: { title: 'Y', unit: '' } }, legend: { title: '', entries: [] }, points: [], sources: { visible: false, entries: [] } }),
  cellulesLiees: () => [],
}))

import DocumentEditor from '../atelier/DocumentEditor.vue'
import ChoixOutils from '../atelier/ChoixOutils.vue'
import PanneauConditionsPage from '../cahier/regles/PanneauConditionsPage.vue'
import { insererChoix } from '../atelier/pmJson'
import { CHOIX_CONDITIONS_LABEL, CHOIX_CONDITIONS_TITRE_LABEL, CHOIX_REFUS_IMBRIQUE_LABEL } from '@/cahier/content'
import { nouveauChoixDoc } from '@/cahier/regles/projectionChoix'
import { documentInvalidPath, CAHIER_SCHEMA_VERSION } from '@/cahier/document'
import { parseCahier } from '@/cahier/cahier'
import { createDeviceCahierStore } from '@/cahier/deviceStore'
import type { Territoire } from '@/payload/types'
import { cleContexteFigureCahier } from '@/atelier/contexteFigure'

const rennes: Territoire = { territoire: '35238', type: 'commune', nom: 'Rennes', epci: '243500139', departement: '35', region: '53' } as unknown as Territoire
const reference: Territoire[] = [rennes]

async function settle() {
  for (let i = 0; i < 6; i++) await nextTick()
  await new Promise((r) => setTimeout(r, 30))
}

async function monter(docInit: any) {
  const territoire = ref<Territoire | null>(rennes)
  const referenceRef = ref<any>(reference)
  const cohorts = ref<any[]>([])
  const discovery = ref<any>([])
  const loading = ref(false)
  const erreur = ref<string | null>(null)
  const editable = ref(true)
  const clesEnVol = ref<ReadonlySet<string>>(new Set())

  const Harness = defineComponent({
    components: { DocumentEditor, ChoixOutils },
    setup() {
      const doc = ref(docInit)
      const edRef = ref<any>(null)
      return { doc, edRef, territoire, referenceRef, cohorts, discovery }
    },
    template: `<div>
      <DocumentEditor ref="edRef" :model-value="doc" :editable="true" @update:modelValue="doc = $event" />
      <ChoixOutils :editor="edRef?.editor" :territoire="territoire" :reference="referenceRef" :cohorts="cohorts" :discovery="discovery" />
    </div>`,
  })

  const wrapper = mount(Harness, {
    attachTo: document.body,
    global: {
      provide: {
        [cleContexteFigureCahier]: { reference: referenceRef, cohorts, discovery, loading, erreur, editable, territoire, clesEnVol },
      },
      stubs: { teleport: true },
    },
  })
  await settle()
  const de = wrapper.findComponent(DocumentEditor)
  const vm: any = de.vm
  const ed = vm.editor?.value ?? vm.editor
  await settle()
  return { wrapper, ed }
}

function selectInsideBranche(ed: any, index: number) {
  let choixPos = -1
  ed.state.doc.descendants((n: any, p: number) => { if (n.type.name === 'choix') { choixPos = p; return false } })
  const choixNode = ed.state.doc.nodeAt(choixPos)
  let offset = 1
  for (let i = 0; i < choixNode.childCount; i++) {
    if (i === index) {
      // +1 enters branche, +1 enters its first block (paragraph)
      ed.commands.setTextSelection(choixPos + offset + 2)
      return
    }
    offset += choixNode.child(i).nodeSize
  }
}

/**
 * Attend la réaction réelle de l’éditeur (transactions/sélection lues par le
 * composant lui-même) : aucun tick manuel — le câblage du test est celui de
 * l’Atelier, qui ne passe aucun prop de version (#1632 item 2).
 */
async function stabiliser() {
  await settle()
}

describe('ChoixOutils (#1632)', () => {
  it('insert Choix : deux Branches, dernière = Sinon', async () => {
    const { wrapper, ed } = await monter({ type: 'doc', content: [{ type: 'paragraph' }] })
    ed.commands.focus('end')
    await stabiliser()
    const btn = wrapper.find('[data-choix-inserer]')
    expect(btn.exists()).toBe(true)
    await btn.trigger('click')
    await stabiliser()
    const choix = (ed.getJSON().content as any[]).find((n: any) => n.type === 'choix')
    expect(choix).toBeTruthy()
    expect(choix.content).toHaveLength(2)
    expect(choix.content[0].attrs?.expression).toBe('A')
    expect(choix.content[1].attrs?.expression).toBeFalsy()
    wrapper.unmount()
  })

  it('« Mettre sous condition » sur une figure => une Branche + Sinon vide', async () => {
    const doc = {
      type: 'doc',
      content: [
        { type: 'paragraph', content: [{ type: 'text', text: 'avant' }] },
        { type: 'figure', attrs: { spec: { mark: 'bar', encodings: {}, rows: { kind: 'level', level: 'commune' } }, width: 'full', align: 'left', height: 'normal', id: 'f1' }, content: [{ type: 'figureTitle', attrs: { auto: true, textAlign: 'left' } }] },
        { type: 'paragraph' },
      ],
    }
    const { wrapper, ed } = await monter(doc)
    let figPos = -1
    ed.state.doc.descendants((n: any, p: number) => { if (n.type.name === 'figure') { figPos = p; return false } })
    ed.commands.setNodeSelection(figPos)
    await stabiliser()
    await wrapper.find('[data-choix-mettre-sous-condition]').trigger('click')
    await stabiliser()
    const choix = (ed.getJSON().content as any[]).find((n: any) => n.type === 'choix')
    expect(choix).toBeTruthy()
    expect(choix.content).toHaveLength(2)
    expect(choix.content[0].content.some((n: any) => n.type === 'figure')).toBe(true)
    expect(choix.content[1].attrs?.expression).toBeFalsy()
    expect(choix.content[1].content[0].type).toBe('paragraph')
    wrapper.unmount()
  })

  it('« Mettre sous condition » sur une image => une Branche + Sinon vide', async () => {
    const doc = {
      type: 'doc',
      content: [
        { type: 'paragraph' },
        { type: 'image', attrs: { src: 'data:image/png;base64,abc', alt: 'test', width: 'full' } },
        { type: 'paragraph' },
      ],
    }
    const { wrapper, ed } = await monter(doc)
    let imgPos = -1
    ed.state.doc.descendants((n: any, p: number) => { if (n.type.name === 'image') { imgPos = p; return false } })
    expect(imgPos).toBeGreaterThanOrEqual(0)
    const { NodeSelection } = await import('@tiptap/pm/state')
    ed.view.dispatch(ed.state.tr.setSelection(NodeSelection.create(ed.state.doc, imgPos)))
    await stabiliser()
    await wrapper.find('[data-choix-mettre-sous-condition]').trigger('click')
    await stabiliser()
    const json = ed.getJSON()
    const choix = (json.content as any[]).find((n: any) => n.type === 'choix')
    expect(choix).toBeTruthy()
    // one Branche + empty Sinon
    expect(choix.content).toHaveLength(2)
    expect(choix.content[0].type).toBe('branche')
    expect(choix.content[0].attrs?.expression).toBe('A')
    expect(choix.content[1].attrs?.expression).toBeFalsy()
    expect(choix.content[1].content[0].type).toBe('paragraph')
    // image preserved in the document (wrapped into the first branch)
    expect(JSON.stringify(json)).toContain('"type":"image"')
    wrapper.unmount()
  })

  it('add/move/rename/delete Branche; Sinon not deletable/movable but renamable; buttons disabled with reason inside a Choix', async () => {
    const doc = { type: 'doc', content: [nouveauChoixDoc([{ type: 'paragraph', content: [{ type: 'text', text: 'contenu' }] }])] }
    const { wrapper, ed } = await monter(doc)

    selectInsideBranche(ed, 0)
    await stabiliser()

    // inside a Choix: insert/mettre-sous-condition disabled with reason
    const insertBtn = wrapper.find('[data-choix-inserer]')
    const mettreBtn = wrapper.find('[data-choix-mettre-sous-condition]')
    expect(insertBtn.attributes('disabled')).toBeDefined()
    expect(mettreBtn.attributes('disabled')).toBeDefined()
    expect(insertBtn.attributes('title')).toBe(CHOIX_REFUS_IMBRIQUE_LABEL)
    expect(mettreBtn.attributes('title')).toBe(CHOIX_REFUS_IMBRIQUE_LABEL)

    // Choix conditions dialog shows the right title/label
    const ouvrirConditions = wrapper.find('[data-conditions-page-ouvrir]')
    expect(ouvrirConditions.exists()).toBe(true)
    expect(ouvrirConditions.text()).toContain(CHOIX_CONDITIONS_LABEL)
    await ouvrirConditions.trigger('click')
    await stabiliser()
    const dialogTitle = wrapper.find('#regle-panneau-titre')
    expect(dialogTitle.exists()).toBe(true)
    expect(dialogTitle.text()).toContain(CHOIX_CONDITIONS_TITRE_LABEL)
    // close dialog so it doesn't interfere
    const closeBtn = wrapper.find('[data-dialog-close], .cahier-dialog__close, button[aria-label="Fermer"]')
    if (closeBtn.exists()) { await closeBtn.trigger('click'); await stabiliser() }

    // add a branch
    await wrapper.find('[data-choix-ajouter-branche]').trigger('click')
    await stabiliser()
    let choix = (ed.getJSON().content as any[]).find((n: any) => n.type === 'choix')
    expect(choix.content).toHaveLength(3)
    expect(choix.content[2].attrs?.expression).toBeFalsy() // last still Sinon

    // rename current branch (first)
    selectInsideBranche(ed, 0)
    await stabiliser()
    const nomInput = wrapper.find('[data-choix-nom-branche]')
    expect(nomInput.exists()).toBe(true)
    await nomInput.setValue('Ma branche')
    await stabiliser()
    choix = (ed.getJSON().content as any[]).find((n: any) => n.type === 'choix')
    expect(choix.content[0].attrs?.nom).toBe('Ma branche')

    // move down (branch 0 -> 1)
    selectInsideBranche(ed, 0)
    await stabiliser()
    expect(wrapper.find('[data-choix-descendre-branche]').attributes('disabled')).toBeUndefined()
    await wrapper.find('[data-choix-descendre-branche]').trigger('click')
    await stabiliser()
    choix = (ed.getJSON().content as any[]).find((n: any) => n.type === 'choix')
    expect(choix.content[1].attrs?.nom).toBe('Ma branche')
    expect(choix.content[2].attrs?.expression).toBeFalsy() // last still Sinon

    // move up (branch 1 -> 0)
    selectInsideBranche(ed, 1)
    await stabiliser()
    expect(wrapper.find('[data-choix-monter-branche]').attributes('disabled')).toBeUndefined()
    await wrapper.find('[data-choix-monter-branche]').trigger('click')
    await stabiliser()
    choix = (ed.getJSON().content as any[]).find((n: any) => n.type === 'choix')
    expect(choix.content[0].attrs?.nom).toBe('Ma branche')

    // delete the named branch (not sinon, leaves 2)
    selectInsideBranche(ed, 0)
    await stabiliser()
    expect(wrapper.find('[data-choix-retirer-branche]').attributes('disabled')).toBeUndefined()
    await wrapper.find('[data-choix-retirer-branche]').trigger('click')
    await stabiliser()
    choix = (ed.getJSON().content as any[]).find((n: any) => n.type === 'choix')
    expect(choix.content).toHaveLength(2)
    expect(choix.content[1].attrs?.expression).toBeFalsy() // Sinon still last

    // select Sinon branch (last)
    selectInsideBranche(ed, 1)
    await stabiliser()
    expect(wrapper.find('[data-choix-retirer-branche]').attributes('disabled')).toBeDefined()
    expect(wrapper.find('[data-choix-monter-branche]').attributes('disabled')).toBeDefined()
    expect(wrapper.find('[data-choix-descendre-branche]').attributes('disabled')).toBeDefined()
    // but renamable
    const nomSinon = wrapper.find('[data-choix-nom-branche]')
    expect(nomSinon.exists()).toBe(true)
    await nomSinon.setValue('Autres')
    await stabiliser()
    choix = (ed.getJSON().content as any[]).find((n: any) => n.type === 'choix')
    expect(choix.content[choix.content.length - 1].attrs?.nom).toBe('Autres')
    expect(choix.content[choix.content.length - 1].attrs?.expression).toBeFalsy()

    wrapper.unmount()
  })

  it('Mettre sous condition désactivé quand la sélection contient un choix (curseur hors choix)', async () => {
    const doc = {
      type: 'doc',
      content: [
        { type: 'paragraph', content: [{ type: 'text', text: 'avant' }] },
        nouveauChoixDoc([{ type: 'paragraph', content: [{ type: 'text', text: 'dedans' }] }]),
        { type: 'paragraph', content: [{ type: 'text', text: 'apres' }] },
      ],
    }
    const { wrapper, ed } = await monter(doc)
    const from = 1
    let choixPos = -1
    ed.state.doc.descendants((n: any, p: number) => { if (n.type.name === 'choix' && choixPos < 0) { choixPos = p; return false } })
    ed.commands.setTextSelection({ from, to: choixPos + 3 })
    await stabiliser()
    const mettreBtn = wrapper.find('[data-choix-mettre-sous-condition]')
    expect(mettreBtn.attributes('disabled')).toBeDefined()
    expect(mettreBtn.attributes('title')).toBe(CHOIX_REFUS_IMBRIQUE_LABEL)
    wrapper.unmount()
  })

  it('le JSON produit par l’éditeur passe le validateur fermé et survit au store de l’appareil (#1632 item 1)', async () => {
    const { wrapper, ed } = await monter({ type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'avant' }] }] })
    ed.commands.focus('end')
    await stabiliser()
    // Insérer un Choix par la commande d’édition, puis ajouter et renommer une Branche (aller-retour au nom vide).
    await wrapper.find('[data-choix-inserer]').trigger('click')
    await stabiliser()
    selectInsideBranche(ed, 0)
    await stabiliser()
    await wrapper.find('[data-choix-ajouter-branche]').trigger('click')
    await stabiliser()
    selectInsideBranche(ed, 0)
    await stabiliser()
    await wrapper.find('[data-choix-nom-branche]').setValue('Ma branche')
    await stabiliser()
    await wrapper.find('[data-choix-nom-branche]').setValue('')
    await stabiliser()

    const json = ed.getJSON()
    expect(documentInvalidPath(json)).toBeNull()
    const brut = {
      schemaVersion: CAHIER_SCHEMA_VERSION,
      id: 'cahier-choix-editeur',
      title: 'Cahier',
      territoire: null,
      pages: [{ id: 'p1', title: 'Page', document: json }],
    }
    const relu = parseCahier(brut)
    expect(relu.ok).toBe(true)
    const store = createDeviceCahierStore(window.localStorage)
    window.localStorage.clear()
    store.save(brut as never)
    const charge = store.load('cahier-choix-editeur')
    expect(charge).not.toBeNull()
    expect(JSON.stringify(charge!.pages[0]!.document)).toContain('"type":"choix"')
    wrapper.unmount()
  })

  it('« Mettre sous condition » produit aussi un JSON qui passe le validateur fermé (#1632 item 1)', async () => {
    const doc = {
      type: 'doc',
      content: [
        { type: 'paragraph' },
        { type: 'image', attrs: { src: 'data:image/png;base64,abc', alt: 'test', width: 'full' } },
        { type: 'paragraph' },
      ],
    }
    const { wrapper, ed } = await monter(doc)
    let imgPos = -1
    ed.state.doc.descendants((n: any, p: number) => { if (n.type.name === 'image') { imgPos = p; return false } })
    const { NodeSelection } = await import('@tiptap/pm/state')
    ed.view.dispatch(ed.state.tr.setSelection(NodeSelection.create(ed.state.doc, imgPos)))
    await stabiliser()
    await wrapper.find('[data-choix-mettre-sous-condition]').trigger('click')
    await stabiliser()
    expect(documentInvalidPath(ed.getJSON())).toBeNull()
    wrapper.unmount()
  })

  it('sans tick manuel : le groupe Choix suit le curseur (entrée, sortie, retour) et les actions visent les positions fraîches (#1632 item 2)', async () => {
    const doc = {
      type: 'doc',
      content: [
        { type: 'paragraph', content: [{ type: 'text', text: 'dehors' }] },
        nouveauChoixDoc([{ type: 'paragraph', content: [{ type: 'text', text: 'dedans' }] }]),
      ],
    }
    const { wrapper, ed } = await monter(doc)
    // Le `reactiveState` de Tiptap/Vue ne se notifie qu’après deux rAF (voir
    // `selTick` de DocumentEditor) : fenêtre occluse ou panneau en arrière-plan,
    // il ne se notifie jamais — c’est la panne réelle de l’Atelier. On la rejoue
    // en neutralisant rAF après le montage ; le composant doit réagir aux
    // transactions de l’éditeur lui-même, sans ce canal.
    vi.stubGlobal('requestAnimationFrame', () => 0)
    // Curseur dehors (premier paragraphe) : pas de groupe Choix.
    ed.commands.setTextSelection(2)
    await stabiliser()
    expect(wrapper.find('[data-choix-ajouter-branche]').exists()).toBe(false)
    expect(wrapper.find('[data-choix-inserer]').attributes('disabled')).toBeUndefined()
    // Curseur dedans : le groupe paraît et les actions post-édition voient la branche fraîche.
    selectInsideBranche(ed, 0)
    await stabiliser()
    expect(wrapper.find('[data-choix-ajouter-branche]').exists()).toBe(true)
    await wrapper.find('[data-choix-nom-branche]').setValue('Fraîche')
    await stabiliser()
    let choix = (ed.getJSON().content as any[]).find((n: any) => n.type === 'choix')
    expect(choix.content[0].attrs?.nom).toBe('Fraîche')
    // Curseur à nouveau dehors : le groupe disparaît sans aucun prop manuel.
    ed.commands.setTextSelection(2)
    await stabiliser()
    expect(wrapper.find('[data-choix-ajouter-branche]').exists()).toBe(false)
    // Et dedans à nouveau : le nom lu est celui du document courant.
    selectInsideBranche(ed, 0)
    await stabiliser()
    expect((wrapper.find('[data-choix-nom-branche]').element as HTMLInputElement).value).toBe('Fraîche')
    vi.unstubAllGlobals()
    wrapper.unmount()
  })

  it('le schéma refuse un Choix collé/glissé dans une Branche, une Branche « Sinon » retirée et une dernière Branche avec expression (#1632 item 4)', async () => {
    const doc = { type: 'doc', content: [nouveauChoixDoc([{ type: 'paragraph', content: [{ type: 'text', text: 'dedans' }] }])] }
    const { wrapper, ed } = await monter(doc)
    const compterChoix = (noeud: any): number => (noeud.type === 'choix' ? 1 : 0) + (Array.isArray(noeud.content) ? noeud.content.reduce((n: number, c: any) => n + compterChoix(c), 0) : 0)

    // Collage d’un Choix le curseur dans la première Branche (chemin d’insertion
    // de l’éditeur, celui du paste) : aucun Choix imbriqué ne doit en ressortir,
    // et le document reste dans le schéma fermé.
    selectInsideBranche(ed, 0)
    await stabiliser()
    ed.commands.insertContent(nouveauChoixDoc([{ type: 'paragraph' }]))
    await stabiliser()
    const choixImbriques = (noeud: any, dansBranche: boolean): number =>
      (noeud.type === 'choix' && dansBranche ? 1 : 0)
      + (Array.isArray(noeud.content) ? noeud.content.reduce((n: number, c: any) => n + choixImbriques(c, dansBranche || noeud.type === 'branche'), 0) : 0)
    expect(choixImbriques(ed.getJSON(), false)).toBe(0)
    expect(documentInvalidPath(ed.getJSON())).toBeNull()

    // Retrait de la Branche « Sinon » : il resterait une seule Branche — le
    // garde l’empêche de produire un Choix invalide (PM peut le « remplir »
    // en Branche vide, ADR-0059 : dans tous les cas ≥ 2 Branches, dernière
    // sans expression, document valide).
    let choixPos = -1
    ed.state.doc.descendants((n: any, p: number) => { if (n.type.name === 'choix' && choixPos < 0) { choixPos = p; return false } })
    const choixNode = ed.state.doc.nodeAt(choixPos)
    const sinon = choixNode.lastChild
    const sinonPos = choixPos + choixNode.nodeSize - 1 - sinon.nodeSize
    ed.view.dispatch(ed.state.tr.delete(sinonPos, sinonPos + sinon.nodeSize))
    await stabiliser()
    expect(documentInvalidPath(ed.getJSON())).toBeNull()
    const tousLesChoix = (noeud: any, acc: any[] = []): any[] => {
      if (noeud.type === 'choix') acc.push(noeud)
      if (Array.isArray(noeud.content)) noeud.content.forEach((c: any) => tousLesChoix(c, acc))
      return acc
    }
    for (const ch of tousLesChoix(ed.getJSON())) {
      expect(ch.content.length).toBeGreaterThanOrEqual(2)
      const derniere = ch.content[ch.content.length - 1]
      expect(derniere.attrs?.expression ?? null).toBeNull()
    }

    // Un Choix dont la dernière Branche porte une expression n’est pas un « Sinon » — refusé à l’insertion.
    const avantFaux = compterChoix(ed.getJSON())
    const fauxSinon = nouveauChoixDoc([{ type: 'paragraph' }]) as any
    fauxSinon.content[1].attrs = { expression: 'A' }
    const noeudFaux = ed.state.schema.nodeFromJSON(fauxSinon)
    ed.view.dispatch(ed.state.tr.insert(ed.state.doc.content.size, noeudFaux))
    await stabiliser()
    expect(compterChoix(ed.getJSON())).toBe(avantFaux)
    wrapper.unmount()
  })

  it('ajouterBranche prend la première lettre EXISTANTE, jamais « A » en dur (#1632 item 5)', async () => {
    const doc = {
      type: 'doc',
      content: [{
        type: 'choix',
        attrs: { conditions: { B: { condition: { kind: 'niveau', niveaux: ['region'] } } } },
        content: [
          { type: 'branche', attrs: { expression: 'B' }, content: [{ type: 'paragraph', content: [{ type: 'text', text: 'region' }] }] },
          { type: 'branche', attrs: {}, content: [{ type: 'paragraph' }] },
        ],
      }],
    }
    const { wrapper, ed } = await monter(doc)
    selectInsideBranche(ed, 0)
    await stabiliser()
    await wrapper.find('[data-choix-ajouter-branche]').trigger('click')
    await stabiliser()
    const choix = (ed.getJSON().content as any[]).find((n: any) => n.type === 'choix')
    expect(choix.content).toHaveLength(3)
    expect(choix.content[1].attrs?.expression).toBe('B')
    expect(documentInvalidPath(ed.getJSON())).toBeNull()
    wrapper.unmount()
  })

  it('l’écrivain refuse des Conditions vides ou orphelines d’une expression de Branche (#1632 item 5)', async () => {
    const doc = {
      type: 'doc',
      content: [{
        type: 'choix',
        attrs: {
          conditions: {
            A: { condition: { kind: 'niveau', niveaux: ['commune'] } },
            B: { condition: { kind: 'niveau', niveaux: ['region'] } },
          },
        },
        content: [
          { type: 'branche', attrs: { expression: 'A ET B' }, content: [{ type: 'paragraph', content: [{ type: 'text', text: 'les deux' }] }] },
          { type: 'branche', attrs: {}, content: [{ type: 'paragraph' }] },
        ],
      }],
    }
    const { wrapper, ed } = await monter(doc)
    selectInsideBranche(ed, 0)
    await stabiliser()
    const avant = JSON.stringify(ed.getJSON())
    const panneau = wrapper.findComponent(PanneauConditionsPage)
    expect(panneau.exists()).toBe(true)
    // Émission directe (le panneau la bloquerait déjà) : l’écrivain doit refuser seul.
    await panneau.vm.$emit('appliquer', undefined)
    await stabiliser()
    expect(JSON.stringify(ed.getJSON())).toBe(avant)
    await panneau.vm.$emit('appliquer', {
      conditions: { A: { condition: { kind: 'niveau', niveaux: ['commune'] } } },
      expression: 'A',
      auto: true,
    })
    await stabiliser()
    expect(JSON.stringify(ed.getJSON())).toBe(avant)
    wrapper.unmount()
  })

  it('parité validateur ⇔ schéma : tout document produit par l’éditeur (Choix, table, collage) valide et se recharge à l’identique (H1)', async () => {
    const doc = {
      type: 'doc',
      content: [
        { type: 'paragraph', content: [{ type: 'text', text: 'avant' }] },
        {
          type: 'table',
          content: [{
            type: 'tableRow',
            content: [{ type: 'tableCell', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'cellule' }] }] }],
          }],
        },
      ],
    }
    const { wrapper, ed } = await monter(doc)
    const instantanes: string[] = []
    const capturer = () => {
      const json = ed.getJSON()
      expect(documentInvalidPath(json)).toBeNull()
      instantanes.push(JSON.stringify(json))
    }
    const choixDansCellule = (): number => {
      let n = 0
      const visite = (noeud: any, dansCellule: boolean): void => {
        if (noeud.type === 'choix' && dansCellule) n += 1
        const dedans = dansCellule || noeud.type === 'tableCell' || noeud.type === 'tableHeader'
        if (Array.isArray(noeud.content)) noeud.content.forEach((c: any) => visite(c, dedans))
      }
      visite(ed.getJSON(), false)
      return n
    }
    const curseurDansCellule = () => {
      let posCellule = -1
      ed.state.doc.descendants((n: any, p: number) => { if (n.type.name === 'tableCell') { posCellule = p; return false } })
      ed.commands.setTextSelection(posCellule + 2)
    }
    const curseurDansBranche = (index: number) => { selectInsideBranche(ed, index) }

    capturer()
    // 1) Insérer un Choix (commande de la boîte), puis « Mettre sous condition » sur le paragraphe.
    ed.commands.focus('end')
    await stabiliser()
    await wrapper.find('[data-choix-inserer]').trigger('click')
    await stabiliser()
    capturer()
    // 2) Ajouter/renommer une Branche, retour au nom vide.
    curseurDansBranche(0)
    await stabiliser()
    await wrapper.find('[data-choix-ajouter-branche]').trigger('click')
    await stabiliser()
    await wrapper.find('[data-choix-nom-branche]').setValue('Ma branche')
    await stabiliser()
    await wrapper.find('[data-choix-nom-branche]').setValue('')
    await stabiliser()
    capturer()
    // 3) Insertion d’un Choix curseur dans une cellule de tableau : interdite (le validateur la refuse).
    curseurDansCellule()
    await stabiliser()
    insererChoix(ed, nouveauChoixDoc([{ type: 'paragraph', content: [{ type: 'text', text: 'dans cellule' }] }]))
    await stabiliser()
    expect(choixDansCellule()).toBe(0)
    capturer()
    // 4) Collage d’un Choix curseur dans une cellule : aucun Choix en cellule, document toujours valide.
    curseurDansCellule()
    await stabiliser()
    ed.commands.insertContent(nouveauChoixDoc([{ type: 'paragraph' }]))
    await stabiliser()
    expect(choixDansCellule()).toBe(0)
    capturer()
    // 5) Collage d’un Choix dans une Branche : jamais imbriqué.
    curseurDansBranche(0)
    await stabiliser()
    ed.commands.insertContent(nouveauChoixDoc([{ type: 'paragraph' }]))
    await stabiliser()
    capturer()
    // 6) Vider une Branche (suppression de son contenu) : AUTORISÉ (ADR-0059 :
    // toute Branche peut être vide) et le document reste valide.
    let brancheCiblePos = -1
    let enfantCible: any = null
    let indexCible = -1
    let compteurBranches = 0
    ed.state.doc.descendants((n: any, p: number) => {
      if (n.type.name !== 'branche') return true
      if (n.childCount > 0 && brancheCiblePos < 0) {
        brancheCiblePos = p
        enfantCible = n.firstChild
        indexCible = compteurBranches
        return false
      }
      compteurBranches += 1
      return true
    })
    expect(brancheCiblePos).toBeGreaterThanOrEqual(0)
    ed.view.dispatch(ed.state.tr.delete(brancheCiblePos + 1, brancheCiblePos + 1 + enfantCible.nodeSize))
    await stabiliser()
    const toutesBranches = (ed.getJSON().content as any[]).flatMap((n: any) => n.type === 'choix' ? n.content : [])
    const brancheVidee = toutesBranches[indexCible]
    expect(!brancheVidee.content || brancheVidee.content.length === 0).toBe(true)
    capturer()
    // 7) Expression `''` sur le « Sinon » : le validateur la refuse, le garde doit aussi.
    let choixPos = -1
    ed.state.doc.descendants((n: any, p: number) => { if (n.type.name === 'choix') { choixPos = p; return false } })
    const choixNode = ed.state.doc.nodeAt(choixPos)
    const sinonPos = choixPos + choixNode.nodeSize - 1 - choixNode.lastChild.nodeSize
    ed.view.dispatch(ed.state.tr.setNodeMarkup(sinonPos, undefined, { ...choixNode.lastChild.attrs, expression: '' }))
    await stabiliser()
    capturer()

    // Rechargement : chaque instantané repasse par setContent à l’identique (jamais un document blanc).
    for (const snapshot of instantanes) {
      ed.commands.setContent(JSON.parse(snapshot), { emitUpdate: false })
      await stabiliser()
      expect(documentInvalidPath(ed.getJSON())).toBeNull()
      expect(JSON.stringify(ed.getJSON())).toBe(snapshot)
    }
    wrapper.unmount()
  })

  it('Branche « Sinon » vide stockée (content absent ou []) : chargée intacte, placeholder non sérialisé, éditable, vidable à nouveau (H1/ADR-0059)', async () => {
    // Égalité à la forme stockée près des matérialisations nulles de PM
    // (`textAlign: null`, `nom: null`…) et du paragraphe de suite final que
    // l’éditeur ajoute après un Choix terminal (comportement préexistant).
    const normalise = (valeur: any): any => {
      if (Array.isArray(valeur)) return valeur.map(normalise)
      if (valeur && typeof valeur === 'object') {
        const copie: any = {}
        for (const [cle, v] of Object.entries(valeur)) {
          if (v === null) continue
          copie[cle] = normalise(v)
        }
        if (Array.isArray(copie.content) && copie.content.length === 0) delete copie.content
        if (copie.attrs && typeof copie.attrs === 'object' && Object.keys(copie.attrs).length === 0) delete copie.attrs
        if (copie.type === 'doc' && Array.isArray(copie.content)) {
          const derniere = copie.content[copie.content.length - 1]
          if (derniere?.type === 'paragraph' && !derniere.content) copie.content = copie.content.slice(0, -1)
        }
        return copie
      }
      return valeur
    }
    for (const forme of ['absent', 'vide'] as const) {
      const sinon: any = { type: 'branche', attrs: { nom: null, expression: null } }
      if (forme === 'vide') sinon.content = []
      const doc = {
        type: 'doc',
        content: [{
          type: 'choix',
          attrs: { conditions: { A: { condition: { kind: 'niveau', niveaux: ['commune'] } } } },
          content: [
            { type: 'branche', attrs: { nom: null, expression: 'A' }, content: [{ type: 'paragraph', content: [{ type: 'text', text: 'correspondante' }] }] },
            sinon,
          ],
        }],
      }
      const stocke = {
        schemaVersion: CAHIER_SCHEMA_VERSION,
        id: `c-branche-${forme}`,
        title: 'C',
        territoire: null,
        pages: [{ id: 'p1', title: 'P', document: doc }],
      }
      expect(parseCahier(stocke).ok).toBe(true)
      const { wrapper, ed } = await monter(doc)
      await stabiliser()
      // Chargée intacte (pas de document blanc) et égale à la forme stockée (à `content: []` près).
      const charge = ed.getJSON()
      expect(documentInvalidPath(charge)).toBeNull()
      expect(normalise(charge)).toEqual(normalise(doc))
      // Placeholder de la vue de nœud : visible en Modifier, absent du JSON sérialisé.
      const placeholder = wrapper.find('[data-branche-vide]')
      expect(placeholder.exists()).toBe(true)
      expect(placeholder.text()).toContain('Branche vide')
      expect(JSON.stringify(charge)).not.toContain('rien ne s’affiche')
      // Le curseur entre dans la Branche vide (clic sur le placeholder) et la saisie y crée du contenu valide.
      await placeholder.trigger('mousedown')
      await stabiliser()
      ed.view.dispatch(ed.state.tr.insertText('rempli'))
      await stabiliser()
      expect(documentInvalidPath(ed.getJSON())).toBeNull()
      expect(JSON.stringify(ed.getJSON())).toContain('rempli')
      // Tout retirer rend la Branche vide, toujours valide et rechargeable.
      let choixPos = -1
      ed.state.doc.descendants((n: any, p: number) => { if (n.type.name === 'choix') { choixPos = p; return false } })
      const choixNode = ed.state.doc.nodeAt(choixPos)
      const dernierePos = choixPos + choixNode.nodeSize - 1 - choixNode.lastChild.nodeSize
      const contenu = choixNode.lastChild.content
      ed.view.dispatch(ed.state.tr.delete(dernierePos + 1, dernierePos + 1 + contenu.size))
      await stabiliser()
      expect(documentInvalidPath(ed.getJSON())).toBeNull()
      const finale = (ed.getJSON().content as any[]).find((n: any) => n.type === 'choix')
      const derniere = finale.content[finale.content.length - 1]
      expect(!derniere.content || derniere.content.length === 0).toBe(true)
      wrapper.unmount()
    }
  })
})
