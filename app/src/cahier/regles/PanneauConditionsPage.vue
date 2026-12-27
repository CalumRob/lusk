<script setup lang="ts">
/**
 * Le panneau « Conditions de la Page… » (#1631, ADR-0059 §7), serveur de
 * développement seulement : ce composant n'est chargé que par
 * `chargerComposantConditionsPage.ts` derrière `import.meta.env.DEV` — le
 * bundle de production ne contient ni ce panneau, ni ses éditeurs.
 *
 * Le panneau est un rendu GÉNÉRIQUE du contrat éditeur du registre
 * (`EditeurCondition` : défaut, champs, valeur lue) : il ne connaît aucun
 * kind, seulement les `type` de champ. Il travaille sur un brouillon local
 * et n'émet la Règle qu'à l'application — une expression à moitié tapée ne
 * peut donc jamais écrire un fichier que le validateur fermé refuserait.
 * Toutes les actions vivent dans la boîte à outils (ADR-0051 amend.
 * 2026-12-05) : ici, sur le bouton du panneau ; rien n'est dessiné sur le
 * contenu de la Page.
 */
import { computed, ref, useId } from 'vue'

import CahierDialog from '@/fiche/prototype/CahierDialog.vue'
import { TYPES_TERRITOIRE, type Territoire } from '@/payload/types'

import type { AdmittedCohort } from '@/atelier/types'
import {
  ANNULER_LABEL,
  FIGURE_CHOISIR_LABEL,
  NIVEAU_SINGULIER_LABELS,
  REGLE_APPLIQUER_LABEL,
  REGLE_AUCUNE_CONDITION_TEXT,
  REGLE_CONDITION_ATTRIBUT_LABEL,
  REGLE_CONDITION_AJOUTER_LABEL,
  REGLE_CONDITION_KIND_LABEL,
  REGLE_CONDITION_NOM_LABEL,
  REGLE_CONDITION_RETIRER_LABEL,
  REGLE_CONDITIONS_PAGE_LABEL,
  REGLE_CONDITIONS_PAGE_TITRE_LABEL,
  REGLE_ERREURS_TITRE_LABEL,
  REGLE_EXPRESSION_AIDE_TEXT,
  REGLE_EXPRESSION_AUTO_LABEL,
  REGLE_EXPRESSION_LABEL,
  REGLE_INCONNU_LABEL,
  REGLE_INDICATEUR_LABEL,
  REGLE_NIVEAU_MESURE_LABEL,
  REGLE_NON_LABEL,
  REGLE_OUI_LABEL,
  REGLE_PANNEAU_AIDE_TEXT,
  REGLE_RETIRER_LABEL,
  REGLE_SANS_TERRITOIRE_LABEL,
  REGLE_SEUIL_AU_DESSOUS_LABEL,
  REGLE_SEUIL_AU_MOINS_LABEL,
  REGLE_SEUIL_ENTRE_LABEL,
  REGLE_SEUIL_LABEL,
  REGLE_SEUIL_MAXIMUM_LABEL,
  REGLE_SEUIL_MINIMUM_LABEL,
  REGLE_SEUIL_VALEUR_LABEL,
  regleConditionInutiliseeLabel,
} from '../content'
import type { FigureDiscoveryResource } from '../figure/discovery'
import { ATTRIBUTS_REFERENCE, attributReference, attributsDisponibles, categoriesReference } from '../figure/referencesCouleur'
import type { FigureCell, FigureLevel } from '../figure/types'
import { evaluerRegle, expressionAutomatiqueRegle, resoudreRegle } from './evaluer'
import {
  REGISTRE_CONDITIONS, descripteurCondition, validerCondition, valeurLueCondition,
  type ChampEditeurCondition,
} from './registreConditions'
import { CONDITION_KINDS, type ConditionRegleStockee, type RegleSpecData } from './types'
import { contexteEvaluationRegles, lettresInutiliseesRegle } from './visibilitePage'

const props = withDefaults(defineProps<{
  regle?: RegleSpecData | null
  territoire?: Territoire | null
  reference?: readonly Territoire[]
  cohorts?: readonly AdmittedCohort[]
  discovery?: readonly FigureDiscoveryResource[]
}>(), { regle: null, territoire: null, reference: () => [], cohorts: () => [], discovery: () => [] })

const emit = defineEmits<{ appliquer: [regle: RegleSpecData | undefined] }>()

const ouvert = ref(false)
const kindChoisi = ref<ConditionRegleStockee['kind']>('niveau')
const brouillon = ref<RegleSpecData>({ conditions: {}, expression: '', auto: true })

const cloner = (regle: RegleSpecData): RegleSpecData => JSON.parse(JSON.stringify(regle)) as RegleSpecData

function ouvrir(): void {
  brouillon.value = props.regle ? cloner(props.regle) : { conditions: {}, expression: '', auto: true }
  ouvert.value = true
}
function fermer(): void { ouvert.value = false }

const ctxFiltre = computed(() => contexteEvaluationRegles({
  reference: props.reference,
  cohorts: props.cohorts,
  discovery: props.discovery,
  territoire: props.territoire,
}))

/** Des identifiants uniques par instance montée (le panneau peut exister deux fois : bureau + téléphone). */
const uid = useId().replace(/[^A-Za-z0-9_-]/g, '')

const lettres = computed(() => Object.keys(brouillon.value.conditions).sort())

const erreurs = computed<string[]>(() => {
  const liste: string[] = []
  if (!lettres.value.length) liste.push(REGLE_AUCUNE_CONDITION_TEXT)
  for (const lettre of lettres.value) {
    liste.push(...validerCondition(brouillon.value.conditions[lettre]!.condition))
  }
  if (!brouillon.value.auto && lettres.value.length) {
    const { erreur } = resoudreRegle(brouillon.value)
    if (erreur) liste.push(erreur.message)
  }
  return liste
})

const lettresInutilisees = computed(() => lettresInutiliseesRegle(brouillon.value))

/** La valeur de chaque Condition du brouillon sur le territoire courant. */
const valeursLettres = computed<Record<string, 'oui' | 'non' | 'inconnu'>>(() => {
  if (!props.territoire) return {}
  const resultat = evaluerRegle(brouillon.value, props.territoire, ctxFiltre.value)
  return resultat.kind === 'evaluee' ? resultat.conditions : {}
})

function libelleValeur(lettre: string): string {
  if (!props.territoire) return REGLE_SANS_TERRITOIRE_LABEL
  const valeur = valeursLettres.value[lettre] ?? 'inconnu'
  const libelle = valeur === 'oui' ? REGLE_OUI_LABEL : valeur === 'non' ? REGLE_NON_LABEL : REGLE_INCONNU_LABEL
  const lue = valeurLueCondition(brouillon.value.conditions[lettre]!.condition, props.territoire, ctxFiltre.value)
  return lue ? `${libelle} · ${lue}` : libelle
}

function remplacerCondition(lettre: string, condition: ConditionRegleStockee): void {
  brouillon.value = {
    ...brouillon.value,
    conditions: { ...brouillon.value.conditions, [lettre]: { ...brouillon.value.conditions[lettre], condition } },
  }
}

function basculerDansListe(lettre: string, cle: 'niveaux' | 'valeurs', valeur: string): void {
  const condition = brouillon.value.conditions[lettre]!.condition as unknown as Record<string, unknown>
  const actuelle = (condition[cle] as string[] | undefined) ?? []
  const suivante = actuelle.includes(valeur) ? actuelle.filter((v) => v !== valeur) : [...actuelle, valeur]
  remplacerCondition(lettre, { ...condition, [cle]: suivante } as unknown as ConditionRegleStockee)
}

function celluleDeDefaut(resourceId: string): FigureCell {
  const ressource = props.discovery.find((r) => r.resource_id === resourceId)
  const declaration = ressource?.cellule
  const coordinates = declaration?.default_point
    ?? declaration?.valid_combinations?.[0]
    ?? Object.fromEntries((declaration?.coordinates ?? []).map((axe) => [axe.name, axe.values[0]?.value ?? '']))
  return { resource: resourceId, coordinates: { ...coordinates } }
}

function fixerCellule(lettre: string, cellule: FigureCell): void {
  const condition = brouillon.value.conditions[lettre]!.condition
  if (condition.kind !== 'valeur') return
  remplacerCondition(lettre, { ...condition, cellule })
}

function fixerCondition(lettre: string, patch: Partial<ConditionRegleStockee>): void {
  const condition = brouillon.value.conditions[lettre]!.condition as unknown as Record<string, unknown>
  // Changer le niveau mesuré invalide les valeurs d'attribut déjà choisies
  // (catégories d'un autre niveau) : on les repart de zéro, jamais mélangées.
  const resetValeurs = 'niveauMesure' in patch && 'valeurs' in condition
  remplacerCondition(lettre, { ...condition, ...patch, ...(resetValeurs ? { valeurs: [] } : {}) } as unknown as ConditionRegleStockee)
}

function ajouterCondition(): void {
  const lettre = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split('').find((l) => !(l in brouillon.value.conditions))
  if (!lettre) return
  const entree = descripteurCondition(kindChoisi.value)
  if (!entree) return
  let condition = entree.editeur.defaut()
  if (condition.kind === 'valeur' && props.discovery[0]) {
    condition = { ...condition, cellule: celluleDeDefaut(props.discovery[0].resource_id) }
  }
  brouillon.value = {
    ...brouillon.value,
    conditions: { ...brouillon.value.conditions, [lettre]: { condition } },
  }
}

function retirerCondition(lettre: string): void {
  const conditions = { ...brouillon.value.conditions }
  delete conditions[lettre]
  brouillon.value = { ...brouillon.value, conditions }
}

function fixerNom(lettre: string, nom: string): void {
  const entree = brouillon.value.conditions[lettre]!
  const sansNom = nom.trim() === ''
  brouillon.value = {
    ...brouillon.value,
    conditions: {
      ...brouillon.value.conditions,
      [lettre]: { condition: entree.condition, ...(sansNom ? {} : { nom }) },
    },
  }
}

function fixerExpression(texte: string): void {
  brouillon.value = { ...brouillon.value, expression: texte, auto: false }
}

function appliquer(): void {
  if (erreurs.value.length) return
  const conditions = cloner(brouillon.value).conditions
  const regle: RegleSpecData = {
    conditions,
    expression: brouillon.value.auto
      ? expressionAutomatiqueRegle(conditions)
      : (brouillon.value.expression ?? '').trim(),
    auto: brouillon.value.auto,
  }
  emit('appliquer', regle)
  fermer()
}

function retirerRegle(): void {
  emit('appliquer', undefined)
  fermer()
}

function champsDe(lettre: string): readonly ChampEditeurCondition[] {
  const condition = brouillon.value.conditions[lettre]!.condition
  return descripteurCondition(condition.kind)?.editeur.champs ?? []
}

function libelleKind(lettre: string): string {
  const condition = brouillon.value.conditions[lettre]!.condition
  return descripteurCondition(condition.kind)?.libelleKind ?? condition.kind
}

/* --------------------------------------------------------- champs génériques */

const niveauxTerritoriaux = [...TYPES_TERRITOIRE] as FigureLevel[]

function optionsAttribut(lettre: string) {
  const condition = brouillon.value.conditions[lettre]!.condition as { niveauMesure?: FigureLevel }
  const niveau = condition.niveauMesure ?? 'commune'
  if (!props.reference.length) return ATTRIBUTS_REFERENCE.filter((a) => a.niveaux.includes(niveau))
  return attributsDisponibles(props.reference, niveau)
}

function optionsValeursAttribut(lettre: string) {
  const condition = brouillon.value.conditions[lettre]!.condition as { attribut?: string; niveauMesure?: FigureLevel }
  const attribut = condition.attribut ? attributReference(condition.attribut) : undefined
  if (!attribut) return []
  return categoriesReference(attribut, props.reference, condition.niveauMesure ?? 'commune')
}

function ressourceDe(lettre: string): FigureDiscoveryResource | undefined {
  const condition = brouillon.value.conditions[lettre]!.condition as { cellule?: FigureCell }
  return props.discovery.find((r) => r.resource_id === condition.cellule?.resource)
}

function fixerCoordonnee(lettre: string, axe: string, valeur: string): void {
  const condition = brouillon.value.conditions[lettre]!.condition
  if (condition.kind !== 'valeur') return
  let coordinates = { ...condition.cellule.coordinates, [axe]: valeur }
  const declaration = ressourceDe(lettre)?.cellule
  const combinaisons = declaration?.valid_combinations
  if (combinaisons?.length && !combinaisons.some((c) => Object.entries(coordinates).every(([k, v]) => c[k] === v))) {
    const compatible = combinaisons.find((c) => c[axe] === valeur)
    if (compatible) coordinates = { ...compatible }
  }
  fixerCellule(lettre, { ...condition.cellule, coordinates })
}

function fixerSeuil(lettre: string, patch: Record<string, unknown>): void {
  const condition = brouillon.value.conditions[lettre]!.condition
  if (condition.kind !== 'valeur') return
  remplacerCondition(lettre, { ...condition, condition: { ...condition.condition, ...patch } as never })
}

const OPERATEURS_SEUIL = [
  { kind: 'au-moins', libelle: REGLE_SEUIL_AU_MOINS_LABEL },
  { kind: 'au-dessous', libelle: REGLE_SEUIL_AU_DESSOUS_LABEL },
  { kind: 'entre', libelle: REGLE_SEUIL_ENTRE_LABEL },
] as const
</script>

<template>
  <span class="regle-panneau">
    <button
      type="button"
      class="regle-panneau__ouvrir"
      data-conditions-page-ouvrir
      @click="ouvrir"
    >{{ REGLE_CONDITIONS_PAGE_LABEL }}</button>

    <CahierDialog
      v-if="ouvert"
      class="regle-panneau__dialogue"
      :open="ouvert"
      :title="REGLE_CONDITIONS_PAGE_TITRE_LABEL"
      :labelled-by="`${uid}-regle-panneau-titre`"
      @close="fermer"
    >
      <div class="regle-panneau__corps">
        <p class="regle-panneau__aide">{{ REGLE_PANNEAU_AIDE_TEXT }}</p>

        <p v-if="!lettres.length" class="regle-panneau__vide">{{ REGLE_AUCUNE_CONDITION_TEXT }}</p>

        <section
          v-for="lettre in lettres"
          :key="lettre"
          class="regle-panneau__condition"
          :data-condition-lettre="lettre"
          :aria-labelledby="`${uid}-regle-condition-${lettre}`"
        >
          <header class="regle-panneau__condition-entete">
            <span :id="`${uid}-regle-condition-${lettre}`" class="regle-panneau__lettre">{{ lettre }}</span>
            <span class="regle-panneau__kind">{{ libelleKind(lettre) }}</span>
            <span class="regle-panneau__valeur">{{ libelleValeur(lettre) }}</span>
            <button type="button" class="regle-panneau__retirer" @click="retirerCondition(lettre)">
              {{ REGLE_CONDITION_RETIRER_LABEL }}
            </button>
          </header>

          <label class="regle-panneau__ligne">
            <span>{{ REGLE_CONDITION_NOM_LABEL }}</span>
            <input
              type="text"
              :value="brouillon.conditions[lettre]?.nom ?? ''"
              @input="fixerNom(lettre, ($event.target as HTMLInputElement).value)"
            />
          </label>

          <template v-for="(champ, indexChamp) in champsDe(lettre)" :key="indexChamp">
            <div v-if="champ.type === 'niveaux'" class="regle-panneau__ligne regle-panneau__cases">
              <label
                v-for="niveau in niveauxTerritoriaux"
                :key="niveau"
                class="regle-panneau__case"
              >
                <input
                  type="checkbox"
                  :checked="((brouillon.conditions[lettre]?.condition as { niveaux?: string[] }).niveaux ?? []).includes(niveau)"
                  @change="basculerDansListe(lettre, 'niveaux', niveau)"
                />
                {{ NIVEAU_SINGULIER_LABELS[niveau] }}
              </label>
            </div>

            <label v-else-if="champ.type === 'niveau-mesure'" class="regle-panneau__ligne">
              <span>{{ REGLE_NIVEAU_MESURE_LABEL }}</span>
              <select
                :value="(brouillon.conditions[lettre]?.condition as { niveauMesure?: string }).niveauMesure ?? 'commune'"
                @change="fixerCondition(lettre, { niveauMesure: ($event.target as HTMLSelectElement).value } as never)"
              >
                <option v-for="niveau in niveauxTerritoriaux" :key="niveau" :value="niveau">
                  {{ NIVEAU_SINGULIER_LABELS[niveau] }}
                </option>
              </select>
            </label>

            <label v-else-if="champ.type === 'attribut'" class="regle-panneau__ligne">
              <span>{{ REGLE_CONDITION_ATTRIBUT_LABEL }}</span>
              <select
                :value="(brouillon.conditions[lettre]?.condition as { attribut?: string }).attribut ?? ''"
                @change="fixerCondition(lettre, { attribut: ($event.target as HTMLSelectElement).value, valeurs: [] } as never)"
              >
                <option v-for="attribut in optionsAttribut(lettre)" :key="attribut.key" :value="attribut.key">
                  {{ attribut.label }}
                </option>
              </select>
            </label>

            <div v-else-if="champ.type === 'valeurs-attribut'" class="regle-panneau__ligne regle-panneau__cases">
              <label
                v-for="categorie in optionsValeursAttribut(lettre)"
                :key="categorie.key"
                class="regle-panneau__case"
              >
                <input
                  type="checkbox"
                  :checked="((brouillon.conditions[lettre]?.condition as { valeurs?: string[] }).valeurs ?? []).includes(categorie.key)"
                  @change="basculerDansListe(lettre, 'valeurs', categorie.key)"
                />
                {{ categorie.label }}
              </label>
            </div>

            <div v-else-if="champ.type === 'cellule'" class="regle-panneau__cellule">
              <label class="regle-panneau__ligne">
                <span>{{ REGLE_INDICATEUR_LABEL }}</span>
                <select
                  :value="(brouillon.conditions[lettre]?.condition as { cellule?: FigureCell }).cellule?.resource ?? ''"
                  @change="fixerCellule(lettre, celluleDeDefaut(($event.target as HTMLSelectElement).value))"
                >
                  <option value="" disabled>{{ FIGURE_CHOISIR_LABEL }}</option>
                  <option v-for="ressource in discovery" :key="ressource.resource_id" :value="ressource.resource_id">
                    {{ ressource.label }}
                  </option>
                </select>
              </label>
              <label
                v-for="axe in (ressourceDe(lettre)?.cellule?.coordinates ?? [])"
                :key="axe.name"
                class="regle-panneau__ligne"
              >
                <span>{{ axe.label ?? axe.name }}</span>
                <select
                  :value="(brouillon.conditions[lettre]?.condition as { cellule?: FigureCell }).cellule?.coordinates[axe.name] ?? axe.values[0]?.value ?? ''"
                  @change="fixerCoordonnee(lettre, axe.name, ($event.target as HTMLSelectElement).value)"
                >
                  <option v-for="valeur in axe.values" :key="valeur.value" :value="valeur.value">
                    {{ valeur.label }}
                  </option>
                </select>
              </label>
            </div>

            <div v-else-if="champ.type === 'seuil'" class="regle-panneau__seuil">
              <label class="regle-panneau__ligne">
                <span>{{ REGLE_SEUIL_LABEL }}</span>
                <select
                  :value="(brouillon.conditions[lettre]?.condition as { condition?: { kind: string } }).condition?.kind ?? 'au-moins'"
                  @change="fixerCondition(lettre, { condition: ($event.target as HTMLSelectElement).value === 'entre' ? { kind: 'entre', minimum: 0, maximum: 0 } : { kind: ($event.target as HTMLSelectElement).value, valeur: 0 } } as never)"
                >
                  <option v-for="operateur in OPERATEURS_SEUIL" :key="operateur.kind" :value="operateur.kind">
                    {{ operateur.libelle }}
                  </option>
                </select>
              </label>
              <template v-if="((brouillon.conditions[lettre]?.condition as { condition?: { kind: string } }).condition?.kind ?? 'au-moins') === 'entre'">
                <label class="regle-panneau__ligne">
                  <span>{{ REGLE_SEUIL_MINIMUM_LABEL }}</span>
                  <input
                    type="number"
                    step="any"
                    :value="((brouillon.conditions[lettre]?.condition as { condition?: { minimum?: number } }).condition?.minimum ?? 0)"
                    @change="fixerSeuil(lettre, { minimum: Number(($event.target as HTMLInputElement).value) })"
                  />
                </label>
                <label class="regle-panneau__ligne">
                  <span>{{ REGLE_SEUIL_MAXIMUM_LABEL }}</span>
                  <input
                    type="number"
                    step="any"
                    :value="((brouillon.conditions[lettre]?.condition as { condition?: { maximum?: number } }).condition?.maximum ?? 0)"
                    @change="fixerSeuil(lettre, { maximum: Number(($event.target as HTMLInputElement).value) })"
                  />
                </label>
              </template>
              <label v-else class="regle-panneau__ligne">
                <span>{{ REGLE_SEUIL_VALEUR_LABEL }}</span>
                <input
                  type="number"
                  step="any"
                  :value="((brouillon.conditions[lettre]?.condition as { condition?: { valeur?: number } }).condition?.valeur ?? 0)"
                  @change="fixerSeuil(lettre, { valeur: Number(($event.target as HTMLInputElement).value) })"
                />
              </label>
            </div>
          </template>
        </section>

        <section class="regle-panneau__expression" aria-labelledby="regle-expression-titre">
          <h3 id="regle-expression-titre" class="regle-panneau__sous-titre">{{ REGLE_EXPRESSION_LABEL }}</h3>
          <label class="regle-panneau__ligne">
            <span>{{ REGLE_EXPRESSION_LABEL }}</span>
            <input
              type="text"
              :value="brouillon.auto ? expressionAutomatiqueRegle(brouillon.conditions) : brouillon.expression"
              :disabled="brouillon.auto"
              @input="fixerExpression(($event.target as HTMLInputElement).value)"
            />
          </label>
          <p class="regle-panneau__aide">{{ REGLE_EXPRESSION_AIDE_TEXT }}</p>
          <label class="regle-panneau__case">
            <input
              type="checkbox"
              :checked="brouillon.auto"
              @change="brouillon = { ...brouillon, auto: ($event.target as HTMLInputElement).checked }"
            />
            {{ REGLE_EXPRESSION_AUTO_LABEL }}
          </label>
          <p v-if="lettresInutilisees.length" class="regle-panneau__inutilisee" role="status">
            {{ regleConditionInutiliseeLabel(lettresInutilisees) }}
          </p>
        </section>

        <section v-if="erreurs.length" class="regle-panneau__erreurs" aria-labelledby="regle-erreurs-titre">
          <h3 id="regle-erreurs-titre" class="regle-panneau__sous-titre">{{ REGLE_ERREURS_TITRE_LABEL }}</h3>
          <ul>
            <li v-for="(erreur, indexErreur) in erreurs" :key="indexErreur">{{ erreur }}</li>
          </ul>
        </section>

        <div class="regle-panneau__ajout">
          <label class="regle-panneau__ligne">
            <span>{{ REGLE_CONDITION_KIND_LABEL }}</span>
            <select v-model="kindChoisi">
              <option v-for="kind in CONDITION_KINDS" :key="kind" :value="kind">
                {{ REGISTRE_CONDITIONS[kind].libelleKind }}
              </option>
            </select>
          </label>
          <button type="button" class="regle-panneau__ajouter" @click="ajouterCondition">
            {{ REGLE_CONDITION_AJOUTER_LABEL }}
          </button>
        </div>

        <div class="regle-panneau__actions">
          <button v-if="props.regle" type="button" class="regle-panneau__retirer-regle" @click="retirerRegle">
            {{ REGLE_RETIRER_LABEL }}
          </button>
          <button type="button" class="regle-panneau__annuler" @click="fermer">{{ ANNULER_LABEL }}</button>
          <button
            type="button"
            class="regle-panneau__appliquer"
            data-conditions-page-appliquer
            :disabled="erreurs.length > 0"
            @click="appliquer"
          >{{ REGLE_APPLIQUER_LABEL }}</button>
        </div>
      </div>
    </CahierDialog>
  </span>
</template>

<style scoped>
.regle-panneau { display: inline-flex; min-width: 0; }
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
.regle-panneau__dialogue { max-width: min(720px, 96vw); width: min(720px, 96vw); }
.regle-panneau__dialogue :deep(.cahier-dialog__content) { max-height: calc(100dvh - 48px); overflow-y: auto; }
.regle-panneau__corps { display: grid; gap: var(--space-4, 16px); min-width: 0; }
.regle-panneau__aide { margin: 0; color: var(--editorial-muted, var(--muted, #666)); font-size: 13px; }
.regle-panneau__vide { margin: 0; font-size: 13px; }
.regle-panneau__condition {
  display: grid;
  gap: 8px;
  padding: var(--space-3, 12px) 0;
  border-top: 1px solid var(--editorial-page-border-color, #ddd);
  min-width: 0;
}
.regle-panneau__condition-entete { display: flex; flex-wrap: wrap; align-items: baseline; gap: 8px; }
.regle-panneau__lettre { font-weight: 700; font-size: 15px; }
.regle-panneau__kind { color: var(--editorial-muted, var(--muted, #666)); font-size: 13px; }
.regle-panneau__valeur { font-size: 13px; font-variant-numeric: tabular-nums; }
.regle-panneau__retirer,
.regle-panneau__ajouter,
.regle-panneau__annuler,
.regle-panneau__appliquer,
.regle-panneau__retirer-regle {
  padding: 6px 10px;
  border: 1px solid var(--editorial-page-border-color, #ddd);
  border-radius: 0;
  background: transparent;
  color: inherit;
  font: inherit;
  font-size: 13px;
  cursor: pointer;
}
.regle-panneau__appliquer { background: var(--editorial-paper-deep, #e6e1d7); }
.regle-panneau__appliquer:disabled { opacity: .5; cursor: not-allowed; }
.regle-panneau__ligne { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; font-size: 13px; min-width: 0; }
.regle-panneau__ligne > span { flex: 0 0 auto; color: var(--editorial-muted, var(--muted, #666)); }
.regle-panneau__ligne input[type="text"],
.regle-panneau__ligne input[type="number"],
.regle-panneau__ligne select {
  padding: 6px 8px;
  border: 1px solid var(--editorial-page-border-color, #ddd);
  border-radius: 0;
  background: var(--editorial-paper, #f5f2eb);
  color: inherit;
  font: inherit;
  min-width: 0;
}
.regle-panneau__cases { display: flex; flex-wrap: wrap; gap: 6px 14px; }
.regle-panneau__case { display: inline-flex; align-items: center; gap: 6px; font-size: 13px; }
.regle-panneau__cellule,
.regle-panneau__seuil { display: grid; gap: 8px; min-width: 0; }
.regle-panneau__expression,
.regle-panneau__erreurs { display: grid; gap: 8px; border-top: 1px solid var(--editorial-page-border-color, #ddd); padding-top: var(--space-3, 12px); min-width: 0; }
.regle-panneau__sous-titre { margin: 0; font-size: 14px; }
.regle-panneau__erreurs ul { margin: 0; padding-inline-start: 18px; font-size: 13px; }
.regle-panneau__inutilisee { margin: 0; font-size: 13px; color: var(--editorial-muted, var(--muted, #666)); }
.regle-panneau__ajout { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; }
.regle-panneau__actions { display: flex; flex-wrap: wrap; gap: 8px; justify-content: flex-end; }
.regle-panneau__retirer-regle { margin-inline-end: auto; color: var(--red, #b3261e); }
@media (max-width: 760px) {
  .regle-panneau__ouvrir { min-height: 44px; }
  .regle-panneau__ligne input[type="text"],
  .regle-panneau__ligne input[type="number"],
  .regle-panneau__ligne select { min-height: 44px; }
}
</style>
