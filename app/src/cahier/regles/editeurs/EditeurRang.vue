<script setup lang="ts">
/**
 * Éditeur du kind « rang dans un groupe » (#1633), facette dev-only enregistrée
 * dans `editeurs/registre.ts`. Le registre des conditions (registreConditions.ts)
 * reste Vue-free ; ce composant ne vit que derrière le panneau dev-only.
 */
import { computed, ref, useId } from 'vue'

import CahierDialog from '@/fiche/prototype/CahierDialog.vue'
import type { AdmittedCohort } from '@/atelier/types'
import type { Territoire } from '@/payload/types'

import FiltreEditor from '../../figure/filtre/FiltreEditor.vue'
import type { FigureDiscoveryResource } from '../../figure/discovery'
import { filtrerTerritoiresParFiltre, resoudreFiltre } from '../../figure/core/filtreNotions'
import { indexCohorts } from '../../figure/core/cohortes'
import ChampNiveauMesure from '../../conditions/ChampNiveauMesure.vue'
import '../dialogue-conditions.css'
import type { FigureLevel } from '../../figure/types'
import {
  FIGURE_FILTRE_LECTURE_EN_COURS_TEXT,
  REGLE_NIVEAU_MESURE_ARTICULE,
  REGLE_NIVEAU_MESURE_LABEL,
  REGLE_RANG_BOTTOM_POURCENT_LABEL,
  REGLE_RANG_COMPARAISON_LABEL,
  REGLE_RANG_GROUPE_DIALOGUE_LABEL,
  REGLE_RANG_GROUPE_LABEL,
  REGLE_RANG_MAX_LABEL,
  REGLE_RANG_MIN_LABEL,
  REGLE_RANG_MODIFIER_GROUPE_LABEL,
  REGLE_RANG_POURCENTAGE_LABEL,
  REGLE_RANG_TOP_POURCENT_LABEL,
  REGLE_RANG_VALEUR_LABEL,
  figureFiltreRetientLabel,
} from '../../content'
import type { ConditionComparaisonRang, ConditionRang } from '../types'

const props = defineProps<{
  condition: ConditionRang
  territoire: Territoire | null
  reference: readonly Territoire[]
  cohorts: readonly AdmittedCohort[]
  discovery: readonly FigureDiscoveryResource[]
  niveauxOptions: readonly FigureLevel[]
  lectureEnCours: boolean
}>()

const emit = defineEmits<{
  'update:condition': [condition: ConditionRang]
}>()

const uid = useId()
const idNiveau = `rang-niveau-${uid}`
const idComparaison = `rang-comparaison-${uid}`
const idValeur = `rang-valeur-${uid}`

const groupeOuvert = ref(false)

function surNiveau(niveau: FigureLevel): void {
  emit('update:condition', { ...props.condition, niveauMesure: niveau })
}

function surComparaisonRang(patch: { kind?: string; pourcentage?: number; rang?: number }): void {
  const actuel = props.condition.comparaison
  const kind = (patch.kind === 'top-pourcent' || patch.kind === 'bottom-pourcent' || patch.kind === 'rang-max' || patch.kind === 'rang-min')
    ? patch.kind
    : actuel.kind
  let comparaison: ConditionComparaisonRang
  if (kind === 'top-pourcent' || kind === 'bottom-pourcent') {
    const pourcentage = patch.pourcentage ?? ('pourcentage' in actuel ? actuel.pourcentage : 10)
    comparaison = { kind, pourcentage }
  } else {
    const rang = patch.rang ?? ('rang' in actuel ? actuel.rang : 1)
    comparaison = { kind, rang }
  }
  emit('update:condition', { ...props.condition, comparaison })
}

function surGroupeRang(groupe: ConditionRang['groupe']): void {
  emit('update:condition', { ...props.condition, groupe })
}

const cohortsIndex = computed(() => indexCohorts(props.cohorts))

const resumeGroupe = computed(() => {
  const { arbre, erreur } = resoudreFiltre(props.condition.groupe)
  if (erreur) return erreur.message
  const candidats = props.reference.filter((t) => t.type === props.condition.niveauMesure)
  const passants = filtrerTerritoiresParFiltre(candidats, arbre, {
    reference: props.reference,
    cohorts: cohortsIndex.value,
    discovery: props.discovery,
    territoireFocal: props.territoire ?? undefined,
  })
  return figureFiltreRetientLabel(passants.length, candidats.length, props.condition.niveauMesure)
})

const estPourcentage = computed(() =>
  props.condition.comparaison.kind === 'top-pourcent' || props.condition.comparaison.kind === 'bottom-pourcent',
)

const valeurComparaison = computed(() => {
  const c = props.condition.comparaison
  return (c.kind === 'top-pourcent' || c.kind === 'bottom-pourcent') ? c.pourcentage : c.rang
})
</script>

<template>
  <div class="regle-panneau__rang">
    <ChampNiveauMesure
      :id-select="idNiveau"
      :niveau="condition.niveauMesure"
      :niveaux-options="niveauxOptions"
      :label="REGLE_NIVEAU_MESURE_LABEL"
      :libelles-niveaux="REGLE_NIVEAU_MESURE_ARTICULE"
      disposition="bloc"
      @change="surNiveau($event)"
    />
    <div class="regle-panneau__nom">
      <label :for="idComparaison">{{ REGLE_RANG_COMPARAISON_LABEL }}</label>
      <select :id="idComparaison" class="regle-panneau__nom-input" :value="condition.comparaison.kind" @change="surComparaisonRang({ kind: ($event.target as HTMLSelectElement).value })">
        <option value="top-pourcent">{{ REGLE_RANG_TOP_POURCENT_LABEL }}</option>
        <option value="bottom-pourcent">{{ REGLE_RANG_BOTTOM_POURCENT_LABEL }}</option>
        <option value="rang-max">{{ REGLE_RANG_MAX_LABEL }}</option>
        <option value="rang-min">{{ REGLE_RANG_MIN_LABEL }}</option>
      </select>
    </div>
    <div class="regle-panneau__nom">
      <label :for="idValeur">{{ estPourcentage ? REGLE_RANG_POURCENTAGE_LABEL : REGLE_RANG_VALEUR_LABEL }}</label>
      <input :id="idValeur" class="regle-panneau__nom-input" type="number" min="1" :step="1" :max="estPourcentage ? 100 : undefined" :value="valeurComparaison" @input="estPourcentage ? surComparaisonRang({ pourcentage: Number(($event.target as HTMLInputElement).value) }) : surComparaisonRang({ rang: Number(($event.target as HTMLInputElement).value) })" />
    </div>
    <p v-if="lectureEnCours" class="regle-panneau__aide">{{ FIGURE_FILTRE_LECTURE_EN_COURS_TEXT }}</p>
    <div class="regle-panneau__rang-groupe">
      <p class="regle-panneau__nom"><span>{{ REGLE_RANG_GROUPE_LABEL }}</span></p>
      <p class="regle-panneau__aide">{{ resumeGroupe }}</p>
      <button type="button" class="regle-panneau__ouvrir" data-rang-modifier-groupe @click="groupeOuvert = true">{{ REGLE_RANG_MODIFIER_GROUPE_LABEL }}</button>
    </div>
    <CahierDialog
      v-if="groupeOuvert"
      class="regle-panneau__dialogue regle-panneau__dialogue--groupe"
      :open="groupeOuvert"
      :title="REGLE_RANG_GROUPE_DIALOGUE_LABEL"
      labelled-by="regle-rang-groupe-titre"
      @close="groupeOuvert = false"
    >
      <div class="regle-panneau__corps">
        <FiltreEditor
          :model-value="condition.groupe"
          :niveau-lignes="condition.niveauMesure"
          mode="nuage"
          :discovery="discovery"
          :reference="reference"
          :cohorts="cohorts"
          :territoire="territoire"
          @update:model-value="surGroupeRang"
        />
      </div>
    </CahierDialog>
  </div>
</template>

<style scoped>
.regle-panneau__rang { display: grid; gap: var(--space-3, 12px); min-width: 0; }
.regle-panneau__rang-groupe { display: grid; gap: 4px; min-width: 0; }
.regle-panneau__nom { display: grid; gap: 2px; font: var(--type-figure-label); color: var(--text-secondary); min-width: 0; }
.regle-panneau__nom-input { box-sizing: border-box; width: 100%; min-width: 0; max-width: 100%; min-height: 2.2rem; padding: 0.4rem 0.55rem; border: 1px solid color-mix(in srgb, var(--cahier-default) 30%, transparent); background: transparent; color: inherit; font: 400 0.95rem/1.35 var(--font-body); }
.regle-panneau__aide { margin: 0; color: var(--editorial-muted, var(--muted, #666)); font-size: 13px; }
.regle-panneau__ouvrir {
  padding: 6px 10px;
  border: 1px solid var(--editorial-page-border-color, #ddd);
  border-radius: 0;
  background: var(--editorial-paper-deep, #e6e1d7);
  color: var(--editorial-ink, var(--ink, #1b1b1b));
  font: inherit;
  font-size: 13px;
  cursor: pointer;
}
.regle-panneau__ouvrir:hover,
.regle-panneau__ouvrir:focus-visible { outline: 2px solid var(--accent-primary); outline-offset: 2px; }
.regle-panneau__dialogue { max-width: min(1020px, 96vw); width: min(1020px, 96vw); }
.regle-panneau__corps { display: grid; gap: var(--space-4, 16px); min-width: 0; }
@media (max-width: 760px) {
  .regle-panneau__ouvrir { min-height: 44px; }
}
</style>
