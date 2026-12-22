<script setup lang="ts">
/**
 * La barre d'une échelle de couleur (#1336) : des rectangles côte à côte, un par
 * classe (ou les arrêts de la rampe en Continu), les bornes en graduations
 * dessous. L'unique dessin de la barre : la légende de la Figure, la boîte à
 * outils et les préréglages lisent tous celle-ci.
 */
import { computed } from 'vue'

const props = defineProps<{
  colors: readonly string[]
  tickLabels?: readonly string[]
  /** Position 0–1 de chaque graduation ; également réparties quand absente. */
  tickPositions?: readonly number[]
  mode?: 'classes' | 'continu'
  ariaLabel?: string
  /** Barre d'un préréglage : aucune graduation. */
  compact?: boolean
}>()

const positions = computed(() => props.tickPositions
  ?? (props.tickLabels ?? []).map((_, i, all) => (all.length <= 1 ? 0 : i / (all.length - 1))))
const ticks = computed(() => (props.compact ? [] : (props.tickLabels ?? [])))
/** Continu : un vrai dégradé CSS, arrêts pris à la source unique des couleurs. */
const gradient = computed(() => {
  const colors = props.colors
  if (!colors.length) return 'none'
  const last = Math.max(1, colors.length - 1)
  return `linear-gradient(to right, ${colors.map((color, i) => `${color} ${Math.round((i / last) * 10000) / 100}%`).join(', ')})`
})
</script>

<template>
  <div
    class="echelle-couleur"
    :data-mode="props.mode ?? 'classes'"
    :data-compact="props.compact ? '' : undefined"
    :role="props.ariaLabel ? 'img' : undefined"
    :aria-label="props.ariaLabel"
  >
    <div class="echelle-couleur__barre" aria-hidden="true">
      <span
        v-if="props.mode === 'continu'"
        class="echelle-couleur__gradient"
        :style="{ backgroundImage: gradient }"
      />
      <span
        v-for="(color, index) in props.mode === 'continu' ? [] : props.colors"
        :key="`${index}-${color}`"
        class="echelle-couleur__case"
        :style="{ backgroundColor: color }"
      />
    </div>
    <div v-if="ticks.length" class="echelle-couleur__graduations" aria-hidden="true">
      <span
        v-for="(label, index) in ticks"
        :key="`${index}-${label}`"
        class="echelle-couleur__graduation"
        :class="{
          'echelle-couleur__graduation--first': index === 0,
          'echelle-couleur__graduation--last': index === ticks.length - 1,
          'echelle-couleur__graduation--seule': ticks.length === 1,
        }"
        :style="{ left: `${(positions[index] ?? 0) * 100}%` }"
      >{{ label }}</span>
    </div>
  </div>
</template>

<style scoped>
.echelle-couleur { display: grid; gap: var(--figure-gap-serre, calc(var(--space-1) / 2)); width: 100%; min-width: 0; max-width: 20rem; margin-inline: auto; }
/* La barre d'une Figure est compacte et centrée sous son titre, comme la
   légende de carte de l'AEDAR ; celle de la boîte à outils remplit sa colonne. */
.echelle-couleur[data-compact] { max-width: none; margin-inline: 0; }
.echelle-couleur__barre { display: flex; width: 100%; height: 10px; overflow: hidden; border-radius: 2px; }
.echelle-couleur__case { flex: 1 1 0; min-width: 0; }
.echelle-couleur__gradient { flex: 1 1 auto; min-width: 0; }
.echelle-couleur__graduations { position: relative; display: block; height: 1.3em; font-variant-numeric: tabular-nums; font-size: 11px; color: var(--editorial-muted, var(--muted, #666)); }
.echelle-couleur__graduation { position: absolute; top: 0; transform: translateX(-50%); white-space: nowrap; }
.echelle-couleur__graduation--first { transform: none; }
.echelle-couleur__graduation--last { transform: translateX(-100%); }
.echelle-couleur__graduation--seule { transform: translateX(-50%); }
</style>
