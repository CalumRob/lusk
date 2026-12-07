import { describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import DataChooser from '@/cahier/figure/DataChooser.vue'

const discovery = [
  {
    resource_id: 'aedar_territorial_aggregates',
    theme_id: '',
    label: 'AEDAR territorial aggregates',
    short_label: 'AEDAR territorial aggregates',
    long_label: 'AEDAR territorial aggregates',
    latest_period: '',
    unit: 'équipements',
    methodological_note: null,
    source: { label: 'AEDAR', date: '2026-01-01' },
    dimensions: [],
    cellule: {
      coordinates: [
        { name: 'typequ', values: [{ value: 'BOULANGERIE-PÂTISSERIE', label: 'Boulangerie-pâtisserie' }, { value: 'PHARMACIE', label: 'Pharmacie' }] },
        { name: 'statistic', values: [{ value: 'count', label: 'Nombre' }] },
      ],
      default_point: { typequ: 'BOULANGERIE-PÂTISSERIE', statistic: 'count' },
    },
    allowed_levels: ['commune'],
  },
  {
    resource_id: 'densite',
    theme_id: 'demographie',
    label: 'Densité de population',
    short_label: 'Densité',
    long_label: 'Densité de population',
    latest_period: '2022',
    unit: 'hab/km²',
    methodological_note: null,
    source: { label: 'INSEE', date: '2022-01-01' },
    dimensions: [],
    cellule: { coordinates: [], default_point: {} },
    allowed_levels: ['commune'],
  },
] as any

describe('DataChooser reader-facing labels (#1327 review)', () => {
  it('shows no raw coordinate name and no resource id', async () => {
    const w = mount(DataChooser, {
      props: {
        open: true,
        discovery,
        loading: false,
        error: null,
        level: 'commune',
        spec: null,
        targetEncoding: 'x',
      },
    })
    const text = w.text()
    expect(text).not.toContain('aedar_territorial_aggregates')
    expect(text).not.toContain('densite')
    expect(text).not.toContain('typequ')
    expect(text).not.toContain('statistic')
    expect(text).not.toContain('AEDAR territorial aggregates')
    // should show reader-facing values
    expect(text).toContain('Densité de population')
    // open a resource with details
    await w.findAll('.choix-donnees__item').find(b => b.text().includes('Boulangerie'))?.trigger('click')
    const text2 = w.text()
    expect(text2).not.toContain('typequ')
    expect(text2).not.toContain('statistic')
    expect(text2).not.toContain('aedar_territorial_aggregates')
  })
})
