<script setup lang="ts">
/**
 * Outils Choix (#1632) — dev-only, rendus dans la boîte à outils.
 * Insérer un choix / Mettre sous condition / actions sur le choix courant.
 * Aucune action dessinée sur le contenu (ADR-0051).
 */
import { computed } from 'vue'
import type { Editor } from '@tiptap/core'
import { TextSelection } from '@tiptap/pm/state'

import {
  CHOIX_AJOUTER_BRANCHE_LABEL,
  CHOIX_BRANCHE_NOM_LABEL,
  CHOIX_BRANCHE_SINON_NOM,
  CHOIX_CONDITIONS_LABEL,
  CHOIX_CONDITIONS_TITRE_LABEL,
  CHOIX_DESCENDRE_BRANCHE_LABEL,
  CHOIX_GROUPE_LABEL,
  CHOIX_INSERER_LABEL,
  CHOIX_METTRE_SOUS_CONDITION_LABEL,
  CHOIX_MONTER_BRANCHE_LABEL,
  CHOIX_RETIRER_BRANCHE_LABEL,
} from '@/cahier/content'
import PanneauConditionsPage from '@/cahier/regles/PanneauConditionsPage.vue'
import type { RegleSpecData } from '@/cahier/regles/types'
import type { Territoire } from '@/payload/types'
import type { AdmittedCohort } from '@/atelier/types'
import type { FigureDiscoveryResource } from '@/cahier/figure/discovery'

const props = defineProps<{
  editor: Editor | null | undefined
  territoire?: Territoire | null
  reference?: readonly Territoire[]
  cohorts?: readonly AdmittedCohort[]
  discovery?: readonly FigureDiscoveryResource[]
  demanderLectures?: (reads: readonly any[]) => Promise<void> | void
  erreurLecture?: string | null
  tick?: number
}>()

const dev = import.meta.env.DEV

function findChoix(ed: Editor): { pos: number; node: any; depth: number; index: number } | null {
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
  void props.tick
  const ed = props.editor
  if (!dev || !ed) return null
  return findChoix(ed)
})

const brancheCourante = computed(() => {
  void props.tick
  const ed = props.editor
  if (!dev || !ed) return null
  const { $from } = ed.state.selection
  for (let d = $from.depth; d > 0; d--) {
    const node = $from.node(d)
    if (node.type.name === 'branche') {
      const choix = findChoix(ed)
      if (!choix) return null
      // index of branche inside choix
      let index = 0
      let offset = 0
      const choixNode = choix.node
      for (let i = 0; i < choixNode.childCount; i++) {
        const child = choixNode.child(i)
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
  if (!ed) return
  ed.chain().focus().insertContent({
    type: 'choix',
    attrs: { conditions: { A: { condition: { kind: 'niveau', niveaux: ['commune'] } } } },
    content: [
      { type: 'branche', attrs: { expression: 'A' }, content: [{ type: 'paragraph' }] },
      { type: 'branche', attrs: {}, content: [{ type: 'paragraph' }] },
    ],
  }).run()
}

function mettreSousCondition(): void {
  const ed = props.editor
  if (!ed) return
  const { from, to, empty } = ed.state.selection
  const json = empty ? [{ type: 'paragraph' }] : (ed.state.doc.slice(from, to).content.toJSON() as any[])
  const contenu = Array.isArray(json) && json.length ? json : [{ type: 'paragraph' }]
  if (contenu.some((n: any) => n && n.type === 'choix')) return
  const noeud = {
    type: 'choix',
    attrs: { conditions: { A: { condition: { kind: 'niveau', niveaux: ['commune'] } } } },
    content: [
      { type: 'branche', attrs: { expression: 'A' }, content: contenu },
      { type: 'branche', attrs: {}, content: [{ type: 'paragraph' }] },
    ],
  }
  if (empty) ed.chain().focus().insertContent(noeud).run()
  else ed.chain().focus().insertContentAt({ from, to }, noeud).run()
}

function appliquerConditionsChoix(regle: RegleSpecData | undefined): void {
  const ed = props.editor
  const c = choixCourant.value
  if (!ed || !c) return
  const conditions = regle?.conditions ?? {}
  const tr = ed.state.tr.setNodeMarkup(c.pos, undefined, { ...c.node.attrs, conditions })
  ed.view.dispatch(tr)
}

const reglePourPanneau = computed<RegleSpecData | null>(() => {
  const c = choixCourant.value
  if (!c) return null
  const conditions = (c.node.attrs?.conditions ?? {}) as RegleSpecData['conditions']
  return { conditions, expression: 'A', auto: true }
})

function ajouterBranche(): void {
  const ed = props.editor
  const c = choixCourant.value
  if (!ed || !c) return
  // insert before sinon (last)
  const last = c.node.lastChild
  if (!last) return
  const insertPos = c.pos + c.node.nodeSize - 1 - last.nodeSize
  const branche = ed.state.schema.nodes.branche.create({ expression: 'A' }, ed.state.schema.nodes.paragraph.create())
  ed.view.dispatch(ed.state.tr.insert(insertPos, branche))
}

function retirerBranche(): void {
  const ed = props.editor
  const b = brancheCourante.value
  if (!ed || !b) return
  const choix = b.choix
  const estSinon = estBrancheSinon(b.index, choix.node.childCount)
  if (estSinon || choix.node.childCount <= 2) return
  ed.view.dispatch(ed.state.tr.delete(b.pos, b.pos + b.node.nodeSize))
}

function deplacerBranche(delta: -1 | 1): void {
  const ed = props.editor
  const b = brancheCourante.value
  if (!ed || !b) return
  const choix = b.choix
  const estSinon = estBrancheSinon(b.index, choix.node.childCount)
  if (estSinon) return
  const targetIndex = b.index + delta
  if (targetIndex < 0 || targetIndex >= choix.node.childCount - 1) return
  // rebuild branches
  const branches: any[] = []
  choix.node.forEach((child: any) => branches.push(child))
  const [moved] = branches.splice(b.index, 1)
  branches.splice(targetIndex, 0, moved)
  const nouveau = ed.state.schema.nodes.choix.create(choix.node.attrs, branches)
  ed.view.dispatch(ed.state.tr.replaceWith(choix.pos, choix.pos + choix.node.nodeSize, nouveau))
}

function renommerBranche(): void {
  const ed = props.editor
  const b = brancheCourante.value
  if (!ed || !b) return
  const actuel = (b.node.attrs?.nom ?? '') as string
  const nom = window.prompt(CHOIX_BRANCHE_NOM_LABEL, actuel)
  if (nom === null) return
  ed.view.dispatch(ed.state.tr.setNodeMarkup(b.pos, undefined, { ...b.node.attrs, nom: nom || null }))
}

function modifierExpression(): void {
  const ed = props.editor
  const b = brancheCourante.value
  if (!ed || !b) return
  const estSinon = estBrancheSinon(b.index, b.choix.node.childCount)
  if (estSinon) return
  const actuel = (b.node.attrs?.expression ?? '') as string
  const expr = window.prompt('Expression de la branche', actuel)
  if (expr === null) return
  ed.view.dispatch(ed.state.tr.setNodeMarkup(b.pos, undefined, { ...b.node.attrs, expression: expr }))
}
</script>

<template>
  <template v-if="dev">
    <button type="button" class="ed-btn" data-choix-inserer @click="insertChoix">{{ CHOIX_INSERER_LABEL }}</button>
    <button type="button" class="ed-btn" data-choix-mettre-sous-condition @click="mettreSousCondition">{{ CHOIX_METTRE_SOUS_CONDITION_LABEL }}</button>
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
        @appliquer="appliquerConditionsChoix"
      />
      <button type="button" class="ed-btn" data-choix-ajouter-branche @click="ajouterBranche">{{ CHOIX_AJOUTER_BRANCHE_LABEL }}</button>
      <button type="button" class="ed-btn" data-choix-renommer-branche :disabled="!brancheCourante" @click="renommerBranche">{{ CHOIX_BRANCHE_NOM_LABEL }}</button>
      <button type="button" class="ed-btn" data-choix-expression-branche :disabled="!brancheCourante || (brancheCourante.index === brancheCourante.choix.node.childCount - 1)" @click="modifierExpression">Expression</button>
      <button type="button" class="ed-btn" data-choix-monter-branche :disabled="!brancheCourante || brancheCourante.index === 0 || brancheCourante.index === brancheCourante.choix.node.childCount - 1" @click="deplacerBranche(-1)">{{ CHOIX_MONTER_BRANCHE_LABEL }}</button>
      <button type="button" class="ed-btn" data-choix-descendre-branche :disabled="!brancheCourante || brancheCourante.index >= brancheCourante.choix.node.childCount - 2" @click="deplacerBranche(1)">{{ CHOIX_DESCENDRE_BRANCHE_LABEL }}</button>
      <button type="button" class="ed-btn" data-choix-retirer-branche :disabled="!brancheCourante || brancheCourante.index === brancheCourante.choix.node.childCount - 1 || (brancheCourante.choix.node.childCount <= 2)" @click="retirerBranche">{{ CHOIX_RETIRER_BRANCHE_LABEL }}</button>
    </template>
  </template>
</template>
