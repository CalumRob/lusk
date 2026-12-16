<script setup lang="ts">
/**
 * La carte de /carte sur les données v2 (#1506) : le fond Etalab, les
 * géométries statiques `/data/*.geojson` inchangées, et la couche du niveau
 * actif colorée par l'échelle calculée dans la vue (valeurs déjà à l'échelle
 * de la loi). Un Statut de Cellule sans valeur laisse le territoire en
 * couleur neutre et s'affiche comme tel dans le survol et le popup — jamais 0.
 * Le clic choisit le territoire focal (son rang vient de la loi) et ouvre le
 * popup, avec le lien vers sa fiche.
 */
import * as maplibregl from 'maplibre-gl'
import type {
  FillLayerSpecification,
  GeoJSONSource,
  Map as CarteMaple,
  MapGeoJSONFeature,
  Popup,
} from 'maplibre-gl'
import 'maplibre-gl/dist/maplibre-gl.css'
import { onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useRouter } from 'vue-router'

import {
  COULEUR_CONTOUR,
  COULEUR_NEUTRE,
  LARGEUR_CONTOUR,
} from '@/carte/couleurs'
import {
  texteRangCarte,
  texteStatutCarte,
  texteStatutCourtCarte,
  texteValeurCarte,
} from '@/carte/affichageCarte'
import type { EchelleCarte } from '@/carte/donneesCarte'
import {
  TYPE_TERRITOIRE_NIVEAU,
  celluleDansNiveau,
  rangDansNiveau,
  type NiveauCarteLu,
} from '@/carte/donneesCarte'
import { CARTE_TEXTES } from '@/carte/content/carteContent'
import { expressionCouleurs } from '@/carte/fusion'
import type { CollectionMasque, GeometrieMasque, Masques, NiveauMasque } from '@/geo/types'
import type { TypeTerritoire } from '@/donnees'

const props = withDefaults(
  defineProps<{
    masques: Masques
    niveau: NiveauMasque
    niveauLu: NiveauCarteLu | null
    echelle: EchelleCarte | null
    unite: string
    libelle: string
    territoireCible?: { type: TypeTerritoire; territoire: string; nom: string } | null
    requeteZoom?: number
  }>(),
  { territoireCible: null, requeteZoom: 0 },
)

const router = useRouter()
const emit = defineEmits<{
  'territoire-clique': [{ type: TypeTerritoire; territoire: string }]
}>()

const mapContainer = ref<HTMLElement | null>(null)
let carte: CarteMaple | null = null
let popup: Popup | null = null
let popupTerritoire: string | null = null
let popupPosition: [number, number] | null = null
let tooltip: Popup | null = null
let tooltipSousPopup = false
let observeurTaille: ResizeObserver | null = null
let derive: ReturnType<typeof setTimeout> | null = null
let styleCharge = false

const DECALAGE_SOUS_POPUP = 12
const ID_SOURCE = (niveau: NiveauMasque) => `masques-${niveau}`
const ID_REMPLISSAGE = (niveau: NiveauMasque) => `masques-${niveau}-remplissage`
const ID_CONTOUR = (niveau: NiveauMasque) => `masques-${niveau}-contour`

const NIVEAUX_PRESENTS = (masques: Masques): NiveauMasque[] =>
  (['communes', 'epcis', 'departements'] as const).filter((niveau) => masques[niveau] !== null)

function masqueDe(niveau: NiveauMasque): CollectionMasque | null {
  return props.masques[niveau] ?? null
}

type Peinture = FillLayerSpecification['paint']

interface CollectionColoree {
  type: 'FeatureCollection'
  features: Array<{
    type: 'Feature'
    properties: Record<string, unknown>
    geometry: GeometrieMasque
  }>
}

/** La géométrie active enrichie de la valeur (échelle loi) et du statut de chaque territoire. */
function collectionActive(niveau: NiveauMasque): CollectionColoree | null {
  const collection = masqueDe(niveau)
  if (!collection) return null
  const lu = props.niveauLu
  return {
    type: 'FeatureCollection',
    features: collection.features.map((feature) => {
      const cellule = lu?.cellules.get(feature.properties.territoire) ?? null
      return {
        ...feature,
        properties: {
          ...feature.properties,
          valeur: cellule && cellule.statut === 'measured' ? cellule.valeur : null,
          statut: cellule?.statut ?? 'not_available',
        },
      }
    }),
  }
}

function peintureRemplissage(niveau: NiveauMasque): Peinture | null {
  if (!props.niveauLu || !props.echelle) return null
  if (niveau !== props.niveau) return null
  return { 'fill-color': expressionCouleurs(props.echelle.seuils, props.echelle.couleurs) }
}

function ajouterCouches(): void {
  if (!carte) return
  for (const niveau of NIVEAUX_PRESENTS(props.masques)) {
    const collection = masqueDe(niveau)
    if (!collection || carte.getSource(ID_SOURCE(niveau))) continue
    carte.addSource(ID_SOURCE(niveau), {
      type: 'geojson',
      data: collection as unknown as GeoJSON.FeatureCollection,
    })
    carte.addLayer({
      id: ID_REMPLISSAGE(niveau),
      type: 'fill',
      source: ID_SOURCE(niveau),
      layout: { visibility: 'none' },
      paint: {
        'fill-color': COULEUR_NEUTRE,
        'fill-opacity': 0.9,
        'fill-outline-color': COULEUR_CONTOUR,
      },
    })
    carte.addLayer({
      id: ID_CONTOUR(niveau),
      type: 'line',
      source: ID_SOURCE(niveau),
      layout: { visibility: 'none' },
      paint: { 'line-color': COULEUR_CONTOUR, 'line-width': LARGEUR_CONTOUR },
    })
  }
}

function appliquerNiveau(): void {
  if (!carte) return
  for (const niveau of NIVEAUX_PRESENTS(props.masques)) {
    const actif = niveau === props.niveau
    for (const id of [ID_REMPLISSAGE(niveau), ID_CONTOUR(niveau)]) {
      if (carte.getLayer(id)) {
        carte.setLayoutProperty(id, 'visibility', actif ? 'visible' : 'none')
      }
    }
  }
  const remplissage = ID_REMPLISSAGE(props.niveau)
  if (!carte.getLayer(remplissage)) return
  const peinture = peintureRemplissage(props.niveau)
  carte.setPaintProperty(remplissage, 'fill-color', peinture ? peinture['fill-color'] : COULEUR_NEUTRE)
  const collection = collectionActive(props.niveau)
  if (collection) {
    ;(carte.getSource(ID_SOURCE(props.niveau)) as GeoJSONSource)?.setData(
      collection as unknown as GeoJSON.FeatureCollection,
    )
  }
}

type Bornes = [[number, number], [number, number]]

function bornesDeGeometrie(geometrie: GeometrieMasque): Bornes | null {
  let lngMin = Infinity
  let latMin = Infinity
  let lngMax = -Infinity
  let latMax = -Infinity
  const anneaux: number[][][] =
    geometrie.type === 'Polygon'
      ? (geometrie.coordinates as number[][][])
      : (geometrie.coordinates as number[][][][]).flat()
  for (const anneau of anneaux) {
    for (const [lng, lat] of anneau) {
      lngMin = Math.min(lngMin, lng)
      latMin = Math.min(latMin, lat)
      lngMax = Math.max(lngMax, lng)
      latMax = Math.max(latMax, lat)
    }
  }
  if (!Number.isFinite(lngMin)) return null
  return [
    [lngMin, latMin],
    [lngMax, latMax],
  ]
}

function echapperHtml(valeur: string): string {
  return valeur.replace(/[&<>"']/g, (caractere) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  })[caractere]!)
}

function nomTerritoire(feature: MapGeoJSONFeature): string {
  const code = String(feature.properties.territoire)
  return props.niveauLu?.cellules.get(code)?.nom ?? String(feature.properties.nom ?? code)
}

function ligneCellule(code: string): string {
  const lu = props.niveauLu
  if (!lu) return ''
  const cellule = celluleDansNiveau(lu, code)
  if (!cellule) return ''
  const libelle = echapperHtml(props.libelle)
  if (cellule.statut === 'measured' && cellule.valeur !== null) {
    const rang = texteRangCarte(rangDansNiveau(lu, code))
    const valeur = echapperHtml(texteValeurCarte(cellule.valeur, props.unite))
    return `<div class="popup-carte-kpi"><span class="popup-carte-libelle">${libelle}</span>` +
      `<span class="popup-carte-valeur">${valeur}</span>` +
      (rang ? `<span class="popup-carte-rang" title="${echapperHtml(CARTE_TEXTES.rang)}">${echapperHtml(rang)}</span>` : '') +
      `</div>`
  }
  const statut = echapperHtml(texteStatutCarte(cellule.statut))
  return `<div class="popup-carte-kpi"><span class="popup-carte-libelle">${libelle}</span>` +
    `<span class="popup-carte-statut">${statut}</span></div>`
}

function ouvrirPopup(feature: MapGeoJSONFeature, lngLat: maplibregl.LngLat, notifier = true): void {
  fermerTooltip()
  const code = String(feature.properties.territoire)
  const nom = nomTerritoire(feature)
  const type = TYPE_TERRITOIRE_NIVEAU[props.niveau]
  if (notifier) emit('territoire-clique', { type, territoire: code })
  const kpi = ligneCellule(code)
  const lienFiche = props.niveauLu && celluleDansNiveau(props.niveauLu, code)
    ? `<a class="popup-carte-lien" href="${router.resolve({
        name: 'territoire',
        params: { type, id: code },
      }).href}">${echapperHtml(CARTE_TEXTES.voirFiche)}</a>`
    : ''
  const contenu = `<div class="popup-carte">
    <h3 class="popup-carte-titre">${echapperHtml(nom)}</h3>
    ${kpi ? `<div class="popup-carte-kpis">${kpi}</div>` : ''}
    ${lienFiche}
  </div>`

  popup?.remove()
  const nouveauPopup = new maplibregl.Popup({
    closeButton: true,
    closeOnClick: true,
    focusAfterOpen: true,
    className: 'popup-carte-fenetre',
    maxWidth: '320px',
  })
    .setLngLat(lngLat)
    .setHTML(contenu)
    .addTo(carte as CarteMaple)
  popup = nouveauPopup
  popupTerritoire = code
  popupPosition = [lngLat.lng, lngLat.lat]
  nouveauPopup.on('close', () => {
    if (popup === nouveauPopup) {
      popup = null
      popupTerritoire = null
      popupPosition = null
    }
  })
}

function zoomerSurTerritoire(cible: { type: TypeTerritoire; territoire: string }): void {
  if (!carte) return
  if (cible.type !== TYPE_TERRITOIRE_NIVEAU[props.niveau]) return
  const collection = masqueDe(props.niveau)
  const feature = collection?.features.find((candidat) => candidat.properties.territoire === cible.territoire)
  if (!feature) return
  const bornes = bornesDeGeometrie(feature.geometry)
  if (!bornes) return
  carte.fitBounds(bornes, { padding: 80, maxZoom: 12 })
  const [[lngMin, latMin], [lngMax, latMax]] = bornes
  const centre = new maplibregl.LngLat((lngMin + lngMax) / 2, (latMin + latMax) / 2)
  ouvrirPopup(feature as unknown as MapGeoJSONFeature, centre, false)
}

function surClic(e: maplibregl.MapLayerMouseEvent): void {
  if (!carte) return
  const remplissage = ID_REMPLISSAGE(props.niveau)
  const features = carte.queryRenderedFeatures(e.point, { layers: [remplissage] })
  if (features.length === 0) {
    popupTerritoire = null
    popupPosition = null
    popup?.remove()
    popup = null
    return
  }
  ouvrirPopup(features[0] as MapGeoJSONFeature, e.lngLat)
}

function fermerTooltip(): void {
  tooltip?.remove()
  tooltip = null
  tooltipSousPopup = false
}

function hauteurSousAncre(fenetre: Popup): number {
  const classes = fenetre.getElement().classList
  const facteur = classes.contains('maplibregl-popup-anchor-top')
    ? 1
    : classes.contains('maplibregl-popup-anchor-left') ||
        classes.contains('maplibregl-popup-anchor-right') ||
        classes.contains('maplibregl-popup-anchor-center')
      ? 0.5
      : 0
  return fenetre.getElement().offsetHeight * facteur
}

function contenuSurvol(feature: MapGeoJSONFeature): { nom: string; valeur: string | null } {
  const code = String(feature.properties.territoire)
  const lu = props.niveauLu
  const cellule = lu ? celluleDansNiveau(lu, code) : null
  const nom = cellule?.nom ?? String(feature.properties.nom ?? code)
  if (!cellule) return { nom, valeur: null }
  if (cellule.statut === 'measured' && cellule.valeur !== null) {
    return { nom, valeur: texteValeurCarte(cellule.valeur, props.unite) }
  }
  return { nom, valeur: texteStatutCourtCarte(cellule.statut) }
}

function afficherTooltip(feature: MapGeoJSONFeature, lngLat: maplibregl.LngLat): void {
  const contenu = contenuSurvol(feature)
  const html = `<div class="tooltip-carte">
    <span class="tooltip-carte-nom">${echapperHtml(contenu.nom)}</span>
    ${contenu.valeur ? `<span class="tooltip-carte-valeur">${echapperHtml(contenu.valeur)}</span>` : ''}
  </div>`
  const popupOuvert = popup
  const sousPopup = popupOuvert !== null
  const position = popupOuvert ? popupOuvert.getLngLat() : lngLat
  const decalage = DECALAGE_SOUS_POPUP + (popupOuvert ? hauteurSousAncre(popupOuvert) : 0)
  if (tooltip && tooltipSousPopup === sousPopup) {
    tooltip.setLngLat(position).setHTML(html)
    return
  }
  fermerTooltip()
  tooltipSousPopup = sousPopup
  tooltip = new maplibregl.Popup({
    closeButton: false,
    closeOnClick: false,
    focusAfterOpen: false,
    className: 'tooltip-carte-fenetre',
    maxWidth: '280px',
    ...(sousPopup ? { anchor: 'top', offset: [0, decalage] } : {}),
  })
    .setLngLat(position)
    .setHTML(html)
    .addTo(carte as CarteMaple)
}

function surSurvol(e: maplibregl.MapLayerMouseEvent): void {
  if (!carte) return
  const remplissage = ID_REMPLISSAGE(props.niveau)
  const features = carte.queryRenderedFeatures(e.point, { layers: [remplissage] })
  carte.getCanvas().style.cursor = features.length > 0 ? 'pointer' : ''
  if (features.length === 0) {
    fermerTooltip()
    return
  }
  afficherTooltip(features[0] as MapGeoJSONFeature, e.lngLat)
}

function initialiserCarte(): void {
  if (!mapContainer.value || carte) return
  carte = new maplibregl.Map({
    container: mapContainer.value,
    style: '/positron-nolabels.json',
    center: [-2.8, 48.2],
    zoom: 8,
    minZoom: 7,
    maxZoom: 16,
  })
  carte.addControl(new maplibregl.NavigationControl(), 'top-right')
  carte.on('load', () => {
    styleCharge = true
    ajouterCouches()
    appliquerNiveau()
    if (carte) carte.on('click', surClic)
    if (carte) carte.on('mousemove', surSurvol)
    if (carte) carte.on('mouseout', fermerTooltip)
    if (props.territoireCible) zoomerSurTerritoire(props.territoireCible)
  })
  carte.on('error', (e) => {
    console.error('MapLibre — erreur carte :', e.error instanceof Error ? e.error.message : String(e.error ?? 'Erreur inconnue'))
  })
}

watch(
  () => [props.niveau, props.masques, props.niveauLu, props.echelle, props.unite, props.libelle] as const,
  () => {
    if (!carte || !styleCharge) return
    fermerTooltip()
    ajouterCouches()
    appliquerNiveau()
    if (popupTerritoire && popupPosition) {
      const feature = masqueDe(props.niveau)?.features.find((candidat) => candidat.properties.territoire === popupTerritoire)
      if (feature) {
        ouvrirPopup(
          feature as unknown as MapGeoJSONFeature,
          new maplibregl.LngLat(popupPosition[0], popupPosition[1]),
          false,
        )
      }
    }
  },
  { deep: true },
)

watch(
  () => [props.territoireCible, props.requeteZoom] as const,
  ([cible]) => {
    if (!cible || !carte) return
    zoomerSurTerritoire(cible)
  },
)

onMounted(() => {
  initialiserCarte()
  observeurTaille = new ResizeObserver(() => {
    if (derive) clearTimeout(derive)
    derive = setTimeout(() => carte?.resize(), 150)
  })
  if (mapContainer.value) observeurTaille.observe(mapContainer.value)
})

onBeforeUnmount(() => {
  observeurTaille?.disconnect()
  if (derive) clearTimeout(derive)
  popup?.remove()
  fermerTooltip()
  carte?.remove()
  carte = null
})
</script>

<template>
  <div class="carte-plan">
    <div ref="mapContainer" class="carte-plan-canevas" role="region" aria-label="Carte interactive" />
  </div>
</template>

<style scoped>
.carte-plan {
  position: relative;
  flex: 1 1 auto;
  min-width: 0;
  min-height: 0;
  background: var(--surface-tertiary);
}

.carte-plan-canevas {
  position: absolute;
  inset: 0;
}
</style>

<style>
.popup-carte-fenetre .maplibregl-popup-content {
  padding: var(--space-4);
  border-radius: var(--radius-lg);
  box-shadow: var(--shadow-prominent);
  font-family: var(--font-ui);
}

.popup-carte {
  display: flex;
  flex-direction: column;
  gap: var(--space-3);
  min-width: 220px;
}

.popup-carte-titre {
  margin: 0;
  font: var(--text-h3);
  color: var(--text-primary);
}

.popup-carte-kpis {
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
  border-top: 1px solid var(--border-subtle);
  padding-top: var(--space-3);
}

.popup-carte-kpi {
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  align-items: baseline;
  gap: var(--space-2) var(--space-4);
  font: var(--text-body-sm);
}

.popup-carte-libelle {
  color: var(--text-secondary);
}

.popup-carte-valeur {
  font-weight: 600;
  font-variant-numeric: var(--text-numeric-variant);
  color: var(--text-primary);
  white-space: nowrap;
}

.popup-carte-statut {
  color: var(--text-secondary);
}

.popup-carte-rang {
  flex-basis: 100%;
  align-self: flex-start;
  padding: var(--space-1) var(--space-2);
  border-radius: var(--radius-full);
  background: var(--surface-tertiary);
  color: var(--text-secondary);
  font: var(--text-caption);
  letter-spacing: var(--text-caption-tracking);
}

.popup-carte-lien {
  align-self: flex-start;
  font: var(--text-body-sm);
  font-weight: 600;
  color: var(--accent-primary);
}

.popup-carte-lien:hover {
  color: var(--accent-hover);
}

.tooltip-carte-fenetre .maplibregl-popup-content {
  padding: var(--space-2) var(--space-3);
  border-radius: var(--radius-md);
  box-shadow: var(--shadow-subtle);
  font-family: var(--font-ui);
}

.tooltip-carte {
  display: flex;
  align-items: baseline;
  gap: var(--space-2);
  min-width: 0;
}

.tooltip-carte-nom {
  font: var(--text-body-sm);
  font-weight: 600;
  color: var(--text-primary);
  white-space: normal;
  overflow-wrap: anywhere;
  min-width: 0;
}

.tooltip-carte-valeur {
  font: var(--text-body-sm);
  font-variant-numeric: var(--text-numeric-variant);
  color: var(--text-secondary);
  white-space: nowrap;
}
</style>
