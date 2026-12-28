<script setup lang="ts">
import { NodeViewWrapper, NodeViewContent, nodeViewProps } from '@tiptap/vue-3'

defineProps(nodeViewProps)
</script>

<template>
  <NodeViewWrapper as="section" class="cahier-choix" data-choix="">
    <NodeViewContent class="cahier-choix__branches" />
  </NodeViewWrapper>
</template>

<style scoped>
.cahier-choix { margin: 0.75rem 0; }
.cahier-choix__branches { display: grid; gap: 0.25rem; }
</style>
