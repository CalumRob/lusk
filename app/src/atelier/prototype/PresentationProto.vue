<script setup lang="ts">
import { reactive, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'

import CahierDialog from '@/fiche/prototype/CahierDialog.vue'
import PresentationProtoLayout from './PresentationProtoLayout.vue'
import {
  PROTO_MARKS,
  createDefaultState,
  type ProtoMark,
  type ProtoState,
} from './presentationProtoState'
import './presentationProto.css'

const route = useRoute()
const router = useRouter()
const isDev = import.meta.env.DEV

const state = reactive<ProtoState>(createDefaultState())
const mark = ref<ProtoMark>('bar')

function updateQuery(next: Record<string, string>): void {
  if (!isDev) return
  void router.replace({ path: route.path, hash: route.hash, query: next })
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
      <div class="pp-layout">
        <PresentationProtoLayout :state="state" :mark="mark" />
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
    </template>
  </CahierDialog>
</template>
