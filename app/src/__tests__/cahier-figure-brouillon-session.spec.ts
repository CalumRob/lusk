import { beforeEach, describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'

import DataChooser from '@/cahier/figure/DataChooser.vue'
import { FIGURE_PREREGLAGES } from '@/cahier/figure/prereglages'
import type { CahierFigureSpec } from '@/cahier/figure/types'

beforeEach(() => {
  ;(window as any).matchMedia = (window as any).matchMedia || (() => ({ matches: false, addEventListener() {}, removeEventListener() {} }))
})

const discovery = [
  {
    resource_id: 'densite',
    theme_id: 'demographie',
    label: 'Densité de population',
    unit: 'hab/km²',
    allowed_levels: ['commune', 'epci'],
    cellule: { coordinates: [], default_point: {} },
  },
] as any

function mountChooser(props: Record<string, unknown> = {}) {
  return mount(DataChooser, {
    props: {
      open: true,
      discovery,
      loading: false,
      error: null,
      level: 'commune',
      spec: null,
      targetEncoding: 'x',
      prereglages: FIGURE_PREREGLAGES,
      ...props,
    },
  })
}

describe('Brouillon de figure par marque (session mémoire)', () => {
  it('Nuage → Barres → Nuage conserve les encodages et le niveau du Nuage', async () => {
    const spec: CahierFigureSpec = {
      prereglage: 'nuage',
      mark: 'point',
      rows: { kind: 'level', level: 'epci' },
      encodings: {
        x: { resource: 'densite', coordinates: {} },
        y: { resource: 'densite', coordinates: {} },
      },
      display: { title: true, subtitle: false, axisTitles: true, legend: true, sources: true },
      texts: {},
    }
    const w = mountChooser({ spec, targetEncoding: null, level: 'epci' })

    // Nuage complet au départ : pas de raison manquante, niveau EPCI.
    expect(w.text()).not.toContain('Choisissez X')
    expect(w.text()).not.toContain('Choisissez Y')
    const niveau = w.find('select')
    expect((niveau.element as HTMLSelectElement).value).toBe('epci')

    // Basculer vers Barres puis revenir au Nuage.
    const barres = w.findAll('.choix-donnees__type-btn').find((b) => b.text().includes('Barres'))!
    await barres.trigger('click')
    const nuage = w.findAll('.choix-donnees__type-btn').find((b) => b.text().includes('Nuage'))!
    await nuage.trigger('click')

    // Encodages et niveau du Nuage conservés.
    expect(w.text()).not.toContain('Choisissez X')
    expect(w.text()).not.toContain('Choisissez Y')
    const niveauApres = w.find('select')
    expect((niveauApres.element as HTMLSelectElement).value).toBe('epci')

    // Le brouillon est toujours validable (encodages présents).
    const valider = w.findAll('button').find((b) => b.text() === 'Valider')!
    expect(valider.attributes('disabled')).toBeUndefined()
  })
})
