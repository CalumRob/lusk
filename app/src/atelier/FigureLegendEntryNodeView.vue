<script setup lang="ts">
/**
 * Une entrée de légende de Figure (#1369) : un nœud de texte du document.
 * Le glyphe (carré, teinte de sa clé) vit HORS du contenu éditable ; sa
 * couleur suit le rang de l'entrée parmi ses sœurs, via les variables que
 * la vue de la Figure pose sur son enveloppe (`--figure-legend-entry-N`).
 */
import { computed } from 'vue'
import { NodeViewContent, NodeViewWrapper, nodeViewProps } from '@tiptap/vue-3'

const props = defineProps(nodeViewProps)

const entryIndex = computed(() => {
  try {
    const pos = typeof props.getPos === 'function' ? props.getPos() : null
    if (typeof pos !== 'number') return 0
    const $pos = props.editor.state.doc.resolve(pos)
    let index = 0
    for (let i = 0; i < $pos.index(); i++) {
      if ($pos.parent.child(i).type.name === 'figureLegendEntry') index += 1
    }
    return index
  } catch {
    return 0
  }
})

const glyphStyle = computed(() => ({
  backgroundColor: `var(--figure-legend-entry-${entryIndex.value}, var(--cahier-figure-mark-color, transparent))`,
}))
</script>

<template>
  <NodeViewWrapper
    as="span"
    class="cahier-figure-legend-entry"
    :data-legend-key="String(props.node.attrs.key ?? '')"
  >
    <span
      class="cahier-figure-legend-mark cahier-figure-legend-mark--square"
      contenteditable="false"
      aria-hidden="true"
      :style="glyphStyle"
    />
    <NodeViewContent class="cahier-figure-legend-entry-text" />
  </NodeViewWrapper>
</template>
