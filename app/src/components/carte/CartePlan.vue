<script setup lang="ts">
/**
 * La carte de /carte sur les données v2 (#1506) : le fond Etalab, les
 * géométries statiques `/data/*.geojson` inchangées, et la couche du niveau
 * actif colorée par l'échelle calculée dans la vue (valeurs déjà à l'échelle
 * de la loi). Un Statut de Cellule sans valeur laisse le territoire en
 * couleur neutre et s'affiche comme tel dans le survol et le popup — jamais 0.
 * Le clic choisit le territoire focal (son rang vient de la loi) et ouvre le
 * popup, avec le lien vers sa fiche. Popup, survol, cadrage et géométrie
 * viennent du socle partagé avec `MapExplorer.vue` (`socleCarte.ts`).
 */
import * as maplibregl from 'maplibre-gl'
import type {
  FillLayerSpecification,
  GeoJSONSource,
  Map as CarteMaple,
  MapGeoJSONFeature,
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
import {
  TYPE_TERRITOIRE_NIVEAU,
  celluleDansNiveau,
  rangDansNiveau,
  statutSansValeurDeCellule,
  valeurDeCellule,
  type EchelleCarte,
  type NiveauCarteLu,
} from '@/carte/donneesCarte'
import { CARTE_TEXTES } from '@/carte/content/carteContent'
import { expressionCouleurs } from '@/carte/fusion'
import {
  cadrerTerritoire,
  creerControleurCarte,
  niveauxPresents,
  trouverFeatureMasque,
  type ContenuPopupCarte,
  type ContenuSurvolCarte,
  type LignePopupCarte,
} from '@/carte/socleCarte'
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
let observeurTaille: ResizeObserver | null = null
let derive: ReturnType<typeof setTimeout> | null = null
let styleCharge = false

const ID_SOURCE = (niveau: NiveauMasque) => `masques-${niveau}`
const ID_REMPLISSAGE = (niveau: NiveauMasque) => `masques-${niveau}-remplissage`
const ID_CONTOUR = (niveau: NiveauMasque) => `masques-${niveau}-contour`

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
          valeur: cellule ? valeurDeCellule(cellule) : null,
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
  for (const niveau of niveauxPresents(props.masques)) {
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
  for (const niveau of niveauxPresents(props.masques)) {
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

function contenuPopup(code: string, feature: MapGeoJSONFeature): ContenuPopupCarte {
  const lu = props.niveauLu
  const cellule = lu ? celluleDansNiveau(lu, code) : null
  const nom = cellule?.nom ?? String(feature.properties.nom ?? code)
  const lignes: LignePopupCarte[] = []
  if (lu && cellule) {
    const valeur = valeurDeCellule(cellule)
    if (valeur !== null) {
      const rang = texteRangCarte(rangDansNiveau(lu, code))
      lignes.push({
        libelle: props.libelle,
        valeur: texteValeurCarte(valeur, props.unite),
        ...(rang ? { rang } : {}),
      })
    } else {
      const statut = statutSansValeurDeCellule(cellule)
      if (statut !== null) lignes.push({ libelle: props.libelle, statut: texteStatutCarte(statut) })
    }
  }
  const lien = lu && cellule
    ? {
        href: router.resolve({
          name: 'territoire',
          params: { type: TYPE_TERRITOIRE_NIVEAU[props.niveau], id: code },
        }).href,
        libelle: CARTE_TEXTES.voirFiche,
      }
    : null
  return { titre: nom, lignes, lien }
}

function contenuSurvol(code: string, feature: MapGeoJSONFeature): ContenuSurvolCarte {
  const lu = props.niveauLu
  const cellule = lu ? celluleDansNiveau(lu, code) : null
  const nom = cellule?.nom ?? String(feature.properties.nom ?? code)
  if (!cellule) return { nom, valeur: null }
  const valeur = valeurDeCellule(cellule)
  if (valeur !== null) return { nom, valeur: texteValeurCarte(valeur, props.unite) }
  const statut = statutSansValeurDeCellule(cellule)
  return { nom, valeur: statut === null ? null : texteStatutCourtCarte(statut) }
}

const controleur = creerControleurCarte({
  obtenirCarte: () => carte,
  idRemplissage: () => ID_REMPLISSAGE(props.niveau),
  contenuPopup,
  contenuSurvol,
  surClicTerritoire: (territoire) => {
    emit('territoire-clique', { type: TYPE_TERRITOIRE_NIVEAU[props.niveau], territoire })
  },
})

function zoomerSurTerritoire(cible: { type: TypeTerritoire; territoire: string }): void {
  if (!carte) return
  if (cible.type !== TYPE_TERRITOIRE_NIVEAU[props.niveau]) return
  const feature = trouverFeatureMasque(masqueDe(props.niveau), cible.territoire)
  if (!feature) return
  const centre = cadrerTerritoire(carte, feature)
  if (!centre) return
  controleur.ouvrirPopup(feature as unknown as MapGeoJSONFeature, centre, false)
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
    if (carte) carte.on('click', controleur.surClic)
    if (carte) carte.on('mousemove', controleur.surSurvol)
    if (carte) carte.on('mouseout', controleur.fermerTooltip)
    if (props.territoireCible) zoomerSurTerritoire(props.territoireCible)
  })
  carte.on('error', (e) => {
    console.error(
      CARTE_TEXTES.erreurCarteConsole,
      e.error instanceof Error ? e.error.message : String(e.error ?? CARTE_TEXTES.erreurCarteInconnue),
    )
  })
}

watch(
  () => [props.niveau, props.masques, props.niveauLu, props.echelle, props.unite, props.libelle] as const,
  () => {
    if (!carte || !styleCharge) return
    controleur.fermerTooltip()
    ajouterCouches()
    appliquerNiveau()
    const territoire = controleur.territoirePopup()
    if (territoire && controleur.positionPopup()) {
      const feature = trouverFeatureMasque(masqueDe(props.niveau), territoire)
      if (feature) controleur.rafraichirPopup(feature as unknown as MapGeoJSONFeature)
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
  controleur.detruire()
  carte?.remove()
  carte = null
})
</script>

<template>
  <div class="carte-plan">
    <div ref="mapContainer" class="carte-plan-canevas" role="region" :aria-label="CARTE_TEXTES.ariaCarte" />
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
