/**
 * Une Condition partagée modifiée redessine les figures qui la nomment
 * (#1654, revue propriétaire — balayage en navigateur) : l'expression d'une
 * figure reste « A » quand on change la borne de A ; la clef de recomposition
 * de `FigureNodeView` doit donc porter le filtre RÉSOLU, pas le seul texte de
 * l'expression, sinon la figure garde ses anciens points jusqu'à une autre
 * modification.
 */
import { afterEach, describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import { defineComponent, nextTick, ref } from 'vue'

import DocumentEditor from '../atelier/DocumentEditor.vue'
import type { ListeConditionsCahier } from '@/cahier/conditions/listeCahier'
import type { CahierFigureSpec } from '@/cahier/figure/types'
import type { Territoire } from '@/payload/types'
import { cellKey } from '@/atelier/state'
import type { CahierDocument } from '@/cahier/document'
import type { FigureDiscoveryResource } from '@/cahier/figure/discovery'
import type { AdmittedCohort } from '@/cellules'

const reference: Territoire[] = [
  { territoire: '22001', type: 'commune', nom: 'Commune A', epci: '200000001', departement: '22', classe_densite_code: '7', classe_densite_libelle_public: 'Rural dispersé' },
  { territoire: '22002', type: 'commune', nom: 'Commune B', epci: '200000001', departement: '22', classe_densite_code: '1', classe_densite_libelle_public: 'Grande ville' },
] as Territoire[]

const discovery: FigureDiscoveryResource[] = [
  { resource_id: 'rx', label: 'Indicateur X', unit: '', cellule: { coordinates: [] } },
  { resource_id: 'ry', label: 'Indicateur Y', unit: '', cellule: { coordinates: [] } },
]

const cellule = (resource: string) => ({ resource, coordinates: {} })
const cohorte = (resource: string): AdmittedCohort => ({
  key: `${cellKey(cellule(resource))}|commune`, cell: cellule(resource), level: 'commune', availability: { status: 'available' },
  values: [
    { territory: '22001', type: 'commune', nom: 'Commune A', value: 10, status: 'measured', sources: [] },
    { territory: '22002', type: 'commune', nom: 'Commune B', value: 20, status: 'measured', sources: [] },
  ],
})
const cohorts: AdmittedCohort[] = [cohorte('rx'), cohorte('ry')]

const liste = (...codes: string[]): ListeConditionsCahier => ({
  entrees: { A: { condition: { kind: 'attribut', attribut: 'classe-densite', niveauMesure: 'commune', valeurs: codes } } },
  allouees: 1,
})

const spec: CahierFigureSpec = {
  prereglage: 'nuage', mark: 'point', rows: { kind: 'level', level: 'commune' },
  encodings: { x: cellule('rx'), y: cellule('ry') },
  display: {}, texts: {}, filtre: 'A',
}

describe('une Condition partagée modifiée redessine la figure (#1654)', () => {
  const montages: Array<{ unmount: () => void }> = []
  afterEach(() => { montages.splice(0).forEach((w) => w.unmount()) })

  it('A passe de « 7 » à « 7 ou 1 » : la figure, dont l’expression reste « A », gagne un point', async () => {
    const doc: CahierDocument = { type: 'doc', content: [{ type: 'figure', attrs: { id: 'f1', spec, width: 'full', align: 'left', height: 'normal' }, content: [] }] }
    const listeRef = ref<ListeConditionsCahier>(liste('7'))
    const ctx = {
      reference: ref<Territoire[]>(reference), cohorts: ref<AdmittedCohort[]>(cohorts), discovery: ref<FigureDiscoveryResource[]>(discovery),
      loading: ref(false), erreur: ref<string | null>(null), editable: ref(true),
      conditionsDuCahier: listeRef,
    }
    const docRef = ref(doc)
    const Harness = defineComponent({
      components: { DocumentEditor },
      setup() { return { docRef } },
      template: '<DocumentEditor :model-value="docRef" :editable="true" @update:modelValue="docRef = $event" />',
    })
    const w = mount(Harness, { global: { provide: { cahierFigureContext: ctx }, stubs: { teleport: true } } })
    montages.push(w)
    const attendre = async () => { for (let i = 0; i < 4; i++) { await nextTick(); await new Promise((r) => setTimeout(r, 0)) } }
    const points = (): string | null => w.find('[aria-label*=" point"]').attributes('aria-label')?.match(/(\d+) points?\./)?.[1] ?? null
    await attendre()
    expect(points()).toBe('1')
    listeRef.value = liste('7', '1')
    await attendre()
    expect(points()).toBe('2')
  })
})
