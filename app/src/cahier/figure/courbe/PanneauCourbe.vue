<script lang="ts">
/**
 * Panneau Courbe du dialogue de données (#1556) : il possède le parcours de
 * sélection de la marque line — axe verrouillé ou désigné, séries, sélection
 * multi-valeurs, cibles, éligibilité (axe + unité) et libellés. Le brouillon
 * n'est changé que par les opérations de figure.
 */
import { ref } from 'vue'

import { celluleCoordinateName } from '@/atelier/celluleLabels'
import {
  FIGURE_COURBE_AXE_AIDE_TEXT,
  FIGURE_COURBE_CHOISIR_AXE_LABEL,
  FIGURE_COURBE_MULTI_VALEURS_AIDE_TEXT,
  FIGURE_COURBE_REMPLACER_LABEL,
  FIGURE_ENCODING_COURT_LABELS,
  FIGURE_RETIRER_VARIABLE_LABEL,
  FIGURE_SECTION_COURBE_LABEL,
  FIGURE_SECTION_FILTRE_LABEL,
  FIGURE_SECTION_TERRITOIRE_LABEL,
  FIGURE_VALIDER_LABEL,
  figureCourbeAjouterSeriesLabel,
  figureCourbeAxeLabel,
  figureCourbeSeriesCountLabel,
} from '@/cahier/content'
import type { Territoire } from '@/payload/types'
import {
  ajouterSerie, assurerIdsCourbe, axeVerrouille, courbeVide, definirCelluleSerie, libelleAxe,
  raisonAxeDifferent, serieDe, uniteCourbeVerrouillee,
} from './brouillon'
import { barresVides, raisonUniteDifferente, uniteIndicateur } from '../barres/brouillon'
import { changerPrereglage, definirPartieCourbe } from '../operations'
import type { FigurePrereglage } from '../prereglages'
import type { FigureDiscoveryResource } from '../discovery'
import { descripteurCourbe } from './descripteur'
import {
  aDesDetails, basculerOngletToile, coordonneesInitiales, couleurToileEstDefaut,
  effacerEncodageToile, sourcesCouleurToile, territoiresDeBinding,
  type ControleurPanneau, type EnvironnementPanneau, type OngletDonnee,
} from '../panneaux'
import { definirEncodage } from '../operations'
import type { CahierFigureSpec, FigureCell, FigureEncoding, FigureLevel } from '../types'
import type { FigureCourbeSpec } from './types'

export type CibleCourbe = { kind: 'nouvelle' } | { kind: 'cellule'; serieId: string }

export interface ControleurPanneauCourbe extends ControleurPanneau {
  readonly cibleCourbe: CibleCourbe
  definirCibleCourbe(cible: CibleCourbe): void
  readonly uniteCourbe: string | null
  readonly axeLibelle: string | null
}

export function creerPanneauCourbe(env: EnvironnementPanneau): ControleurPanneauCourbe {
  const cibleCourbe = ref<CibleCourbe>({ kind: 'nouvelle' })
  const draftAxeCourbe = ref<string | null>(null)
  const draftMultiCourbe = ref<Record<string, string[]>>({})

  function courbeActive(): FigureCourbeSpec { return env.brouillonActif().courbe ?? courbeVide() }
  function axeVerrouilleCourant(): string | null { return axeVerrouille(courbeActive(), env.discovery()) }
  function axeCourant(): string | null { return axeVerrouilleCourant() ?? draftAxeCourbe.value }
  function axeSaisie(): string | null { return axeVerrouilleCourant() ?? draftAxeCourbe.value }
  function uniteCourbe(): string | null { return uniteCourbeVerrouillee(courbeActive(), env.discovery()) }
  function premierResourceSerie(): FigureDiscoveryResource | undefined {
    const premiere = courbeActive().series[0]
    if (premiere) return env.discovery().find((r) => r.resource_id === premiere.cell.resource)
    return env.selectedResource() ?? undefined
  }
  function axeLibelle(): string | null {
    const axe = axeSaisie()
    if (!axe) return null
    const res = premierResourceSerie()
    return res ? libelleAxe(res, axe) : axe
  }

  function coordonneesSerie(coordNames: readonly string[]): string[] {
    return coordNames.filter((name) => name !== axeSaisie())
  }
  function valeursChoisies(coordName: string): string[] {
    if (env.activeEncoding() === 'colour') {
      const valeur = env.draftCoords()[coordName]
      return valeur ? [valeur] : []
    }
    return draftMultiCourbe.value[coordName] ?? []
  }
  function coordonneesSerieCompletes(): boolean {
    const res = env.selectedResource()
    const axe = axeSaisie()
    if (!res || !axe || (descripteurCourbe.raisonRessourceIneligible(res) ?? null)) return false
    const coords = res.cellule?.coordinates ?? []
    if (!coords.some((c) => c.name === axe)) return false
    return coords.every((c) => c.name === axe || valeursChoisies(c.name).length > 0)
  }
  function cellulesSeriesEnCours(): FigureCell[] {
    const res = env.selectedResource()
    const axe = axeSaisie()
    if (!res || !axe || (descripteurCourbe.raisonRessourceIneligible(res) ?? null)) return []
    const coords = res.cellule?.coordinates ?? []
    if (!coords.some((c) => c.name === axe)) return []
    let combinaisons: Array<Record<string, string>> = [{}]
    for (const coord of coords) {
      if (coord.name === axe) continue
      const choisies = new Set(valeursChoisies(coord.name))
      const valeurs = coord.values.map((v) => v.value).filter((v) => choisies.has(v))
      if (!valeurs.length) return []
      combinaisons = combinaisons.flatMap((combo) => valeurs.map((v) => ({ ...combo, [coord.name]: v })))
    }
    return combinaisons.map((coordinates) => ({ resource: res.resource_id, coordinates }))
  }
  function commettreSerie(): boolean {
    const cells = cellulesSeriesEnCours()
    const axe = axeCourant()
    if (!cells.length || !axe) return false
    const cible = cibleCourbe.value
    env.appliquerAuBrouillon((spec) => {
      const courbe = spec.courbe ?? courbeVide()
      let nextCourbe = courbe
      if (cible.kind === 'cellule') {
        nextCourbe = definirCelluleSerie(courbe, cible.serieId, cells[0]!)
      } else {
        for (const cell of cells) nextCourbe = ajouterSerie(nextCourbe, serieDe(cell), axe)
      }
      return definirPartieCourbe(spec, nextCourbe)
    })
    draftAxeCourbe.value = null
    cibleCourbe.value = { kind: 'nouvelle' }
    env.resetDetail()
    return true
  }
  function choisirAxe(nom: string): void {
    draftAxeCourbe.value = nom
    const coords = env.draftCoords()
    if (coords[nom] !== undefined) {
      const next = { ...coords }
      delete next[nom]
      env.setDraftCoords(next)
    }
    if (draftMultiCourbe.value[nom] !== undefined) {
      const nextMulti = { ...draftMultiCourbe.value }
      delete nextMulti[nom]
      draftMultiCourbe.value = nextMulti
    }
  }
  function aDesValeursMultiples(): boolean {
    if (env.activeEncoding() === 'colour' || cibleCourbe.value.kind !== 'nouvelle') return false
    const res = env.selectedResource()
    const axe = axeSaisie()
    if (!res || !axe) return false
    return (res.cellule?.coordinates ?? []).some((coord) => coord.name !== axe && coord.values.length > 1)
  }

  function onglets(): readonly OngletDonnee[] {
    const courbe = courbeActive()
    const actif = env.activeEncoding()
    const surFiltre = env.onglet() === 'filtre'
    const colour = env.encodagesActifs().colour
    return [
      {
        id: 'toile',
        label: FIGURE_SECTION_COURBE_LABEL,
        choix: String(courbe.series.length),
        actif: env.onglet() === 'donnees' && actif !== 'colour',
      },
      {
        id: 'territoire',
        label: FIGURE_SECTION_TERRITOIRE_LABEL,
        choix: figureCourbeSeriesCountLabel(courbe.series.length),
        actif: env.onglet() === 'territoire',
      },
      {
        id: 'colour',
        label: FIGURE_ENCODING_COURT_LABELS.colour,
        choix: env.etatEncodage('colour'),
        actif: actif === 'colour' && !surFiltre,
        requis: false,
        rempli: Boolean(colour),
        retirerLabel: colour != null && !couleurToileEstDefaut(env) ? FIGURE_RETIRER_VARIABLE_LABEL : null,
      },
      {
        id: 'filtre',
        label: FIGURE_SECTION_FILTRE_LABEL,
        choix: env.resumeFiltre(),
        actif: surFiltre,
        rempli: Object.values(env.draftFiltre().conditions).some((c) => !c.libre),
      },
    ]
  }

  function choisirRessource(hit: Parameters<ControleurPanneau['choisirRessource']>[0]): void {
    const r = hit.resource
    if (draftAxeCourbe.value && !(r.cellule?.coordinates ?? []).some((coord) => coord.name === draftAxeCourbe.value)) {
      draftAxeCourbe.value = null
    }
    const coords = coordonneesInitiales(hit)
    env.setSelectedResourceId(r.resource_id)
    env.setDraftCoords(coords)
    const aDetails = aDesDetails(r)
    if (env.activeEncoding() !== 'colour') {
      const aChoisir = coordonneesSerie((r.cellule?.coordinates ?? []).map((c) => c.name))
      const multi: Record<string, string[]> = {}
      for (const coord of r.cellule?.coordinates ?? []) {
        if ((axeVerrouilleCourant() ?? draftAxeCourbe.value) === coord.name) continue
        const choisi = coords[coord.name]
        multi[coord.name] = choisi ? [choisi] : []
      }
      draftMultiCourbe.value = multi
      if (!aChoisir.length) commettreSerie()
      else if (env.isPhone()) env.setMobileStep('details')
      return
    }
    const enc = env.activeEncoding()
    if (enc && !aDetails) {
      env.appliquerAuBrouillon((spec) => definirEncodage(spec, enc, { resource: r.resource_id, coordinates: { ...coords } }))
      const next = env.nextRequiredEmpty(enc)
      if (next) { env.selectEncoding(next); return }
    }
    if (env.isPhone()) env.setMobileStep('details')
  }

  function raisonIndisponible(resource: FigureDiscoveryResource): string | null {
    const raisonIneligible = descripteurCourbe.raisonRessourceIneligible(resource) ?? null
    if (raisonIneligible) return raisonIneligible
    const unite = uniteIndicateur(resource, resource.resource_id, resource.cellule?.default_point)
    const courbe = courbeActive()
    const axe = axeVerrouilleCourant() ?? draftAxeCourbe.value
    const figureVide = courbe.series.length === 0 && !draftAxeCourbe.value
    const raisonAxe = raisonAxeDifferent(axe, axeLibelle(), resource, figureVide)
    if (raisonAxe) return raisonAxe
    return raisonUniteDifferente(uniteCourbe(), unite, courbe.series.length === 0)
  }

  function libelleAction(): string | undefined {
    if (env.activeEncoding() === 'colour') return undefined
    const res = env.selectedResource()
    if (!res || !coordonneesSerieCompletes()) return FIGURE_VALIDER_LABEL
    return cibleCourbe.value.kind === 'nouvelle'
      ? figureCourbeAjouterSeriesLabel(cellulesSeriesEnCours().length)
      : FIGURE_COURBE_REMPLACER_LABEL
  }

  function commettreAvantValider(): void {
    if (env.activeEncoding() !== 'colour') {
      if (env.selectedResource() && coordonneesSerieCompletes()) commettreSerie()
    } else {
      env.applyCurrentToEncoding()
    }
  }

  function selectionPendanteComplete(): boolean {
    if (env.activeEncoding() === 'colour') return false
    return Boolean(env.selectedResource()) && coordonneesSerieCompletes()
  }

  function estCompletPourValider(spec: CahierFigureSpec): boolean {
    return descripteurCourbe.estComplet(spec, { requis: [], estValide: (c) => env.celluleValide(c) })
      || selectionPendanteComplete()
  }

  function reinitialiser(): void {
    cibleCourbe.value = { kind: 'nouvelle' }
    draftAxeCourbe.value = null
    draftMultiCourbe.value = {}
  }

  function entrerMarque(): void {
    cibleCourbe.value = { kind: 'nouvelle' }
    draftAxeCourbe.value = null
    env.setActiveEncoding(null)
    env.resetDetail()
  }

  const controleur: ControleurPanneauCourbe = {
    get onglets() { return onglets() },
    niveauVisible: false,
    ariaLabelOnglets: undefined,
    modeFiltre: 'courbe',
    modeTerritoire: 'courbe',
    get partieBars() { return env.brouillonActif().bars ?? barresVides() },
    get partieCourbe() { return courbeActive() },
    get sourcesCouleur() { return sourcesCouleurToile(env) },
    get couleurEstDefaut() { return couleurToileEstDefaut(env) },
    get cibleCourbe() { return cibleCourbe.value },
    definirCibleCourbe(cible: CibleCourbe): void { cibleCourbe.value = cible },
    get uniteCourbe() { return uniteCourbe() },
    get axeLibelle() { return axeLibelle() },
    reinitialiser,
    reinitialiserDetail(): void { draftMultiCourbe.value = {} },
    normaliserBrouillon(spec: CahierFigureSpec): CahierFigureSpec {
      return spec.courbe ? { ...spec, courbe: assurerIdsCourbe(spec.courbe) } : spec
    },
    signatureApercu(): string { return '' },
    niveauInitial(): FigureLevel { return 'commune' },
    encodageInitial(): FigureEncoding | null { return null },
    quitterMarque(): void {},
    entrerMarque,
    changerPrereglageAuSeinMarque(next: FigurePrereglage): void {
      env.appliquerAuBrouillon((spec) => changerPrereglage(spec, next))
    },
    choisirRessource,
    confirmer(): 'valider' | 'handled' {
      if (env.activeEncoding() !== 'colour') commettreSerie()
      return 'handled'
    },
    commettreAvantValider,
    selectionPendanteComplete,
    estCompletPourValider,
    raisonIndisponible,
    libelleAction,
    surCoord(name: string, value: string): void {
      if (env.activeEncoding() !== 'colour') {
        if (cibleCourbe.value.kind === 'cellule') {
          env.setDraftCoords({ ...env.draftCoords(), [name]: value })
          draftMultiCourbe.value = { ...draftMultiCourbe.value, [name]: [value] }
          return
        }
        const res = env.selectedResource()
        const declarees = res?.cellule?.coordinates.find((c) => c.name === name)?.values.map((v) => v.value) ?? []
        const choisies = new Set(valeursChoisies(name))
        if (choisies.has(value)) choisies.delete(value)
        else choisies.add(value)
        const ordonnees = declarees.filter((v) => choisies.has(v))
        const nextCoords = { ...env.draftCoords() }
        if (ordonnees.length) nextCoords[name] = ordonnees[0]!
        else delete nextCoords[name]
        env.setDraftCoords(nextCoords)
        draftMultiCourbe.value = { ...draftMultiCourbe.value, [name]: ordonnees }
        return
      }
      env.setDraftCoords({ ...env.draftCoords(), [name]: value })
    },
    valeursChoisies,
    aDesValeursMultiples,
    aideAxe(): string | null {
      if (env.activeEncoding() === 'colour' || axeVerrouilleCourant()) return null
      return FIGURE_COURBE_AXE_AIDE_TEXT
    },
    aideMulti(): string | null {
      return aDesValeursMultiples() ? FIGURE_COURBE_MULTI_VALEURS_AIDE_TEXT : null
    },
    estCoordAxe(coordName: string): boolean {
      return env.activeEncoding() !== 'colour' && coordName === axeSaisie()
    },
    texteCoordAxe(coordName: string): string | null {
      const res = env.selectedResource()
      if (!res) return null
      return figureCourbeAxeLabel(celluleCoordinateName(res, coordName) || coordName)
    },
    peutChoisirAxe(coordName: string): boolean {
      return env.activeEncoding() !== 'colour' && !axeVerrouilleCourant() && coordName !== draftAxeCourbe.value
    },
    libelleChoisirAxe(): string | null { return FIGURE_COURBE_CHOISIR_AXE_LABEL },
    choisirAxe,
    surOnglet(id: string): void {
      basculerOngletToile(env, id)
    },
    filtreFigure() { return env.draftFiltre() },
    synchroniserFiltreFigure(): void {},
    surDraftFiltre(): void {},
    erreurFiltreSupplementaire(): { message: string } | null { return null },
    appliquerApercu(spec) { return spec },
    appliquerFiltresSegments(spec) { return spec },
    filtresSegmentsTerritoire(): Record<string, never> { return {} },
    territoiresSegments(): Territoire[] {
      const resolus: Territoire[] = []
      const lecture = { reference: env.reference(), territoire: env.territoire() }
      for (const serie of courbeActive().series) {
        resolus.push(...territoiresDeBinding(serie.territory, lecture))
      }
      return resolus
    },
    apercuFiltre(): string | null | undefined { return undefined },
    surSelectionTerritoireFiltre(): void {},
    surPartieBars(): void {},
    surPartieCourbe(courbe: FigureCourbeSpec): void {
      env.appliquerAuBrouillon((spec) => definirPartieCourbe(spec, courbe))
    },
    effacerEncodage(enc: FigureEncoding): void {
      effacerEncodageToile(env, enc)
    },
    niveauxCiblesCouleur(spec): FigureLevel[] {
      const niveauCahier = spec.rows.level
      const niveaux = new Set<FigureLevel>()
      const lecture = { reference: env.reference(), territoire: env.territoire() }
      for (const serie of spec.courbe?.series ?? []) {
        const binding = serie.territory
        if (binding.kind === 'generator') { niveaux.add(binding.level); continue }
        for (const t of territoiresDeBinding(binding, lecture)) niveaux.add(t.type)
      }
      return [...(niveaux.size ? niveaux : [niveauCahier])]
    },
  }
  return controleur
}
</script>

<script setup lang="ts">
import { computed } from 'vue'

import CourbeCanvas from './CourbeCanvas.vue'
import type { PropsPanneau } from '../panneaux'

const props = defineProps<PropsPanneau>()
const ctl = computed(() => props.controleur as ControleurPanneauCourbe)
</script>

<template>
  <div class="panneau-marque">
    <CourbeCanvas
      v-if="props.onglet === 'donnees' && props.activeEncoding !== 'colour'"
      class="choix-donnees__barres"
      :spec="ctl.partieCourbe"
      :modele="props.modele?.courbe ?? null"
      :reference="props.reference"
      :cahier="props.territoire"
      :unite="ctl.uniteCourbe"
      :axe-libelle="ctl.axeLibelle"
      :loading="props.loading"
      :cible="ctl.cibleCourbe"
      @update:spec="ctl.surPartieCourbe($event)"
      @ajouter="ctl.definirCibleCourbe({ kind: 'nouvelle' })"
      @changer-cellule="(serieId: string) => ctl.definirCibleCourbe({ kind: 'cellule', serieId })"
    />
  </div>
</template>

<style scoped>
.panneau-marque { display: contents; }
.choix-donnees__barres { grid-column: 1 / -1; }
</style>
