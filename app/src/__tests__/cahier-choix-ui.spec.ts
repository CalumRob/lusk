/**
 * Choix (#1632) — mounted UI tests (node views + toolbox).
 */
import { describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import { defineComponent, nextTick, ref } from 'vue'

import DocumentEditor from '@/atelier/DocumentEditor.vue'
import ChoixOutils from '@/atelier/ChoixOutils.vue'
import type { CahierDocument } from '@/cahier/document'
import type { AdmittedCohort } from '@/atelier/types'
import type { Territoire } from '@/payload/types'
import { cleIndexCohorte } from '@/cahier/figure/core/cohortes'

const reference: Territoire[] = [
  { territoire: '35238', type: 'commune', nom: 'Rennes', epci: '243500139', departement: '35' } as unknown as Territoire,
  { territoire: '53', type: 'region', nom: 'Bretagne', epci: null, departement: null } as unknown as Territoire,
]

const commune = reference[0]!
const region = reference[1]!

const docChoix = (expression = 'A'): CahierDocument => ({
  type: 'doc',
  content: [
    {
      type: 'choix',
      attrs: { conditions: { A: { condition: { kind: 'niveau', niveaux: ['commune'] } } } },
      content: [
        { type: 'branche', attrs: { nom: 'Communes', expression }, content: [{ type: 'paragraph', content: [{ type: 'text', text: 'contenu-commune' }] }] },
        { type: 'branche', attrs: {}, content: [{ type: 'paragraph', content: [{ type: 'text', text: 'contenu-sinon' }] }] },
      ],
    },
  ],
}) as unknown as CahierDocument

function mountEditor(opts: { territoire: Territoire | null; doc?: CahierDocument; cohorts?: AdmittedCohort[]; clesEnVol?: ReadonlySet<string> }) {
  const Wrapper = defineComponent({
    components: { DocumentEditor },
    setup() {
      const territoire = ref<Territoire | null>(opts.territoire)
      const referenceRef = ref(reference)
      const cohorts = ref<AdmittedCohort[]>(opts.cohorts ?? [])
      const discovery = ref([])
      const loading = ref(false)
      const erreur = ref<string | null>(null)
      const editable = ref(true)
      const clesEnVol = ref<ReadonlySet<string>>(opts.clesEnVol ?? new Set())
      return { territoire, referenceRef, cohorts, discovery, loading, erreur, editable, clesEnVol, doc: ref(opts.doc ?? docChoix()) }
    },
    template: `<DocumentEditor :model-value="doc" :editable="true" />`,
    provide() {
      return {
        cahierFigureContext: {
          reference: (this as any).referenceRef,
          cohorts: (this as any).cohorts,
          discovery: (this as any).discovery,
          loading: (this as any).loading,
          erreur: (this as any).erreur,
          editable: (this as any).editable,
          territoire: (this as any).territoire,
          clesEnVol: (this as any).clesEnVol,
        },
        cahierTerritoire: (this as any).territoire,
      }
    },
  })
  return mount(Wrapper, { attachTo: document.body })
}

async function flush() {
  await nextTick()
  await nextTick()
}

describe('Choix node views (#1632)', () => {
  it('affiche les entetes (nom / expression verbalisee / Sinon) et marque la branche commune', async () => {
    const w = mountEditor({ territoire: commune, doc: docChoix('A') })
    await flush()
    const headers = w.findAll('[data-branche-entete]')
    expect(headers).toHaveLength(2)
    expect(headers[0]!.text()).toContain('Communes')
    expect(headers[0]!.text()).toContain('retenue pour Rennes')
    expect(headers[1]!.text()).toContain('Sinon')
    expect(headers[1]!.text()).not.toContain('retenue pour')
    w.unmount()
  })

  it('sans nom, utilise l expression verbalisee', async () => {
    const doc: CahierDocument = {
      type: 'doc',
      content: [{
        type: 'choix',
        attrs: { conditions: { A: { condition: { kind: 'niveau', niveaux: ['commune'] } } } },
        content: [
          { type: 'branche', attrs: { expression: 'A' }, content: [{ type: 'paragraph' }] },
          { type: 'branche', attrs: {}, content: [{ type: 'paragraph' }] },
        ],
      }],
    } as unknown as CahierDocument
    const w = mountEditor({ territoire: commune, doc })
    await flush()
    const headers = w.findAll('[data-branche-entete]')
    expect(headers[0]!.text().toLowerCase()).toContain('commune')
    expect(headers[1]!.text()).toContain('Sinon')
    w.unmount()
  })

  it('marque Sinon pour une region (branche 1 non correspondante)', async () => {
    const w = mountEditor({ territoire: region })
    await flush()
    const headers = w.findAll('[data-branche-entete]')
    expect(headers[0]!.text()).not.toContain('retenue pour')
    expect(headers[1]!.text()).toContain('Sinon')
    expect(headers[1]!.text()).toContain('retenue pour Bretagne')
    w.unmount()
  })

  it('sans territoire: aucune branche marquee', async () => {
    const w = mountEditor({ territoire: null })
    await flush()
    const headers = w.findAll('[data-branche-entete]')
    expect(headers[0]!.text()).not.toContain('retenue pour')
    expect(headers[1]!.text()).not.toContain('retenue pour')
    w.unmount()
  })

  it('lecture en vol: affiche le label en attente et ne marque pas', async () => {
    const population = { resource: 'pop-ui', coordinates: {} }
    const cle = 'resource:population-ui|commune'
    const doc: CahierDocument = {
      type: 'doc',
      content: [{
        type: 'choix',
        attrs: { conditions: { A: { condition: { kind: 'valeur', cellule: population, niveauMesure: 'commune', condition: { kind: 'au-moins', valeur: 1 } } } } },
        content: [
          { type: 'branche', attrs: { expression: 'A' }, content: [{ type: 'paragraph' }] },
          { type: 'branche', attrs: {}, content: [{ type: 'paragraph' }] },
        ],
      }],
    } as unknown as CahierDocument
    const w = mountEditor({ territoire: commune, doc, clesEnVol: new Set([cle]) })
    await flush()
    const text = w.text()
    expect(text).toContain('en attente des données')
    expect(text).not.toContain('retenue pour')
    w.unmount()
  })
})
