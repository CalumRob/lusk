<script setup lang="ts">
/**
 * PROTOTYPE — jetable, branche `prototype/atelier-bloc-editing`. Jamais fusionné.
 *
 * Le contenu d'un Bloc, identique pour un texte et une Figure : le rendu du
 * texte est celui de l'Atelier (`ProseMarkdown`), la Figure est une carte
 * statique de démonstration (aucune lecture réelle). L'édition du texte reste
 * locale au prototype.
 */
import { Check, X } from 'lucide-vue-next'
import { nextTick, ref, watch } from 'vue'

import type { CahierBloc } from '@/cahier/cahier'

import { ProseMarkdown } from '@/atelier/markdown'

const props = withDefaults(defineProps<{
  bloc: CahierBloc
  editing?: boolean
}>(), { editing: false })

const emit = defineEmits<{
  enregistrer: [bloc: CahierBloc]
  annuler: []
}>()

const brouillon = ref('')
const zone = ref<HTMLTextAreaElement | null>(null)

watch(() => [props.editing, props.bloc], async () => {
  if (!props.editing || props.bloc.kind !== 'text') return
  brouillon.value = props.bloc.markdown
  await nextTick()
  zone.value?.focus()
}, { immediate: true })

function enregistrer(): void {
  if (props.bloc.kind !== 'text') return
  emit('enregistrer', { ...props.bloc, markdown: brouillon.value.trim() })
}
</script>

<template>
  <div v-if="bloc.kind === 'text'" class="proto-contenu">
    <template v-if="editing">
      <label class="proto-label" :for="`${bloc.id}-proto-texte`">Texte</label>
      <textarea
        :id="`${bloc.id}-proto-texte`"
        ref="zone"
        v-model="brouillon"
        class="proto-textarea"
        rows="4"
        @keydown.esc.prevent.stop="emit('annuler')"
      />
      <div class="proto-edition-actions" @click.stop>
        <button type="button" class="proto-bouton proto-bouton--icone" aria-label="Enregistrer le texte" title="Enregistrer le texte" @click="enregistrer">
          <Check :size="16" aria-hidden="true" />
        </button>
        <button type="button" class="proto-bouton proto-bouton--icone" aria-label="Annuler la modification" title="Annuler la modification" @click="emit('annuler')">
          <X :size="16" aria-hidden="true" />
        </button>
      </div>
    </template>
    <div v-else class="proto-texte">
      <ProseMarkdown :source="bloc.markdown" :anchor-prefix="bloc.id" />
    </div>
  </div>

  <figure v-else class="proto-figure" role="group" aria-label="Figure : nuage de points">
    <div class="proto-figure__dessin" aria-hidden="true">
      <svg viewBox="0 0 120 64" role="presentation">
        <line x1="8" y1="56" x2="112" y2="56" />
        <line x1="8" y1="8" x2="8" y2="56" />
        <circle cx="24" cy="44" r="3" />
        <circle cx="38" cy="38" r="4.5" />
        <circle cx="52" cy="42" r="2.5" />
        <circle cx="66" cy="30" r="5" />
        <circle cx="80" cy="24" r="3.5" />
        <circle cx="94" cy="18" r="4.5" />
        <circle cx="104" cy="34" r="2.5" />
      </svg>
    </div>
    <figcaption>Figure : nuage de points — carte de démonstration, sans lecture réelle.</figcaption>
  </figure>
</template>
