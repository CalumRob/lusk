<script setup lang="ts">
/** PROTOTYPE — variante B « Aperçu d’abord » : grand aperçu à gauche, liste à droite. */
import { computed, ref, watch } from 'vue'

import ProtoApercuFigure from './ProtoApercuFigure.vue'
import ProtoEnteteDimensions from './ProtoEnteteDimensions.vue'
import ProtoListeChoix from './ProtoListeChoix.vue'
import ProtoReglageDetail from './ProtoReglageDetail.vue'
import {
  basculerNue,
  type ProtoMark,
  type ProtoState,
} from './presentationProtoState'
import {
  construireGroupes,
  premiereLigne,
  trouverGroupe,
  trouverLigne,
  type ProtoDimensionId,
} from './protoReglages'

const props = defineProps<{
  state: ProtoState
  mark: ProtoMark
}>()

const dimension = ref<ProtoDimensionId>('textes')
const selection = ref('el:title')

const groupes = computed(() => construireGroupes(props.state, props.mark))
const groupeActif = computed(() => trouverGroupe(groupes.value, dimension.value))
const onglets = computed(() =>
  groupes.value.map((groupe) => ({
    id: groupe.id,
    label: groupe.label,
    choix: groupe.summary,
    actif: groupe.id === dimension.value,
  })))
const selectionRow = computed(() =>
  trouverLigne(groupes.value, selection.value) ?? groupeActif.value.rows[0] ?? null)

watch(dimension, () => {
  selection.value = premiereLigne(groupeActif.value)
})

watch(() => props.mark, () => {
  const rows = groupes.value.flatMap((groupe) => groupe.rows)
  if (!rows.some((row) => row.id === selection.value)) {
    selection.value = premiereLigne(groupeActif.value)
  }
})

function surOnglet(id: string): void {
  dimension.value = id as ProtoDimensionId
}

function choisir(id: string): void {
  selection.value = id
}

function basculer(id: string): void {
  const row = trouverLigne(groupes.value, id)
  if (!row?.toggle) return
  if (row.toggle.kind === 'nue') basculerNue(props.state, props.mark)
  else props.state[row.toggle.key] = !props.state[row.toggle.key]
}
</script>

<template>
  <div class="pp-dc pp-dc--b">
    <ProtoEnteteDimensions :mark="props.mark" :onglets="onglets" @select="surOnglet" />

    <div class="pp-b__corps">
      <div class="pp-b__apercu choix-donnees__resultat">
        <p class="choix-donnees__label">APERÇU</p>
        <ProtoApercuFigure :state="props.state" :mark="props.mark" />
      </div>

      <div class="pp-b__liste">
        <ProtoListeChoix
          :groupes="[groupeActif]"
          :selected-id="selection"
          @select="choisir"
          @basculer="basculer"
        />
      </div>

      <div class="pp-b__reglages choix-donnees__details">
        <p class="choix-donnees__label">RÉGLAGES</p>
        <ProtoReglageDetail
          v-if="selectionRow"
          :row="selectionRow"
          :state="props.state"
          :mark="props.mark"
        />
      </div>
    </div>
  </div>
</template>
