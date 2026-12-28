/**
 * ChoixOutils mounted tests (#1632) — toolbox actions.
 */
import { describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import { defineComponent, nextTick, ref } from 'vue'
import { EditorContent, useEditor } from '@tiptap/vue-3'

import ChoixOutils from '@/atelier/ChoixOutils.vue'
import { extensionsCahier } from '@/atelier/editorSchema'
import type { CahierDocument } from '@/cahier/document'

const figureDoc = (type = 'figure'): CahierDocument => ({
  type: 'doc',
  content: [
    type === 'image'
      ? { type: 'image', attrs: { src: 'x.png', alt: 'x', width: 'full' } }
      : { type: 'figure', attrs: { spec: { prereglage: 'nuage', mark: 'point', rows: { kind: 'level', level: 'commune' }, encodings: { x: { resource: 'population_municipale', coordinates: {} } }, display: {}, texts: {} } }, content: [] },
    { type: 'paragraph' },
  ],
}) as unknown as CahierDocument

function mountOutils(initial: CahierDocument) {
  const Wrapper = defineComponent({
    components: { EditorContent, ChoixOutils },
    setup() {
      const tick = ref(0)
      const editor = useEditor({
        content: initial as any,
        extensions: extensionsCahier(),
        editable: true,
        onTransaction: () => { tick.value++ },
      })
      return { editor, tick }
    },
    template: `<div><ChoixOutils :editor="editor" :tick="tick" :territoire="null" :reference="[]" :cohorts="[]" :discovery="[]" /><EditorContent v-if="editor" :editor="editor" /></div>`,
  })
  return mount(Wrapper, { attachTo: document.body })
}

async function flush() { await nextTick(); await nextTick(); }

describe('ChoixOutils (#1632)', () => {
  it('insert cree deux branches dont la derniere est Sinon', async () => {
    const w = mountOutils({ type: 'doc', content: [{ type: 'paragraph' }] } as any)
    await flush()
    await w.find('[data-choix-inserer]').trigger('click')
    await flush()
    const json = (w.vm as any).editor.getJSON()
    const choix = json.content.find((n: any) => n.type === 'choix')
    expect(choix).toBeTruthy()
    expect(choix.content).toHaveLength(2)
    expect(choix.content[1].attrs?.expression).toBeUndefined()
    w.unmount()
  })

  it('mettre sous condition sur une figure: une branche + Sinon vide', async () => {
    const w = mountOutils(figureDoc('figure'))
    await flush()
    const ed = (w.vm as any).editor
    // select the figure node
    let figPos = -1
    ed.state.doc.descendants((n: any, pos: number) => { if (n.type.name === 'figure' && figPos < 0) { figPos = pos; return false } })
    ed.commands.setNodeSelection(figPos)
    await flush()
    await w.find('[data-choix-mettre-sous-condition]').trigger('click')
    await flush()
    const json = ed.getJSON()
    const choix = json.content.find((n: any) => n.type === 'choix')
    expect(choix).toBeTruthy()
    expect(choix.content[0].content[0].type).toBe('figure')
    expect(choix.content[1].attrs?.expression ?? null).toBeNull()
    expect(choix.content[1].content[0].type).toBe('paragraph')
    w.unmount()
  })

  it('mettre sous condition sur une image: une branche + Sinon vide', async () => {
    const w = mountOutils(figureDoc('image'))
    await flush()
    const ed = (w.vm as any).editor
    let imgPos = -1
    ed.state.doc.descendants((n: any, pos: number) => { if (n.type.name === 'image' && imgPos < 0) { imgPos = pos; return false } })
    ed.commands.setNodeSelection(imgPos)
    await flush()
    await w.find('[data-choix-mettre-sous-condition]').trigger('click')
    await flush()
    const json = ed.getJSON()
    const choix = json.content.find((n: any) => n.type === 'choix')
    expect(choix).toBeTruthy()
    expect(choix.content[0].content[0].type).toBe('image')
    expect(choix.content[1].attrs?.expression ?? null).toBeNull()
    w.unmount()
  })

  it('add / move / rename / delete branche; Sinon non deletable/movable mais renommable; refus dans un Choix', async () => {
    const w = mountOutils({ type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'x' }] }] } as any)
    await flush()
    const ed = (w.vm as any).editor

    // insert
    await w.find('[data-choix-inserer]').trigger('click')
    await flush()
    // place cursor inside first branche
    let firstBranchePos = -1
    ed.state.doc.descendants((n: any, pos: number) => { if (n.type.name === 'branche' && firstBranchePos < 0) { firstBranchePos = pos; return false } })
    ed.commands.setTextSelection(firstBranchePos + 2)
    await flush()

    // add branch (before sinon)
    await w.find('[data-choix-ajouter-branche]').trigger('click')
    await flush()
    let choix = ed.getJSON().content.find((n: any) => n.type === 'choix')
    expect(choix.content.length).toBe(3)

    // rename current branche
    const nom = w.find('[data-choix-nom-branche]')
    await nom.setValue('Renommee')
    await flush()
    choix = ed.getJSON().content.find((n: any) => n.type === 'choix')
    expect(choix.content[0].attrs.nom).toBe('Renommee')

    // move down then up
    await w.find('[data-choix-descendre-branche]').trigger('click')
    await flush()
    choix = ed.getJSON().content.find((n: any) => n.type === 'choix')
    expect(choix.content[1].attrs.nom).toBe('Renommee')

    // select it again (after move)
    let positions: number[] = []
    ed.state.doc.descendants((n: any, pos: number) => { if (n.type.name === 'branche') positions.push(pos) })
    ed.commands.setTextSelection(positions[1] + 2)
    await flush()
    await w.find('[data-choix-monter-branche]').trigger('click')
    await flush()
    choix = ed.getJSON().content.find((n: any) => n.type === 'choix')
    expect(choix.content[0].attrs.nom).toBe('Renommee')

    // delete current (non-sinon, count>2)
    await w.find('[data-choix-retirer-branche]').trigger('click')
    await flush()
    choix = ed.getJSON().content.find((n: any) => n.type === 'choix')
    expect(choix.content.length).toBe(2)

    // select sinon (last) and verify not deletable/movable but renamable
    positions = []
    ed.state.doc.descendants((n: any, pos: number) => { if (n.type.name === 'branche') positions.push(pos) })
    ed.commands.setTextSelection(positions[positions.length - 1] + 2)
    await flush()
    expect((w.find('[data-choix-retirer-branche]').element as HTMLButtonElement).disabled).toBe(true)
    expect((w.find('[data-choix-monter-branche]').element as HTMLButtonElement).disabled).toBe(true)
    expect((w.find('[data-choix-descendre-branche]').element as HTMLButtonElement).disabled).toBe(true)
    // renamable
    const nom2 = w.find('[data-choix-nom-branche]')
    await nom2.setValue('Sinon renomme')
    await flush()
    choix = ed.getJSON().content.find((n: any) => n.type === 'choix')
    expect(choix.content[choix.content.length - 1].attrs.nom).toBe('Sinon renomme')

    // refus inside a Choix (insert / mettre sous condition disabled)
    expect((w.find('[data-choix-inserer]').element as HTMLButtonElement).disabled).toBe(true)
    expect((w.find('[data-choix-mettre-sous-condition]').element as HTMLButtonElement).disabled).toBe(true)
    w.unmount()
  })
})
