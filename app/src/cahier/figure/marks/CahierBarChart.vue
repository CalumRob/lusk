<script setup lang="ts">
/**
 * Le dessin d'une Figure de Barres (#1369), partagé par Modifier et Aperçu.
 *
 * Barres verticales (Colonnes) ou horizontales (Lignes), piles ordonnées,
 * repère en pointillés, échelle 0–100 % sur fond pâle. Une barre sans valeur
 * garde sa place et son nom, marquée « non disponible » : jamais un zéro.
 * Légende des segments, « non disponible » compris.
 *
 * Pur rendu du modèle composé : aucune lecture, aucun fait, aucune règle de
 * composition ici.
 */
import { computed } from 'vue'

import { FIGURE_BARRES_NON_DISPONIBLE_LABEL } from '@/cahier/content'
import type { FigureBarsModel } from '@/cahier/figure/barres/types'
import type { HauteurFigure } from '@/cahier/document'

const props = withDefaults(defineProps<{
  bars: FigureBarsModel
  title?: string
  height?: HauteurFigure
  /** « modele » : l'atelier (Modèle) ; « lecteur » : le Cahier du lecteur. */
  mode?: 'modele' | 'lecteur'
  loading?: boolean
  showLegend?: boolean
}>(), {
  title: '',
  height: 'normal',
  mode: 'lecteur',
  loading: false,
  showLegend: true,
})

const LARGEUR = 640
const HAUTEURS: Record<HauteurFigure, number> = { compact: 240, normal: 320, tall: 440 }
const HAUTEUR = computed(() => HAUTEURS[props.height])

const horizontale = computed(() => props.bars.orientation === 'lignes')

const marges = computed(() => (horizontale.value
  ? { haut: 16, droite: 64, bas: 30, gauche: 148 }
  : { haut: 24, droite: 18, bas: 64, gauche: 54 }))

const zone = computed(() => ({
  largeur: LARGEUR - marges.value.gauche - marges.value.droite,
  hauteur: HAUTEUR.value - marges.value.haut - marges.value.bas,
}))

const minimum = computed(() => props.bars.minimum)
const maximum = computed(() => Math.max(props.bars.maximum, props.bars.minimum + 1e-9))

const nombre = new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 1 })
function format(valeur: number): string {
  return nombre.format(valeur)
}

function positionValeur(valeur: number): number {
  const t = (valeur - minimum.value) / (maximum.value - minimum.value)
  const borne = Math.max(0, Math.min(1, t))
  if (horizontale.value) return marges.value.gauche + borne * zone.value.largeur
  return marges.value.haut + (1 - borne) * zone.value.hauteur
}

const base = computed(() => positionValeur(Math.max(0, minimum.value)))

const creneau = computed(() => {
  const n = Math.max(1, props.bars.bars.length)
  return (horizontale.value ? zone.value.hauteur : zone.value.largeur) / n
})

const epaisseur = computed(() => Math.min(horizontale.value ? 26 : 48, creneau.value * 0.56))

function centreCreneau(index: number): number {
  const depart = horizontale.value ? marges.value.haut : marges.value.gauche
  return depart + creneau.value * (index + 0.5)
}

/** Un libellé coupé pour le dessin ; le texte complet reste dans un `<title>`. */
function couper(texte: string, max: number): string {
  if (texte.length <= max) return texte
  return `${texte.slice(0, Math.max(1, max - 1)).trimEnd()}…`
}

const libelleMax = computed(() => (horizontale.value ? 24 : Math.max(8, Math.floor(creneau.value / 7))))

interface Rectangle {
  key: string
  x: number
  y: number
  width: number
  height: number
  fill: string
}

/** Les rectangles d'une barre : la pile, du premier segment au sommet. */
function rectangles(index: number): Rectangle[] {
  const barre = props.bars.bars[index]
  if (!barre) return []
  const centre = centreCreneau(index)
  let cumul = 0
  const out: Rectangle[] = []
  for (const segment of barre.segments) {
    if (segment.value === null) continue
    const bas = positionValeur(cumul)
    cumul += segment.value
    const haut = positionValeur(cumul)
    if (horizontale.value) {
      out.push({ key: segment.key, x: Math.min(bas, haut), y: centre - epaisseur.value / 2,
        width: Math.abs(haut - bas), height: epaisseur.value, fill: segment.fill })
    } else {
      out.push({ key: segment.key, x: centre - epaisseur.value / 2, y: Math.min(bas, haut),
        width: epaisseur.value, height: Math.abs(bas - haut), fill: segment.fill })
    }
  }
  return out
}

/** Le libellé de valeur d'une barre : son total, ou rien (jamais zéro). */
function etiquetteValeur(index: number): string {
  const barre = props.bars.bars[index]
  return barre && barre.total !== null ? format(barre.total) : ''
}

const rienAAfficher = computed(() => props.bars.bars.length === 0 || props.bars.toutesIndisponibles)
const absentAuModele = computed(() => rienAAfficher.value && props.mode === 'modele')

const description = computed(() => {
  const parties = [props.title || 'Figure', `${props.bars.bars.length} barre${props.bars.bars.length > 1 ? 's' : ''}`]
  if (props.bars.unit) parties.push(`unité ${props.bars.unit}`)
  if (props.bars.toutesIndisponibles) parties.push(FIGURE_BARRES_NON_DISPONIBLE_LABEL)
  return parties.join(' · ')
})

const legende = computed(() => props.bars.legend)
</script>

<template>
  <div
    v-if="!absentAuModele"
    class="cahier-barres"
    :data-orientation="bars.orientation"
    :data-echelle-pourcent="bars.percentScale ? '' : undefined"
    :data-chargement="loading ? '' : undefined"
  >
    <p v-if="rienAAfficher" class="cahier-barres__vide" role="status">
      {{ loading ? 'Chargement des valeurs…' : (bars.emptyText ?? FIGURE_BARRES_NON_DISPONIBLE_LABEL) }}
    </p>
    <svg
      v-else
      class="cahier-barres__svg"
      :viewBox="`0 0 ${LARGEUR} ${HAUTEUR}`"
      preserveAspectRatio="xMidYMid meet"
      role="img"
      :aria-label="description"
    >
      <!-- Échelle 0–100 % : le fond pâle porte l'étendue complète. -->
      <rect
        v-if="bars.percentScale"
        class="cahier-barres__piste"
        :data-piste="100"
        :x="horizontale ? positionValeur(0) : marges.gauche"
        :y="horizontale ? marges.haut : positionValeur(100)"
        :width="horizontale ? positionValeur(100) - positionValeur(0) : zone.largeur"
        :height="horizontale ? zone.hauteur : positionValeur(0) - positionValeur(100)"
      />

      <g class="cahier-barres__grille" aria-hidden="true">
        <template v-for="tick in bars.ticks" :key="`t-${tick}`">
          <line
            v-if="horizontale"
            :x1="positionValeur(tick)" :x2="positionValeur(tick)"
            :y1="marges.haut" :y2="marges.haut + zone.hauteur"
          />
          <line
            v-else
            :x1="marges.gauche" :x2="marges.gauche + zone.largeur"
            :y1="positionValeur(tick)" :y2="positionValeur(tick)"
          />
          <text
            v-if="horizontale"
            class="cahier-barres__tick"
            :x="positionValeur(tick)"
            :y="marges.haut + zone.hauteur + 18"
            text-anchor="middle"
          >{{ format(tick) }}</text>
          <text
            v-else
            class="cahier-barres__tick"
            :x="marges.gauche - 8"
            :y="positionValeur(tick) + 4"
            text-anchor="end"
          >{{ format(tick) }}</text>
        </template>
        <line
          class="cahier-barres__axe"
          v-if="horizontale"
          :x1="base" :x2="base" :y1="marges.haut" :y2="marges.haut + zone.hauteur"
        />
        <line
          class="cahier-barres__axe"
          v-else
          :x1="marges.gauche" :x2="marges.gauche + zone.largeur" :y1="base" :y2="base"
        />
      </g>

      <!-- Repère : une ligne en pointillés et son court libellé. -->
      <g v-if="bars.repere" class="cahier-barres__repere" aria-hidden="true">
        <line
          v-if="horizontale"
          :x1="positionValeur(bars.repere.value)" :x2="positionValeur(bars.repere.value)"
          :y1="marges.haut" :y2="marges.haut + zone.hauteur"
        />
        <line
          v-else
          :x1="marges.gauche" :x2="marges.gauche + zone.largeur"
          :y1="positionValeur(bars.repere.value)" :y2="positionValeur(bars.repere.value)"
        />
        <text
          v-if="horizontale"
          :x="positionValeur(bars.repere.value)"
          :y="marges.haut - 4"
          text-anchor="middle"
        >{{ bars.repere.label || format(bars.repere.value) }}</text>
        <text
          v-else
          :x="marges.gauche + zone.largeur"
          :y="positionValeur(bars.repere.value) - 4"
          text-anchor="end"
        >{{ bars.repere.label || format(bars.repere.value) }}</text>
      </g>

      <g
        v-for="(barre, index) in bars.bars"
        :key="barre.key"
        class="cahier-barres__barre"
        :data-barre="index"
        :data-nom="barre.name"
        :data-total="barre.total ?? 'absent'"
        :data-indisponible="barre.missing ? '' : undefined"
      >
        <template v-if="!barre.missing">
          <rect
            v-for="rect in rectangles(index)"
            :key="rect.key"
            class="cahier-barres__segment"
            :data-segment="rect.key"
            :x="rect.x" :y="rect.y" :width="rect.width" :height="rect.height"
            :fill="rect.fill"
          />
          <text
            v-if="!horizontale"
            class="cahier-barres__valeur"
            :x="centreCreneau(index)"
            :y="positionValeur(barre.total!) - 6"
            text-anchor="middle"
          >{{ etiquetteValeur(index) }}</text>
          <text
            v-else
            class="cahier-barres__valeur"
            :x="positionValeur(barre.total!) + 6"
            :y="centreCreneau(index) + 4"
          >{{ etiquetteValeur(index) }}</text>
        </template>
        <template v-else>
          <text
            class="cahier-barres__indisponible"
            :x="horizontale ? marges.gauche + 6 : centreCreneau(index)"
            :y="horizontale ? centreCreneau(index) + 4 : base + 16"
            :text-anchor="horizontale ? 'start' : 'middle'"
            data-etat="indisponible"
          >{{ couper(barre.name, libelleMax) }} · {{ loading ? '…' : FIGURE_BARRES_NON_DISPONIBLE_LABEL }}</text>
        </template>
        <text
          class="cahier-barres__nom"
          :x="horizontale ? marges.gauche - 8 : centreCreneau(index)"
          :y="horizontale ? centreCreneau(index) + 4 : HAUTEUR - 40"
          :text-anchor="horizontale ? 'end' : 'middle'"
        >{{ couper(barre.name, libelleMax) }}<title>{{ barre.name }}</title></text>
      </g>
    </svg>

    <ul v-if="showLegend && legende.length" class="cahier-barres__legende">
      <li
        v-for="entree in legende"
        :key="entree.key"
        class="cahier-barres__legende-entree"
        :data-indisponible="entree.missing ? '' : undefined"
      >
        <span class="cahier-barres__pastille" :style="{ background: entree.color }" aria-hidden="true" />
        <span>{{ entree.label }}<template v-if="entree.missing"> · {{ FIGURE_BARRES_NON_DISPONIBLE_LABEL }}</template></span>
      </li>
    </ul>
  </div>
</template>

<style scoped>
.cahier-barres { display: grid; gap: var(--space-2, 8px); min-width: 0; width: 100%; }
.cahier-barres__svg { display: block; width: 100%; height: auto; overflow: visible; }
.cahier-barres__vide { margin: 0; color: var(--cahier-default, var(--editorial-muted)); font: var(--type-figure-legend); }
.cahier-barres__grille line { stroke: color-mix(in srgb, var(--cahier-theme, var(--cahier-default)) 17%, transparent); stroke-width: 1; }
.cahier-barres__grille .cahier-barres__axe { stroke: var(--cahier-theme-strong, var(--cahier-default)); stroke-width: 1.2; }
.cahier-barres__tick { fill: var(--cahier-default, var(--editorial-muted)); font: var(--type-figure-label); font-variant-numeric: tabular-nums; }
.cahier-barres__segment { shape-rendering: crispEdges; fill-opacity: 0.86; }
.cahier-barres__valeur { fill: var(--ink, var(--editorial-ink)); font: var(--type-figure-value); font-variant-numeric: tabular-nums; }
.cahier-barres__nom { fill: var(--cahier-default, var(--editorial-muted)); font: var(--type-figure-label); }
.cahier-barres__indisponible { fill: var(--cahier-default, var(--editorial-muted)); font: var(--type-figure-legend); font-style: italic; }
.cahier-barres__repere line { stroke: var(--ink, var(--editorial-ink)); stroke-width: 1.4; stroke-dasharray: 6 4; opacity: 0.75; }
.cahier-barres__repere text { fill: var(--ink, var(--editorial-ink)); font: var(--type-figure-label); }
.cahier-barres__piste { fill: color-mix(in srgb, var(--cahier-theme, var(--cahier-default)) 7%, transparent); }
.cahier-barres__legende { list-style: none; margin: 0; padding: 0; display: flex; flex-wrap: wrap; gap: 4px 14px; }
.cahier-barres__legende-entree { display: inline-flex; align-items: center; gap: 6px; color: var(--cahier-default, var(--editorial-muted)); font: var(--type-figure-legend); min-width: 0; overflow-wrap: anywhere; }
.cahier-barres__legende-entree[data-indisponible] { font-style: italic; }
.cahier-barres__pastille { inline-size: 0.7rem; block-size: 0.7rem; flex: none; border-radius: 2px; }
</style>
