<script setup lang="ts">
/** PROTOTYPE — « RÉGLAGES » de la ligne sélectionnée. */
import { computed } from 'vue'

import ProtoAxesFields from './ProtoAxesFields.vue'
import ProtoCouleursFields from './ProtoCouleursFields.vue'
import ProtoDessinFields from './ProtoDessinFields.vue'
import ProtoDimensionsFields from './ProtoDimensionsFields.vue'
import ProtoSpacingFields from './ProtoSpacingFields.vue'
import ProtoSwitch from './ProtoSwitch.vue'
import {
  estNue,
  passerNue,
  restaurerNue,
  type ProtoElementKey,
  type ProtoMark,
  type ProtoState,
} from './presentationProtoState'
import type { ProtoRow } from './protoReglages'

const props = defineProps<{
  row: ProtoRow
  state: ProtoState
  mark: ProtoMark
}>()

const AIDES: Record<ProtoElementKey, string> = {
  title: 'Affiche le titre au-dessus de la figure.',
  subtitle: 'Texte secondaire, juste sous le titre.',
  axisX: 'Nom de l’axe des catégories, sous la figure.',
  axisY: 'Nom de l’axe des valeurs, à gauche de la figure.',
  legend: 'Clé de lecture des couleurs, sous la figure.',
  sources: 'Origine des données, en pied de figure.',
  groupNames: 'Noms des groupes autour de l’anneau.',
  points: 'Marqueurs sur chaque point de la courbe.',
  barNames: 'Nom de la série au-dessus de chaque barre.',
}

const elementKey = computed<ProtoElementKey | null>(() =>
  props.row.toggle?.kind === 'element' ? props.row.toggle.key : null)
const aide = computed(() => (elementKey.value ? AIDES[elementKey.value] : ''))
const nue = computed(() => estNue(props.state, props.mark))

function basculerElement(): void {
  if (elementKey.value) props.state[elementKey.value] = !props.state[elementKey.value]
}

function actionNue(): void {
  if (nue.value) restaurerNue(props.state, props.mark)
  else passerNue(props.state, props.mark)
}
</script>

<template>
  <div class="pp-detail">
    <p class="pp-detail__titre">{{ props.row.label }}</p>

    <template v-if="elementKey">
      <div class="pp-detail__switch">
        <span class="pp-detail__etat">
          {{ props.state[elementKey] ? 'Affiché sur la figure' : 'Masqué' }}
        </span>
        <ProtoSwitch
          :checked="props.state[elementKey]"
          :label="props.row.label"
          @toggle="basculerElement"
        />
      </div>
      <p class="pp-hint">{{ aide }}</p>
    </template>

    <template v-else-if="props.row.toggle?.kind === 'nue'">
      <p class="pp-hint">
        Masque tous les textes de la figure — titre, sous-titre, titres d’axes, légende, sources.
        Les textes peuvent être rétablis un par un.
      </p>
      <div class="pp-detail__actions">
        <button type="button" class="pp-btn pp-btn--secondaire" @click="actionNue">
          {{ nue ? 'Rétablir les textes' : 'Masquer les textes' }}
        </button>
      </div>
    </template>

    <ProtoAxesFields
      v-else-if="props.row.id === 'axe-categories'"
      :state="props.state"
      :mark="props.mark"
      part="categories"
      compact
    />
    <ProtoAxesFields
      v-else-if="props.row.id === 'axe-valeurs'"
      :state="props.state"
      :mark="props.mark"
      part="values"
      compact
    />
    <ProtoDimensionsFields v-else-if="props.row.id === 'mise-largeur'" :state="props.state" field="width" />
    <ProtoDimensionsFields v-else-if="props.row.id === 'mise-hauteur'" :state="props.state" field="height" />
    <ProtoDimensionsFields v-else-if="props.row.id === 'mise-alignement'" :state="props.state" field="align" />
    <ProtoSpacingFields v-else-if="props.row.id === 'mise-espacement'" :state="props.state" />
    <ProtoCouleursFields v-else-if="props.row.id === 'couleur-marque'" :state="props.state" field="mark" />
    <ProtoCouleursFields v-else-if="props.row.id === 'couleur-teintes'" :state="props.state" field="scale" />
    <ProtoCouleursFields v-else-if="props.row.id === 'couleur-categories'" :state="props.state" field="categories" />
    <ProtoDessinFields
      v-else-if="props.row.id === 'dessin-largeur'"
      :state="props.state"
      :mark="props.mark"
      field="barWidth"
    />
    <ProtoDessinFields
      v-else-if="props.row.id === 'dessin-source'"
      :state="props.state"
      :mark="props.mark"
      field="nameSource"
    />
    <ProtoDessinFields
      v-else-if="props.row.id === 'dessin-echelle'"
      :state="props.state"
      :mark="props.mark"
      field="arcScale"
    />
  </div>
</template>
