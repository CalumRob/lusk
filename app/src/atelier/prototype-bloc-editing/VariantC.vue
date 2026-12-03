<script setup lang="ts">
/**
 * PROTOTYPE — jetable, branche `prototype/atelier-bloc-editing`. Jamais fusionné.
 *
 * Variante C — un mode « Rédiger » sans commandes de déplacement, un mode
 * « Mise en page » qui montre une maquette de tuiles. Les tuiles se déplacent
 * par glisser (les côtés créent des colonnes) et les « + » insèrent un Bloc.
 */
import { GripVertical, Pencil, Plus, Trash2, X } from 'lucide-vue-next'
import { computed, ref, watch } from 'vue'

import IconButton from '@/atelier/IconButton.vue'
import { MAX_COLONNES, type CahierBloc } from '@/cahier/cahier'
import { blocsEnLecture, deplacerBlocDelta } from '@/cahier/layout'

import BlocContenu from './BlocContenu.vue'
import PrototypeStatePanel from './PrototypeStatePanel.vue'
import { nouveauTexte, nouvelleFigure, pageDemo, reinitialiserDemo } from './demo'
import {
  cadreAuDessus, coteDepuisPosition, definirRepartition, encadrerBloc, estEncadre, grouperRangees,
  insererBloc, joindreEncadreDessus, placerBloc, premiersMots, ratiosRangee, remplacerBloc,
  retirerBloc, retirerEncadreBloc,
  type CibleInsertion, type Cote, type GroupeRangees,
} from './operations'

type ModePage = 'rediger' | 'maquette'

const mode = ref<ModePage>('rediger')
const editionId = ref<string | null>(null)
const glisseId = ref<string | null>(null)
const depot = ref<{ blocId: string; cote: Cote } | null>(null)
const slot = ref<{ cible: CibleInsertion; x: number; y: number } | null>(null)

const groupes = computed<GroupeRangees[]>(() => grouperRangees(pageDemo.value))
const plusieursBlocs = computed(() => blocsEnLecture(pageDemo.value).length > 1)

function mots(bloc: CahierBloc, max = 28): string {
  return premiersMots(bloc, max)
}

function rangeeDuBloc(blocId: string) {
  return pageDemo.value.rangees.find((rangee) =>
    rangee.colonnes.some((colonne) => colonne.blocs.some((bloc) => bloc.id === blocId)))
}

watch(mode, () => {
  editionId.value = null
  glisseId.value = null
  depot.value = null
  slot.value = null
})

/* --------------------------------------------------------------- édition */

function enregistrer(bloc: CahierBloc): void {
  if (bloc.kind === 'text' && !bloc.markdown.trim()) {
    supprimer(bloc)
    return
  }
  pageDemo.value = remplacerBloc(pageDemo.value, bloc)
  editionId.value = null
}

function supprimer(bloc: CahierBloc): void {
  pageDemo.value = retirerBloc(pageDemo.value, bloc.id)
  if (editionId.value === bloc.id) editionId.value = null
}

function encadrer(bloc: CahierBloc): void {
  pageDemo.value = encadrerBloc(pageDemo.value, bloc.id)
}

function joindre(bloc: CahierBloc): void {
  pageDemo.value = joindreEncadreDessus(pageDemo.value, bloc.id)
}

function retirerCadre(bloc: CahierBloc): void {
  pageDemo.value = retirerEncadreBloc(pageDemo.value, bloc.id)
}

function deplacerDUnCran(bloc: CahierBloc, delta: -1 | 1): void {
  pageDemo.value = deplacerBlocDelta(pageDemo.value, bloc.id, delta)
}

/* -------------------------------------------------------------- glisser */

function commencerGlisser(blocId: string, event: DragEvent): void {
  glisseId.value = blocId
  depot.value = null
  if (event.dataTransfer) {
    event.dataTransfer.effectAllowed = 'move'
    event.dataTransfer.setData('text/plain', blocId)
  }
}

function finirGlisser(): void {
  glisseId.value = null
  depot.value = null
}

function cibleDepotValide(blocId: string, cote: Cote): boolean {
  if (!glisseId.value || glisseId.value === blocId) return false
  if (cote === 'gauche' || cote === 'droite') {
    const rangee = rangeeDuBloc(blocId)
    return Boolean(rangee && rangee.colonnes.length < MAX_COLONNES)
  }
  return true
}

function coteSurvol(event: DragEvent, blocId: string): Cote {
  const element = event.currentTarget as HTMLElement
  const rangee = rangeeDuBloc(blocId)
  return coteDepuisPosition(
    element.getBoundingClientRect(),
    event.clientX,
    event.clientY,
    Boolean(rangee && rangee.colonnes.length < MAX_COLONNES),
  )
}

function survolerDepot(event: DragEvent, blocId: string): void {
  if (!glisseId.value || glisseId.value === blocId) return
  const cote = coteSurvol(event, blocId)
  if (!cibleDepotValide(blocId, cote)) return
  event.preventDefault()
  if (event.dataTransfer) event.dataTransfer.dropEffect = 'move'
  depot.value = { blocId, cote }
}

function quitterDepot(event: DragEvent, blocId: string): void {
  const vers = event.relatedTarget
  if (vers instanceof Node && (event.currentTarget as HTMLElement).contains(vers)) return
  if (depot.value?.blocId === blocId) depot.value = null
}

function deposerSurBloc(event: DragEvent, blocId: string): void {
  event.preventDefault()
  const source = glisseId.value
  if (!source) return
  const cote = coteSurvol(event, blocId)
  if (!cibleDepotValide(blocId, cote)) return
  pageDemo.value = placerBloc(pageDemo.value, source, { type: 'bloc', blocId, cote })
  finirGlisser()
}

function coteDepot(blocId: string): Cote | undefined {
  return depot.value?.blocId === blocId ? depot.value.cote : undefined
}

/* ------------------------------------------------------------- insertion */

function ouvrirSlot(cible: CibleInsertion, event: MouseEvent): void {
  const rect = (event.currentTarget as HTMLElement).getBoundingClientRect()
  slot.value = {
    cible,
    x: Math.max(8, Math.min(rect.left, window.innerWidth - 236)),
    y: Math.min(rect.bottom + 4, window.innerHeight - 60),
  }
}

function ajouter(kind: 'text' | 'figure'): void {
  const cible = slot.value?.cible
  if (!cible) return
  const bloc = kind === 'text' ? nouveauTexte() : nouvelleFigure()
  pageDemo.value = insererBloc(pageDemo.value, bloc, cible)
  slot.value = null
}

/* -------------------------------------------------------------- largeurs */

function appliquerLargeurs(rangeeId: string, poids: readonly number[]): void {
  pageDemo.value = definirRepartition(pageDemo.value, rangeeId, poids)
}

function memeRatio(rangee: { colonnes: { poids: number }[] }, poids: readonly number[]): boolean {
  return rangee.colonnes.every((colonne, index) => colonne.poids === poids[index])
}

function reinitialiser(): void {
  reinitialiserDemo()
  editionId.value = null
  glisseId.value = null
  depot.value = null
  slot.value = null
}
</script>

<template>
  <div class="proto">
    <div class="proto-bar">
      <p class="proto-hint">
        <template v-if="mode === 'rediger'">
          Rédigez le contenu. Le passage en <strong>Mise en page</strong> ouvre la maquette où l’on déplace et insère.
        </template>
        <template v-else>
          Glissez une tuile par sa poignée ; lâchez à gauche ou à droite pour créer une colonne.
          Les <strong>+</strong> ajoutent un Bloc.
        </template>
      </p>
      <div class="proto-toggle" role="group" aria-label="Mode de la Page">
        <button
          type="button"
          class="proto-toggle__bouton"
          :aria-pressed="mode === 'rediger'"
          @click="mode = 'rediger'"
        >
          Rédiger
        </button>
        <button
          type="button"
          class="proto-toggle__bouton"
          :aria-pressed="mode === 'maquette'"
          @click="mode = 'maquette'"
        >
          Mise en page
        </button>
      </div>
    </div>

    <!-- Rédiger : contenu seulement, édition et suppression par Bloc. -->
    <div v-if="mode === 'rediger'" class="proto-page">
      <div
        v-for="groupe in groupes"
        :key="groupe.encadre ?? `groupe-${groupe.items[0]!.index}`"
        class="proto-groupe"
        :class="{ 'proto-encadre': groupe.encadre }"
      >
        <p v-if="groupe.encadre" class="proto-encadre__label">Encadré</p>
        <div
          v-for="item in groupe.items"
          :key="item.rangee.id"
          class="proto-row"
          :class="{ 'proto-row--centre': item.rangee.alignement === 'centre' }"
        >
          <div
            v-for="(colonne, colonneIndex) in item.rangee.colonnes"
            :key="colonneIndex"
            class="proto-colonne"
            :style="{ flexGrow: colonne.poids, flexShrink: 1, flexBasis: '0%' }"
          >
            <div v-for="bloc in colonne.blocs" :key="bloc.id" class="proto-bloc">
              <BlocContenu
                :bloc="bloc"
                :editing="editionId === bloc.id"
                @enregistrer="enregistrer"
                @annuler="editionId = null"
              />
              <div class="proto-actions">
                <IconButton
                  v-if="bloc.kind === 'text'"
                  :icon="Pencil"
                  :label="`Modifier « ${mots(bloc)} »`"
                  @click="editionId = editionId === bloc.id ? null : bloc.id"
                />
                <IconButton
                  :icon="Trash2"
                  :label="`Supprimer « ${mots(bloc)} »`"
                  @click="supprimer(bloc)"
                />
              </div>
            </div>
          </div>
        </div>
      </div>
      <p v-if="pageDemo.rangees.length === 0" class="proto-vide">La Page est vide.</p>
    </div>

    <!-- Mise en page : maquette de tuiles. -->
    <div v-else class="proto-maquette">
      <div
        v-for="groupe in groupes"
        :key="groupe.encadre ?? `groupe-${groupe.items[0]!.index}`"
        class="proto-groupe"
        :class="{ 'proto-encadre': groupe.encadre }"
      >
        <p v-if="groupe.encadre" class="proto-encadre__label">Encadré</p>

        <div v-for="item in groupe.items" :key="item.rangee.id" class="proto-maquette__ligne">
          <div class="proto-maquette__rangee">
            <div
              v-for="(colonne, colonneIndex) in item.rangee.colonnes"
              :key="colonneIndex"
              class="proto-maquette__colonne"
              :style="{ flexGrow: colonne.poids, flexShrink: 1, flexBasis: '0%' }"
            >
              <template v-for="bloc in colonne.blocs" :key="bloc.id">
                <button
                  type="button"
                  class="proto-slot"
                  :aria-label="`Insérer un Bloc avant « ${mots(bloc)} »`"
                  title="Insérer un Bloc ici"
                  @click="ouvrirSlot({ type: 'avant-bloc', blocId: bloc.id }, $event)"
                >
                  <Plus :size="12" aria-hidden="true" />
                </button>

                <div
                  class="proto-bloc-wrap"
                  :data-depot="coteDepot(bloc.id)"
                  :data-bloc="bloc.id"
                  @dragover="survolerDepot($event, bloc.id)"
                  @dragleave="quitterDepot($event, bloc.id)"
                  @drop.stop="deposerSurBloc($event, bloc.id)"
                >
                  <div class="proto-tile" :class="{ 'proto-tile--deplace': glisseId === bloc.id }">
                    <div class="proto-tile__entete">
                      <button
                        v-if="plusieursBlocs"
                        type="button"
                        class="proto-handle proto-handle--tuile"
                        draggable="true"
                        :aria-label="`Déplacer « ${mots(bloc)} »`"
                        :title="`Déplacer « ${mots(bloc)} » (flèches haut et bas au clavier)`"
                        @dragstart="commencerGlisser(bloc.id, $event)"
                        @dragend="finirGlisser"
                        @keydown.up.prevent="deplacerDUnCran(bloc, -1)"
                        @keydown.down.prevent="deplacerDUnCran(bloc, 1)"
                      >
                        <GripVertical :size="14" aria-hidden="true" />
                      </button>
                      <span class="proto-tile__kind">{{ bloc.kind === 'text' ? 'Texte' : 'Figure' }}</span>
                    </div>
                    <p class="proto-tile__mots">{{ premiersMots(bloc, 60) }}</p>
                    <div class="proto-tile__actions">
                      <button
                        v-if="!estEncadre(pageDemo, bloc.id)"
                        type="button"
                        class="proto-bouton"
                        :aria-label="`Encadrer « ${mots(bloc)} »`"
                        @click="encadrer(bloc)"
                      >
                        Encadrer
                      </button>
                      <button
                        v-else
                        type="button"
                        class="proto-bouton"
                        :aria-label="`Retirer le cadre de « ${mots(bloc)} »`"
                        @click="retirerCadre(bloc)"
                      >
                        Retirer le cadre
                      </button>
                      <button
                        v-if="cadreAuDessus(pageDemo, bloc.id)"
                        type="button"
                        class="proto-bouton"
                        :aria-label="`Joindre « ${mots(bloc)} » à l’encadré au-dessus`"
                        @click="joindre(bloc)"
                      >
                        Joindre
                      </button>
                      <button
                        type="button"
                        class="proto-bouton proto-bouton--danger"
                        :aria-label="`Supprimer « ${mots(bloc)} »`"
                        @click="supprimer(bloc)"
                      >
                        Supprimer
                      </button>
                    </div>
                  </div>
                </div>
              </template>

              <button
                v-if="colonne.blocs.length > 0"
                type="button"
                class="proto-slot"
                :aria-label="`Insérer un Bloc après « ${mots(colonne.blocs[colonne.blocs.length - 1]!)} »`"
                title="Insérer un Bloc ici"
                @click="ouvrirSlot({ type: 'apres-bloc', blocId: colonne.blocs[colonne.blocs.length - 1]!.id }, $event)"
              >
                <Plus :size="12" aria-hidden="true" />
              </button>
              <button
                v-else
                type="button"
                class="proto-slot"
                aria-label="Ajouter un Bloc dans cette colonne"
                title="Ajouter un Bloc"
                @click="ouvrirSlot({ type: 'fin-page' }, $event)"
              >
                <Plus :size="12" aria-hidden="true" />
              </button>
            </div>
          </div>

          <div v-if="item.rangee.colonnes.length > 1" class="proto-largeurs">
            <span>Largeurs</span>
            <button
              v-for="ratio in ratiosRangee(item.rangee)"
              :key="ratio.join('-')"
              type="button"
              class="proto-largeurs__bouton"
              :aria-pressed="memeRatio(item.rangee, ratio)"
              :aria-label="`Largeurs ${ratio.join(' : ')}`"
              @click="appliquerLargeurs(item.rangee.id, ratio)"
            >
              {{ ratio.join(' : ') }}
            </button>
          </div>
        </div>
      </div>

      <p v-if="pageDemo.rangees.length === 0" class="proto-vide">La Page est vide.</p>

      <div class="proto-ajout-page">
        <button type="button" class="proto-bouton" @click="ouvrirSlot({ type: 'fin-page' }, $event)">
          <Plus :size="14" aria-hidden="true" /> Ajouter un Bloc à la fin
        </button>
      </div>
    </div>

    <button
      v-if="slot"
      type="button"
      class="proto-menu__fond"
      aria-label="Fermer le menu d’ajout"
      @click="slot = null"
    />
    <div
      v-if="slot"
      class="proto-menu proto-menu--flottant"
      role="group"
      aria-label="Ajouter un Bloc"
      :style="{ left: `${slot.x}px`, top: `${slot.y}px` }"
    >
      <span class="proto-menu__titre">Ajouter</span>
      <button type="button" class="proto-bouton" @click="ajouter('text')">Texte</button>
      <button type="button" class="proto-bouton" @click="ajouter('figure')">Figure</button>
      <button type="button" class="proto-bouton proto-bouton--icone" aria-label="Fermer" title="Fermer" @click="slot = null">
        <X :size="14" aria-hidden="true" />
      </button>
    </div>

    <PrototypeStatePanel :page="pageDemo" @reinitialiser="reinitialiser" />
  </div>
</template>
