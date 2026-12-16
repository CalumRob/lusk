<script setup lang="ts">
/**
 * MapExplorer — the full-bleed map shell (layouts.md §3 + ui-elements.md
 * §Map shell, ported per ADR-0008: PMTiles → GeoJSON; basemap per ADR-0018:
 * CARTO → Etalab). Positron d'Etalab en tuiles vecteur (OSM, ODbL), style
 * local sans labels (app/public/positron-nolabels.json — l'attribution OSM
 * obligatoire vient du TileJSON, contrôle — compact par défaut de MapLibre),
 * territory masks (communes / EPCIs / départements) as plain GeoJSON
 * sources — no PMTiles protocol — and the selected theme's indicator layer
 * joined from the fiche payload.
 *
 * The view owns the theme + level state; this component renders the map and
 * reacts to them. Aperçu (theme null, no layer) = territory masks only. The
 * ACTIVE LAYER (the couche the view passes down — ADR-0019) paints the active
 * level's fill: an indicateur layer reads its clef + detail rows, a story
 * layer its histoire scalar; a theme whose default is null (Économie) keeps
 * neutral masks.
 *
 * Popups (ADR-0019): name + the ACTIVE layer's value + its rank-in-context
 * (kpisPourPopup — an indicateur layer carries the rank, a story scalar its
 * value alone) + « Voir la fiche » → the territory's fiche. A11y: the popup's
 * link is focusable (focusAfterOpen), the map region is labelled, the
 * NavigationControl stays keyboard-reachable.
 *
 * Hover (audit #208 item 57): a lightweight tooltip follows the cursor —
 * the territory name + the selected theme's indicator value (contenuTooltip)
 * — while the click keeps the full popup. The tooltip is never focusable
 * (survol ≠ clic) and is removed on mouseleave / over empty space. When a
 * click-popup is open, the tooltip anchors to the popup and renders BELOW it
 * (ADR-0019) instead of following the cursor into its footprint.
 *
 * Le cadrage, la géométrie, le popup et le survol viennent du socle partagé
 * `carte/socleCarte.ts` (avec `CartePlan.vue`, revue #1517).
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
  ANCRAGE_PROGRAMMES,
  ANCRAGES_THEMES,
  COULEUR_CONTOUR,
  COULEUR_MEMBRE,
  COULEUR_NEUTRE,
  LARGEUR_CONTOUR,
  echelleChoroplethe,
  rampeDivergente,
} from '@/carte/couleurs'
import type { Couche, CoucheCarte } from '@/carte/coucheModel'
import {
  collectionAvecMembres,
  collectionAvecValeurs,
  expressionCouleurs,
  expressionMembres,
  indicateurParTerritoire,
  membresParTerritoire,
  subventionsParTerritoire,
  valeurHistoireParTerritoire,
} from '@/carte/fusion'
import type { CollectionAvecMembres, CollectionAvecValeurs } from '@/carte/fusion'
import { kpisPourPopup, contenuTooltip } from '@/carte/popup'
import { echelleValeurs } from '@/carte/seuils'
import {
  cadrerTerritoire,
  creerControleurCarte,
  niveauxPresents,
  trouverFeatureMasque,
  type ContenuPopupCarte,
  type ContenuSurvolCarte,
  type LignePopupCarte,
} from '@/carte/socleCarte'
import type { CollectionMasque, Masques, NiveauMasque } from '@/geo/types'
import { trouverTerritoire } from '@/payload/selectors'
import type { Payload, Territoire, Theme } from '@/payload/types'

const props = withDefaults(
  defineProps<{
    masques: Masques
    payload: Payload
    theme: Theme | null
    /** The active layer — a theme layer (null in Aperçu / Économie) or a
     *  programmes layer (membre / subvention, #282). */
    couche: CoucheCarte | null
    niveau: NiveauMasque
    /** Le territoire demandé par la recherche sidebar (#283) — la carte zoome
     *  dessus (fitBounds sa géométrie au niveau actif) et ouvre le popup par
     *  couche. null = aucune demande. */
    territoireCible?: Territoire | null
    /** Une clé de demande croissante (#283) : re-sélectionner le MÊME
     *  territoire re-zoome (le watcher ne peut pas compter sur l'identité du
     *  Territoire — le même objet référence revient de la table). */
    requeteZoom?: number
  }>(),
  { territoireCible: null, requeteZoom: 0 },
)

const router = useRouter()
const emit = defineEmits<{ 'territoire-clique': [territoire: Territoire] }>()

const mapContainer = ref<HTMLElement | null>(null)
let carte: CarteMaple | null = null
let observeurTaille: ResizeObserver | null = null
let derive: ReturnType<typeof setTimeout> | null = null

const ID_SOURCE = (niveau: NiveauMasque) => `masques-${niveau}`
const ID_REMPLISSAGE = (niveau: NiveauMasque) => `masques-${niveau}-remplissage`
const ID_CONTOUR = (niveau: NiveauMasque) => `masques-${niveau}-contour`

function masqueDe(niveau: NiveauMasque): CollectionMasque | null {
  return props.masques[niveau] ?? null
}

/** The active level's fill — joined to the active layer's rows. A theme layer
 *  reads its indicateur clef + detail (or the histoire scalar, ADR-0019); a
 *  programmes layer reads the membership boolean (membre) or the subvention
 *  total (subvention, #282). */
function collectionActive(
  niveau: NiveauMasque,
): CollectionAvecValeurs | CollectionAvecMembres | CollectionMasque | null {
  const collection = masqueDe(niveau)
  if (!collection) return null
  const { couche } = props
  if (!couche) return collection
  if (couche.source === 'membre') {
    return collectionAvecMembres(collection, membresParTerritoire(props.payload, couche.sigle, niveau))
  }
  if (couche.source === 'subvention') {
    return collectionAvecValeurs(collection, subventionsParTerritoire(props.payload, niveau))
  }
  if (!props.theme) return collection
  const parTerritoire =
    couche.source === 'indicateur'
      ? indicateurParTerritoire(props.payload.indicateurs, props.theme, couche.clef, couche.detail)
      : valeurHistoireParTerritoire(props.payload, props.theme, couche.clef)
  return collectionAvecValeurs(collection, parTerritoire)
}

type PaintRemplissage = FillLayerSpecification['paint']

function valeursDeLaCollection(
  collection: CollectionAvecValeurs | CollectionAvecMembres | CollectionMasque,
): number[] {
  const valeurs: number[] = []
  for (const feature of collection.features) {
    const v = (feature.properties as { valeur?: number | null }).valeur
    if (typeof v === 'number') valeurs.push(v)
  }
  return valeurs
}

function peintureRemplissage(niveau: NiveauMasque): PaintRemplissage | null {
  const { couche } = props
  if (!couche) return null
  // #282 — les couches programmes : le highlight catégoriel in/out (membre)
  // à côté de la choroplèthe de valeurs (subvention), sur la rampe de marque.
  if (couche.source === 'membre') {
    return { 'fill-color': expressionMembres(COULEUR_MEMBRE) }
  }
  if (couche.source === 'subvention') {
    const collection = collectionActive(niveau)
    if (!collection) return null
    const echelle = echelleValeurs(valeursDeLaCollection(collection))
    const couleurs = echelleChoroplethe(ANCRAGE_PROGRAMMES, Math.max(2, echelle.seuils.length + 1))
    return { 'fill-color': expressionCouleurs(echelle.seuils, couleurs) }
  }
  if (!props.theme) return null
  const collection = collectionActive(niveau)
  if (!collection) return null
  const echelle = echelleValeurs(valeursDeLaCollection(collection))
  const couleurs =
    echelle.type === 'divergente'
      ? rampeDivergente(ANCRAGES_THEMES[props.theme], echelle.seuils)
      : echelleChoroplethe(ANCRAGES_THEMES[props.theme], Math.max(2, echelle.seuils.length + 1))
  return { 'fill-color': expressionCouleurs(echelle.seuils, couleurs) }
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

/** Applies the active level's visibility + the theme's fill paint. */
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
  if (peinture) {
    carte.setPaintProperty(remplissage, 'fill-color', peinture['fill-color'])
  } else {
    carte.setPaintProperty(remplissage, 'fill-color', COULEUR_NEUTRE)
  }
  // les données jointes ont pu changer (thème) — recharge la source active.
  const collection = collectionActive(props.niveau)
  if (collection) {
    ;(carte.getSource(ID_SOURCE(props.niveau)) as GeoJSONSource)?.setData(
      collection as unknown as GeoJSON.FeatureCollection,
    )
  }
}

function nomTerritoire(territoire: string): string {
  return trouverTerritoire(props.payload, territoire)?.nom ?? territoire
}

/** La couche de thème pour le popup — les couches programmes (#282) ne
 *  portent ni clef ni détail (le popup rejoint le thème seulement, #281). */
function couchePourPopup(): Couche | null {
  const { couche } = props
  if (couche && (couche.source === 'indicateur' || couche.source === 'histoire')) return couche
  return null
}

function contenuPopup(territoire: string, _feature: MapGeoJSONFeature): ContenuPopupCarte {
  const nom = nomTerritoire(territoire)
  const fiche = trouverTerritoire(props.payload, territoire)
  const kpis = kpisPourPopup(props.payload, territoire, props.theme, couchePourPopup())
  const lignes: LignePopupCarte[] = kpis.map((k) => ({
    libelle: k.libelle,
    valeur: k.valeur,
    unite: k.unite,
    ...(k.rang ? { rang: k.rang } : {}),
    ...(k.provenance ? { provenance: k.provenance } : {}),
  }))
  // #409 : le lien inverse préserve la lentille — le thème actif de la carte
  // voyage en query (la fiche s'ouvre sur CE bloc) ; l'état neutre n'en invente
  // jamais un.
  const lien = fiche
    ? {
        href: router.resolve({
          name: 'territoire',
          params: { type: fiche.type, id: fiche.territoire },
          query: props.theme ? { theme: props.theme } : undefined,
        }).href,
        libelle: 'Voir la fiche',
      }
    : null
  return { titre: nom, lignes, lien }
}

function contenuSurvol(territoire: string, _feature: MapGeoJSONFeature): ContenuSurvolCarte {
  const contenu = contenuTooltip(props.payload, territoire, props.theme, couchePourPopup())
  return { nom: contenu.nom, valeur: contenu.valeur }
}

const controleur = creerControleurCarte({
  obtenirCarte: () => carte,
  idRemplissage: () => ID_REMPLISSAGE(props.niveau),
  contenuPopup,
  contenuSurvol,
  surClicTerritoire: (territoire) => {
    const fiche = trouverTerritoire(props.payload, territoire)
    if (fiche) emit('territoire-clique', fiche)
  },
})

/** Le zoom de recherche (#283) : trouve la géométrie du territoire au niveau
 *  ACTIF (le niveau a déjà été basculé par la vue si besoin), cadre dessus
 *  (fitBounds) puis ouvre le popup par couche à son centre. Un territoire sans
 *  géométrie au niveau affiché — une région, un niveau absent — ne déclenche
 *  ni zoom ni popup inventé. */
function zoomerSurTerritoire(cible: Territoire): void {
  if (!carte) return
  const feature = trouverFeatureMasque(masqueDe(props.niveau), cible.territoire)
  if (!feature) return
  const centre = cadrerTerritoire(carte, feature)
  if (!centre) return
  controleur.ouvrirPopup(feature as unknown as MapGeoJSONFeature, centre)
}

function initialiserCarte(): void {
  if (!mapContainer.value || carte) return
  // Le fond de plan : positron d'Etalab en tuiles vecteur (ADR-0018), OSM sous
  // ODbL — style local sans labels (app/public/positron-nolabels.json, le look
  // voyager_nolabels conservé). L'attribution OSM obligatoire est lue depuis
  // le TileJSON de la source (planet-vector.json) et rendue par le contrôle
  // d'attribution compact par défaut de MapLibre.
  carte = new maplibregl.Map({
    container: mapContainer.value,
    style: '/positron-nolabels.json',
    transformRequest: (url) => ({ url }),
    center: [-2.8, 48.2],
    zoom: 8,
    minZoom: 7,
    maxZoom: 16,
  })

  carte.addControl(new maplibregl.NavigationControl(), 'top-right')

  carte.on('load', () => {
    ajouterCouches()
    appliquerNiveau()
    if (carte) carte.on('click', controleur.surClic)
    if (carte) carte.on('mousemove', controleur.surSurvol)
    if (carte) carte.on('mouseout', controleur.fermerTooltip)
    // une recherche intervenue avant le chargement du style n'est pas perdue
    if (props.territoireCible) zoomerSurTerritoire(props.territoireCible)
  })

  carte.on('error', (e) => {
    console.error('MapLibre — erreur carte :', e.error instanceof Error ? e.error.message : String(e.error ?? 'Erreur inconnue'))
  })
}

watch(
  () => [props.niveau, props.theme, props.couche, props.masques, props.payload] as const,
  () => {
    if (!carte || !carte.isStyleLoaded()) return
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
  <div class="map-explorer">
    <div ref="mapContainer" class="map-explorer-canevas" role="region" aria-label="Carte interactive" />
  </div>
</template>

<style scoped>
.map-explorer {
  position: relative;
  flex: 1 1 auto;
  min-width: 0;
  /* The map flexes with the viewport (issue #67 — viewport-height page):
     a floor here would push the page past 100dvh on short screens. The
     ResizeObserver keeps MapLibre in sync. */
  min-height: 0;
  background: var(--surface-tertiary);
}

.map-explorer-canevas {
  position: absolute;
  inset: 0;
}
</style>

<style>
/* The MapLibre popup content — global because MapLibre renders it outside the
   component's subtree (its own container in the map's DOM). Styled with the
   tokens (ui-elements.md §Map shell: name + KPIs + link). */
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
  justify-content: space-between;
  align-items: baseline;
  gap: var(--space-4);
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

.popup-carte-unite {
  font-weight: 400;
  color: var(--text-tertiary);
}

/* The rank-in-context chip of the active layer (ADR-0019) — the same caption
   chip as the fiche's .puce-rang, neutral-tinted in the popup (MapLibre
   renders outside the theme block's CSS vars). */
.popup-carte-rang {
  align-self: flex-start;
  padding: var(--space-1) var(--space-2);
  border-radius: var(--radius-full);
  background: var(--surface-tertiary);
  color: var(--text-secondary);
  font: var(--text-caption);
  letter-spacing: var(--text-caption-tracking);
}

.popup-carte-provenance {
  color: var(--text-tertiary);
  font: var(--text-caption);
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

/* The hover tooltip (audit #208 item 57) — MapLibre renders it outside the
   component's subtree, so it is styled globally like the popup. Lightweight:
   no close button, no focus, compact padding — survol ≠ clic. */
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
  /* ADR-0019 : le nowrap du conteneur faisait déborder les longs noms (EPCI)
     hors de la boîte — le nom passe à la ligne, la valeur garde une ligne. */
  min-width: 0;
}

.tooltip-carte-nom {
  font: var(--text-body-sm);
  font-weight: 600;
  color: var(--text-primary);
  /* retour à la ligne : « Communauté de communes Presqu'île de Crozon-Aulne
     maritime » se replie dans la boîte (max-width 280px du tooltip) au lieu
     de saigner dehors ; overflow-wrap coupe les très longs mots. */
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
