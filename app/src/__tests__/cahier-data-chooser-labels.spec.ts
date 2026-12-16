import { describe, expect, it, vi } from 'vitest'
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
    // reader-facing names from app content map
    expect(text).toContain('Accès aux équipements')
    expect(text).toContain('Densité de population')
    // open a resource with details
    await w.findAll('.choix-donnees__item').find(b => b.text().includes('Boulangerie') || b.text().includes('Accès aux équipements'))?.trigger('click')
    const text2 = w.text()
    expect(text2).not.toContain('typequ')
    expect(text2).not.toContain('statistic')
    expect(text2).not.toContain('aedar_territorial_aggregates')
    // coordinate names resolved via app map (no repeated generic "Détails" heading for named coords)
    expect(text2).toContain('Équipement')
    expect(text2).toContain('Mesure')
  })

  it('resolves coordinate/resource names in order: producer, app map, then Détail', async () => {
    const { celluleCoordinateName, celluleLabel } = await import('@/atelier/celluleLabels')
    const res = discovery[0] as any
    // app map (no producer label on coordinate)
    expect(celluleCoordinateName(res, 'typequ')).toBe('Équipement')
    expect(celluleCoordinateName(res, 'horizon')).toBe('Durée')
    expect(celluleCoordinateName(res, 'mode')).toBe('Mode')
    expect(celluleCoordinateName(res, 'statistic')).toBe('Mesure')
    // resource name from app map
    expect(celluleLabel(res, { resource: res.resource_id, coordinates: {} }).resourceLabel).toBe('Accès aux équipements')
    // producer label wins when declared
    const producerLabeled = { ...res, cellule: { ...res.cellule, coordinates: [{ name: 'typequ', label: 'Type déclaré', values: res.cellule.coordinates[0].values }] } }
    expect(celluleCoordinateName(producerLabeled, 'typequ')).toBe('Type déclaré')
    // unknown coordinate falls back to Détail
    expect(celluleCoordinateName(res, 'unknown_coord')).toBe('Détail')
  })

  it('omet une valeur sans libellé plutôt que de montrer sa clé brute, avec avertissement', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    try {
      const { celluleCoordinateLabel } = await import('@/atelier/celluleLabels')
      const res = discovery[0] as any
      expect(celluleCoordinateLabel(res, 'typequ', 'PHARMACIE')).toBe('Pharmacie')
      expect(celluleCoordinateLabel(res, 'typequ', 'CLE_INCONNUE')).toBe('')
      expect(celluleCoordinateLabel(res, 'typequ', 'CLE_INCONNUE')).not.toContain('CLE_INCONNUE')
      expect(warn).toHaveBeenCalled()
    } finally {
      warn.mockRestore()
    }
  })
})
