<script setup lang="ts">
/**
 * PROTOTYPE — jetable, branche `prototype/atelier-bloc-editing`. Jamais fusionné.
 *
 * Variante A — manipulation directe. Une poignée au survol/focus à gauche de
 * chaque Bloc ; le glisser montre un point d'insertion sur les quatre côtés ;
 * une gouttière entre colonnes aimante les largeurs aux ratios du modèle.
 */
import { Frame, GripVertical, Link2, Pencil, Plus, Trash2, X } from 'lucide-vue-next'
import { computed, onBeforeUnmount, ref } from 'vue'

import IconButton from '@/atelier/IconButton.vue'
import { MAX_COLONNES, type CahierBloc } from '@/cahier/cahier'
import { blocsEnLecture, deplacerBlocDelta } from '@/cahier/layout'

import BlocContenu from './BlocContenu.vue'
import PrototypeStatePanel from './PrototypeStatePanel.vue'
import { nouveauTexte, nouvelleFigure, pageDemo, reinitialiserDemo } from './demo'
import {
  cadreAuDessus, coteDepuisPosition, definirRepartition, encadrerBloc, estEncadre, grouperRangees,
  insererBloc, joindreEncadreDessus, placerBloc, premiersMots, ratioLePlusProche, ratioVoisin,
  ratiosRangee, remplacerBloc, retirerBloc, retirerEncadreBloc,
  type CibleInsertion, type Cote, type GroupeRangees,
} from './operations'

const editionId = ref<string | null>(null)
const glisseId = ref<string | null>(null)
const depot = ref<{ blocId: string; cote: Cote } | null>(null)
const ajout = ref<{ cible: CibleInsertion; x: number; y: number } | null>(null)
const gouttiereActive = ref<{ rangeeId: string; gouttiere: number; gauche: number; largeur: number } | null>(null)

const groupes = computed<GroupeRangees[]>(() => grouperRangees(pageDemo.value))
const pageVide = computed(() => pageDemo.value.rangees.length === 0)
const plusieursBlocs = computed(() => blocsEnLecture(pageDemo.value).length > 1)

function mots(bloc: CahierBloc): string {
  return premiersMots(bloc, 28)
}

function flexColonne(poids: number): Record<string, string | number> {
  return { flexGrow: poids, flexShrink: 1, flexBasis: '0%' }
}

function cleCible(cible: CibleInsertion): string {
  return JSON.stringify(cible)
}

function cleApresDernier(colonne: { blocs: CahierBloc[] }): string {
  const dernier = colonne.blocs[colonne.blocs.length - 1]
  return dernier ? cleCible({ type: 'apres-bloc', blocId: dernier.id }) : ''
}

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

function rangeeDuBloc(blocId: string) {
  return pageDemo.value.rangees.find((rangee) =>
    rangee.colonnes.some((colonne) => colonne.blocs.some((bloc) => bloc.id === blocId)))
}

function coteDepot(blocId: string): Cote | undefined {
  return depot.value?.blocId === blocId ? depot.value.cote : undefined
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

/* ------------------------------------------------------------- insertion */

function ouvrirAjout(cible: CibleInsertion, event: MouseEvent): void {
  if (ajout.value && cleCible(ajout.value.cible) === cleCible(cible)) {
    ajout.value = null
    return
  }
  const rect = (event.currentTarget as HTMLElement).getBoundingClientRect()
  ajout.value = {
    cible,
    x: Math.max(8, Math.min(rect.left, window.innerWidth - 236)),
    y: Math.min(rect.bottom + 4, window.innerHeight - 60),
  }
}

function ajouter(kind: 'text' | 'figure'): void {
  const cible = ajout.value?.cible
  if (!cible) return
  const bloc = kind === 'text' ? nouveauTexte() : nouvelleFigure()
  pageDemo.value = insererBloc(pageDemo.value, bloc, cible)
  ajout.value = null
  if (kind === 'text') editionId.value = bloc.id
}

/* -------------------------------------------------------------- largeurs */

function valeurGouttiere(rangee: { colonnes: { poids: number }[] }, gouttiere: number): number {
  const total = rangee.colonnes.reduce((somme, colonne) => somme + colonne.poids, 0)
  const avant = rangee.colonnes.slice(0, gouttiere + 1).reduce((somme, colonne) => somme + colonne.poids, 0)
  return Math.round((avant / total) * 100)
}

function debutGouttiere(event: PointerEvent, rangeeId: string, gouttiere: number): void {
  const element = event.currentTarget as HTMLElement
  const rangee = element.parentElement
  if (!rangee) return
  const rect = rangee.getBoundingClientRect()
  gouttiereActive.value = { rangeeId, gouttiere, gauche: rect.left, largeur: rect.width }
  element.setPointerCapture?.(event.pointerId)
  window.addEventListener('pointermove', surGouttiere)
  window.addEventListener('pointerup', finGouttiere, { once: true })
  window.addEventListener('pointercancel', finGouttiere, { once: true })
}

function surGouttiere(event: PointerEvent): void {
  const active = gouttiereActive.value
  if (!active || active.largeur <= 0) return
  const rangee = pageDemo.value.rangees.find((courante) => courante.id === active.rangeeId)
  if (!rangee) return
  const fraction = Math.min(1, Math.max(0, (event.clientX - active.gauche) / active.largeur))
  const ratio = ratioLePlusProche(rangee, active.gouttiere, fraction)
  if (ratio) pageDemo.value = definirRepartition(pageDemo.value, active.rangeeId, ratio)
}

function finGouttiere(): void {
  gouttiereActive.value = null
  window.removeEventListener('pointermove', surGouttiere)
  window.removeEventListener('pointerup', finGouttiere)
  window.removeEventListener('pointercancel', finGouttiere)
}

function gouttiereClavier(rangee: Parameters<typeof ratioVoisin>[0], delta: -1 | 1): void {
  const ratio = ratioVoisin(rangee, delta)
  if (ratio) pageDemo.value = definirRepartition(pageDemo.value, rangee.id, ratio)
}

function surToucheGouttiere(event: KeyboardEvent, rangee: Parameters<typeof ratioVoisin>[0]): void {
  if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return
  event.preventDefault()
  gouttiereClavier(rangee, event.key === 'ArrowLeft' ? -1 : 1)
}

function memeRatio(rangee: { colonnes: { poids: number }[] }, poids: readonly number[]): boolean {
  return rangee.colonnes.every((colonne, index) => colonne.poids === poids[index])
}

function appliquerLargeurs(rangeeId: string, poids: readonly number[]): void {
  pageDemo.value = definirRepartition(pageDemo.value, rangeeId, poids)
}

onBeforeUnmount(finGouttiere)
</script>

<template>
  <div class="proto">
    <div class="proto-bar">
      <p class="proto-hint">
        <strong>Glissez</strong> un Bloc par sa poignée. Sur un bord : insérer au-dessus ou en dessous.
        À gauche ou à droite : créer une colonne. Entre deux colonnes, tirez la gouttière.
      </p>
    </div>

    <div class="proto-page">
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
          <template v-for="(colonne, colonneIndex) in item.rangee.colonnes" :key="colonneIndex">
            <button
              v-if="colonneIndex > 0"
              type="button"
              class="proto-gutter"
              role="separator"
              aria-orientation="vertical"
              data-fleches-locales
              :aria-label="`Ajuster les largeurs de la ligne ${item.index + 1}`"
              :aria-valuenow="valeurGouttiere(item.rangee, colonneIndex - 1)"
              aria-valuemin="0"
              aria-valuemax="100"
              @pointerdown="debutGouttiere($event, item.rangee.id, colonneIndex - 1)"
              @keydown="surToucheGouttiere($event, item.rangee)"
            />

            <div class="proto-colonne" :style="flexColonne(colonne.poids)">
              <template v-for="bloc in colonne.blocs" :key="bloc.id">
                <button
                  type="button"
                  class="proto-insert"
                  :class="{ 'proto-insert--actif': ajout && cleCible(ajout.cible) === cleCible({ type: 'avant-bloc', blocId: bloc.id }) }"
                  :aria-label="`Insérer un Bloc avant « ${mots(bloc)} »`"
                  :title="`Insérer un Bloc avant « ${mots(bloc)} »`"
                  @click="ouvrirAjout({ type: 'avant-bloc', blocId: bloc.id }, $event)"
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
                  <div class="proto-bloc" :class="{ 'proto-bloc--deplace': glisseId === bloc.id }">
                    <button
                      v-if="plusieursBlocs"
                      type="button"
                      class="proto-handle"
                      draggable="true"
                      :aria-label="`Déplacer « ${mots(bloc)} »`"
                      :title="`Déplacer « ${mots(bloc)} » (flèches haut et bas au clavier)`"
                      @dragstart="commencerGlisser(bloc.id, $event)"
                      @dragend="finirGlisser"
                      @keydown.up.prevent="deplacerDUnCran(bloc, -1)"
                      @keydown.down.prevent="deplacerDUnCran(bloc, 1)"
                    >
                      <GripVertical :size="16" aria-hidden="true" />
                    </button>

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
                        v-if="!estEncadre(pageDemo, bloc.id)"
                        :icon="Frame"
                        :label="`Encadrer « ${mots(bloc)} »`"
                        @click="encadrer(bloc)"
                      />
                      <IconButton
                        v-else
                        :icon="Frame"
                        class="proto-icone--actif"
                        :label="`Retirer le cadre de « ${mots(bloc)} »`"
                        @click="retirerCadre(bloc)"
                      />
                      <IconButton
                        v-if="cadreAuDessus(pageDemo, bloc.id)"
                        :icon="Link2"
                        :label="`Joindre « ${mots(bloc)} » à l’encadré au-dessus`"
                        @click="joindre(bloc)"
                      />
                      <IconButton
                        :icon="Trash2"
                        :label="`Supprimer « ${mots(bloc)} »`"
                        @click="supprimer(bloc)"
                      />
                    </div>

                    <button
                      v-if="item.rangee.colonnes.length < MAX_COLONNES"
                      type="button"
                      class="proto-insert-cote proto-insert-cote--gauche"
                      :aria-label="`Insérer un Bloc à gauche de « ${mots(bloc)} »`"
                      :title="`Insérer à gauche de « ${mots(bloc)} »`"
                      @click="ouvrirAjout({ type: 'gauche-bloc', blocId: bloc.id }, $event)"
                    >
                      <Plus :size="12" aria-hidden="true" />
                    </button>
                    <button
                      v-if="item.rangee.colonnes.length < MAX_COLONNES"
                      type="button"
                      class="proto-insert-cote proto-insert-cote--droite"
                      :aria-label="`Insérer un Bloc à droite de « ${mots(bloc)} »`"
                      :title="`Insérer à droite de « ${mots(bloc)} »`"
                      @click="ouvrirAjout({ type: 'droite-bloc', blocId: bloc.id }, $event)"
                    >
                      <Plus :size="12" aria-hidden="true" />
                    </button>
                  </div>
                </div>
              </template>

              <button
                v-if="colonne.blocs.length > 0"
                type="button"
                class="proto-insert"
                :class="{ 'proto-insert--actif': ajout && cleApresDernier(colonne) === cleCible(ajout.cible) }"
                :aria-label="`Insérer un Bloc après « ${mots(colonne.blocs[colonne.blocs.length - 1]!)} »`"
                :title="`Insérer un Bloc après « ${mots(colonne.blocs[colonne.blocs.length - 1]!)} »`"
                @click="ouvrirAjout({ type: 'apres-bloc', blocId: colonne.blocs[colonne.blocs.length - 1]!.id }, $event)"
              >
                <Plus :size="12" aria-hidden="true" />
              </button>
              <button
                v-else
                type="button"
                class="proto-insert proto-insert--actif"
                aria-label="Ajouter un Bloc dans cette colonne"
                title="Ajouter un Bloc dans cette colonne"
                @click="ouvrirAjout({ type: 'fin-page' }, $event)"
              >
                <Plus :size="12" aria-hidden="true" />
              </button>
            </div>
          </template>

          <div v-if="item.rangee.colonnes.length > 1" class="proto-largeurs proto-largeurs--rangee">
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

      <p v-if="pageVide" class="proto-vide">La Page est vide.</p>
    </div>

    <div class="proto-ajout-page">
      <button type="button" class="proto-bouton" @click="ouvrirAjout({ type: 'fin-page' }, $event)">
        <Plus :size="14" aria-hidden="true" /> Ajouter un Bloc à la fin
      </button>
    </div>

    <button
      v-if="ajout"
      type="button"
      class="proto-menu__fond"
      aria-label="Fermer le menu d’ajout"
      @click="ajout = null"
    />
    <div
      v-if="ajout"
      class="proto-menu proto-menu--flottant"
      role="group"
      aria-label="Ajouter un Bloc"
      :style="{ left: `${ajout.x}px`, top: `${ajout.y}px` }"
    >
      <span class="proto-menu__titre">Ajouter</span>
      <button type="button" class="proto-bouton" @click="ajouter('text')">Texte</button>
      <button type="button" class="proto-bouton" @click="ajouter('figure')">Figure</button>
      <button type="button" class="proto-bouton proto-bouton--icone" aria-label="Fermer" title="Fermer" @click="ajout = null">
        <X :size="14" aria-hidden="true" />
      </button>
    </div>

    <PrototypeStatePanel :page="pageDemo" @reinitialiser="reinitialiserDemo" />
  </div>
</template>
