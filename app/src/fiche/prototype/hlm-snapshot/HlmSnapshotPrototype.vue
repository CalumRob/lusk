<script setup lang="ts">
/** THROWAWAY #1039 v3: Habitat content through the real Cahier section contract.
 * One owner-specified composition; no alternative chrome or comparison controls.
 */
import { computed, inject } from 'vue'
import VarianteCahierLibre from '../VarianteCahierLibre.vue'
import { cahierPaginationFor } from '../cahierPagination'
import type { CahierPresentationContent } from '../cahierPresentation'
import { CONTROLE_COMPARAISON_KEY, developperMembresCommunes } from '@/fiche/comparisonContext'
import type { MembreSelection } from '@/fiche/comparisonContext'
import { text } from '@/fiche/content/themeContent'
import type { Payload, Territoire } from '@/payload/types'
import fixture from './snapshot-data.json'
import type { HlmCommune } from './model'
import { buildHabitatAggregateSection, buildHabitatSruSection, HABITAT_SNAPSHOT_SOURCE_REGISTER } from './section'
import { buildHabitatProduitsSection } from './produitsSection'

const props = defineProps<{ territory: Territoire; payload: Payload; comparisonMembers: readonly MembreSelection[] | null | undefined }>()
const control = inject(CONTROLE_COMPARAISON_KEY, computed(() => null))
const communes = fixture as HlmCommune[]
const focal = computed(() => props.territory.type === 'commune' ? communes.find((commune) => commune.code === props.territory.territoire) : null)
const comparisonNone = computed(() => control.value?.selection.etat === 'vide')
const group = computed(() => {
  const members = new Set(developperMembresCommunes(props.comparisonMembers ?? [], props.payload.territoires).map((member) => member.territory_id))
  return communes.filter((commune) => members.has(commune.code))
})
const partialEpci = computed(() => {
  const current = control.value
  return focal.value?.epciPartial && current && (current.selection.etat === 'preset' && current.selection.preset === 'epci'
    || current.selection.etat === 'defaut' && current.presetDefaut === 'epci')
})
const section = computed(() => {
  const comparison = { comparisonLabel: control.value?.libelleActif ?? null, comparisonNone: comparisonNone.value }
  if (focal.value) return buildHabitatSruSection({
      territory: { type: 'commune', code: focal.value.code, name: focal.value.name },
      focal: focal.value,
      group: group.value,
      ...comparison,
      partialEpci: Boolean(partialEpci.value),
    })
  const { type, territoire: code, nom: name } = props.territory
  if (type !== 'epci' && type !== 'departement') return null
  const membersByCode = new Map<string, HlmCommune[]>()
  for (const commune of communes) {
    const code = type === 'epci' ? commune.epciCode : commune.dept
    const members = membersByCode.get(code)
    if (members) members.push(commune)
    else membersByCode.set(code, [commune])
  }
  const members = membersByCode.get(code)
  if (!members?.length) return null
  const current = control.value
  // An undefined acquisition selection delegates to the level-native Bretagne
  // cohort; a typed selection uses its exact same-level IDs, not their union.
  const selected = props.comparisonMembers === undefined
    ? null
    : new Set(props.comparisonMembers?.filter((member) => member.territory_type === type).map((member) => member.territory_id))
  const peers = comparisonNone.value ? [] : (current?.territoires ?? [])
    .filter((peer) => peer.type === type && (selected === null || selected.has(peer.territoire)))
    .map((peer) => ({ code: peer.territoire, name: peer.nom, members: membersByCode.get(peer.territoire) ?? [] }))
  return buildHabitatAggregateSection({
    territory: { type, code, name }, members, peers, ...comparison,
    partialEpci: type === 'epci' && (members.some((commune) => commune.epciPartial)
      || peers.some((peer) => peer.members.some((commune) => commune.epciPartial))),
  })
})
// Section 2 uses the very same comparison control and same-level peer rule as
// section 1; it only reads the product-count fixture instead of the SRU fixture.
const produitsSection = computed(() => {
  const comparison = { comparisonLabel: control.value?.libelleActif ?? null, comparisonNone: comparisonNone.value }
  const { type, territoire: code, nom: name } = props.territory
  if (type === 'commune') {
    return buildHabitatProduitsSection({
      territory: { type, code, name },
      focalCodes: [code],
      comparisonPeers: comparisonNone.value ? null : group.value.map((commune) => ({ code: commune.code, codes: [commune.code] })),
      ...comparison,
    })
  }
  if (type !== 'epci' && type !== 'departement') return null
  const membersByCode = new Map<string, typeof communes>()
  for (const commune of communes) {
    const key = type === 'epci' ? commune.epciCode : commune.dept
    const members = membersByCode.get(key)
    if (members) members.push(commune)
    else membersByCode.set(key, [commune])
  }
  const members = membersByCode.get(code)
  if (!members?.length) return null
  const current = control.value
  const selected = props.comparisonMembers === undefined
    ? null
    : new Set(props.comparisonMembers?.filter((member) => member.territory_type === type).map((member) => member.territory_id))
  const peers = comparisonNone.value ? [] : (current?.territoires ?? [])
    .filter((peer) => peer.type === type && (selected === null || selected.has(peer.territoire)))
  return buildHabitatProduitsSection({
    territory: { type, code, name },
    focalCodes: members.map((commune) => commune.code),
    comparisonPeers: peers.length ? peers.map((peer) => ({
      code: peer.territoire,
      codes: (membersByCode.get(peer.territoire) ?? []).map((commune) => commune.code),
    })) : null,
    ...comparison,
  })
})
const introduction = computed(() => section.value
  ? []
  : [[text('Le parc social n’est pas disponible pour ce territoire dans ce prototype.')]])
const content = computed<CahierPresentationContent>(() => ({
  theme: 'habitat',
  label: 'Habitat',
  territory: {
    type: props.territory.type,
    code: props.territory.territoire,
    name: props.territory.nom,
    department: props.territory.departement,
    epci: props.territory.epci,
  },
  introduction: [],
  units: [{
    key: 'parc-social',
    label: 'Le parc social',
    introduction: introduction.value,
    sections: [section.value, produitsSection.value].filter((item): item is NonNullable<typeof item> => item !== null),
  }],
  sourceRegister: HABITAT_SNAPSHOT_SOURCE_REGISTER,
}))
const pagination = computed(() => cahierPaginationFor(props.payload, content.value, true))
</script>

<template>
  <VarianteCahierLibre
    :content="content"
    :pagination="pagination"
    presentation="plain"
    layout-variant="indexed-sections"
    show-all-units
  />
</template>
