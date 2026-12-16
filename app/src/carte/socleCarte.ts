/**
 * Le socle partagé de la coquille cartographique (#1506, revue #1517) : les
 * helpers de géométrie, de cadrage et le gestionnaire popup / survol que la
 * carte v2 (`CartePlan.vue`) et l'ancienne carte d'indicateur
 * (`MapExplorer.vue`, retirée avec #1507) partagent — une seule
 * implémentation, aucun doublon.
 */

import * as maplibregl from 'maplibre-gl'
import type {
  Map as CarteMaple,
  MapGeoJSONFeature,
  MapLayerMouseEvent,
  Popup,
} from 'maplibre-gl'

import { NIVEAUX_MASQUE, type CollectionMasque, type FeatureTerritoire, type GeometrieMasque, type Masques, type NiveauMasque } from '@/geo/types'

/** Marge (px) entre le bas du popup et le tooltip quand le popup est ouvert. */
export const DECALAGE_SOUS_POPUP = 12

/** Les bornes du zoom de recherche (#283) : cadrer le territoire cherché. */
export const OPTIONS_CADRE_TERRITOIRE = Object.freeze({ padding: 80, maxZoom: 12 })

export type Bornes = [[number, number], [number, number]]

/** Les niveaux de masque présents dans les géométries chargées (404 = absent). */
export function niveauxPresents(masques: Masques): NiveauMasque[] {
  return NIVEAUX_MASQUE.filter((niveau) => masques[niveau] !== null)
}

/** La boîte englobante d'une géométrie de masque (Polygon ou MultiPolygon). */
export function bornesDeGeometrie(geometrie: GeometrieMasque): Bornes | null {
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

/** Le territoire cherché dans une collection de masque, ou null. */
export function trouverFeatureMasque(collection: CollectionMasque | null, territoire: string): FeatureTerritoire | null {
  return collection?.features.find((feature) => feature.properties.territoire === territoire) ?? null
}

/** Cadre une géométrie de masque (fitBounds) et rend le centre de son cadre. */
export function cadrerTerritoire(carte: CarteMaple, feature: FeatureTerritoire): maplibregl.LngLat | null {
  const bornes = bornesDeGeometrie(feature.geometry)
  if (!bornes) return null
  carte.fitBounds(bornes, { ...OPTIONS_CADRE_TERRITOIRE })
  const [[lngMin, latMin], [lngMax, latMax]] = bornes
  return new maplibregl.LngLat((lngMin + lngMax) / 2, (latMin + latMax) / 2)
}

export function echapperHtml(valeur: string): string {
  return valeur.replace(/[&<>"']/g, (caractere) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  })[caractere]!)
}

/**
 * Combien de la hauteur du popup descend sous son point d'ancrage, selon
 * l'ancre choisie par MapLibre (la classe maplibregl-popup-anchor-*). Sert à
 * poser le tooltip sous la BASE du popup, pas sous son point d'ancrage — sinon
 * chevauchement près des bords de la carte où le popup se retourne.
 */
export function hauteurSousAncre(popup: Popup): number {
  const classes = popup.getElement().classList
  const facteur = classes.contains('maplibregl-popup-anchor-top')
    ? 1
    : classes.contains('maplibregl-popup-anchor-left') ||
        classes.contains('maplibregl-popup-anchor-right') ||
        classes.contains('maplibregl-popup-anchor-center')
      ? 0.5
      : 0
  return popup.getElement().offsetHeight * facteur
}

export interface LignePopupCarte {
  readonly libelle: string
  readonly valeur?: string
  readonly unite?: string
  readonly statut?: string
  readonly rang?: string | null
  readonly provenance?: string | null
}

export interface ContenuPopupCarte {
  readonly titre: string
  readonly lignes: readonly LignePopupCarte[]
  readonly lien?: { readonly href: string; readonly libelle: string } | null
}

export interface ContenuSurvolCarte {
  readonly nom: string
  readonly valeur: string | null
}

/** Le balisage d'un popup de territoire (nom, lignes, lien fiche), échappé. */
export function rendrePopupCarte(contenu: ContenuPopupCarte): string {
  const lignes = contenu.lignes
    .map((ligne) => {
      const morceaux = [
        `<div class="popup-carte-kpi"><span class="popup-carte-libelle">${echapperHtml(ligne.libelle)}</span>`,
      ]
      if (ligne.valeur !== undefined) {
        const unite = ligne.unite !== undefined
          ? ` <span class="popup-carte-unite">${echapperHtml(ligne.unite)}</span>`
          : ''
        morceaux.push(`<span class="popup-carte-valeur">${echapperHtml(ligne.valeur)}${unite}</span>`)
      }
      if (ligne.statut) morceaux.push(`<span class="popup-carte-statut">${echapperHtml(ligne.statut)}</span>`)
      if (ligne.rang) morceaux.push(`<span class="popup-carte-rang">${echapperHtml(ligne.rang)}</span>`)
      if (ligne.provenance) morceaux.push(`<span class="popup-carte-provenance">${echapperHtml(ligne.provenance)}</span>`)
      morceaux.push('</div>')
      return morceaux.join('')
    })
    .join('')
  const lien = contenu.lien
    ? `<a class="popup-carte-lien" href="${echapperHtml(contenu.lien.href)}">${echapperHtml(contenu.lien.libelle)}</a>`
    : ''
  return `<div class="popup-carte">
    <h3 class="popup-carte-titre">${echapperHtml(contenu.titre)}</h3>
    <div class="popup-carte-kpis">${lignes}</div>
    ${lien}
  </div>`
}

/** Le balisage du survol (nom + valeur éventuelle), échappé. */
export function rendreSurvolCarte(contenu: ContenuSurvolCarte): string {
  return `<div class="tooltip-carte">
    <span class="tooltip-carte-nom">${echapperHtml(contenu.nom)}</span>
    ${contenu.valeur ? `<span class="tooltip-carte-valeur">${echapperHtml(contenu.valeur)}</span>` : ''}
  </div>`
}

export interface OptionsControleurCarte {
  readonly obtenirCarte: () => CarteMaple | null
  readonly idRemplissage: () => string
  readonly contenuPopup: (territoire: string, feature: MapGeoJSONFeature) => ContenuPopupCarte
  readonly contenuSurvol: (territoire: string, feature: MapGeoJSONFeature) => ContenuSurvolCarte
  readonly surClicTerritoire?: (territoire: string, feature: MapGeoJSONFeature) => void
}

export interface ControleurCarte {
  readonly surClic: (e: MapLayerMouseEvent) => void
  readonly surSurvol: (e: MapLayerMouseEvent) => void
  readonly fermerTooltip: () => void
  readonly ouvrirPopup: (feature: MapGeoJSONFeature, lngLat: maplibregl.LngLat, notifier?: boolean) => void
  readonly rafraichirPopup: (feature: MapGeoJSONFeature) => void
  readonly territoirePopup: () => string | null
  readonly positionPopup: () => readonly [number, number] | null
  readonly detruire: () => void
}

/** Popup + survol d'une carte de territoires : un seul état, deux appelants. */
export function creerControleurCarte(options: OptionsControleurCarte): ControleurCarte {
  let popup: Popup | null = null
  let popupTerritoire: string | null = null
  let popupPosition: [number, number] | null = null
  let tooltip: Popup | null = null
  let tooltipSousPopup = false

  function fermerTooltip(): void {
    tooltip?.remove()
    tooltip = null
    tooltipSousPopup = false
  }

  function afficherTooltip(feature: MapGeoJSONFeature, lngLat: maplibregl.LngLat): void {
    const carte = options.obtenirCarte()
    if (!carte) return
    const territoire = String(feature.properties.territoire)
    const html = rendreSurvolCarte(options.contenuSurvol(territoire, feature))
    // ADR-0019 : un popup ouvert ancre le tooltip à son propre point, décalé
    // vers le bas — le tooltip ne suit plus le curseur dans l'empreinte du popup.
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
      .addTo(carte)
  }

  function ouvrirPopup(feature: MapGeoJSONFeature, lngLat: maplibregl.LngLat, notifier = true): void {
    const carte = options.obtenirCarte()
    if (!carte) return
    fermerTooltip()
    const territoire = String(feature.properties.territoire)
    if (notifier) options.surClicTerritoire?.(territoire, feature)
    const contenu = rendrePopupCarte(options.contenuPopup(territoire, feature))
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
      .addTo(carte)
    popup = nouveauPopup
    popupTerritoire = territoire
    popupPosition = [lngLat.lng, lngLat.lat]
    // La fermeture par le bouton ✕ ou closeOnClick passe par l'événement 'close'
    // de MapLibre, hors de surClic — on oublie l'instance pour que le tooltip
    // revienne sous le curseur (ADR-0019). Garde d'identité : seul le popup
    // courant peut se refermer sur lui-même.
    nouveauPopup.on('close', () => {
      if (popup === nouveauPopup) {
        popup = null
        popupTerritoire = null
        popupPosition = null
      }
    })
  }

  function surClic(e: MapLayerMouseEvent): void {
    const carte = options.obtenirCarte()
    if (!carte) return
    const features = carte.queryRenderedFeatures(e.point, { layers: [options.idRemplissage()] })
    if (features.length === 0) {
      popupTerritoire = null
      popupPosition = null
      popup?.remove()
      popup = null
      return
    }
    ouvrirPopup(features[0] as MapGeoJSONFeature, e.lngLat)
  }

  function surSurvol(e: MapLayerMouseEvent): void {
    const carte = options.obtenirCarte()
    if (!carte) return
    const features = carte.queryRenderedFeatures(e.point, { layers: [options.idRemplissage()] })
    carte.getCanvas().style.cursor = features.length > 0 ? 'pointer' : ''
    if (features.length === 0) {
      fermerTooltip()
      return
    }
    afficherTooltip(features[0] as MapGeoJSONFeature, e.lngLat)
  }

  function rafraichirPopup(feature: MapGeoJSONFeature): void {
    if (!popupTerritoire || !popupPosition) return
    const position = popupPosition
    if (!options.obtenirCarte()) return
    const ancienTerritoire = popupTerritoire
    ouvrirPopup(feature, new maplibregl.LngLat(position[0], position[1]), false)
    popupTerritoire = ancienTerritoire
  }

  function detruire(): void {
    popup?.remove()
    popup = null
    popupTerritoire = null
    popupPosition = null
    fermerTooltip()
  }

  return {
    surClic,
    surSurvol,
    fermerTooltip,
    ouvrirPopup,
    rafraichirPopup,
    territoirePopup: () => popupTerritoire,
    positionPopup: () => popupPosition,
    detruire,
  }
}
