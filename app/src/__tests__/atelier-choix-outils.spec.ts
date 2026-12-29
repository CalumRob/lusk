import { describe, expect, it, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import { defineComponent, nextTick, ref } from 'vue'

vi.mock('@/cahier/figure/grammar', () => ({
  composeFigure: () => ({ level: 'commune', title: 'T', subtitle: '', axes: { x: { title: 'X', unit: '' }, y: { title: 'Y', unit: '' } }, legend: { title: '', entries: [] }, points: [], sources: { visible: false, entries: [] } }),
  cellulesLiees: () => [],
}))

import DocumentEditor from '../atelier/DocumentEditor.vue'
import ChoixOutils from '../atelier/ChoixOutils.vue'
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
      const tick = ref(0)
      const onReady = () => { tick.value++ }
      return { doc, edRef, territoire, referenceRef, cohorts, discovery, tick, onReady }
    },
    template: `<div>
      <DocumentEditor ref="edRef" :model-value="doc" :editable="true" @update:modelValue="doc = $event" @selection-update="onReady" />
      <ChoixOutils :editor="edRef?.editor" :territoire="territoire" :reference="referenceRef" :cohorts="cohorts" :discovery="discovery" :tick="tick" />
    </div>`,
  })

  const wrapper = mount(Harness, {
    attachTo: document.body,
    global: {
      provide: {
        cahierTerritoire: territoire,
        [cleContexteFigureCahier]: { reference: referenceRef, cohorts, discovery, loading, erreur, editable, territoire, clesEnVol },
      },
      stubs: { teleport: true },
    },
  })
  await settle()
  const de = wrapper.findComponent(DocumentEditor)
  const vm: any = de.vm
  const ed = vm.editor?.value ?? vm.editor
  ;(wrapper.vm as any).tick++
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

async function bump(wrapper: any) {
  await settle()
  ;(wrapper.vm as any).tick++
  await settle()
}

describe('ChoixOutils (#1632)', () => {
  it('insert Choix : deux Branches, dernière = Sinon', async () => {
    const { wrapper, ed } = await monter({ type: 'doc', content: [{ type: 'paragraph' }] })
    ed.commands.focus('end')
    await bump(wrapper)
    const btn = wrapper.find('[data-choix-inserer]')
    expect(btn.exists()).toBe(true)
    await btn.trigger('click')
    await bump(wrapper)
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
    await bump(wrapper)
    await wrapper.find('[data-choix-mettre-sous-condition]').trigger('click')
    await bump(wrapper)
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
    await bump(wrapper)
    await wrapper.find('[data-choix-mettre-sous-condition]').trigger('click')
    await bump(wrapper)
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
    await bump(wrapper)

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
    await bump(wrapper)
    const dialogTitle = wrapper.find('#regle-panneau-titre')
    expect(dialogTitle.exists()).toBe(true)
    expect(dialogTitle.text()).toContain(CHOIX_CONDITIONS_TITRE_LABEL)
    // close dialog so it doesn't interfere
    const closeBtn = wrapper.find('[data-dialog-close], .cahier-dialog__close, button[aria-label="Fermer"]')
    if (closeBtn.exists()) { await closeBtn.trigger('click'); await bump(wrapper) }

    // add a branch
    await wrapper.find('[data-choix-ajouter-branche]').trigger('click')
    await bump(wrapper)
    let choix = (ed.getJSON().content as any[]).find((n: any) => n.type === 'choix')
    expect(choix.content).toHaveLength(3)
    expect(choix.content[2].attrs?.expression).toBeFalsy() // last still Sinon

    // rename current branch (first)
    selectInsideBranche(ed, 0)
    await bump(wrapper)
    const nomInput = wrapper.find('[data-choix-nom-branche]')
    expect(nomInput.exists()).toBe(true)
    await nomInput.setValue('Ma branche')
    await bump(wrapper)
    choix = (ed.getJSON().content as any[]).find((n: any) => n.type === 'choix')
    expect(choix.content[0].attrs?.nom).toBe('Ma branche')

    // move down (branch 0 -> 1)
    selectInsideBranche(ed, 0)
    await bump(wrapper)
    expect(wrapper.find('[data-choix-descendre-branche]').attributes('disabled')).toBeUndefined()
    await wrapper.find('[data-choix-descendre-branche]').trigger('click')
    await bump(wrapper)
    choix = (ed.getJSON().content as any[]).find((n: any) => n.type === 'choix')
    expect(choix.content[1].attrs?.nom).toBe('Ma branche')
    expect(choix.content[2].attrs?.expression).toBeFalsy() // last still Sinon

    // move up (branch 1 -> 0)
    selectInsideBranche(ed, 1)
    await bump(wrapper)
    expect(wrapper.find('[data-choix-monter-branche]').attributes('disabled')).toBeUndefined()
    await wrapper.find('[data-choix-monter-branche]').trigger('click')
    await bump(wrapper)
    choix = (ed.getJSON().content as any[]).find((n: any) => n.type === 'choix')
    expect(choix.content[0].attrs?.nom).toBe('Ma branche')

    // delete the named branch (not sinon, leaves 2)
    selectInsideBranche(ed, 0)
    await bump(wrapper)
    expect(wrapper.find('[data-choix-retirer-branche]').attributes('disabled')).toBeUndefined()
    await wrapper.find('[data-choix-retirer-branche]').trigger('click')
    await bump(wrapper)
    choix = (ed.getJSON().content as any[]).find((n: any) => n.type === 'choix')
    expect(choix.content).toHaveLength(2)
    expect(choix.content[1].attrs?.expression).toBeFalsy() // Sinon still last

    // select Sinon branch (last)
    selectInsideBranche(ed, 1)
    await bump(wrapper)
    expect(wrapper.find('[data-choix-retirer-branche]').attributes('disabled')).toBeDefined()
    expect(wrapper.find('[data-choix-monter-branche]').attributes('disabled')).toBeDefined()
    expect(wrapper.find('[data-choix-descendre-branche]').attributes('disabled')).toBeDefined()
    // but renamable
    const nomSinon = wrapper.find('[data-choix-nom-branche]')
    expect(nomSinon.exists()).toBe(true)
    await nomSinon.setValue('Autres')
    await bump(wrapper)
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
    await bump(wrapper)
    const mettreBtn = wrapper.find('[data-choix-mettre-sous-condition]')
    expect(mettreBtn.attributes('disabled')).toBeDefined()
    expect(mettreBtn.attributes('title')).toBe(CHOIX_REFUS_IMBRIQUE_LABEL)
    wrapper.unmount()
  })

  it('le JSON produit par l’éditeur passe le validateur fermé et survit au store de l’appareil (#1632 item 1)', async () => {
    const { wrapper, ed } = await monter({ type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'avant' }] }] })
    ed.commands.focus('end')
    await bump(wrapper)
    // Insérer un Choix par la commande d’édition, puis ajouter et renommer une Branche (aller-retour au nom vide).
    await wrapper.find('[data-choix-inserer]').trigger('click')
    await bump(wrapper)
    selectInsideBranche(ed, 0)
    await bump(wrapper)
    await wrapper.find('[data-choix-ajouter-branche]').trigger('click')
    await bump(wrapper)
    selectInsideBranche(ed, 0)
    await bump(wrapper)
    await wrapper.find('[data-choix-nom-branche]').setValue('Ma branche')
    await bump(wrapper)
    await wrapper.find('[data-choix-nom-branche]').setValue('')
    await bump(wrapper)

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
    await bump(wrapper)
    await wrapper.find('[data-choix-mettre-sous-condition]').trigger('click')
    await bump(wrapper)
    expect(documentInvalidPath(ed.getJSON())).toBeNull()
    wrapper.unmount()
  })
})
