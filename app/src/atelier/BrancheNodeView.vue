<script setup lang="ts">
import { computed, inject, onBeforeUnmount, ref } from 'vue'
import { NodeViewWrapper, NodeViewContent, nodeViewProps } from '@tiptap/vue-3'

import type { Territoire } from '@/payload/types'
import { TextSelection } from '@tiptap/pm/state'

import {
  CHOIX_BRANCHE_EN_ATTENTE_LABEL,
  CHOIX_BRANCHE_SINON_NOM,
  CHOIX_BRANCHE_VIDE_LABEL,
  choixBrancheRetenueLabel,
} from '@/cahier/content'
import { evaluationChoix } from './choixEvaluation'
import { estBrancheSinon } from '@/cahier/regles/projectionChoix'
import { contexteEvaluationRegles, verbaliserRegle } from '@/cahier/regles/visibilitePage'
import { estConditionsRegle } from '@/cahier/regles/validation'
import { cleContexteFigureCahier, type FigureContext } from './contexteFigure'

const props = defineProps(nodeViewProps)
// Un seul mécanisme (#1632 item 7) : la clé typée du contexte de Figure, que
// Tiptap transmet aux vues de nœud via les provides de l’EditorContent —
// aucun repli `editor.storage` (il ne pouvait pas secourir une injection
// absente : le storage était alimenté par la même injection), aucune clé chaîne.
const ctxInject = inject(cleContexteFigureCahier, null)
function ctxFigure(): FigureContext | null {
  return ctxInject
}

// Tick réactif : mise à jour quand le document change (attrs du Choix parent, etc.)
const tick = ref(0)
const onTransaction = () => { tick.value++ }
props.editor.on('transaction', onTransaction)
onBeforeUnmount(() => { props.editor.off('transaction', onTransaction) })
// re-run once context/storage is ready
void Promise.resolve().then(() => { tick.value++ })

const territoire = computed<Territoire | null>(() => ctxFigure()?.territoire?.value ?? null)

const contexte = computed(() => contexteEvaluationRegles({
  reference: ctxFigure()?.reference?.value ?? [],
  cohorts: ctxFigure()?.cohorts?.value ?? [],
  discovery: ctxFigure()?.discovery?.value ?? [],
  territoire: territoire.value,
}))

const parentInfo = computed(() => {
  void tick.value
  const pos = typeof props.getPos === 'function' ? props.getPos() : null
  if (typeof pos !== 'number') return null
  const $pos = props.editor.state.doc.resolve(pos)
  const depth = $pos.depth
  const parent = $pos.node(depth)
  if (!parent || parent.type.name !== 'choix') return null
  const rawConditions = parent.attrs.conditions
  return {
    index: $pos.index(depth),
    total: parent.childCount,
    conditions: estConditionsRegle(rawConditions) ? rawConditions : {},
    parentNode: parent,
  }
})

/** Jeu en vol par défaut STABLE : un `new Set` par évaluation défaisait le cache d’`evaluationChoix` (#1632 item 7). */
const AUCUN_VOL: ReadonlySet<string> = new Set()

const evaluation = computed(() => {
  const i = parentInfo.value
  if (!i) return null
  return evaluationChoix(i.parentNode, territoire.value, contexte.value, ctxFigure()?.clesEnVol?.value ?? AUCUN_VOL)
})

const estSinon = computed(() => {
  const i = parentInfo.value
  if (!i) return false
  return estBrancheSinon(i.index, i.total)
})

const appliquee = computed(() => {
  const i = parentInfo.value
  const ev = evaluation.value
  if (!i || !ev || !territoire.value || ev.enAttente) return false
  return ev.indexChoisie === i.index
})

const libelle = computed(() => {
  void tick.value
  const nom = typeof props.node.attrs?.nom === 'string' ? props.node.attrs.nom.trim() : ''
  if (nom) return nom
  if (estSinon.value) return CHOIX_BRANCHE_SINON_NOM
  const i = parentInfo.value
  const expr = typeof props.node.attrs?.expression === 'string' ? props.node.attrs.expression : ''
  if (!expr || !i) return expr || CHOIX_BRANCHE_SINON_NOM
  const texte = verbaliserRegle(
    { conditions: i.conditions, expression: expr, auto: false },
    { discovery: ctxFigure()?.discovery?.value ?? [], reference: ctxFigure()?.reference?.value ?? [] },
  )
  return texte || expr
})

const estVide = computed(() => {
  void tick.value
  return props.node.childCount === 0
})

/**
 * Entrée du curseur dans une Branche vide (ADR-0059/H1) : le placeholder est
 * HORS du contenu PM (jamais sérialisé, `getJSON` reste la forme stockée) ;
 * le clic y pose un paragraphe éditable — la saisie a alors un bloc où vivre,
 * et retirer ce paragraphe rend la Branche vide, toujours valide.
 */
function placerCurseurDansBranche(event: MouseEvent): void {
  const pos = typeof props.getPos === 'function' ? props.getPos() : null
  if (typeof pos !== 'number') return
  event.preventDefault()
  event.stopPropagation()
  const ed = props.editor
  if (props.node.childCount === 0) {
    const tr = ed.state.tr.insert(pos + 1, ed.state.schema.nodes.paragraph.create())
    tr.setSelection(TextSelection.create(tr.doc, pos + 2))
    ed.view.dispatch(tr)
  } else {
    ed.view.dispatch(ed.state.tr.setSelection(TextSelection.create(ed.state.doc, pos + 1)))
  }
  ed.view.focus()
}

const marque = computed(() => {
  if (!territoire.value) return null
  if (evaluation.value?.enAttente) return CHOIX_BRANCHE_EN_ATTENTE_LABEL
  if (appliquee.value) return choixBrancheRetenueLabel(territoire.value.nom)
  return null
})
</script>

<template>
  <NodeViewWrapper
    class="cahier-branche"
    :class="{ 'cahier-branche--appliquee': appliquee, 'cahier-branche--en-attente': evaluation?.enAttente }"
    :data-branche-sinon="estSinon ? '' : undefined"
    :data-branche-appliquee="appliquee ? '' : undefined"
  >
    <p class="cahier-branche__entete" contenteditable="false" data-branche-entete>
      <span class="cahier-branche__nom">{{ libelle }}</span>
      <span v-if="marque" class="cahier-branche__marque" data-branche-marque>— {{ marque }}</span>
    </p>
    <p v-if="estVide" class="cahier-branche__vide" contenteditable="false" data-branche-vide @mousedown.stop.prevent="placerCurseurDansBranche">{{ CHOIX_BRANCHE_VIDE_LABEL }}</p>
    <NodeViewContent class="cahier-branche__contenu" />
  </NodeViewWrapper>
</template>

<style scoped>
.cahier-branche {
  margin: 0.75rem 0;
  padding: 0.5rem 0;
}
.cahier-branche + .cahier-branche {
  border-top: 1px solid var(--editorial-page-border-color, #d8d2c8);
  padding-top: 0.75rem;
}
.cahier-branche__entete {
  margin: 0 0 0.5rem;
  font-size: 13px;
  color: var(--editorial-muted, var(--muted, #666));
  display: flex;
  gap: 0.5rem;
  align-items: baseline;
  user-select: none;
}
.cahier-branche__nom { font-weight: 600; color: var(--editorial-ink, #1b1b1b); }
.cahier-branche__marque { font-size: 12px; }
.cahier-branche--appliquee .cahier-branche__marque { color: var(--accent-primary, #b3261e); }
.cahier-branche__vide {
  margin: 0 0 0.75rem;
  font-size: 13px;
  font-style: italic;
  color: var(--editorial-muted, var(--muted, #666));
  cursor: text;
}
.cahier-branche__contenu { min-width: 0; }
</style>
