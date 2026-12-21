<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, reactive, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'

import CahierDialog from '@/fiche/prototype/CahierDialog.vue'
import PresentationProtoVariantA from './PresentationProtoVariantA.vue'
import PresentationProtoVariantB from './PresentationProtoVariantB.vue'
import PresentationProtoVariantC from './PresentationProtoVariantC.vue'
import {
  PROTO_MARKS,
  PROTO_VARIANTS,
  createDefaultState,
  type ProtoMark,
  type ProtoState,
  type ProtoVariant,
} from './presentationProtoState'
import './presentationProto.css'

const props = defineProps<{ variant: ProtoVariant }>()

const route = useRoute()
const router = useRouter()
const isDev = import.meta.env.DEV

const state = reactive<ProtoState>(createDefaultState())
const mark = ref<ProtoMark>('bar')

const activeVariant = computed<ProtoVariant>(() =>
  PROTO_VARIANTS.some((item) => item.id === props.variant) ? props.variant : 'A')
const variantName = computed(() =>
  PROTO_VARIANTS.find((item) => item.id === activeVariant.value)?.name ?? '')

function updateQuery(next: Record<string, string>): void {
  if (!isDev) return
  void router.replace({ path: route.path, hash: route.hash, query: next })
}

function switchVariant(next: ProtoVariant): void {
  const key = 'variant' in route.query ? 'variant' : 'presentation-proto'
  updateQuery({ ...route.query, [key]: next } as Record<string, string>)
}

function cycle(delta: 1 | -1): void {
  const ids = PROTO_VARIANTS.map((item) => item.id)
  const index = ids.indexOf(activeVariant.value)
  const next = ids[(index + delta + ids.length) % ids.length]!
  switchVariant(next)
}

function fermer(): void {
  const query = { ...route.query }
  delete query['presentation-proto']
  delete query['variant']
  updateQuery(query as Record<string, string>)
}

function reinitialiser(): void {
  Object.assign(state, createDefaultState())
}

function onKeydown(event: KeyboardEvent): void {
  if (!isDev) return
  if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return
  const target = event.target as HTMLElement | null
  if (target && (
    target.isContentEditable
    || target.closest('input, textarea, select, [contenteditable=""], [contenteditable="true"]')
  )) return
  event.preventDefault()
  cycle(event.key === 'ArrowRight' ? 1 : -1)
}

onMounted(() => window.addEventListener('keydown', onKeydown))
onBeforeUnmount(() => window.removeEventListener('keydown', onKeydown))
</script>

<template>
  <CahierDialog
    class="atelier-dialog-figure presentation-proto-dialog"
    :open="true"
    title="Présentation"
    labelled-by="presentation-proto-titre"
    @close="fermer"
  >
    <div class="pp-shell">
      <div class="pp-variant">
        <PresentationProtoVariantA v-if="activeVariant === 'A'" :state="state" :mark="mark" />
        <PresentationProtoVariantB v-else-if="activeVariant === 'B'" :state="state" :mark="mark" />
        <PresentationProtoVariantC v-else :state="state" :mark="mark" />
      </div>

      <footer class="pp-foot">
        <button type="button" class="pp-btn pp-btn--secondaire" @click="reinitialiser">
          Réinitialiser la présentation
        </button>
        <div class="pp-foot__end">
          <span class="pp-foot__statut">Appliqué en direct</span>
          <button type="button" class="pp-btn" @click="fermer">Fermer</button>
        </div>
      </footer>
    </div>

    <template v-if="isDev" #chrome>
      <div class="pp-chrome pp-chrome--mark" role="group" aria-label="Prototype : marque de la figure">
        <span class="pp-chrome__tag" aria-hidden="true">PROTO</span>
        <span class="pp-chrome__label">Marque</span>
        <button
          v-for="item in PROTO_MARKS"
          :key="item.id"
          type="button"
          :aria-pressed="mark === item.id"
          @click="mark = item.id"
        >{{ item.label }}</button>
      </div>
      <div class="pp-chrome pp-chrome--switcher" role="group" aria-label="Prototype : variante">
        <button type="button" class="pp-chrome__arrow" aria-label="Variante précédente" @click="cycle(-1)">←</button>
        <span class="pp-chrome__variant">{{ activeVariant }} — {{ variantName }}</span>
        <button type="button" class="pp-chrome__arrow" aria-label="Variante suivante" @click="cycle(1)">→</button>
      </div>
    </template>
  </CahierDialog>
</template>
