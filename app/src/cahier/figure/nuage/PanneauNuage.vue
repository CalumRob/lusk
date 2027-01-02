<script lang="ts">
/**
 * Panneau Nuage du dialogue de données (#1556) : il possède le parcours de
 * sélection de la marque point — choisir une ressource et ses coordonnées,
 * confirmer un encodage, la sélection en attente au « Valider », l'éligibilité
 * et les libellés. Le brouillon n'est changé que par les opérations de figure.
 */
import {
  FIGURE_ENCODING_COURT_LABELS, FIGURE_RETIRER_VARIABLE_LABEL,
  FIGURE_SECTION_DONNEES_LABEL, FIGURE_SECTION_FILTRE_LABEL,
} from '@/cahier/content'
import { changerPrereglage, definirEncodage, retirerEncodage as retirerEncodageSpec } from '../operations'
import { FIGURE_ENCODINGS, type CahierFigureSpec, type FigureEncoding, type FigureLevel } from '../types'
import type { FigurePrereglage } from '../prereglages'
import { descripteurNuage } from './descripteur'
import {
  appliquerEncodageSansDetails, coordonneesInitiales, type ControleurPanneau, type EnvironnementPanneau,
  type OngletDonnee,
} from '../panneaux'

export function creerPanneauNuage(env: EnvironnementPanneau): ControleurPanneau {
  function onglets(): readonly OngletDonnee[] {
    const requis = env.requiredEncodings()
    const encodages = env.encodagesActifs()
    const actif = env.activeEncoding()
    const surFiltre = env.onglet() === 'filtre'
    return [
      ...FIGURE_ENCODINGS.map((enc) => ({
        id: enc,
        label: FIGURE_ENCODING_COURT_LABELS[enc],
        choix: env.etatEncodage(enc),
        actif: actif === enc && !surFiltre,
        requis: requis.includes(enc),
        rempli: env.celluleValide(encodages[enc]),
        retirerLabel: encodages[enc] != null && !requis.includes(enc)
          ? FIGURE_RETIRER_VARIABLE_LABEL
          : null,
      })),
      {
        id: 'filtre',
        label: FIGURE_SECTION_FILTRE_LABEL,
        choix: env.resumeFiltre(),
        actif: surFiltre,
        rempli: Object.values(env.draftFiltre().conditions).some((c) => !c.libre),
      },
    ]
  }

  function encodageInitial(_spec: CahierFigureSpec | null, prereglage: FigurePrereglage): FigureEncoding | null {
    const cible = env.targetEncoding()
    const target = cible === 'filtre' ? null : cible
    return target ?? prereglage.encodings[0] ?? 'x'
  }

  function choisirRessource(hit: Parameters<ControleurPanneau['choisirRessource']>[0]): void {
    const r = hit.resource
    const coords = coordonneesInitiales(hit)
    env.setSelectedResourceId(r.resource_id)
    env.setDraftCoords(coords)
    if (appliquerEncodageSansDetails(env, hit, coords)) return
    if (env.isPhone()) env.setMobileStep('details')
  }

  function confirmer(): 'valider' | 'handled' {
    if (!env.applyCurrentToEncoding()) return 'handled'
    const next = env.nextEncoding(env.activeEncoding())
    if (next) { env.selectEncoding(next); return 'handled' }
    return 'valider'
  }

  function commettreAvantValider(): boolean {
    // Aucun refus possible ici : un encodage incomplet laisse le brouillon tel
    // quel et le garde-fou d'exhaustivité de Valider décide (#1578 suite).
    env.applyCurrentToEncoding()
    return true
  }

  function estCompletPourValider(spec: CahierFigureSpec): boolean {
    return descripteurNuage.estComplet(spec, {
      requis: env.requiredEncodings(),
      estValide: (c) => env.celluleValide(c),
    })
  }

  function surCoord(name: string, value: string): void {
    env.setDraftCoords({ ...env.draftCoords(), [name]: value })
  }

  function valeursChoisies(coordName: string): string[] {
    const valeur = env.draftCoords()[coordName]
    return valeur ? [valeur] : []
  }

  function surOnglet(id: string): void {
    if (id === 'filtre') env.setOnglet('filtre')
    else env.selectEncoding(id as FigureEncoding)
  }

  function changerPrereglageAuSeinMarque(next: FigurePrereglage): void {
    env.appliquerAuBrouillon((spec) => {
      let nextSpec = changerPrereglage(spec, next)
      for (const enc of FIGURE_ENCODINGS) {
        const cell = nextSpec.encodings[enc]
        if (!cell) continue
        if (!env.celluleValide(cell)) nextSpec = retirerEncodageSpec(nextSpec, enc)
      }
      return nextSpec
    })
    const kept = env.brouillonActif().encodings
    const premierVide = next.encodings.find((e) => !env.celluleValide(kept[e])) ?? next.encodings[0] ?? null
    env.setActiveEncoding(premierVide)
    env.chargerEncodageDansDetail(premierVide)
  }

  function entrerMarque(prereglage: FigurePrereglage): void {
    if (env.onglet() === 'territoire') env.setOnglet('donnees')
    const kept = env.brouillonActif().encodings
    const premierVide = prereglage.encodings.find((e) => !env.celluleValide(kept[e])) ?? prereglage.encodings[0] ?? null
    env.setActiveEncoding(premierVide)
    env.chargerEncodageDansDetail(premierVide)
  }

  const controleur: ControleurPanneau = {
    get onglets() { return onglets() },
    niveauVisible: true,
    ariaLabelOnglets: FIGURE_SECTION_DONNEES_LABEL,
    niveauInitial(level: FigureLevel): FigureLevel { return level },
    encodageInitial,
    entrerMarque,
    changerPrereglageAuSeinMarque,
    choisirRessource,
    confirmer,
    commettreAvantValider,
    estCompletPourValider,
    surCoord,
    valeursChoisies,
    surOnglet,
    appliquerApercu(spec: CahierFigureSpec): CahierFigureSpec {
      const enc = env.activeEncoding()
      const res = env.selectedResource()
      if (enc && res) {
        const coords = res.cellule?.coordinates ?? []
        if (coords.every((c) => !!env.draftCoords()[c.name])) {
          return definirEncodage(spec, enc, { resource: res.resource_id, coordinates: { ...env.draftCoords() } })
        }
      }
      return spec
    },
    effacerEncodage(enc: FigureEncoding): void {
      env.appliquerAuBrouillon((spec) => retirerEncodageSpec(spec, enc))
    },
    niveauxCiblesCouleur(spec: CahierFigureSpec): FigureLevel[] {
      return [spec.rows.level]
    },
  }
  return controleur
}
</script>

<script setup lang="ts">
/**
 * La toile du Nuage (#1663 revue round 4) : le brouillon vivant dessiné par le
 * MÊME composant que la figure en page (`CahierScatterCloud`, via la facette de
 * rendu `renduNuage.propsEditeur` — jamais un second dessin), points et infobulle
 * du constructeur partagé `construireNuage`. Avant X/Y, le
 * modèle ne porte aucun point : le cadre tient avec le texte vide du modèle.
 */
import { computed } from 'vue'

import { APERCU_LABEL, FIGURE_AUCUN_POINT_TEXT, figurePlotLabel } from '@/cahier/content'
import { HAUTEUR_FIGURE_DEFAUT } from '@/cahier/document'
import { resoudreEspacementFigure } from '../espacement'
import { legendeFigurePresente } from '../elementsTexte'
import type { PropsPanneau } from '../panneaux'
import { stylesFigureReduite } from '../dialogue/toile'
import { construireNuage } from './points'
import { entreesLegendeNuage, renduNuage } from './rendu'
import CahierColourScaleLegend from '../CahierColourScaleLegend.vue'
import CahierFigureLegend from '@/fiche/prototype/CahierFigureLegend.vue'

const props = defineProps<PropsPanneau>()

// Points et infobulle : le constructeur unique partagé avec la page
// (#1663 revue round 5) — la carte des territoires y est construite une fois.
// La figure réduite (#1663 revue round 10) : le dessin seul est disposé à la
// taille réelle puis réduit ; aucun outil au-dessus à réserver.
const stylesFigure = computed(() => stylesFigureReduite({
  largeurReellePx: props.largeurFigurePx ?? 0,
  largeurReduitePx: props.largeurFigureReduitePx ?? 0,
  hauteurReduitePx: props.hauteurFigureReduitePx ?? 0,
  echelle: props.echelleFigure ?? 1,
  alignement: props.alignementFigure,
}))
const nuage = computed(() => construireNuage(props.modele, props.brouillon))
const scatterPoints = computed(() => nuage.value.points)
/** La légende du Brouillon (#1666) : même présence que la page (`figureLegend`). */
const legendePresente = computed(() => legendeFigurePresente(props.elementsPresents))
const entreesLegende = computed(() => entreesLegendeNuage(props.modele))
const marquesLegende = computed<Record<string, string>>(() =>
  Object.fromEntries(entreesLegende.value.flatMap((entree) => (entree.color ? [[entree.key, entree.color]] : []))))

const propsNuage = computed<Record<string, unknown> | null>(() => {
  const modele = props.modele
  const spec = props.specResolue
  if (!modele || !spec) return null
  return renduNuage.propsEditeur({
    uid: 'editeur-nuage',
    spec,
    modele,
    // Sans élément `figureAxisY` dans le Brouillon, aucun titre n'est réservé
    // au rail (#1607, même résolution que la page) ; absent du prop = présent.
    axisYText: props.elementsPresents && !props.elementsPresents.includes('figureAxisY')
      ? ''
      : (modele.axes.y?.title ?? ''),
    height: props.hauteurFigure ?? HAUTEUR_FIGURE_DEFAUT,
    espacement: resoudreEspacementFigure(props.brouillon),
    plotLabel: figurePlotLabel(modele.points.length, modele.title),
    loading: props.loading,
    erreur: null,
    editable: true,
    domainKey: JSON.stringify(props.brouillon.encodings ?? {}),
    scatterPoints: scatterPoints.value,
    describe: nuage.value.describe,
    onGeometry: () => {},
    onEditBarLabel: () => {},
    onEditGroupLabel: () => {},
  })
})
</script>

<template>
  <div class="panneau-marque" data-panneau-marque="nuage">
    <section class="nuage-toile" data-nuage-canvas>
      <!-- Épinglable sur téléphone (#1663 revue round 12) : la figure seule, sans barre d'outils.
           Le repère d'aperçu vit sur l'ensemble épinglable (role region) : la section
           devient `display: contents` sur téléphone sans perdre son repère. -->
      <div class="canvas-epingle" role="region" :aria-label="APERCU_LABEL">
        <div class="canvas-figure" :style="stylesFigure.boite">
          <div class="canvas-figure__contenu" data-figure-contenu :style="stylesFigure.contenu">
            <component :is="renduNuage.composant" v-if="propsNuage" v-bind="propsNuage" />
            <p v-else class="nuage-toile__vide">{{ FIGURE_AUCUN_POINT_TEXT }}</p>
            <CahierColourScaleLegend v-if="legendePresente && props.modele?.colourLegend" :legend="props.modele.colourLegend" />
            <CahierFigureLegend v-else-if="legendePresente && entreesLegende.length" :entries="entreesLegende" :mark-colors="marquesLegende" />
          </div>
        </div>
      </div>
    </section>
  </div>
</template>

<style scoped>
.panneau-marque { display: contents; }
.nuage-toile { min-width: 0; width: 100%; }
.nuage-toile__vide { margin: 0; color: var(--text-secondary); font: var(--type-figure-legend); text-align: center; }
</style>
