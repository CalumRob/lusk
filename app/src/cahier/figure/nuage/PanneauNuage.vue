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
import { barresVides } from '../barres/brouillon'
import { courbeVide } from '../courbe/brouillon'
import { changerPrereglage, definirEncodage, retirerEncodage as retirerEncodageSpec } from '../operations'
import { FIGURE_ENCODINGS, type CahierFigureSpec, type FigureEncoding, type FigureLevel } from '../types'
import type { FigurePrereglage } from '../prereglages'
import type { FigureDiscoveryResource } from '../discovery'
import { descripteurNuage } from './descripteur'
import {
  aDesDetails, coordonneesInitiales, type ControleurPanneau, type EnvironnementPanneau,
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
    const aDetails = aDesDetails(r)
    const enc = env.activeEncoding()
    if (enc && !aDetails) {
      env.appliquerAuBrouillon((spec) => definirEncodage(spec, enc, { resource: r.resource_id, coordinates: { ...coords } }))
      const next = env.nextRequiredEmpty(enc)
      if (next) { env.selectEncoding(next); return }
    }
    if (env.isPhone()) env.setMobileStep('details')
  }

  function confirmer(): 'valider' | 'handled' {
    if (!env.applyCurrentToEncoding()) return 'handled'
    const next = env.nextEncoding(env.activeEncoding())
    if (next) { env.selectEncoding(next); return 'handled' }
    return 'valider'
  }

  function commettreAvantValider(): void {
    env.applyCurrentToEncoding()
  }

  function selectionPendanteComplete(): boolean { return false }

  function estCompletPourValider(spec: CahierFigureSpec): boolean {
    return descripteurNuage.estComplet(spec, {
      requis: env.requiredEncodings(),
      estValide: (c) => env.celluleValide(c),
    })
  }

  function raisonIndisponible(_resource: FigureDiscoveryResource): string | null {
    return null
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
    modeFiltre: 'nuage',
    modeTerritoire: 'courbe',
    get partieBars() { return env.brouillonActif().bars ?? barresVides() },
    get partieCourbe() { return env.brouillonActif().courbe ?? courbeVide() },
    sourcesCouleur: [],
    couleurEstDefaut: false,
    reinitialiser(): void {},
    reinitialiserDetail(): void {},
    normaliserBrouillon(spec: CahierFigureSpec): CahierFigureSpec { return spec },
    signatureApercu(): string { return '' },
    niveauInitial(level: FigureLevel): FigureLevel { return level },
    encodageInitial,
    quitterMarque(): void {},
    entrerMarque,
    changerPrereglageAuSeinMarque,
    choisirRessource,
    confirmer,
    commettreAvantValider,
    selectionPendanteComplete,
    estCompletPourValider,
    raisonIndisponible,
    libelleAction(): string | undefined { return undefined },
    surCoord,
    valeursChoisies,
    aDesValeursMultiples(): boolean { return false },
    aideAxe(): string | null { return null },
    aideMulti(): string | null { return null },
    estCoordAxe(): boolean { return false },
    texteCoordAxe(): string | null { return null },
    peutChoisirAxe(): boolean { return false },
    libelleChoisirAxe(): string | null { return null },
    surOnglet,
    filtreFigure() { return env.draftFiltre() },
    synchroniserFiltreFigure(): void {},
    surDraftFiltre(): void {},
    erreurFiltreSupplementaire(): { message: string } | null { return null },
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
    appliquerFiltresSegments(spec: CahierFigureSpec): CahierFigureSpec { return spec },
    filtresSegmentsTerritoire(): Record<string, never> { return {} },
    territoiresSegments() { return [] },
    apercuFiltre(): string | null | undefined { return undefined },
    surSelectionTerritoireFiltre(): void {},
    surPartieBars(): void {},
    surPartieCourbe(): void {},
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
import type { PropsPanneau } from '../panneaux'

defineProps<PropsPanneau>()
</script>

<template>
  <span class="panneau-marque" data-panneau-marque="nuage" aria-hidden="true" />
</template>

<style scoped>
.panneau-marque { display: none; }
</style>
