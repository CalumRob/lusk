<script setup lang="ts">
/**
 * PROTOTYPE — jetable, branche `prototype/atelier-bloc-editing`. Jamais fusionné.
 *
 * La barre flottante qui bascule entre les trois variantes du prototype, au
 * clavier (←/→, jamais dans un champ de saisie) comme au clic. Elle n'existe
 * jamais dans un build de production.
 */
import { ArrowLeft, ArrowRight } from 'lucide-vue-next'
import { computed, onBeforeUnmount, onMounted } from 'vue'

import { VARIANTES, type PrototypeVariante } from './variants'

const props = defineProps<{ variant: PrototypeVariante }>()
const emit = defineEmits<{ change: [variant: PrototypeVariante] }>()

const production = import.meta.env.PROD
const index = computed(() => VARIANTES.findIndex((variante) => variante.id === props.variant))

function aller(delta: -1 | 1): void {
  const prochain = VARIANTES[(index.value + delta + VARIANTES.length) % VARIANTES.length]!
  emit('change', prochain.id)
}

function dansUnChamp(cible: EventTarget | null): boolean {
  if (!(cible instanceof HTMLElement)) return false
  if (cible.closest('[data-fleches-locales]')) return true
  const balise = cible.tagName
  return balise === 'INPUT' || balise === 'TEXTAREA' || balise === 'SELECT' || cible.isContentEditable
}

function surTouche(event: KeyboardEvent): void {
  if (event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return
  if (dansUnChamp(event.target)) return
  if (event.key === 'ArrowLeft') {
    event.preventDefault()
    aller(-1)
  } else if (event.key === 'ArrowRight') {
    event.preventDefault()
    aller(1)
  }
}

onMounted(() => window.addEventListener('keydown', surTouche, true))
onBeforeUnmount(() => window.removeEventListener('keydown', surTouche, true))
</script>

<template>
  <div v-if="!production" class="proto-switcher" role="group" aria-label="Variantes du prototype">
    <button
      type="button"
      class="proto-switcher__fleche"
      aria-label="Variante précédente"
      title="Variante précédente (←)"
      @click="aller(-1)"
    >
      <ArrowLeft :size="16" aria-hidden="true" />
    </button>
    <div class="proto-switcher__centre">
      <span class="proto-switcher__tampon">Prototype</span>
      <span class="proto-switcher__variante">
        <strong>{{ variant }}</strong>
        <span>{{ VARIANTES[index]?.label }}</span>
      </span>
      <span class="proto-switcher__detail">{{ VARIANTES[index]?.detail }}</span>
    </div>
    <button
      type="button"
      class="proto-switcher__fleche"
      aria-label="Variante suivante"
      title="Variante suivante (→)"
      @click="aller(1)"
    >
      <ArrowRight :size="16" aria-hidden="true" />
    </button>
  </div>
</template>

<style scoped>
.proto-switcher {
  position: fixed;
  bottom: var(--space-4);
  left: 50%;
  z-index: 70;
  display: flex;
  align-items: stretch;
  transform: translateX(-50%);
  border: 1px solid var(--ink);
  background: var(--editorial-paper);
  box-shadow: 0 3px 14px color-mix(in srgb, var(--ink) 24%, transparent);
}
.proto-switcher__fleche {
  display: inline-grid;
  place-items: center;
  width: 40px;
  border: 0;
  background: transparent;
  color: var(--ink);
  cursor: pointer;
}
.proto-switcher__fleche:hover { background: var(--editorial-paper-deep); color: var(--red); }
.proto-switcher__fleche:focus-visible { outline: 2px solid var(--accent-primary); outline-offset: -2px; }
.proto-switcher__centre {
  display: flex;
  align-items: baseline;
  gap: var(--space-2);
  min-width: 0;
  padding: var(--space-2) var(--space-3);
  border-inline: 1px solid var(--editorial-page-border-color);
  white-space: nowrap;
}
.proto-switcher__tampon {
  padding: 1px 4px;
  background: var(--red);
  color: var(--editorial-paper);
  font: 600 10px/1.4 var(--font-body);
  letter-spacing: 0.06em;
  text-transform: uppercase;
}
.proto-switcher__variante { display: inline-flex; align-items: baseline; gap: var(--space-1); font: 13px/1 var(--font-body); }
.proto-switcher__variante strong { color: var(--red); font-size: 15px; }
.proto-switcher__detail { color: var(--muted); font: 11px/1 var(--font-body); }
@media (max-width: 760px) {
  .proto-switcher { bottom: var(--space-2); width: calc(100vw - 2 * var(--space-2)); }
  .proto-switcher__detail { display: none; }
  .proto-switcher__centre { flex: 1; justify-content: center; }
}
</style>
