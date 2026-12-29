<script setup lang="ts">
/**
 * Outils Choix (#1632) — dev-only, rendus dans la boîte à outils.
 * Aucune action dessinée sur le contenu (ADR-0051).
 */
import { computed, ref, watch } from 'vue'
import type { Editor } from '@tiptap/core'
import type { Node as PMNode } from '@tiptap/pm/model'

import {
  CHOIX_AJOUTER_BRANCHE_LABEL,
  CHOIX_BRANCHE_NOM_LABEL,
  CHOIX_CONDITIONS_LABEL,
  CHOIX_CONDITIONS_TITRE_LABEL,
  CHOIX_DESCENDRE_BRANCHE_LABEL,
  CHOIX_GROUPE_LABEL,
  CHOIX_INSERER_LABEL,
  CHOIX_METTRE_SOUS_CONDITION_LABEL,
  CHOIX_MONTER_BRANCHE_LABEL,
  CHOIX_REFUS_IMBRIQUE_LABEL,
  CHOIX_RETIRER_BRANCHE_LABEL,
  FIGURE_FILTRE_EXPRESSION_AIDE_EXEMPLES,
  FIGURE_FILTRE_EXPRESSION_AIDE_OPERATEURS,
  FIGURE_FILTRE_EXPRESSION_LABEL,
  FIGURE_FILTRE_EXPRESSION_MAX_LENGTH,
} from '@/cahier/content'
import ChampExpression from '@/cahier/conditions/ChampExpression.vue'
import { parserExpressionLettres } from '@/cahier/figure/core/filtreNotions'
import PanneauConditionsPage from '@/cahier/regles/PanneauConditionsPage.vue'
import { insererChoix, mettreSelectionSousCondition } from './pmJson'
import { estBrancheSinon, nouveauChoixDoc } from '@/cahier/regles/projectionChoix'
import { estConditionsRegle, messageExpressionBrancheInvalide } from '@/cahier/regles/validation'
import type { ConditionRegleEntree, RegleSpecData } from '@/cahier/regles/types'
import type { Territoire } from '@/payload/types'
import type { CelluleRefRead } from '@/cellules'
import type { AdmittedCohort } from '@/atelier/types'
import type { FigureDiscoveryResource } from '@/cahier/figure/discovery'

const props = defineProps<{
  editor: Editor | null | undefined
  territoire?: Territoire | null
  reference?: readonly Territoire[]
  cohorts?: readonly AdmittedCohort[]
  discovery?: readonly FigureDiscoveryResource[]
  demanderLectures?: (reads: readonly CelluleRefRead[]) => Promise<void> | void
  erreurLecture?: string | null
}>()

const dev = import.meta.env.DEV

/**
 * Version synchrone de l’éditeur (#1632 revue item 2) : le composant s’abonne
 * lui-même aux transactions/sélections de l’éditeur qui lui est passé — aucun
 * hôte n’a à se souvenir d’un prop `tick`. Même loi que `selTick` de
 * `DocumentEditor` : le `reactiveState` de Tiptap/Vue ne se notifie qu’après
 * deux rAF, qui ne tournent pas dans une fenêtre occluse ; ici la réaction est
 * synchrone au dispatch, et les computed ci-dessous relisent des positions
 * fraîches après chaque édition.
 */
const version = ref(0)
watch(
  () => props.editor,
  (ed, _avant, onCleanup) => {
    if (!ed) return
    const maj = () => { version.value++ }
    ed.on('transaction', maj)
    ed.on('selectionUpdate', maj)
    onCleanup(() => {
      ed.off('transaction', maj)
      ed.off('selectionUpdate', maj)
    })
  },
)

function findChoix(ed: Editor): { pos: number; node: PMNode; depth: number; index: number } | null {
  const { $from } = ed.state.selection
  for (let d = $from.depth; d > 0; d--) {
    const node = $from.node(d)
    if (node.type.name === 'choix') {
      return { pos: $from.before(d), node, depth: d, index: $from.index(d - 1) }
    }
  }
  return null
}

const choixCourant = computed(() => {
  void version.value
  const ed = props.editor
  if (!dev || !ed) return null
  return findChoix(ed)
})

const selectionContientChoix = computed(() => {
  void version.value
  const ed = props.editor
  if (!dev || !ed || choixCourant.value) return false
  const { from, to, empty } = ed.state.selection
  if (empty) return false
  let trouve = false
  ed.state.doc.nodesBetween(from, to, (n) => { if (n.type.name === 'choix') { trouve = true; return false } })
  return trouve
})
const refusImbrique = computed(() => !!choixCourant.value || selectionContientChoix.value)

const brancheCourante = computed(() => {
  void version.value
  const ed = props.editor
  if (!dev || !ed) return null
  const { $from } = ed.state.selection
  for (let d = $from.depth; d > 0; d--) {
    const node = $from.node(d)
    if (node.type.name === 'branche') {
      const choix = findChoix(ed)
      if (!choix) return null
      let index = 0
      let offset = 0
      for (let i = 0; i < choix.node.childCount; i++) {
        const child = choix.node.child(i)
        if (choix.pos + 1 + offset === $from.before(d)) { index = i; break }
        offset += child.nodeSize
      }
      return { pos: $from.before(d), node, index, choix }
    }
  }
  return null
})

function insertChoix(): void {
  const ed = props.editor
  if (!ed || choixCourant.value) return
  insererChoix(ed, nouveauChoixDoc())
}

function mettreSousCondition(): void {
  const ed = props.editor
  if (!ed || choixCourant.value) return
  mettreSelectionSousCondition(ed, (contenu) => nouveauChoixDoc(contenu))
}

/**
 * Les expressions des Branches hors « Sinon » du Choix courant, lues sur le
 * nœud vivant — celles que le panneau doit garder lisibles (item 5).
 */
const expressionsBranches = computed<string[]>(() => {
  const c = choixCourant.value
  if (!c) return []
  const expressions: string[] = []
  for (let i = 0; i < c.node.childCount - 1; i += 1) {
    const expression = (c.node.child(i).attrs as Record<string, unknown>).expression
    if (typeof expression === 'string') expressions.push(expression)
  }
  return expressions
})

function appliquerConditionsChoix(regle: RegleSpecData | undefined): void {
  const ed = props.editor
  const c = choixCourant.value
  if (!ed || !c) return
  // Écrivain (#1632 item 5) : jamais de Choix aux Conditions vides (le panneau
  // ne propose d’ailleurs plus « Retirer la règle » en mode Choix), et jamais de
  // Conditions qui orphelineraient l’expression d’une Branche — le même refus
  // que le panneau, même parseur, avant tout dispatch.
  if (!regle || Object.keys(regle.conditions).length === 0) return
  for (const expression of expressionsBranches.value) {
    if (expression.trim() && messageExpressionBrancheInvalide(expression, regle.conditions)) return
  }
  const tr = ed.state.tr.setNodeMarkup(c.pos, undefined, { ...c.node.attrs, conditions: regle.conditions })
  ed.view.dispatch(tr)
}

const reglePourPanneau = computed<RegleSpecData | null>(() => {
  const c = choixCourant.value
  if (!c) return null
  const raw = c.node.attrs?.conditions
  const conditions = estConditionsRegle(raw) ? raw : {}
  return { conditions, expression: 'A', auto: true }
})

function ajouterBranche(): void {
  const ed = props.editor
  const c = choixCourant.value
  if (!ed || !c) return
  const last = c.node.lastChild
  if (!last) return
  // Première lettre EXISTANTE des Conditions du Choix (#1632 item 5) : « A »
  // en dur désignerait une Condition absente dès qu’elle a été retirée/renommée.
  const lettre = Object.keys(conditionsChoix.value).sort()[0]
  if (!lettre) return
  const insertPos = c.pos + c.node.nodeSize - 1 - last.nodeSize
  const branche = ed.state.schema.nodes.branche.create({ expression: lettre }, ed.state.schema.nodes.paragraph.create())
  ed.view.dispatch(ed.state.tr.insert(insertPos, branche))
}

function retirerBranche(): void {
  const ed = props.editor
  const b = brancheCourante.value
  if (!ed || !b) return
  const choix = b.choix
  if (estBrancheSinon(b.index, choix.node.childCount) || choix.node.childCount <= 2) return
  ed.view.dispatch(ed.state.tr.delete(b.pos, b.pos + b.node.nodeSize))
}

function deplacerBranche(delta: -1 | 1): void {
  const ed = props.editor
  const b = brancheCourante.value
  if (!ed || !b) return
  const choix = b.choix
  if (estBrancheSinon(b.index, choix.node.childCount)) return
  const targetIndex = b.index + delta
  if (targetIndex < 0 || targetIndex >= choix.node.childCount - 1) return
  const branches: PMNode[] = []
  choix.node.forEach((child) => branches.push(child))
  const [moved] = branches.splice(b.index, 1)
  branches.splice(targetIndex, 0, moved)
  const nouveau = ed.state.schema.nodes.choix.create(choix.node.attrs, branches)
  ed.view.dispatch(ed.state.tr.replaceWith(choix.pos, choix.pos + choix.node.nodeSize, nouveau))
}

function renommerBranche(nom: string): void {
  const ed = props.editor
  const b = brancheCourante.value
  if (!ed || !b) return
  ed.view.dispatch(ed.state.tr.setNodeMarkup(b.pos, undefined, { ...b.node.attrs, nom: nom || null }))
}

function modifierExpression(expr: string): void {
  const ed = props.editor
  const b = brancheCourante.value
  if (!ed || !b) return
  if (estBrancheSinon(b.index, b.choix.node.childCount)) return
  ed.view.dispatch(ed.state.tr.setNodeMarkup(b.pos, undefined, { ...b.node.attrs, expression: expr }))
}

const estSinonSelection = computed(() => {
  const b = brancheCourante.value
  if (!b) return false
  return estBrancheSinon(b.index, b.choix.node.childCount)
})

const nomBranche = computed(() => {
  const v = brancheCourante.value?.node.attrs?.nom
  return typeof v === 'string' ? v : ''
})
const expressionBranche = computed(() => {
  const v = brancheCourante.value?.node.attrs?.expression
  return typeof v === 'string' ? v : ''
})
const conditionsChoix = computed<Record<string, ConditionRegleEntree>>(() => {
  const raw = choixCourant.value?.node.attrs?.conditions
  return estConditionsRegle(raw) ? raw : {}
})

const erreurExpression = computed(() => {
  const b = brancheCourante.value
  if (!b || estSinonSelection.value) return null
  const texte = expressionBranche.value
  const resolu = parserExpressionLettres<ConditionRegleEntree, { kind: 'predicat'; lettre: string }>(
    texte,
    conditionsChoix.value,
    (lettre) => ({ kind: 'predicat', lettre }),
    { exigerToutesLesLettres: false },
  )
  return resolu.ok ? null : resolu.erreur
})
</script>

<template>
  <template v-if="dev">
    <button type="button" class="ed-btn" data-choix-inserer :disabled="!!choixCourant" :title="choixCourant ? CHOIX_REFUS_IMBRIQUE_LABEL : undefined" @click="insertChoix">{{ CHOIX_INSERER_LABEL }}</button>
    <button type="button" class="ed-btn" data-choix-mettre-sous-condition :disabled="refusImbrique" :title="refusImbrique ? CHOIX_REFUS_IMBRIQUE_LABEL : undefined" @click="mettreSousCondition">{{ CHOIX_METTRE_SOUS_CONDITION_LABEL }}</button>
    <template v-if="choixCourant">
      <span class="ed-sep" aria-hidden="true"></span>
      <span class="ed-label">{{ CHOIX_GROUPE_LABEL }}</span>
      <PanneauConditionsPage
        :regle="reglePourPanneau"
        mode="choix"
        :libelle-ouvrir="CHOIX_CONDITIONS_LABEL"
        :titre="CHOIX_CONDITIONS_TITRE_LABEL"
        :territoire="territoire ?? null"
        :reference="reference ?? []"
        :cohorts="cohorts ?? []"
        :discovery="discovery ?? []"
        :demander-lectures="demanderLectures"
        :erreur-lecture="erreurLecture ?? null"
        :expressions-branche="expressionsBranches"
        @appliquer="appliquerConditionsChoix"
      />
      <button type="button" class="ed-btn" data-choix-ajouter-branche @click="ajouterBranche">{{ CHOIX_AJOUTER_BRANCHE_LABEL }}</button>
      <label v-if="brancheCourante" class="choix-outils__champ">
        <span class="ed-label">{{ CHOIX_BRANCHE_NOM_LABEL }}</span>
        <input
          class="choix-outils__input"
          type="text"
          data-choix-nom-branche
          :value="nomBranche"
          @input="renommerBranche(($event.target as HTMLInputElement).value)"
        />
      </label>
      <div v-if="brancheCourante && !estSinonSelection" class="choix-outils__expression" data-choix-expression-branche>
        <ChampExpression
          :label="FIGURE_FILTRE_EXPRESSION_LABEL"
          :texte="expressionBranche"
          :erreur="erreurExpression"
          :aide-operateurs="FIGURE_FILTRE_EXPRESSION_AIDE_OPERATEURS"
          :aide-exemples="FIGURE_FILTRE_EXPRESSION_AIDE_EXEMPLES"
          :maxlength="FIGURE_FILTRE_EXPRESSION_MAX_LENGTH"
          @update:texte="modifierExpression"
        />
      </div>
      <button type="button" class="ed-btn" data-choix-monter-branche :disabled="!brancheCourante || brancheCourante.index === 0 || estSinonSelection" @click="deplacerBranche(-1)">{{ CHOIX_MONTER_BRANCHE_LABEL }}</button>
      <button type="button" class="ed-btn" data-choix-descendre-branche :disabled="!brancheCourante || !choixCourant || brancheCourante.index >= choixCourant.node.childCount - 2" @click="deplacerBranche(1)">{{ CHOIX_DESCENDRE_BRANCHE_LABEL }}</button>
      <button type="button" class="ed-btn" data-choix-retirer-branche :disabled="!brancheCourante || estSinonSelection || (choixCourant ? choixCourant.node.childCount <= 2 : true)" @click="retirerBranche">{{ CHOIX_RETIRER_BRANCHE_LABEL }}</button>
    </template>
  </template>
</template>

<style scoped>
.choix-outils__champ { display: inline-grid; gap: 2px; align-items: center; }
.choix-outils__input {
  min-height: 28px;
  padding: 2px 6px;
  border: 1px solid var(--editorial-page-border-color, #ddd);
  background: transparent;
  color: inherit;
  font: inherit;
  font-size: 13px;
  max-width: 14rem;
}
.choix-outils__expression { min-width: 16rem; max-width: 28rem; }
</style>
