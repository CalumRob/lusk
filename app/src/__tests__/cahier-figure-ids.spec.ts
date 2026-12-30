import { describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'

import DocumentRenderer from '@/atelier/DocumentRenderer.vue'

import { LISTE_CONDITIONS_VIDE } from '@/cahier/conditions/listeCahier'
const spec = {
  prereglage: 'nuage-territoires',
  mark: 'point',
  rows: { kind: 'level', level: 'commune' },
  encodings: {
    x: { resource: 'aedar_territorial_aggregate', coordinates: { typequ: 'D265', horizon: '15', mode: 'bike_lts2', statistic: 'share' } },
    y: { resource: 'structure_age', coordinates: { detail: '65-79', sex: 'F' } },
  },
  display: { },
  texts: { title: 'Figure A' },
}

function doc() {
  return {
    type: 'doc',
    content: [
      { type: 'figure', attrs: { spec: { ...spec, texts: { title: 'Figure A' } }, width: 'half', align: 'left', height: 'normal', id: 'fig-a' } },
      { type: 'figure', attrs: { spec: { ...spec, texts: { title: 'Figure B' } }, width: 'full', align: 'left', height: 'normal', id: 'fig-b' } },
    ],
  } as any
}

describe('Figure SVG ids (#1316)', () => {
  it('rend deux figures sans ids SVG dupliqués (renderer)', () => {
    const wrapper = mount(DocumentRenderer, {
      props: {
        conditionsDuCahier: LISTE_CONDITIONS_VIDE,
        document: doc(),
        reference: [],
        cohorts: [],
        discovery: [],
        loading: false,
        erreur: null,
      },
    })
    const ids = [...wrapper.element.querySelectorAll('[id]')].map((el) => el.getAttribute('id')).filter(Boolean) as string[]
    const dupes = ids.filter((id, i) => ids.indexOf(id) !== i)
    expect(dupes).toEqual([])
    expect(ids.length).toBeGreaterThan(0)
    wrapper.unmount()
  })
})
