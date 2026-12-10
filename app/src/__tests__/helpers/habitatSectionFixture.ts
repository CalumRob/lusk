import type { CahierPresentationContent } from '@/fiche/prototype/cahierPresentation'
import type { CahierPagination } from '@/fiche/prototype/cahierPagination'
import type { HlmCommune } from '@/fiche/prototype/hlm-snapshot/model'
import { buildHabitatSruSection, HABITAT_SNAPSHOT_SOURCE_REGISTER } from '@/fiche/prototype/hlm-snapshot/section'

export function snapshotCommune(overrides: Partial<HlmCommune> = {}): HlmCommune {
  return {
    code: '35288',
    name: 'Saint-Malo',
    epciCode: '243500782',
    epciName: 'CA du Pays de Saint Malo Agglomération',
    epciPartial: false,
    dept: '35',
    principal: 25835,
    secondary: 10358,
    vacant: 2012,
    rpls: 7067,
    inventory: 8080,
    legalRate: 29.37,
    target: 20,
    scope: true,
    deficit: false,
    carence: false,
    exempt: false,
    near: false,
    nearReason: '',
    classificationNote: '',
    compliance: 'meets_target',
    entry: 'existing',
    x: 31.27,
    y: 22.32,
    ...overrides,
  }
}

export const SNAPSHOT_GROUP: readonly HlmCommune[] = [
  snapshotCommune(),
  snapshotCommune({ code: '35238', name: 'Rennes', inventory: 36145, legalRate: 31.46, target: 25, x: 29.55, y: 28.04 }),
  snapshotCommune({ code: '35001', name: 'Déficitaire', inventory: 100, legalRate: 10, target: 20, x: 11, y: 10, deficit: true, compliance: 'deficit' }),
  snapshotCommune({ code: '35002', name: 'Carencée', inventory: 50, legalRate: 5, target: 20, x: 5.5, y: 5, deficit: true, carence: true, compliance: 'carence' }),
  snapshotCommune({ code: '35003', name: 'Exemptée', inventory: 200, legalRate: 20, target: 20, x: 20, y: 18, exempt: true, compliance: 'exempt' }),
  snapshotCommune({ code: '35004', name: 'Proche', inventory: null, legalRate: null, target: null, scope: false, deficit: null, carence: null, exempt: null, near: true, rpls: 40, x: 2.5, y: 2.2, compliance: 'not_in_scope', entry: 'not_in_scope' }),
  snapshotCommune({ code: '35005', name: 'Hors champ', inventory: null, legalRate: null, target: null, scope: false, deficit: null, carence: null, exempt: null, near: false, rpls: 0, x: 0, y: 0, compliance: 'not_in_scope', entry: 'not_in_scope' }),
  snapshotCommune({ code: '35150', name: 'Lécousse', inventory: null, legalRate: null, target: 20, rpls: 122, x: 7.84, y: 7.76, deficit: false, compliance: 'unknown_inventory_missing', entry: 'new_2026', entryYear: 2026 }),
  snapshotCommune({
    code: '35006',
    name: 'Discordante',
    inventory: 600,
    legalRate: 12.3,
    target: 20,
    x: 12.5,
    y: 12,
    compliance: 'conforme_flag_below_published_target',
    classificationNote: 'Flag « déficitaire » = non ; taux officiel inférieur à la cible publiée. Le prototype conserve cette discordance de la source.',
  }),
]

export function habitatSection(overrides: {
  focal?: HlmCommune
  group?: readonly HlmCommune[]
  comparisonLabel?: string | null
  comparisonNone?: boolean
  partialEpci?: boolean
} = {}) {
  const focal = overrides.focal ?? SNAPSHOT_GROUP[0]!
  return buildHabitatSruSection({
    territory: { type: 'commune', code: focal.code, name: focal.name },
    focal,
    group: overrides.group ?? SNAPSHOT_GROUP,
    comparisonLabel: overrides.comparisonLabel ?? 'communes de son EPCI',
    comparisonNone: overrides.comparisonNone ?? false,
    partialEpci: overrides.partialEpci ?? false,
  })
}

export function habitatContent(overrides: Parameters<typeof habitatSection>[0] = {}): CahierPresentationContent {
  const section = habitatSection(overrides)
  return {
    theme: 'habitat',
    label: 'Habitat',
    territory: { type: 'commune', code: section.evidence!.territory.code, name: section.evidence!.territory.name, department: '35', epci: '243500782' },
    introduction: [],
    units: [{ key: 'parc-social', label: 'Le parc social', introduction: [], sections: [section] }],
    sourceRegister: HABITAT_SNAPSHOT_SOURCE_REGISTER,
  }
}

export function habitatPagination(): CahierPagination {
  return {
    currentPage: 6,
    totalPages: 13,
    entries: [
      { key: 'parc-social', label: 'Le parc social', page: 6, anchor: 'figure-parc-social' },
      { key: 'sources', label: 'Carnet des sources', page: null, anchor: 'figure-sources' },
    ],
  }
}
