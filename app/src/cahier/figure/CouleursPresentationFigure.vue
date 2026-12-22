<script setup lang="ts">
/**
 * Les réglages de la dimension « Couleurs » du dialogue Présentation (#1610) :
 * une rangée à la fois — Couleur du repère, Teintes (chaîne d'arrêts ou
 * ensembles catégoriels) ou Couleurs de catégorie.
 *
 * Les éditeurs sont ceux de l'ancienne section Couleurs de la boîte à outils,
 * déplacés ici sans seconde implémentation : la grille unique PresetsCouleur,
 * la barre EchelleCouleurBar, la loi des chaînes d'arrêts et les mêmes émissions
 * vers l'éditeur (setFigureMarkColor, setFigureCategoryColor, setFigureColours).
 */
import { computed, ref, watch } from 'vue'
import { ChevronDown, ChevronRight, Plus } from 'lucide-vue-next'

import {
  FIGURE_AJOUTER_ARRET_LABEL,
  FIGURE_ARRETS_MAX_LABEL,
  FIGURE_CATEGORIES_LABEL,
  FIGURE_CLASSES_INFINI_LABEL,
  FIGURE_CLASSES_NOMBRE_LABEL,
  FIGURE_COULEUR_CATEGORIE_LABEL,
  FIGURE_COULEUR_PAR_DEFAUT_LABEL,
  FIGURE_COULEUR_PERSONNALISEE_LABEL,
  FIGURE_COULEUR_REPERE_LABEL,
  FIGURE_ECHELLE_DIVERGENTE_LABEL,
  FIGURE_ECHELLE_SEQUENTIELLE_LABEL,
  FIGURE_MILIEU_LABEL,
  FIGURE_MILIEU_ETENDUE_LABEL,
  FIGURE_MILIEU_VALEUR_LABEL,
  FIGURE_MILIEU_ZERO_LABEL,
  FIGURE_PERSONNALISE_LABEL,
  FIGURE_REGLAGES_AVANCES_LABEL,
  FIGURE_RETIRER_ARRET_LABEL,
  FIGURE_TEINTE_ARRET_LABEL,
  FIGURE_TEINTE_BAS_LABEL,
  FIGURE_TEINTE_DEBUT_LABEL,
  FIGURE_TEINTE_FIN_LABEL,
  FIGURE_TEINTE_HAUT_LABEL,
  FIGURE_TEINTES_LABEL,
  FIGURE_TEINTES_PANEL_LABEL,
  FIGURE_VALEUR_SEUIL_LABEL,
} from '@/cahier/content'
import {
  CLASSES_ECHELLE,
  MAX_ARRETS_SEQUENTIELLE,
  PRESETS_PALETTES_CATEGORIELLES,
  echelleAvecArrets,
  echelleAvecKind,
  echelleEffective,
  estDivergente,
  paletteCategorielleAppliquee,
  teintesDeLaChaine,
  type PresetPaletteCategorielle,
} from '@/cahier/figure/echellesCouleur'
import { couleurAuRang, echelleNumerique } from '@/cahier/figure/grammar'
import type { ChangementCouleurs } from '@/cahier/figure/operations'
import type { CahierFigureSpec, FigureColourScaleCenter } from '@/cahier/figure/types'
import type { CleLigneCouleurs, CategorieFigureCouleur } from '@/cahier/figure/couleursPresentation'
import EchelleCouleurBar from '@/cahier/figure/EchelleCouleurBar.vue'
import PresetsCouleur from '@/atelier/PresetsCouleur.vue'

const props = withDefaults(defineProps<{
  row: CleLigneCouleurs
  spec: CahierFigureSpec
  figureMarkColor?: string | null
  figureCategories?: readonly CategorieFigureCouleur[]
  figureColourType?: 'numerique' | 'categoriel' | null
  figureColourDomain?: { min: number; max: number } | null
  /** Catégorie à déplier à l'arrivée sur la rangée des catégories (raccourci « Personnalisé… »). */
  focusCategorie?: string | null
}>(), {
  figureMarkColor: null,
  figureCategories: () => [],
  figureColourType: null,
  figureColourDomain: null,
  focusCategorie: null,
})

const emit = defineEmits<{
  setFigureMarkColor: [color: string | null]
  setFigureCategoryColor: [key: string, color: string | null]
  setFigureColours: [change: ChangementCouleurs]
  ouvrirCategorie: [key: string]
}>()

/* --------------------------------------------------- couleur du repère */

const markColorInput = computed(() => (
  typeof props.figureMarkColor === 'string' && props.figureMarkColor.startsWith('#')
    ? props.figureMarkColor
    : '#57726f'
))

/* ------------------------------------------------------------- échelle */

const figureColourScale = computed(() => props.spec.colours?.scale ?? null)
const echelle = computed(() => echelleEffective(figureColourScale.value))
const echelleDivergente = computed(() => estDivergente(echelle.value))
const echelleKind = computed(() => echelle.value.kind ?? 'sequentielle')
const categoriel = computed(() => props.figureColourType === 'categoriel')
const teintesPerso = computed(() => teintesDeLaChaine(echelle.value))
const modeleBarre = computed(() => echelleNumerique(
  props.figureColourDomain?.min ?? 0,
  props.figureColourDomain?.max ?? 1,
  echelle.value,
))
const barreCouleurs = computed(() => (categoriel.value
  ? props.figureCategories.map((categorie) => categorie.color)
  : modeleBarre.value.colors))

const arretOuvert = ref<number | null>(null)
const classesOuvert = ref(false)
const reglagesOuverts = ref(false)
const categorieOuverte = ref<string | null>(null)

watch([() => props.row, () => props.focusCategorie], ([row, focus]) => {
  arretOuvert.value = null
  classesOuvert.value = false
  reglagesOuverts.value = false
  categorieOuverte.value = row === 'categories' ? (focus ?? null) : null
})

watch(() => props.figureCategories, (categories) => {
  if (categorieOuverte.value && !categories.some((categorie) => categorie.key === categorieOuverte.value)) {
    categorieOuverte.value = null
  }
})

const couleurCategorieOuverte = computed(() => (
  props.figureCategories.find((categorie) => categorie.key === categorieOuverte.value)?.color ?? null
))

function choisirCouleurRepere(hex: string): void {
  emit('setFigureMarkColor', hex)
}

function changerEchelle(scale: ChangementCouleurs['scale'], categories: ChangementCouleurs['categories'] = null): void {
  emit('setFigureColours', { scale, categories })
}

/** Séquentielle ↔ divergente (#1391) : premier/dernier arrêts conservés, centre gris chaud inséré ou retiré. */
function changerKind(kind: 'sequentielle' | 'divergente'): void {
  if (kind === echelleKind.value) return
  arretOuvert.value = null
  changerEchelle(echelleAvecKind(kind, echelle.value))
}

/** Un arrêt de plus, inséré avant « Fin » au mélange de ses voisins, grille ouverte dessus. */
function ajouterArret(): void {
  const colors = [...teintesPerso.value]
  if (echelleDivergente.value || colors.length >= MAX_ARRETS_SEQUENTIELLE) return
  const position = ((colors.length - 2) / (colors.length - 1) + 1) / 2
  const milieu = couleurAuRang(colors, 0.5, position, 'sequentielle')
  const next = [...colors.slice(0, -1), milieu, colors[colors.length - 1]!]
  arretOuvert.value = next.length - 2
  changerEchelle(echelleAvecArrets(next, 'sequentielle', echelle.value))
}

/** Un arrêt médian retiré (jamais Début ni Fin, jamais le centre d'une divergente). */
function retirerArret(index: number): void {
  const colors = teintesPerso.value.filter((_, i) => i !== index)
  arretOuvert.value = null
  changerEchelle(echelleAvecArrets(colors, echelleKind.value, echelle.value))
}

function basculerArret(index: number): void {
  arretOuvert.value = arretOuvert.value === index ? null : index
}

function choisirClasses(classes: number): void {
  classesOuvert.value = false
  changerEchelle({ ...echelle.value, mode: 'classes', classes: classes as 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10 })
}

function choisirMode(mode: 'classes' | 'continu'): void {
  classesOuvert.value = false
  changerEchelle({ ...echelle.value, mode })
}

function choisirCentre(kind: 'milieu' | 'zero' | 'value', value?: number): void {
  const center = kind === 'value'
    ? { kind, value: Number.isFinite(value as number) ? (value as number) : 0 }
    : { kind }
  changerEchelle({ ...echelle.value, center })
}

function onCentreValeur(ev: Event): void {
  const v = Number((ev.target as HTMLInputElement).value)
  if (Number.isFinite(v)) choisirCentre('value', v)
}

function setTeinte(index: number, color: string): void {
  const colors = [...teintesPerso.value]
  colors[index] = color
  changerEchelle(echelleAvecArrets(colors, echelleKind.value, echelle.value))
}

/** L'ensemble catégoriel actuellement appliqué aux catégories : sa rangée est ceinturée. */
function paletteSelectionnee(preset: PresetPaletteCategorielle): boolean {
  return paletteCategorielleAppliquee(props.figureCategories)?.id === preset.id
}

function choisirPalette(presetId: string): void {
  const preset = PRESETS_PALETTES_CATEGORIELLES.find((p) => p.id === presetId)
  const categories = props.figureCategories
  if (!preset || !categories.length) return
  const categoriesColors: Record<string, string> = {}
  categories.forEach((categorie, index) => {
    categoriesColors[categorie.key] = preset.colors[index % preset.colors.length]!
  })
  changerEchelle(null, categoriesColors)
}

/** « Personnalisé… » d'une Couleur catégorielle : déplie la 1re catégorie dans sa rangée. */
function ouvrirPersonnaliseCategoriel(): void {
  const premiere = props.figureCategories[0]
  if (premiere) emit('ouvrirCategorie', premiere.key)
}

function teinteHex(color: string | undefined, fallback: string): string {
  return typeof color === 'string' && /^#[0-9a-f]{6}$/i.test(color) ? color : fallback
}

function libelleTeinte(index: number): string {
  if (echelleDivergente.value) {
    return [FIGURE_TEINTE_BAS_LABEL, FIGURE_MILIEU_LABEL, FIGURE_TEINTE_HAUT_LABEL][index] ?? ''
  }
  if (index === 0) return FIGURE_TEINTE_DEBUT_LABEL
  if (index === teintesPerso.value.length - 1) return FIGURE_TEINTE_FIN_LABEL
  return FIGURE_TEINTE_ARRET_LABEL
}

const centre = computed<FigureColourScaleCenter>(() => echelle.value.center ?? { kind: 'milieu' })
const valeurCentre = computed(() => (centre.value.kind === 'value' ? centre.value.value : 0))

/* ------------------------------------------------ couleurs de catégorie */

function basculerCategorie(key: string): void {
  categorieOuverte.value = categorieOuverte.value === key ? null : key
}

function choisirCouleurCategorie(hex: string): void {
  const key = categorieOuverte.value
  if (!key) return
  emit('setFigureCategoryColor', key, hex)
  categorieOuverte.value = null
}

function defautCategorie(): void {
  const key = categorieOuverte.value
  if (!key) return
  emit('setFigureCategoryColor', key, null)
  categorieOuverte.value = null
}

function couleurCategoriePersonnalisee(value: string): void {
  const key = categorieOuverte.value
  if (!key) return
  emit('setFigureCategoryColor', key, value)
}
</script>

<template>
  <div class="couleurs-presentation" :data-couleurs-reglages="props.row">
    <template v-if="props.row === 'mark'">
      <div class="couleurs-presentation__groupe" role="group" :aria-label="FIGURE_COULEUR_REPERE_LABEL">
        <PresetsCouleur :selection="props.figureMarkColor" @choisir="choisirCouleurRepere" />
        <div class="ed-panel__actions">
          <button
            type="button"
            class="ed-btn ed-btn--text"
            data-couleur-defaut
            @mousedown.prevent
            @click="emit('setFigureMarkColor', null)"
          >{{ FIGURE_COULEUR_PAR_DEFAUT_LABEL }}</button>
          <label class="ed-custom-color">{{ FIGURE_COULEUR_PERSONNALISEE_LABEL }} <input type="color" :value="markColorInput" @change="emit('setFigureMarkColor', ($event.target as HTMLInputElement).value)" /></label>
        </div>
      </div>
    </template>

    <template v-else-if="props.row === 'teintes'">
      <div class="ed-field">
        <span class="ed-panel__label">{{ FIGURE_TEINTES_LABEL }}</span>
        <div class="ed-scale__barre" :aria-label="FIGURE_TEINTES_LABEL" data-echelle-barre>
          <EchelleCouleurBar :colors="barreCouleurs" :mode="echelle.mode" compact />
        </div>
      </div>

      <div class="ed-scale" role="group" :aria-label="FIGURE_TEINTES_PANEL_LABEL">
        <template v-if="!categoriel">
          <div class="ed-segmented" role="group" :aria-label="FIGURE_TEINTES_LABEL">
            <button type="button" class="ed-btn ed-btn--text" data-echelle-kind="sequentielle" :aria-pressed="echelleKind === 'sequentielle'" @mousedown.prevent @click="changerKind('sequentielle')">{{ FIGURE_ECHELLE_SEQUENTIELLE_LABEL }}</button>
            <button type="button" class="ed-btn ed-btn--text" data-echelle-kind="divergente" :aria-pressed="echelleKind === 'divergente'" @mousedown.prevent @click="changerKind('divergente')">{{ FIGURE_ECHELLE_DIVERGENTE_LABEL }}</button>
          </div>

          <div class="ed-arrets">
            <div v-for="(teinte, index) in teintesPerso" :key="index" class="ed-arret">
              <div class="ed-arret__rang">
                <button
                  type="button"
                  class="ed-btn ed-btn--text ed-arret__stop"
                  :data-arret="index"
                  :aria-expanded="arretOuvert === index"
                  :title="`${libelleTeinte(index)} — ${teinte}`"
                  :aria-label="`${libelleTeinte(index)} — ${teinte}`"
                  @mousedown.prevent
                  @click="basculerArret(index)"
                >
                  {{ libelleTeinte(index) }} <span class="ed-swatch ed-swatch--inline" :style="{ background: teinte }"></span>
                </button>
                <button
                  v-if="!echelleDivergente && index > 0 && index < teintesPerso.length - 1"
                  type="button"
                  class="ed-btn ed-btn--text ed-arret__retirer"
                  :data-retirer-arret="index"
                  :aria-label="`${FIGURE_RETIRER_ARRET_LABEL} : ${libelleTeinte(index)}`"
                  :title="FIGURE_RETIRER_ARRET_LABEL"
                  @mousedown.prevent
                  @click="retirerArret(index)"
                >×</button>
              </div>
              <div v-if="arretOuvert === index" class="ed-atomes" role="group" :aria-label="libelleTeinte(index)">
                <PresetsCouleur :selection="teinte" @choisir="(hex) => setTeinte(index, hex)" />
                <div class="ed-atomes__personnalise-rang">
                  <label class="ed-custom-color ed-atomes__personnalise" :title="FIGURE_PERSONNALISE_LABEL">{{ FIGURE_PERSONNALISE_LABEL }}<input type="color" :value="teinteHex(teinte, '#f2efe9')" @change="setTeinte(index, ($event.target as HTMLInputElement).value)" /></label>
                </div>
              </div>
            </div>
          </div>
          <button
            v-if="!echelleDivergente"
            type="button"
            class="ed-btn ed-btn--text ed-arret__ajouter"
            data-ajouter-arret
            :disabled="teintesPerso.length >= MAX_ARRETS_SEQUENTIELLE"
            :title="teintesPerso.length >= MAX_ARRETS_SEQUENTIELLE ? FIGURE_ARRETS_MAX_LABEL : undefined"
            @mousedown.prevent
            @click="ajouterArret"
          ><Plus :size="16" aria-hidden="true" />{{ FIGURE_AJOUTER_ARRET_LABEL }}</button>

          <div class="ed-field">
            <div class="ed-classes__rang">
              <span class="ed-panel__label">{{ FIGURE_CLASSES_NOMBRE_LABEL }}</span>
              <button
                type="button"
                class="ed-btn ed-btn--text ed-classes__bouton"
                data-classes-bouton
                :aria-haspopup="true"
                :aria-expanded="classesOuvert"
                :aria-label="FIGURE_CLASSES_NOMBRE_LABEL"
                :title="FIGURE_CLASSES_NOMBRE_LABEL"
                @mousedown.prevent
                @click="classesOuvert = !classesOuvert"
              >
                {{ echelle.mode === 'continu' ? FIGURE_CLASSES_INFINI_LABEL : echelle.classes }}
                <component :is="classesOuvert ? ChevronDown : ChevronRight" :size="14" aria-hidden="true" />
              </button>
            </div>
            <div v-if="classesOuvert" class="ed-panel ed-panel--classes" role="group" :aria-label="FIGURE_CLASSES_NOMBRE_LABEL" data-classes-options>
              <div class="ed-size-grid">
                <button v-for="n in CLASSES_ECHELLE" :key="n" type="button" class="ed-btn ed-btn--text" :data-classes-option="n" :aria-pressed="echelle.mode === 'classes' && echelle.classes === n" :aria-label="`${FIGURE_CLASSES_NOMBRE_LABEL} : ${n}`" @mousedown.prevent @click="choisirClasses(n)">{{ n }}</button>
                <button type="button" class="ed-btn ed-btn--text" data-classes-option="infini" :aria-pressed="echelle.mode === 'continu'" :aria-label="FIGURE_CLASSES_INFINI_LABEL" :title="FIGURE_CLASSES_INFINI_LABEL" @mousedown.prevent @click="choisirMode('continu')">{{ FIGURE_CLASSES_INFINI_LABEL }}</button>
              </div>
            </div>
          </div>

          <div v-if="echelleDivergente" class="ed-field">
            <button type="button" class="ed-btn ed-btn--text ed-reglages" :aria-expanded="reglagesOuverts" @mousedown.prevent @click="reglagesOuverts = !reglagesOuverts">
              <component :is="reglagesOuverts ? ChevronDown : ChevronRight" :size="14" aria-hidden="true" />
              {{ FIGURE_REGLAGES_AVANCES_LABEL }}
            </button>
            <template v-if="reglagesOuverts">
              <span class="ed-panel__label">{{ FIGURE_MILIEU_LABEL }}</span>
              <div class="ed-segmented ed-segmented--three">
                <button type="button" class="ed-btn ed-btn--text" :aria-pressed="centre.kind === 'milieu'" @mousedown.prevent @click="choisirCentre('milieu')">{{ FIGURE_MILIEU_ETENDUE_LABEL }}</button>
                <button type="button" class="ed-btn ed-btn--text" :aria-pressed="centre.kind === 'zero'" @mousedown.prevent @click="choisirCentre('zero')">{{ FIGURE_MILIEU_ZERO_LABEL }}</button>
                <button type="button" class="ed-btn ed-btn--text" :aria-pressed="centre.kind === 'value'" @mousedown.prevent @click="choisirCentre('value', valeurCentre)">{{ FIGURE_MILIEU_VALEUR_LABEL }}</button>
              </div>
              <label v-if="centre.kind === 'value'" class="ed-field">
                <span class="ed-panel__label">{{ FIGURE_VALEUR_SEUIL_LABEL }}</span>
                <input class="ed-field__input" type="number" step="any" :value="valeurCentre" @change="onCentreValeur" />
              </label>
            </template>
          </div>
        </template>

        <template v-else>
          <div class="ed-presets ed-presets--strips">
            <button
              v-for="palette in PRESETS_PALETTES_CATEGORIELLES"
              :key="palette.id"
              type="button"
              class="ed-preset ed-preset--strip"
              :data-palette-categorielle="palette.id"
              :title="`${palette.label} — ${palette.colors.join(' ')}`"
              :aria-label="palette.label"
              :aria-pressed="paletteSelectionnee(palette)"
              @mousedown.prevent
              @click="choisirPalette(palette.id)"
            >
              <EchelleCouleurBar :colors="palette.colors" compact />
            </button>
          </div>
          <button
            type="button"
            class="ed-preset ed-preset--custom"
            data-personnalise-categoriel
            @mousedown.prevent
            @click="ouvrirPersonnaliseCategoriel()"
          >{{ FIGURE_PERSONNALISE_LABEL }}</button>
        </template>
      </div>
    </template>

    <template v-else-if="props.row === 'categories'">
      <div class="ed-field">
        <span class="ed-panel__label">{{ FIGURE_CATEGORIES_LABEL }}</span>
        <div class="ed-group ed-group--categories" :aria-label="FIGURE_CATEGORIES_LABEL">
          <button
            v-for="cat in props.figureCategories"
            :key="cat.key"
            type="button"
            class="ed-btn ed-btn--text ed-btn--category"
            :data-categorie="cat.key"
            :title="`${cat.label} — ${cat.color}`"
            :aria-label="`${cat.label} — ${cat.color}`"
            :aria-pressed="categorieOuverte === cat.key"
            @mousedown.prevent
            @click="basculerCategorie(cat.key)"
          >
            <span class="ed-swatch ed-swatch--inline" :style="{ background: cat.color }"></span>
            <span>{{ cat.label }}</span>
          </button>
        </div>
        <div v-if="categorieOuverte" class="ed-panel ed-panel--colors ed-panel--compact" role="group" :aria-label="FIGURE_COULEUR_CATEGORIE_LABEL" data-couleur-categorie>
          <PresetsCouleur :selection="couleurCategorieOuverte" @choisir="choisirCouleurCategorie" />
          <div class="ed-panel__actions">
            <button type="button" class="ed-btn ed-btn--text" data-categorie-defaut @mousedown.prevent @click="defautCategorie">{{ FIGURE_COULEUR_PAR_DEFAUT_LABEL }}</button>
            <label class="ed-custom-color">{{ FIGURE_COULEUR_PERSONNALISEE_LABEL }} <input type="color" :value="couleurCategorieOuverte ?? '#57726f'" @change="couleurCategoriePersonnalisee(($event.target as HTMLInputElement).value)" /></label>
          </div>
        </div>
      </div>
    </template>
  </div>
</template>

<style scoped>
.couleurs-presentation { display: grid; gap: 8px; min-width: 0; width: 100%; }
.couleurs-presentation__groupe { display: grid; gap: 8px; min-width: 0; width: 100%; }
.ed-btn { min-height: 32px; min-width: 32px; padding: 0 6px; display: inline-flex; align-items: center; justify-content: center; gap: 4px; border: 1px solid transparent; background: transparent; color: inherit; cursor: pointer; font: inherit; font-size: 13px; position: relative; }
.ed-btn:hover { background: color-mix(in srgb, var(--editorial-ink, #000) 6%, transparent); }
.ed-btn[aria-pressed="true"] { background: color-mix(in srgb, var(--accent-primary, #b3261e) 12%, transparent); border-color: color-mix(in srgb, var(--accent-primary, #b3261e) 30%, transparent); }
.ed-btn:disabled { opacity: 0.45; cursor: default; }
.ed-btn--text { min-width: auto; padding: 0 8px; }
.ed-panel { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; padding: 8px 0 0; border-top: 1px solid color-mix(in srgb, var(--editorial-page-border-color, #ddd) 60%, transparent); }
.ed-panel__label { font-size: 12px; font-weight: 700; color: var(--editorial-muted, var(--muted, #666)); }
.ed-panel--colors { align-items: flex-start; }
.ed-panel__actions { display: inline-flex; flex-wrap: wrap; align-items: center; gap: 8px; }
.ed-panel--compact { gap: 4px; }
.ed-panel--compact .ed-panel__actions { gap: 4px; }
.ed-panel--compact .ed-custom-color input[type="color"] { width: 22px; height: 22px; }
.ed-custom-color { display: inline-flex; align-items: center; gap: 6px; font-size: 13px; }
.ed-custom-color input[type="color"] { width: 28px; height: 28px; padding: 0; border: 1px solid var(--editorial-page-border-color, #ddd); background: transparent; }
.ed-swatch { width: 22px; height: 22px; border: 1px solid var(--editorial-page-border-color, #ddd); padding: 0; background: transparent; }
.ed-swatch--inline { display: inline-block; width: 14px; height: 14px; vertical-align: middle; }
.ed-field { display: grid; gap: 4px; min-width: 0; }
.ed-field__input { width: 64px; min-height: 32px; border: 1px solid var(--editorial-page-border-color, #ddd); background: transparent; color: inherit; font: inherit; font-size: 13px; padding: 0 4px; box-sizing: border-box; }
.ed-segmented { display: grid; grid-auto-flow: column; grid-auto-columns: minmax(0, 1fr); gap: 2px; min-width: 0; }
.ed-segmented .ed-btn { min-width: 0; padding: 0 4px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: 12px; }
.ed-segmented--three { grid-auto-columns: auto; }
.ed-segmented--three .ed-btn { padding: 0 2px; font-size: 11px; letter-spacing: -0.01em; }
.ed-scale { display: grid; gap: 8px; min-width: 0; width: 100%; }
.ed-scale__barre { display: block; width: 100%; padding: 4px; border: 1px solid var(--editorial-page-border-color, #ddd); background: transparent; }
.ed-arrets { display: grid; gap: 4px; width: 100%; min-width: 0; }
.ed-arret { display: grid; gap: 4px; min-width: 0; }
.ed-arret__rang { display: flex; align-items: center; gap: 4px; }
.ed-arret__stop { justify-content: flex-start; }
.ed-arret__stop[aria-expanded="true"] { background: color-mix(in srgb, var(--accent-primary, #b3261e) 12%, transparent); border-color: color-mix(in srgb, var(--accent-primary, #b3261e) 30%, transparent); }
.ed-arret__retirer { color: var(--editorial-muted, var(--muted, #666)); }
.ed-arret__ajouter { width: 100%; justify-content: flex-start; gap: 6px; border: 1px solid var(--editorial-page-border-color, #ddd); margin-top: 2px; }
.ed-atomes { display: grid; gap: 6px; width: 100%; min-width: 0; box-sizing: border-box; padding: 6px; border: 1px solid var(--editorial-page-border-color, #ddd); }
.ed-atomes__personnalise-rang { display: flex; justify-content: flex-end; padding-top: 2px; }
.ed-atomes__personnalise { font-size: 11px; }
.ed-atomes__personnalise input[type="color"] { width: 24px; height: 24px; }
.ed-classes__rang { display: flex; align-items: center; gap: 8px; }
.ed-classes__bouton { border: 1px solid var(--editorial-page-border-color, #ddd); min-width: 52px; justify-content: space-between; }
.ed-panel--classes { width: 100%; }
.ed-size-grid { display: grid; grid-template-columns: repeat(5, minmax(0, 1fr)); gap: 4px; width: 100%; }
.ed-size-grid .ed-btn { min-width: 0; padding: 0 2px; font-size: 11px; line-height: 1.2; }
.ed-reglages { justify-self: start; gap: 4px; }
.ed-presets { display: grid; grid-template-columns: repeat(auto-fill, minmax(150px, 1fr)); gap: 6px; width: 100%; }
.ed-presets--strips { grid-template-columns: minmax(0, 1fr); }
.ed-preset { display: grid; gap: 3px; padding: 4px 6px; border: 1px solid var(--editorial-page-border-color, #ddd); background: transparent; color: inherit; font: inherit; font-size: 12px; text-align: left; cursor: pointer; min-width: 0; }
.ed-preset[aria-pressed="true"] { border-color: var(--accent-primary, #b3261e); outline: 1px solid var(--accent-primary, #b3261e); }
.ed-preset:hover { background: color-mix(in srgb, var(--editorial-ink, #000) 5%, transparent); }
.ed-preset--strip { padding: 6px; }
.ed-preset--custom { flex: 1 1 100%; width: 100%; min-width: 0; }
.ed-group { display: inline-flex; flex-wrap: wrap; align-items: center; gap: 4px; }
.ed-group--categories { gap: 4px; }
</style>
