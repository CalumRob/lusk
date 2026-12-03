<script setup lang="ts">
/**
 * PROTOTYPE — jetable, branche `prototype/atelier-bloc-editing`. Jamais fusionné.
 *
 * Variante B — cliquer pour placer. Aucun glisser : « Déplacer » allume toutes
 * les destinations réelles (avant, après, à gauche, à droite), un clic place le
 * Bloc, Échap annule. Les commandes sont toujours visibles et assez grandes
 * pour le toucher.
 */
import { Plus, X } from 'lucide-vue-next'
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'

import { MAX_COLONNES, type CahierBloc } from '@/cahier/cahier'

import BlocContenu from './BlocContenu.vue'
import PrototypeStatePanel from './PrototypeStatePanel.vue'
import { nouveauTexte, nouvelleFigure, pageDemo, reinitialiserDemo } from './demo'
import {
  cadreAuDessus, cibleDisponible, ciblesPlacement, definirRepartition, encadrerBloc, estEncadre,
  grouperRangees, insererBloc, joindreEncadreDessus, placerBloc, premiersMots, ratiosRangee,
  remplacerBloc, retirerBloc, retirerEncadreBloc,
  type CibleInsertion, type CiblePlacementDisponible, type Cote, type GroupeRangees,
} from './operations'

type Mode =
  | { type: 'deplacer'; blocId: string }
  | { type: 'inserer'; kind: 'text' | 'figure' }

const editionId = ref<string | null>(null)
const mode = ref<Mode | null>(null)
const choix = ref<{ x: number; y: number } | null>(null)

const groupes = computed<GroupeRangees[]>(() => grouperRangees(pageDemo.value))
const cibles = computed<CiblePlacementDisponible[]>(() =>
  mode.value?.type === 'deplacer' ? ciblesPlacement(pageDemo.value, mode.value.blocId) : [])
const insertionKind = computed<'text' | 'figure' | null>(() =>
  mode.value?.type === 'inserer' ? mode.value.kind : null)

function estEnMouvement(blocId: string): boolean {
  return mode.value?.type === 'deplacer' && mode.value.blocId === blocId
}

function peutDeplacer(blocId: string): boolean {
  return ciblesPlacement(pageDemo.value, blocId).length > 0
}

function rangeeAvecColonnes(blocId: string): boolean {
  const rangee = rangeeDuBloc(blocId)
  return Boolean(rangee && rangee.colonnes.length > 1)
}

function ratiosDuBloc(blocId: string): readonly (readonly number[])[] {
  const rangee = rangeeDuBloc(blocId)
  return rangee ? ratiosRangee(rangee) : []
}

function idRangee(blocId: string): string {
  return rangeeDuBloc(blocId)?.id ?? ''
}

function mots(bloc: CahierBloc, max = 28): string {
  return premiersMots(bloc, max)
}

function rangeeDuBloc(blocId: string) {
  return pageDemo.value.rangees.find((rangee) =>
    rangee.colonnes.some((colonne) => colonne.blocs.some((bloc) => bloc.id === blocId)))
}

function nomDuBlocEnMouvement(): string {
  if (mode.value?.type !== 'deplacer') return ''
  const cibleId = mode.value.blocId
  for (const rangee of pageDemo.value.rangees) {
    for (const colonne of rangee.colonnes) {
      const bloc = colonne.blocs.find((courant) => courant.id === cibleId)
      if (bloc) return mots(bloc, 40)
    }
  }
  return ''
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

/* ------------------------------------------------------------- insertion */

function ouvrirChoix(event: MouseEvent): void {
  if (mode.value) return
  const rect = (event.currentTarget as HTMLElement).getBoundingClientRect()
  choix.value = {
    x: Math.max(8, Math.min(rect.left, window.innerWidth - 236)),
    y: Math.min(rect.bottom + 4, window.innerHeight - 60),
  }
}

function choisir(kind: 'text' | 'figure'): void {
  choix.value = null
  mode.value = { type: 'inserer', kind }
}

function ajouter(kind: 'text' | 'figure', cible: CibleInsertion): void {
  const bloc = kind === 'text' ? nouveauTexte() : nouvelleFigure()
  pageDemo.value = insererBloc(pageDemo.value, bloc, cible)
  mode.value = null
  if (kind === 'text') editionId.value = bloc.id
}

function ajouterAuDebut(): void {
  if (mode.value?.type !== 'inserer') return
  const kind = mode.value.kind
  ajouter(kind, pageDemo.value.rangees.length === 0
    ? { type: 'fin-page' }
    : { type: 'avant-rangee', rangeeIndex: 0 })
}

function ajouterALaFin(): void {
  if (mode.value?.type !== 'inserer') return
  ajouter(mode.value.kind, { type: 'fin-page' })
}

/* ---------------------------------------------------------------- cibles */

function cibleOfferte(blocId: string, cote: Cote): boolean {
  if (mode.value?.type === 'deplacer') return cibleDisponible(cibles.value, blocId, cote)
  if (mode.value?.type !== 'inserer') return false
  if (cote === 'haut' || cote === 'bas') return true
  const rangee = rangeeDuBloc(blocId)
  return Boolean(rangee && rangee.colonnes.length < MAX_COLONNES)
}

function libelleCible(bloc: CahierBloc, cote: Cote): string {
  const position = cote === 'haut' ? 'avant' : cote === 'bas' ? 'après' : cote === 'gauche' ? 'à gauche de' : 'à droite de'
  if (mode.value?.type === 'inserer') {
    const quoi = mode.value.kind === 'text' ? 'un texte' : 'une figure'
    return `Ajouter ${quoi} ${position} « ${mots(bloc, 40)} »`
  }
  return `Placer le Bloc ${position} « ${mots(bloc, 40)} »`
}

function texteCible(cote: Cote): string {
  if (mode.value?.type === 'inserer') return 'Ajouter ici'
  return cote === 'haut' ? 'Avant' : cote === 'bas' ? 'Après' : cote === 'gauche' ? 'Gauche' : 'Droite'
}

function surCible(blocId: string, cote: Cote): void {
  if (mode.value?.type === 'deplacer') {
    pageDemo.value = placerBloc(pageDemo.value, mode.value.blocId, { type: 'bloc', blocId, cote })
    mode.value = null
    return
  }
  if (mode.value?.type !== 'inserer') return
  const cible: CibleInsertion = cote === 'haut'
    ? { type: 'avant-bloc', blocId }
    : cote === 'bas'
      ? { type: 'apres-bloc', blocId }
      : cote === 'gauche'
        ? { type: 'gauche-bloc', blocId }
        : { type: 'droite-bloc', blocId }
  ajouter(mode.value.kind, cible)
}

/* -------------------------------------------------------------- largeurs */

function appliquerLargeurs(rangeeId: string, poids: readonly number[]): void {
  pageDemo.value = definirRepartition(pageDemo.value, rangeeId, poids)
}

function memeRatio(rangee: { colonnes: { poids: number }[] } | undefined, poids: readonly number[]): boolean {
  return Boolean(rangee && rangee.colonnes.every((colonne, index) => colonne.poids === poids[index]))
}

/* --------------------------------------------------------------- clavier */

function surTouche(event: KeyboardEvent): void {
  if (event.key !== 'Escape') return
  if (choix.value) {
    choix.value = null
    return
  }
  if (mode.value) mode.value = null
}

onMounted(() => window.addEventListener('keydown', surTouche, true))
onBeforeUnmount(() => window.removeEventListener('keydown', surTouche, true))

function reinitialiser(): void {
  reinitialiserDemo()
  editionId.value = null
  mode.value = null
  choix.value = null
}
</script>

<template>
  <div class="proto">
    <div v-if="mode?.type === 'deplacer'" class="proto-banniere">
      <p>
        Nouvelle place de <strong>« {{ nomDuBlocEnMouvement() }} »</strong> : touchez une cible.
        <span class="proto-banniere__rappel">Échap annule.</span>
      </p>
      <button type="button" class="proto-bouton proto-bouton--tactile" @click="mode = null">Annuler</button>
    </div>
    <div v-else-if="mode?.type === 'inserer'" class="proto-banniere">
      <p>
        Ajouter {{ insertionKind === 'text' ? 'un texte' : 'une figure' }} : touchez « Ajouter ici ».
        <span class="proto-banniere__rappel">Échap annule.</span>
      </p>
      <div class="proto-banniere__actions">
        <button type="button" class="proto-bouton proto-bouton--tactile" @click="ajouterAuDebut">Au début</button>
        <button type="button" class="proto-bouton proto-bouton--tactile" @click="ajouterALaFin">À la fin</button>
        <button type="button" class="proto-bouton proto-bouton--tactile" @click="mode = null">Annuler</button>
      </div>
    </div>
    <div v-else class="proto-bar">
      <p class="proto-hint">
        Touchez <strong>Déplacer</strong> sur un Bloc : toutes les places possibles s’allument, un clic suffit.
        <strong>+</strong> ajoute un Bloc au même endroit.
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
          <div
            v-for="(colonne, colonneIndex) in item.rangee.colonnes"
            :key="colonneIndex"
            class="proto-colonne"
            :style="{ flexGrow: colonne.poids, flexShrink: 1, flexBasis: '0%' }"
          >
            <template v-for="(bloc, blocIndex) in colonne.blocs" :key="bloc.id">
              <div class="proto-bloc-wrap" :data-bloc="bloc.id">
                <div
                  class="proto-bloc"
                  :class="{
                    'proto-bloc--deplace': estEnMouvement(bloc.id),
                    'proto-bloc--cible': mode && !estEnMouvement(bloc.id),
                  }"
                >
                  <BlocContenu
                    :bloc="bloc"
                    :editing="editionId === bloc.id"
                    @enregistrer="enregistrer"
                    @annuler="editionId = null"
                  />

                  <div v-if="!mode" class="proto-actions proto-actions--toujours">
                    <button
                      v-if="bloc.kind === 'text'"
                      type="button"
                      class="proto-bouton proto-bouton--tactile"
                      @click="editionId = editionId === bloc.id ? null : bloc.id"
                    >
                      Modifier
                    </button>
                    <button
                      v-if="peutDeplacer(bloc.id)"
                      type="button"
                      class="proto-bouton proto-bouton--tactile"
                      :aria-label="`Déplacer « ${mots(bloc)} »`"
                      @click="mode = { type: 'deplacer', blocId: bloc.id }"
                    >
                      Déplacer
                    </button>
                    <button
                      v-if="!estEncadre(pageDemo, bloc.id)"
                      type="button"
                      class="proto-bouton proto-bouton--tactile"
                      :aria-label="`Encadrer « ${mots(bloc)} »`"
                      @click="encadrer(bloc)"
                    >
                      Encadrer
                    </button>
                    <button
                      v-else
                      type="button"
                      class="proto-bouton proto-bouton--tactile"
                      :aria-label="`Retirer le cadre de « ${mots(bloc)} »`"
                      @click="retirerCadre(bloc)"
                    >
                      Retirer le cadre
                    </button>
                    <button
                      v-if="cadreAuDessus(pageDemo, bloc.id)"
                      type="button"
                      class="proto-bouton proto-bouton--tactile"
                      :aria-label="`Joindre « ${mots(bloc)} » à l’encadré au-dessus`"
                      @click="joindre(bloc)"
                    >
                      Joindre à l’encadré au-dessus
                    </button>
                    <button
                      type="button"
                      class="proto-bouton proto-bouton--tactile proto-bouton--danger"
                      :aria-label="`Supprimer « ${mots(bloc)} »`"
                      @click="supprimer(bloc)"
                    >
                      Supprimer
                    </button>
                  </div>

                  <div
                    v-if="!mode && blocIndex === 0 && rangeeAvecColonnes(bloc.id)"
                    class="proto-largeurs"
                  >
                    <span>Largeurs</span>
                    <button
                      v-for="ratio in ratiosDuBloc(bloc.id)"
                      :key="ratio.join('-')"
                      type="button"
                      class="proto-largeurs__bouton"
                      :aria-pressed="memeRatio(rangeeDuBloc(bloc.id), ratio)"
                      :aria-label="`Largeurs ${ratio.join(' : ')} pour ce Bloc`"
                      @click="appliquerLargeurs(idRangee(bloc.id), ratio)"
                    >
                      {{ ratio.join(' : ') }}
                    </button>
                  </div>
                </div>

                <template v-if="mode">
                  <button
                    v-if="cibleOfferte(bloc.id, 'haut')"
                    type="button"
                    class="proto-cible proto-cible--haut"
                    :aria-label="libelleCible(bloc, 'haut')"
                    @click="surCible(bloc.id, 'haut')"
                  >
                    {{ texteCible('haut') }}
                  </button>
                  <button
                    v-if="cibleOfferte(bloc.id, 'bas')"
                    type="button"
                    class="proto-cible proto-cible--bas"
                    :aria-label="libelleCible(bloc, 'bas')"
                    @click="surCible(bloc.id, 'bas')"
                  >
                    {{ texteCible('bas') }}
                  </button>
                  <button
                    v-if="cibleOfferte(bloc.id, 'gauche')"
                    type="button"
                    class="proto-cible proto-cible--gauche"
                    :aria-label="libelleCible(bloc, 'gauche')"
                    @click="surCible(bloc.id, 'gauche')"
                  >
                    {{ texteCible('gauche') }}
                  </button>
                  <button
                    v-if="cibleOfferte(bloc.id, 'droite')"
                    type="button"
                    class="proto-cible proto-cible--droite"
                    :aria-label="libelleCible(bloc, 'droite')"
                    @click="surCible(bloc.id, 'droite')"
                  >
                    {{ texteCible('droite') }}
                  </button>
                </template>
              </div>
            </template>

            <button
              v-if="!mode"
              type="button"
              class="proto-insert proto-insert--actif"
              :aria-label="colonne.blocs.length > 0 ? 'Ajouter un Bloc à la fin de cette colonne' : 'Ajouter un Bloc ici'"
              title="Ajouter un Bloc"
              @click="ouvrirChoix"
            >
              <Plus :size="12" aria-hidden="true" />
            </button>
          </div>
        </div>
      </div>

      <p v-if="pageDemo.rangees.length === 0" class="proto-vide">La Page est vide.</p>
    </div>

    <div v-if="!mode" class="proto-ajout-page">
      <button type="button" class="proto-bouton" @click="ouvrirChoix">
        <Plus :size="14" aria-hidden="true" /> Ajouter un Bloc à la fin
      </button>
    </div>

    <button
      v-if="choix"
      type="button"
      class="proto-menu__fond"
      aria-label="Fermer le menu d’ajout"
      @click="choix = null"
    />
    <div
      v-if="choix"
      class="proto-menu proto-menu--flottant"
      role="group"
      aria-label="Ajouter un Bloc"
      :style="{ left: `${choix.x}px`, top: `${choix.y}px` }"
    >
      <span class="proto-menu__titre">Ajouter</span>
      <button type="button" class="proto-bouton" @click="choisir('text')">Texte</button>
      <button type="button" class="proto-bouton" @click="choisir('figure')">Figure</button>
      <button type="button" class="proto-bouton proto-bouton--icone" aria-label="Fermer" title="Fermer" @click="choix = null">
        <X :size="14" aria-hidden="true" />
      </button>
    </div>

    <PrototypeStatePanel :page="pageDemo" @reinitialiser="reinitialiser" />
  </div>
</template>
