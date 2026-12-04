<script setup lang="ts">
/**
 * PROTOTYPE — jetable. Node view Vue du nœud `figure` : carte placeholder,
 * identique en Modifier et en Aperçu. Aucune lecture réelle. Aucun chrome sur
 * la figure : options (largeur, suppression) dans la barre contextuelle.
 */
import { nodeViewProps, NodeViewWrapper } from '@tiptap/vue-3'

const props = defineProps(nodeViewProps)
</script>

<template>
  <NodeViewWrapper
    as="figure"
    class="proto-f-figure"
    data-cahier-figure
    :data-largeur="props.node.attrs.largeur ?? 'pleine'"
    :contenteditable="false"
  >
    <div class="proto-figure__dessin" aria-hidden="true">
      <svg viewBox="0 0 120 64" role="presentation">
        <line x1="8" y1="56" x2="112" y2="56" />
        <line x1="8" y1="8" x2="8" y2="56" />
        <circle cx="24" cy="44" r="3" /><circle cx="38" cy="38" r="4.5" /><circle cx="52" cy="42" r="2.5" />
        <circle cx="66" cy="30" r="5" /><circle cx="80" cy="24" r="3.5" /><circle cx="94" cy="18" r="4.5" /><circle cx="104" cy="34" r="2.5" />
      </svg>
    </div>
    <figcaption>{{ props.node.attrs.note ?? 'Figure — carte de démonstration, sans lecture réelle.' }}</figcaption>
  </NodeViewWrapper>
</template>
