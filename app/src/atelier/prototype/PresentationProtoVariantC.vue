<script setup lang="ts">
/** PROTOTYPE — variante C « Liste groupée » : toutes les dimensions dans une liste. */
import { computed, ref, watch } from 'vue'

import ProtoApercuFigure from './ProtoApercuFigure.vue'
import ProtoListeChoix from './ProtoListeChoix.vue'
import ProtoReglageDetail from './ProtoReglageDetail.vue'
import {
  basculerNue,
  type ProtoMark,
  type ProtoState,
} from './presentationProtoState'
import {
  construireGroupes,
  toutesLesLignes,
  trouverLigne,
} from './protoReglages'

const props = defineProps<{
  state: ProtoState
  mark: ProtoMark
}>()

const selection = ref('el:title')
const mobileStep = ref<'list' | 'detail'>('list')

const groupes = computed(() => construireGroupes(props.state, props.mark))
const selectionRow = computed(() => {
  const rows = toutesLesLignes(groupes.value)
  return trouverLigne(groupes.value, selection.value) ?? rows[0] ?? null
})

watch(() => props.mark, () => {
  const rows = toutesLesLignes(groupes.value)
  if (!rows.some((row) => row.id === selection.value)) {
    selection.value = rows[0]?.id ?? ''
  }
})

function choisir(id: string): void {
  selection.value = id
  mobileStep.value = 'detail'
}

function basculer(id: string): void {
  const row = trouverLigne(groupes.value, id)
  if (!row?.toggle) return
  if (row.toggle.kind === 'nue') basculerNue(props.state, props.mark)
  else props.state[row.toggle.key] = !props.state[row.toggle.key]
}
</script>

<template>
  <div class="pp-dc pp-dc--c">
    <div class="choix-donnees__corps pp-dc__corps">
      <div
        class="choix-donnees__gauche"
        :class="{ 'choix-donnees__pane--hidden-mobile': mobileStep === 'detail' }"
      >
        <ProtoListeChoix
          :groupes="groupes"
          :selected-id="selection"
          @select="choisir"
          @basculer="basculer"
        />
      </div>

      <div
        class="choix-donnees__droite"
        :class="{ 'choix-donnees__pane--hidden-mobile': mobileStep === 'list' }"
      >
        <button type="button" class="choix-donnees__back pp-back" @click="mobileStep = 'list'">
          ← Réglages
        </button>

        <div class="choix-donnees__resultat pp-apercu-carte">
          <p class="choix-donnees__label">APERÇU</p>
          <ProtoApercuFigure :state="props.state" :mark="props.mark" />
        </div>

        <div class="choix-donnees__details">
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
  </div>
</template>
