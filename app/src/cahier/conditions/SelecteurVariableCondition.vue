<script setup lang="ts">
/**
 * Le sélecteur de variable d'une Condition, PARTAGÉ entre le Filtre de
 * population et le panneau de Règle de Page (amendement ADR-0059 du
 * 2026-12-28) : recherche, attributs de référence, Cellules groupées par
 * Thème, coordonnées. Il ne commit rien lui-même : il rend le choix à
 * l'éditeur parent (qui décide de la condition créée — libre/inerte pour le
 * Filtre, défaut du registre pour la Règle). Les kinds sans variable publiée
 * (ex. Niveau) s'offrent en entrées supplémentaires génériques
 * (`kindsSupplementaires`, jamais écrits en dur ici : le registre des
 * Conditions reste la source des kinds d'une Règle).
 */
import { computed, nextTick, onMounted, ref } from 'vue'

import { celluleCoordinateLabel, celluleTexte } from '@/atelier/celluleLabels'
import {
  EVALUATION_CHARGEMENT_LABEL, FIGURE_CHOISIR_LABEL, FIGURE_FILTRE_CHOISIR_VARIABLE_LABEL, FIGURE_FILTRE_VARIABLES_LABEL,
  FIGURE_FILTRE_VARIABLE_INDISPONIBLE_LABEL, FIGURE_RECHERCHER_INDICATEUR_LABEL, FIGURE_RETENTER_LABEL,
} from '@/cahier/content'
import { NOMS_THEMES } from '@/fiche/onglets'
import { THEMES_CANONIQUES, type Territoire } from '@/payload/types'

import type { FigureDiscoveryResource } from '../figure/discovery'
import { ATTRIBUTS_REFERENCE, categoriesReference } from '../figure/referencesCouleur'
import { matchesText } from '../figure/search'

export interface KindSupplementaire {
  id: string
  label: string
}

const props = withDefaults(defineProps<{
  discovery: readonly FigureDiscoveryResource[]
  reference: readonly Territoire[]
  kindsSupplementaires?: readonly KindSupplementaire[]
  /**
   * Intégré à une colonne qui défile déjà (le dialogue du Filtre, revue
   * propriétaire BUG 3) : aucun défilement propre, aucun recadrage au montage —
   * l'hôte décide ce qu'il montre et où va le focus. Absent : le panneau de
   * Règle de Page garde son cadre de 420 px qui défile.
   */
  integre?: boolean
  /**
   * États des métadonnées dont dépendent les options (référence territoriale
   * pour les Attributs, catalogue pour les Cellules) — revue round 7 :
   * pendant le chargement ou en échec, le sélecteur le DIT au lieu de montrer
   * silencieusement moins d'options (DESIGN, absence states). Absents (le
   * Filtre de figure ne les passe pas encore), aucun état n'est rendu.
   */
  metadonneesEnChargement?: boolean
  metadonneesEnEchec?: string | null
}>(), { kindsSupplementaires: () => [], integre: false, metadonneesEnChargement: false, metadonneesEnEchec: null })

const emit = defineEmits<{
  choisirReference: [attributKey: string]
  choisirCellule: [ressource: FigureDiscoveryResource, coordinates: Record<string, string>]
  choisirKind: [id: string]
  reessayerMetadonnees: []
}>()

const racine = ref<HTMLElement | null>(null)
const recherche = ref('')
const ressourceChoisieId = ref<string | null>(null)
const coordsChoisies = ref<Record<string, string>>({})

onMounted(() => {
  // Le sélecteur est sa propre vue du panneau de droite : retour en haut, jamais au milieu des réglages.
  if (props.integre) return
  void nextTick(() => { racine.value?.scrollIntoView?.({ block: 'start', behavior: 'auto' }) })
})

/** Les kinds supplémentaires offerts : la recherche les filtre comme les attributs. */
const kindsOfferts = computed(() => {
  const requete = recherche.value
  return props.kindsSupplementaires.filter((kind) =>
    !requete.trim() || matchesText(requete, kind.label))
})

const attributsOffers = computed(() => {
  const requete = recherche.value
  return ATTRIBUTS_REFERENCE.filter((attribut) =>
    attribut.niveaux.some((niveau) => categoriesReference(attribut, props.reference, niveau).length > 0)
    && (!requete.trim() || matchesText(requete, attribut.label)))
})

const groupesCellules = computed(() => {
  const requete = recherche.value
  const parTheme = new Map<string, FigureDiscoveryResource[]>()
  for (const ressource of props.discovery.filter((r) => r.cellule)) {
    const hay = `${ressource.label} ${ressource.resource_id.replace(/_/g, ' ')}`
    if (requete.trim() && !matchesText(requete, hay)) {
      let trouve = false
      for (const coord of ressource.cellule?.coordinates ?? []) {
        for (const valeur of coord.values) {
          if (matchesText(requete, `${valeur.label ?? ''} ${valeur.value}`)) { trouve = true; break }
        }
        if (trouve) break
      }
      if (!trouve) continue
    }
    const theme = ressource.theme_id && (THEMES_CANONIQUES as readonly string[]).includes(ressource.theme_id)
      ? ressource.theme_id : '__autres__'
    const liste = parTheme.get(theme) ?? []
    liste.push(ressource)
    parTheme.set(theme, liste)
  }
  const groupes: Array<{ id: string; label: string; items: FigureDiscoveryResource[] }> = []
  for (const theme of THEMES_CANONIQUES) {
    const items = parTheme.get(theme)
    if (items?.length) groupes.push({ id: theme, label: NOMS_THEMES[theme], items })
  }
  const autres = parTheme.get('__autres__')
  if (autres?.length) groupes.push({ id: '__autres__', label: FIGURE_FILTRE_VARIABLES_LABEL, items: autres })
  return groupes
})

const ressourceChoisie = computed(() =>
  ressourceChoisieId.value
    ? props.discovery.find((r) => r.resource_id === ressourceChoisieId.value) ?? null
    : null)

function coordsCompletes(): boolean {
  const ressource = ressourceChoisie.value
  if (!ressource) return false
  return (ressource.cellule?.coordinates ?? []).every((c) => !!coordsChoisies.value[c.name])
}
function commettreCelluleChoisie(): void {
  const ressource = ressourceChoisie.value
  if (!ressource || !coordsCompletes()) return
  emit('choisirCellule', ressource, { ...coordsChoisies.value })
}
function choisirRessource(ressource: FigureDiscoveryResource): void {
  ressourceChoisieId.value = ressource.resource_id
  const coords: Record<string, string> = {}
  for (const coord of ressource.cellule?.coordinates ?? []) {
    const defaut = ressource.cellule?.default_point?.[coord.name]
    if (defaut) coords[coord.name] = defaut
  }
  coordsChoisies.value = coords
  // Un clic sur la variable la commet sur-le-champ quand ses coordonnées sont complètes par défaut.
  commettreCelluleChoisie()
}
function surCoordonneeChoisie(nom: string, valeur: string): void {
  coordsChoisies.value = { ...coordsChoisies.value, [nom]: valeur }
  // Le dernier détail choisi commet la condition, sans bouton supplémentaire.
  commettreCelluleChoisie()
}
function libelleRessource(ressource: FigureDiscoveryResource): string {
  return celluleTexte(ressource, { resource: ressource.resource_id, coordinates: ressource.cellule?.default_point ?? {} })
    || ressource.label?.trim()
    || FIGURE_FILTRE_VARIABLE_INDISPONIBLE_LABEL
}
</script>

<template>
  <div ref="racine" class="filtre-editeur__selecteur" :class="{ 'filtre-editeur__selecteur--integre': integre }" data-filtre-selecteur>
    <p class="filtre-editeur__label">{{ FIGURE_FILTRE_CHOISIR_VARIABLE_LABEL }}</p>
    <label class="filtre-editeur__champ">
      <span>{{ FIGURE_RECHERCHER_INDICATEUR_LABEL }}</span>
      <input
        v-model="recherche" class="filtre-editeur__input" type="search" autocomplete="off"
        :placeholder="FIGURE_RECHERCHER_INDICATEUR_LABEL"
      />
    </label>
    <div v-if="kindsOfferts.length" class="filtre-editeur__references">
      <button
        v-for="kind in kindsOfferts" :key="kind.id" type="button"
        class="filtre-editeur__choix"
        :data-condition-kind="kind.id"
        @click="emit('choisirKind', kind.id)"
      >{{ kind.label }}</button>
    </div>
    <p v-if="metadonneesEnEchec" class="filtre-editeur__metadonnees" data-metadonnees-echec role="alert">
      {{ metadonneesEnEchec }}
      <button type="button" class="filtre-editeur__choix filtre-editeur__metadonnees-reessayer" data-metadonnees-reessayer @click="emit('reessayerMetadonnees')">{{ FIGURE_RETENTER_LABEL }}</button>
    </p>
    <p v-else-if="metadonneesEnChargement" class="filtre-editeur__metadonnees" data-metadonnees-chargement>{{ EVALUATION_CHARGEMENT_LABEL }}</p>
    <div v-if="attributsOffers.length" class="filtre-editeur__references">
      <button
        v-for="attribut in attributsOffers" :key="attribut.key" type="button"
        class="filtre-editeur__choix"
        :data-filtre-choix-reference="attribut.key"
        @click="emit('choisirReference', attribut.key)"
      >{{ attribut.label }}</button>
    </div>
    <div class="filtre-editeur__liste" :aria-label="FIGURE_FILTRE_VARIABLES_LABEL">
      <div v-for="groupe in groupesCellules" :key="groupe.id">
        <p class="filtre-editeur__theme">{{ groupe.label }}</p>
        <button
          v-for="ressource in groupe.items" :key="ressource.resource_id" type="button"
          class="filtre-editeur__choix"
          :data-filtre-choix-cellule="ressource.resource_id"
          :aria-pressed="ressourceChoisieId === ressource.resource_id"
          @click="choisirRessource(ressource)"
        >{{ libelleRessource(ressource) }}</button>
      </div>
    </div>
    <template v-if="ressourceChoisie">
      <div v-for="coord in (ressourceChoisie.cellule?.coordinates ?? [])" :key="coord.name" class="filtre-editeur__champ">
        <span>{{ coord.name }}</span>
        <select
          class="filtre-editeur__input" :data-filtre-coordonnee="coord.name"
          :value="coordsChoisies[coord.name] ?? ''"
          @change="surCoordonneeChoisie(coord.name, ($event.target as HTMLSelectElement).value)"
        >
          <option value="" disabled>{{ FIGURE_CHOISIR_LABEL }}</option>
          <option v-for="valeur in coord.values" :key="valeur.value" :value="valeur.value">
            {{ celluleCoordinateLabel(ressourceChoisie, coord.name, valeur.value) }}
          </option>
        </select>
      </div>
    </template>
  </div>
</template>

<style scoped>
.filtre-editeur__selecteur { display: grid; gap: 6px; padding: 8px; border: 1px solid var(--red-soft); max-height: 420px; overflow: auto; min-width: 0; }
.filtre-editeur__label { display: block; color: var(--text-secondary); font: var(--type-figure-label); letter-spacing: var(--type-figure-label-tracking); margin: 0 0 4px; }
.filtre-editeur__references { display: grid; gap: 4px; }
.filtre-editeur__metadonnees { display: grid; gap: 4px; margin: 0; font: 500 0.9rem/1.3 var(--font-body); color: var(--text-secondary); }
.filtre-editeur__metadonnees-reessayer { justify-self: start; width: auto; color: var(--red); }
.filtre-editeur__liste { display: grid; gap: 2px; }
.filtre-editeur__theme { margin: 8px 0 4px; font: 700 0.8rem/1.3 var(--font-body); color: var(--red); }
.filtre-editeur__choix { width: 100%; min-width: 0; overflow-wrap: anywhere; text-align: left; padding: 0.35rem 0.25rem; border: 0; border-bottom: 1px solid var(--red-soft); background: transparent; color: inherit; font: 500 0.9rem/1.3 var(--font-body); cursor: pointer; }
.filtre-editeur__choix:hover, .filtre-editeur__choix:focus-visible { background: color-mix(in srgb, var(--ink) 5%, transparent); outline: none; }
.filtre-editeur__choix[aria-pressed="true"] { background: color-mix(in srgb, var(--red) 8%, transparent); }
.filtre-editeur__champ { display: grid; gap: 2px; font: var(--type-figure-label); color: var(--text-secondary); min-width: 0; }
.filtre-editeur__input { box-sizing: border-box; width: 100%; min-width: 0; max-width: 100%; min-height: 2.2rem; padding: 0.4rem 0.55rem; border: 1px solid color-mix(in srgb, var(--cahier-default) 30%, transparent); background: transparent; color: inherit; font: 400 0.95rem/1.35 var(--font-body); }
/* Intégré : la colonne n'a qu'un défilement, celui du dialogue — jamais deux zones imbriquées. */
.filtre-editeur__selecteur--integre { max-height: none; overflow: visible; }
@media (max-width: 760px) {
  .filtre-editeur__selecteur { max-height: none; }
}
</style>
