import { describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import { defineComponent, nextTick, ref } from 'vue'

import DocumentEditor from '../atelier/DocumentEditor.vue'
import { nouveauChoixDoc } from '@/cahier/regles/projectionChoix'
import { cleIndexCohorte } from '@/cahier/figure/core/cohortes'
import { CHOIX_BRANCHE_EN_ATTENTE_LABEL, CHOIX_BRANCHE_SINON_NOM } from '@/cahier/content'
import type { Territoire } from '@/payload/types'
import { cleContexteFigureCahier } from '@/atelier/contexteFigure'

const rennes: Territoire = {
  territoire: '35238',
  type: 'commune',
  nom: 'Rennes',
  epci: '243500139',
  departement: '35',
  region: '53',
} as unknown as Territoire

const bretagne: Territoire = {
  territoire: '53',
  type: 'region',
  nom: 'Bretagne',
  epci: null,
  departement: null,
  region: '53',
} as unknown as Territoire

const reference: Territoire[] = [rennes, bretagne]

function docChoixNiveau() {
  return {
    type: 'doc',
    content: [nouveauChoixDoc([{ type: 'paragraph', content: [{ type: 'text', text: 'contenu' }] }])],
  }
}

function docChoixValeurEnAttente() {
  const population = { resource: 'population-1632', coordinates: {} }
  return {
    type: 'doc',
    content: [
      {
        type: 'choix',
        attrs: {
          conditions: {
            A: {
              condition: {
                kind: 'valeur',
                cellule: population,
                niveauMesure: 'commune',
                condition: { kind: 'au-moins', valeur: 1 },
              },
            },
          },
        },
        content: [
          { type: 'branche', attrs: { expression: 'A' }, content: [{ type: 'paragraph', content: [{ type: 'text', text: 'a' }] }] },
          { type: 'branche', attrs: {}, content: [{ type: 'paragraph', content: [{ type: 'text', text: 'sinon' }] }] },
        ],
      },
    ],
  }
}

async function settle() {
  for (let i = 0; i < 6; i++) await nextTick()
  await new Promise((r) => setTimeout(r, 30))
}

async function monter(opts: {
  doc: any
  territoire: Territoire | null
  cohorts?: any[]
  clesEnVol?: ReadonlySet<string>
}) {
  const territoire = ref<Territoire | null>(opts.territoire)
  const referenceRef = ref<any>(reference)
  const cohorts = ref<any[]>(opts.cohorts ?? [])
  const discovery = ref<any>([])
  const loading = ref(false)
  const erreur = ref<string | null>(null)
  const editable = ref(true)
  const clesEnVol = ref<ReadonlySet<string>>(opts.clesEnVol ?? new Set())

  const Harness = defineComponent({
    components: { DocumentEditor },
    setup() {
      const doc = ref(opts.doc)
      return { doc }
    },
    template: `<DocumentEditor :model-value="doc" :editable="true" @update:modelValue="doc = $event" />`,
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
  const vm = wrapper.findComponent(DocumentEditor).vm as any
  const ed = vm.editor
  return { wrapper, ed, territoire, cohorts, clesEnVol }
}

describe('BrancheNodeView choix (#1632)', () => {
  it('Rennes (commune) + condition Niveau [commune] => marque « retenue pour Rennes » sur branche 1 seulement', async () => {
    const { wrapper } = await monter({ doc: docChoixNiveau(), territoire: rennes })
    const branches = wrapper.findAll('[data-branche-entete]')
    expect(branches).toHaveLength(2)
    const marques = wrapper.findAll('[data-branche-marque]')
    expect(marques).toHaveLength(1)
    expect(marques[0]!.text()).toContain('retenue pour Rennes')
    const branche1 = wrapper.findAll('.cahier-branche')[0]!
    const branche2 = wrapper.findAll('.cahier-branche')[1]!
    expect(branche1.find('[data-branche-marque]').exists()).toBe(true)
    expect(branche2.find('[data-branche-marque]').exists()).toBe(false)
    wrapper.unmount()
  })

  it('territoire region => marque sur « Sinon » seulement', async () => {
    const { wrapper } = await monter({ doc: docChoixNiveau(), territoire: bretagne })
    const branches = wrapper.findAll('.cahier-branche')
    expect(branches).toHaveLength(2)
    expect(branches[0]!.find('[data-branche-marque]').exists()).toBe(false)
    expect(branches[1]!.find('[data-branche-marque]').exists()).toBe(true)
    expect(branches[1]!.find('[data-branche-marque]').text()).toContain('retenue pour Bretagne')
    wrapper.unmount()
  })

  it('sans territoire => aucune marque', async () => {
    const { wrapper } = await monter({ doc: docChoixNiveau(), territoire: null })
    expect(wrapper.findAll('[data-branche-marque]')).toHaveLength(0)
    wrapper.unmount()
  })

  it('en-têtes : nom, expression verbalisée pour une branche sans nom, « Sinon »', async () => {
    const doc = {
      type: 'doc',
      content: [
        {
          type: 'choix',
          attrs: { conditions: { A: { condition: { kind: 'niveau', niveaux: ['commune'] } } } },
          content: [
            { type: 'branche', attrs: { nom: 'Nommée', expression: 'A' }, content: [{ type: 'paragraph' }] },
            { type: 'branche', attrs: { expression: 'A' }, content: [{ type: 'paragraph' }] },
            { type: 'branche', attrs: {}, content: [{ type: 'paragraph' }] },
          ],
        },
      ],
    }
    const { wrapper } = await monter({ doc, territoire: rennes })
    const noms = wrapper.findAll('.cahier-branche__nom').map((n) => n.text().trim())
    expect(noms[0]).toBe('Nommée')
    expect(noms[1]).toContain('Commune')
    expect(noms[1]).not.toBe('A')
    expect(noms[2]).toBe(CHOIX_BRANCHE_SINON_NOM)
    wrapper.unmount()
  })

  it('changer la condition du Choix via transaction éditeur déplace la marque sans remonter', async () => {
    const { wrapper, ed } = await monter({ doc: docChoixNiveau(), territoire: rennes })
    expect(wrapper.findAll('.cahier-branche')[0]!.find('[data-branche-marque]').exists()).toBe(true)
    expect(wrapper.findAll('.cahier-branche')[1]!.find('[data-branche-marque]').exists()).toBe(false)

    let choixPos = -1
    ed.state.doc.descendants((n: any, p: number) => { if (n.type.name === 'choix') { choixPos = p; return false } })
    expect(choixPos).toBeGreaterThanOrEqual(0)
    const choixNode = ed.state.doc.nodeAt(choixPos)
    const tr = ed.state.tr.setNodeMarkup(choixPos, undefined, {
      ...choixNode.attrs,
      conditions: { A: { condition: { kind: 'niveau', niveaux: ['region'] } } },
    })
    ed.view.dispatch(tr)
    await settle()

    expect(wrapper.findAll('.cahier-branche')[0]!.find('[data-branche-marque]').exists()).toBe(false)
    expect(wrapper.findAll('.cahier-branche')[1]!.find('[data-branche-marque]').exists()).toBe(true)
    expect(wrapper.findAll('.cahier-branche')[1]!.find('[data-branche-marque]').text()).toContain('retenue pour Rennes')
    wrapper.unmount()
  })

  it('libellé en attente pendant qu’une condition Valeur est en vol et absente des cohorts', async () => {
    const population = { resource: 'population-1632', coordinates: {} }
    const cle = cleIndexCohorte(population as any, 'commune')
    const { wrapper } = await monter({
      doc: docChoixValeurEnAttente(),
      territoire: rennes,
      cohorts: [],
      clesEnVol: new Set([cle]),
    })
    const marques = wrapper.findAll('[data-branche-marque]')
    expect(marques.length).toBeGreaterThan(0)
    expect(marques.some((m) => m.text().includes(CHOIX_BRANCHE_EN_ATTENTE_LABEL))).toBe(true)
    expect(marques.some((m) => m.text().includes('retenue pour'))).toBe(false)
    wrapper.unmount()
  })
})
