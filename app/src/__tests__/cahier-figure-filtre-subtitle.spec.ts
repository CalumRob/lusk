/**
 * Sous-titre auto sous filtre (#1089 revue, défaut vivant a) : un nœud de
 * sous-titre vidé puis figé `auto: false` (édition puis effacement dans
 * l'éditeur) ne doit pas faire disparaître la verbalisation du filtre —
 * tant qu'aucun sous-titre écrit n'existe dans la spec, le texte généré
 * reprend sa place (et le nœud redevient auto).
 */
import { afterEach, describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import { defineComponent, nextTick, ref } from 'vue'

import DocumentEditor from '../atelier/DocumentEditor.vue'
import DocumentRenderer from '../atelier/DocumentRenderer.vue'
import type { CahierFigureSpec } from '@/cahier/figure/types'
import type { Territoire } from '@/payload/types'

const reference: Territoire[] = [
  { territoire: '22001', type: 'commune', nom: 'Commune A', epci: '200000001', departement: '22', classe_densite_code: '7', classe_densite_libelle_public: 'Rural dispersé' },
  { territoire: '22002', type: 'commune', nom: 'Commune B', epci: '200000001', departement: '22', classe_densite_code: '1', classe_densite_libelle_public: 'Grande ville' },
  { territoire: '200000001', type: 'epci', nom: 'EPCI X', epci: null, departement: '22' },
  { territoire: '53', type: 'region', nom: 'Bretagne', epci: null, departement: null },
] as Territoire[]

const voiture = { resource: 'acces_voiture', coordinates: { mode: 'voiture' } }
const discovery = [
  {
    resource_id: 'acces_voiture', label: 'Accès en voiture', unit: '%',
    cellule: { coordinates: [{ name: 'mode', values: [{ value: 'voiture', label: 'Voiture', unit: '%' }] }], default_point: { mode: 'voiture' } },
  },
  { resource_id: 'rx', label: 'Indicateur X', unit: '', cellule: { coordinates: [] } },
  { resource_id: 'ry', label: 'Indicateur Y', unit: '', cellule: { coordinates: [] } },
] as any

const cohorts: any[] = [{
  key: 'acces_voiture|region', cell: voiture, level: 'region', availability: { status: 'available' },
  values: [{ territory: '53', type: 'region', nom: 'Bretagne', value: 0.4, status: 'measured', sources: [] }],
}]

const specBarres: CahierFigureSpec = {
  prereglage: 'barres', mark: 'bar', rows: { kind: 'level', level: 'region' },
  encodings: {}, display: { title: true, subtitle: false, axisTitles: true, legend: true, sources: true },
  texts: {},
  filtre: {
    conditions: {
      A: {
        source: { kind: 'reference', attribut: 'classe-densite', niveau: 'commune' },
        condition: { kind: 'dans', valeurs: ['7'] },
      },
    },
    expression: 'A',
    auto: true,
  },
  bars: {
    bars: [{ barres: [{ segments: [{ cell: voiture, territory: { kind: 'fixed', type: 'region', id: '53' } }] }] }],
    orientation: 'colonnes', sort: 'manuel', percentScale: false,
    // #1539: couleur portée par encodings.colour (plus bars.colourSource).
    nameSource: 'territoire',
  },
}

const textes = (subtitleAuto: boolean) => ([
  { type: 'figureTitle', attrs: { auto: true }, content: [{ type: 'text', text: 'Titre auto' }] },
  { type: 'figureSubtitle', attrs: { auto: subtitleAuto } },
  { type: 'figureAxisX', attrs: { auto: true } },
  { type: 'figureAxisY', attrs: { auto: true } },
  { type: 'figureLegend', attrs: { auto: true } },
  { type: 'figureSource', attrs: { auto: true } },
])

describe('sous-titre auto figé vide sous filtre (#1089 revue a)', () => {
  const montages: Array<{ unmount: () => void }> = []
  afterEach(() => { montages.splice(0).forEach((w) => w.unmount()) })

  it('Aperçu : la verbalisation s\u2019affiche malgré auto:false vide (aucun sous-titre écrit)', () => {
    const specVisible: CahierFigureSpec = {
      ...specBarres, display: { ...specBarres.display, subtitle: true },
    }
    const doc = {
      type: 'doc',
      content: [{ type: 'figure', attrs: { id: 'f1', spec: specVisible, width: 'full' }, content: textes(false) }],
    } as any
    const wrapper = mount(DocumentRenderer, { props: { document: doc, reference, cohorts, discovery } })
    montages.push(wrapper)
    const subtitle = wrapper.find('.cahier-figure-text--subtitle')
    expect(subtitle.exists()).toBe(true)
    expect(subtitle.text()).toContain('Rural dispersé')
    expect(wrapper.find('[data-cahier-figure]').attributes('data-hide-subtitle')).toBeUndefined()
  })

  it('Aperçu : un titre vidé et figé reste vide — seul le sous-titre se régénère (B3)', () => {
    const enfants = textes(false)
    enfants[0] = { type: 'figureTitle', attrs: { auto: false } } as any
    const doc = {
      type: 'doc',
      content: [{ type: 'figure', attrs: { id: 'f1', spec: specBarres, width: 'full' }, content: enfants }],
    } as any
    const wrapper = mount(DocumentRenderer, { props: { document: doc, reference, cohorts, discovery } })
    montages.push(wrapper)
    expect(wrapper.find('.cahier-figure-text--title').text()).toBe('')
    // Le texte du sous-titre se régénère, mais drapeau OFF = masqué (lien dur).
    expect(wrapper.find('.cahier-figure-text--subtitle').text()).toContain('Rural dispersé')
    expect(wrapper.find('[data-cahier-figure]').attributes('data-hide-subtitle')).toBeDefined()
  })

  it('Aperçu : un sous-titre écrit (auto:false non vide) gagne toujours sur la verbalisation', () => {
    const enfants = textes(false)
    enfants[1] = { type: 'figureSubtitle', attrs: { auto: false }, content: [{ type: 'text', text: 'Mon sous-titre maison' }] } as any
    const doc = {
      type: 'doc',
      content: [{ type: 'figure', attrs: { id: 'f1', spec: specBarres, width: 'full' }, content: enfants }],
    } as any
    const wrapper = mount(DocumentRenderer, { props: { document: doc, reference, cohorts, discovery } })
    montages.push(wrapper)
    expect(wrapper.find('.cahier-figure-text--subtitle').text()).toBe('Mon sous-titre maison')
  })

  it('Modifier : la synchronisation dégèle et remplit un sous-titre vidé sans écrit dans la spec', async () => {
    const specNuage: CahierFigureSpec = {
      prereglage: 'nuage', mark: 'point', rows: { kind: 'level', level: 'commune' },
      encodings: { x: { resource: 'rx', coordinates: {} }, y: { resource: 'ry', coordinates: {} } },
      display: { title: true, subtitle: false, axisTitles: true, legend: true, sources: true },
      texts: {},
      filtre: specBarres.filtre,
    }
    const doc = {
      type: 'doc',
      content: [{
        type: 'figure',
        attrs: { spec: specNuage, width: 'full', align: 'left', height: 'normal', id: 'fig-sub' },
        content: textes(false),
      }],
    }
    const ctx = {
      reference: ref<any>(reference), cohorts: ref<any[]>([]), discovery: ref<any>(discovery),
      loading: ref(false), erreur: ref<string | null>(null), editable: ref(true),
    }
    const docRef = ref(doc as any)
    const Harness = defineComponent({
      components: { DocumentEditor },
      setup() { return { docRef } },
      template: '<DocumentEditor ref="ed" :model-value="docRef" :editable="true" @update:modelValue="docRef = $event" />',
    })
    const wrapper = mount(Harness, { global: { provide: { cahierFigureContext: ctx }, stubs: { teleport: true } } })
    montages.push(wrapper)
    for (let i = 0; i < 4; i++) { await nextTick(); await new Promise((r) => setTimeout(r, 0)) }
    const ed = (wrapper.findComponent(DocumentEditor).vm as any).editor
    let subtitleNode: any = null
    ed.state.doc.descendants((node: any) => {
      if (node.type.name === 'figureSubtitle') subtitleNode = node
      return true
    })
    expect(subtitleNode).not.toBeNull()
    expect(subtitleNode.textContent).toContain('Rural dispersé')
    expect(subtitleNode.attrs.auto).not.toBe(false)
  })

  it('Modifier : un titre vidé et figé n’est pas dégelé par la synchronisation (B3)', async () => {
    const specNuage: CahierFigureSpec = {
      prereglage: 'nuage', mark: 'point', rows: { kind: 'level', level: 'commune' },
      encodings: { x: { resource: 'rx', coordinates: {} }, y: { resource: 'ry', coordinates: {} } },
      display: { title: true, subtitle: false, axisTitles: true, legend: true, sources: true },
      texts: {},
      filtre: specBarres.filtre,
    }
    const enfants = textes(false)
    enfants[0] = { type: 'figureTitle', attrs: { auto: false } } as any
    const doc = {
      type: 'doc',
      content: [{
        type: 'figure',
        attrs: { spec: specNuage, width: 'full', align: 'left', height: 'normal', id: 'fig-sub-titre' },
        content: enfants,
      }],
    }
    const ctx = {
      reference: ref<any>(reference), cohorts: ref<any[]>([]), discovery: ref<any>(discovery),
      loading: ref(false), erreur: ref<string | null>(null), editable: ref(true),
    }
    const docRef = ref(doc as any)
    const Harness = defineComponent({
      components: { DocumentEditor },
      setup() { return { docRef } },
      template: '<DocumentEditor ref="ed" :model-value="docRef" :editable="true" @update:modelValue="docRef = $event" />',
    })
    const wrapper = mount(Harness, { global: { provide: { cahierFigureContext: ctx }, stubs: { teleport: true } } })
    montages.push(wrapper)
    for (let i = 0; i < 4; i++) { await nextTick(); await new Promise((r) => setTimeout(r, 0)) }
    const ed = (wrapper.findComponent(DocumentEditor).vm as any).editor
    let titleNode: any = null
    let subtitleNode: any = null
    ed.state.doc.descendants((node: any) => {
      if (node.type.name === 'figureTitle') titleNode = node
      if (node.type.name === 'figureSubtitle') subtitleNode = node
      return true
    })
    expect(titleNode).not.toBeNull()
    expect(titleNode.textContent).toBe('')
    expect(titleNode.attrs.auto).toBe(false)
    expect(subtitleNode.textContent).toContain('Rural dispersé')
  })
})
