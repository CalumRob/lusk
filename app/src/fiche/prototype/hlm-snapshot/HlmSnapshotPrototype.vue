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

const props = defineProps<{ territory: Territoire; payload: Payload; comparisonMembers: readonly MembreSelection[] | null | undefined }>()
const control = inject(CONTROLE_COMPARAISON_KEY, computed(() => null))
const communes = fixture as HlmCommune[]
const focal = computed(() => props.territory.type === 'commune' ? communes.find((commune) => commune.code === props.territory.territoire) : null)
const comparisonNone = computed(() => control.value?.selection.etat === 'vide')
const group = computed(() => {
  // The shared Bretagne preset delegates cohort resolution for aggregate levels.
  if (props.comparisonMembers === undefined && !comparisonNone.value && control.value
    && (props.territory.type === 'epci' || props.territory.type === 'departement')) return communes
  const members = new Set(developperMembresCommunes(props.comparisonMembers ?? [], props.payload.territoires).map((member) => member.territory_id))
  return communes.filter((commune) => members.has(commune.code))
})
const partialEpci = computed(() => {
  const current = control.value
  return focal.value?.epciPartial && current && (current.selection.etat === 'preset' && current.selection.preset === 'epci'
    || current.selection.etat === 'defaut' && current.presetDefaut === 'epci')
})
const section = computed(() => {
  const comparison = { group: group.value, comparisonLabel: control.value?.libelleActif ?? null, comparisonNone: comparisonNone.value }
  if (focal.value) return buildHabitatSruSection({
      territory: { type: 'commune', code: focal.value.code, name: focal.value.name },
      focal: focal.value,
      ...comparison,
      partialEpci: Boolean(partialEpci.value),
    })
  const { type, territoire: code, nom: name } = props.territory
  if (type !== 'epci' && type !== 'departement') return null
  const members = communes.filter((commune) => (type === 'epci' ? commune.epciCode : commune.dept) === code)
  if (!members.length) return null
  return buildHabitatAggregateSection({
    territory: { type, code, name }, members, ...comparison,
    partialEpci: (type === 'epci' && members.some((commune) => commune.epciPartial))
      || (props.comparisonMembers ?? []).some((member) => member.territory_type === 'epci'
        && group.value.some((commune) => commune.epciCode === member.territory_id && commune.epciPartial)),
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
    sections: section.value ? [section.value] : [],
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
