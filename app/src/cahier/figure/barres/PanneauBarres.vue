<script lang="ts">
/**
 * Panneau Barres du dialogue de données (#1556) : il possède le parcours de
 * sélection de la marque bar (barres, segments, cible, verrou d'unité,
 * libellés) ET l'état de session du filtre par segments (brouillons par
 * segment, portée, validité, commit). Le brouillon n'est changé que par les
 * opérations de figure.
 */
import { ref } from 'vue'

import {
  FIGURE_AJOUTER_LABEL, FIGURE_BARRES_AJOUTER_DANS_GROUPE_LABEL, FIGURE_BARRES_EMPILER_LABEL,
  FIGURE_ENCODING_COURT_LABELS, FIGURE_FILTRE_PORTEE_AIDE_TEXT, FIGURE_FILTRE_PORTEE_FIGURE_LABEL,
  FIGURE_FILTRE_PORTEE_LABEL, FIGURE_RETIRER_VARIABLE_LABEL, FIGURE_SECTION_BARRES_LABEL,
  FIGURE_SECTION_FILTRE_LABEL, FIGURE_SECTION_TERRITOIRE_LABEL, FIGURE_VALIDER_LABEL,
  figureTerritoireSegmentsCountLabel,
} from '@/cahier/content'
import { cibleModeleDepuisSegment, selectionModeleDepuisSegments } from '../core/territoireOnglet'
import { resoudreFiltre, texteAppercuFiltre, type FiltreSpecData } from '../core/filtre'
import type { FigureModel } from '../grammar'
import {
  appliquerFiltreSegmentsBarres, changerPrereglage, definirEncodage, definirPartieBarres,
} from '../operations'
import type { FigurePrereglage } from '../prereglages'
import {
  ajouterBarre, ajouterBarreDansGroupe, assurerIdsBarres, barresVides, empilerSegment, raisonUniteDifferente,
  segmentDe, uniteIndicateur, uniteVerrouillee,
} from './brouillon'
import { courbeVide } from '../courbe/brouillon'
import {
  cleCibleSegment, idBarre, parserCibleSegment, sousBarres, type FigureBarsModel,
  type FigureBarsSpec,
} from './types'
import { descripteurBarres } from './descripteur'
import {
  aDesDetails, basculerOngletToile, coordonneesInitiales, copieFiltre, couleurToileEstDefaut,
  effacerEncodageToile, filtreVide, sourcesCouleurToile, territoiresDeBinding,
  type ControleurPanneau, type EnvironnementPanneau, type OngletDonnee,
} from '../panneaux'
import type {
  CahierFigureSpec, FigureCell, FigureEncoding, FigureLevel,
} from '../types'
import type { FigureDiscoveryResource } from '../discovery'
import type { Territoire } from '@/payload/types'

export type CibleBarre = { kind: 'nouvelle' } | { kind: 'segment'; barId: string } | { kind: 'groupe'; groupeId: string }

export interface ControleurPanneauBarres extends ControleurPanneau {
  readonly cibleBarre: CibleBarre
  definirCibleBarre(cible: CibleBarre): void
  readonly uniteBarres: string | null
  readonly porteeFiltre: 'figure' | 'segments'
  readonly segmentsFiltreChoisis: readonly string[]
  surPorteeFigure(): void
  basculerSegmentModeleFiltre(modelBarId: string, modelSegmentIndex: number, modeleBars: FigureBarsModel | null): void
}

export function creerPanneauBarres(env: EnvironnementPanneau): ControleurPanneauBarres {
  const cibleBarre = ref<CibleBarre>({ kind: 'nouvelle' })
  const draftFiltreFigure = ref<FiltreSpecData>(filtreVide())
  const brouillonsFiltreSegments = ref<Record<string, FiltreSpecData>>({})
  const segmentsFiltreModifies = ref<Record<string, true>>({})
  const multiSelectionEdiee = ref(false)
  const porteeFiltre = ref<'figure' | 'segments'>('figure')
  const segmentsFiltreChoisis = ref<string[]>([])

  function barsActives(): FigureBarsSpec { return env.brouillonActif().bars ?? barresVides() }

  function idsSegmentsDansLordre(cles: readonly string[], bars: FigureBarsSpec = barsActives()): string[] {
    const choisis = new Set(cles)
    return sousBarres(bars).flatMap((sous) => {
      const barId = idBarre(sous.barre, sous.indexPlat)
      return sous.barre.segments
        .map((_, segmentIndex) => cleCibleSegment(barId, segmentIndex))
        .filter((cle) => choisis.has(cle))
    })
  }
  function idsSegmentsChoisisDansLordre(): string[] {
    return idsSegmentsDansLordre(segmentsFiltreChoisis.value)
  }
  function clePorteeCourante(): string {
    if (porteeFiltre.value === 'figure') return 'figure'
    const premier = idsSegmentsChoisisDansLordre()[0]
    return premier ? `segment:${premier}` : 'figure'
  }
  function rangerBrouillon(cle: string, courant: FiltreSpecData): void {
    const copie = copieFiltre(courant)
    if (cle === 'figure') {
      draftFiltreFigure.value = copie
      return
    }
    if (cle.startsWith('segment:')) {
      const id = cle.slice('segment:'.length)
      brouillonsFiltreSegments.value = { ...brouillonsFiltreSegments.value, [id]: copie }
    }
  }
  function chargerBrouillon(cle: string): FiltreSpecData {
    if (cle === 'figure') return copieFiltre(draftFiltreFigure.value)
    const id = cle.slice('segment:'.length)
    const existant = brouillonsFiltreSegments.value[id]
    if (existant) return copieFiltre(existant)
    const cible = parserCibleSegment(id)
    const sous = cible
      ? sousBarres(barsActives()).find((s) => idBarre(s.barre, s.indexPlat) === cible.barId)
      : undefined
    const stocke = cible ? sous?.barre.segments[cible.segmentIndex]?.filtre : undefined
    const initial = stocke ? copieFiltre(stocke) : filtreVide()
    brouillonsFiltreSegments.value = { ...brouillonsFiltreSegments.value, [id]: copieFiltre(initial) }
    return copieFiltre(initial)
  }
  function basculerContexteFiltre(cleAvant: string): void {
    const cleApres = clePorteeCourante()
    if (cleApres === cleAvant) return
    rangerBrouillon(cleAvant, env.draftFiltre())
    env.setDraftFiltre(chargerBrouillon(cleApres))
  }
  function scellerMultiSelectionEditee(): void {
    if (!multiSelectionEdiee.value) return
    const choisies = idsSegmentsChoisisDansLordre()
    if (!choisies.length) { multiSelectionEdiee.value = false; return }
    const brouillons = { ...brouillonsFiltreSegments.value }
    const modifiees = { ...segmentsFiltreModifies.value }
    const courant = env.draftFiltre()
    for (const id of choisies) {
      brouillons[id] = copieFiltre(courant)
      modifiees[id] = true
    }
    brouillonsFiltreSegments.value = brouillons
    segmentsFiltreModifies.value = modifiees
    multiSelectionEdiee.value = false
  }

  function surPorteeFigure(): void {
    const cleAvant = clePorteeCourante()
    scellerMultiSelectionEditee()
    porteeFiltre.value = 'figure'
    segmentsFiltreChoisis.value = []
    multiSelectionEdiee.value = false
    basculerContexteFiltre(cleAvant)
  }
  function basculerSegmentFiltre(cle: string): void {
    const cleAvant = clePorteeCourante()
    scellerMultiSelectionEditee()
    const restants = new Set(segmentsFiltreChoisis.value)
    if (restants.has(cle)) restants.delete(cle)
    else restants.add(cle)
    segmentsFiltreChoisis.value = idsSegmentsDansLordre([...restants])
    porteeFiltre.value = segmentsFiltreChoisis.value.length ? 'segments' : 'figure'
    multiSelectionEdiee.value = false
    basculerContexteFiltre(cleAvant)
  }
  function basculerSegmentModeleFiltre(modelBarId: string, modelSegmentIndex: number, modeleBars: FigureBarsModel | null): void {
    const cible = cibleModeleDepuisSegment(barsActives(), modeleBars, modelBarId, modelSegmentIndex)
    if (cible) basculerSegmentFiltre(cible.key)
  }
  function surSelectionTerritoireFiltre(clesSegments: readonly string[]): void {
    const cible = idsSegmentsDansLordre(clesSegments)
    const porteeCible: 'figure' | 'segments' = cible.length ? 'segments' : 'figure'
    if (porteeFiltre.value === porteeCible && segmentsFiltreChoisis.value.join(',') === cible.join(',')) return
    const cleAvant = clePorteeCourante()
    scellerMultiSelectionEditee()
    segmentsFiltreChoisis.value = cible
    porteeFiltre.value = porteeCible
    multiSelectionEdiee.value = false
    basculerContexteFiltre(cleAvant)
  }
  function surDraftFiltre(next: FiltreSpecData): void {
    if (porteeFiltre.value !== 'segments') return
    const premier = idsSegmentsChoisisDansLordre()[0]
    if (!premier) return
    brouillonsFiltreSegments.value = { ...brouillonsFiltreSegments.value, [premier]: copieFiltre(next) }
    segmentsFiltreModifies.value = { ...segmentsFiltreModifies.value, [premier]: true }
    if (segmentsFiltreChoisis.value.length > 1) multiSelectionEdiee.value = true
  }

  function filtresSegmentsEffectifs(): Record<string, FiltreSpecData> {
    const effectifs: Record<string, FiltreSpecData> = {}
    for (const id of Object.keys(segmentsFiltreModifies.value)) {
      const filtre = brouillonsFiltreSegments.value[id]
      if (filtre) effectifs[id] = copieFiltre(filtre)
    }
    if (porteeFiltre.value === 'segments') {
      const choisies = idsSegmentsChoisisDansLordre()
      if (choisies.length > 1 && multiSelectionEdiee.value) {
        const courant = env.draftFiltre()
        for (const id of choisies) effectifs[id] = copieFiltre(courant)
      } else {
        const premier = choisies[0]
        if (premier && segmentsFiltreModifies.value[premier]) {
          effectifs[premier] = copieFiltre(env.draftFiltre())
        }
      }
    }
    return effectifs
  }

  function erreurDe(filtre: FiltreSpecData | null | undefined): { message: string } | null {
    return filtre && Object.keys(filtre.conditions).length ? resoudreFiltre(filtre).erreur : null
  }
  function erreurFiltreSupplementaire(): { message: string } | null {
    if (porteeFiltre.value === 'segments') {
      const figure = erreurDe(draftFiltreFigure.value)
      if (figure) return figure
    }
    for (const id of Object.keys(segmentsFiltreModifies.value)) {
      const err = erreurDe(brouillonsFiltreSegments.value[id])
      if (err) return err
    }
    return null
  }

  function filtreFigure(): FiltreSpecData {
    return porteeFiltre.value === 'segments' ? draftFiltreFigure.value : env.draftFiltre()
  }
  function filtresSegmentsTerritoire(): Record<string, FiltreSpecData> {
    const effectifs = filtresSegmentsEffectifs()
    const out: Record<string, FiltreSpecData> = {}
    for (const sous of sousBarres(barsActives())) {
      const barId = idBarre(sous.barre, sous.indexPlat)
      sous.barre.segments.forEach((segment, segmentIndex) => {
        const cle = cleCibleSegment(barId, segmentIndex)
        const filtre = effectifs[cle] ?? segment.filtre
        if (filtre) out[cle] = copieFiltre(filtre)
      })
    }
    return out
  }
  function appliquerFiltresSegments(spec: CahierFigureSpec): CahierFigureSpec {
    let next = spec
    for (const [cle, filtre] of Object.entries(filtresSegmentsEffectifs())) {
      next = appliquerFiltreSegmentsBarres(next, [cle], filtre)
    }
    return next
  }
  function territoiresSegments(): Territoire[] {
    const resolus: Territoire[] = []
    const idsChoisis = porteeFiltre.value === 'segments' && segmentsFiltreChoisis.value.length
      ? new Set(idsSegmentsChoisisDansLordre())
      : null
    const lecture = { reference: env.reference(), territoire: env.territoire() }
    for (const sous of sousBarres(barsActives())) {
      const barId = idBarre(sous.barre, sous.indexPlat)
      sous.barre.segments.forEach((segment, segmentIndex) => {
        if (idsChoisis && !idsChoisis.has(cleCibleSegment(barId, segmentIndex))) return
        resolus.push(...territoiresDeBinding(segment.territory, lecture))
      })
    }
    return resolus
  }
  function apercuFiltre(modele: FigureModel | null, specApercu: CahierFigureSpec | null): string | null | undefined {
    if (!(porteeFiltre.value === 'segments' && modele?.bars && segmentsFiltreChoisis.value.length)) return undefined
    // Erreur de figure d'abord (globale, lue sur le modèle composé)…
    if (modele.filterInfo?.erreur) return modele.filterInfo.erreur
    const cibles = idsSegmentsChoisisDansLordre()
      .map(parserCibleSegment)
      .filter((cible): cible is NonNullable<typeof cible> => cible !== null)
    // …puis l'erreur d'UN segment choisi, lue sur la spec d'aperçu.
    const plats = specApercu?.bars ? sousBarres(specApercu.bars) : []
    for (const cible of cibles) {
      const segment = plats.find((s) => idBarre(s.barre, s.indexPlat) === cible.barId)
        ?.barre.segments[cible.segmentIndex]
      const erreur = resoudreFiltre(segment?.filtre).erreur
      if (erreur) return erreur.message
    }
    const clesModele = new Set(selectionModeleDepuisSegments(barsActives(), modele.bars, cibles))
    const bars = modele.bars.bars
      .map((barre) => {
        const segments = barre.segments.filter((_, segmentIndex) =>
          clesModele.has(cleCibleSegment(barre.id ?? barre.key, segmentIndex)))
        return segments.length ? { ...barre, segments } : null
      })
      .filter((barre): barre is NonNullable<typeof barre> => barre !== null)
    const parId = new Map(bars.map((barre) => [barre.id, barre]))
    return texteAppercuFiltre({
      ...modele,
      bars: {
        ...modele.bars,
        bars,
        groupes: modele.bars.groupes
          .map((g) => ({ ...g, barres: g.barres.map((b) => parId.get(b.id)).filter((b): b is NonNullable<typeof b> => b !== undefined) }))
          .filter((g) => g.barres.length > 0),
      },
      filterInfo: modele.filterInfo ? { ...modele.filterInfo, erreur: null } : modele.filterInfo,
    })
  }

  function coordonneesCompletes(res: FigureDiscoveryResource | null, draftCoords: Record<string, string>): boolean {
    if (!res) return false
    return (res.cellule?.coordinates ?? []).every((coord) => !!draftCoords[coord.name])
  }

  function commettreSegment(): boolean {
    const res = env.selectedResource()
    if (!res) return false
    if (!coordonneesCompletes(res, env.draftCoords())) return false
    const segment = segmentDe({ resource: res.resource_id, coordinates: { ...env.draftCoords() } } as FigureCell)
    const cible = cibleBarre.value
    env.appliquerAuBrouillon((spec) => {
      const bars = spec.bars ?? barresVides()
      const nextBars = cible.kind === 'nouvelle'
        ? ajouterBarre(bars, segment)
        : cible.kind === 'groupe'
          ? ajouterBarreDansGroupe(bars, cible.groupeId, segment)
          : empilerSegment(bars, cible.barId, segment)
      return definirPartieBarres(spec, nextBars)
    })
    cibleBarre.value = { kind: 'nouvelle' }
    env.resetDetail()
    return true
  }

  function raisonIndisponible(resource: FigureDiscoveryResource): string | null {
    const raisonIneligible = descripteurBarres.raisonRessourceIneligible(resource) ?? null
    if (raisonIneligible) return raisonIneligible
    const unite = uniteIndicateur(resource, resource.resource_id, resource.cellule?.default_point)
    const uniteBarres = uniteVerrouillee(barsActives(), env.discovery())
    return raisonUniteDifferente(uniteBarres, unite, sousBarres(barsActives()).length === 0)
  }

  function onglets(): readonly OngletDonnee[] {
    const bars = barsActives()
    const actif = env.activeEncoding()
    const surFiltre = env.onglet() === 'filtre'
    const colour = env.encodagesActifs().colour
    return [
      {
        id: 'toile',
        label: FIGURE_SECTION_BARRES_LABEL,
        choix: `${sousBarres(bars).length} barre${sousBarres(bars).length > 1 ? 's' : ''}`,
        actif: env.onglet() === 'donnees' && actif !== 'colour',
      },
      {
        id: 'territoire',
        label: FIGURE_SECTION_TERRITOIRE_LABEL,
        choix: figureTerritoireSegmentsCountLabel(
          sousBarres(bars).reduce((nombre, sous) => nombre + sous.barre.segments.length, 0),
        ),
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
        rempli: Object.values(env.draftFiltre().conditions).some((c) => !c.libre)
          || Object.values(draftFiltreFigure.value.conditions).some((c) => !c.libre)
          || Object.values(brouillonsFiltreSegments.value).some((filtre) =>
            Object.values(filtre.conditions).some((c) => !c.libre))
          || sousBarres(bars).some((sous) =>
            sous.barre.segments.some((segment) =>
              segment.filtre && Object.values(segment.filtre.conditions).some((c) => !c.libre))),
      },
    ]
  }

  function surOnglet(id: string): void {
    basculerOngletToile(env, id)
  }

  function choisirRessource(hit: Parameters<ControleurPanneau['choisirRessource']>[0]): void {
    const r = hit.resource
    const coords = coordonneesInitiales(hit)
    env.setSelectedResourceId(r.resource_id)
    env.setDraftCoords(coords)
    const aDetails = aDesDetails(r)
    if (env.activeEncoding() !== 'colour') {
      if (!aDetails) commettreSegment()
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

  function commettreAvantValider(): void {
    if (env.activeEncoding() !== 'colour') {
      const res = env.selectedResource()
      if (res && coordonneesCompletes(res, env.draftCoords())) commettreSegment()
    } else {
      env.applyCurrentToEncoding()
    }
  }

  function selectionPendanteComplete(): boolean {
    if (env.activeEncoding() === 'colour') return false
    return Boolean(env.selectedResource()) && coordonneesCompletes(env.selectedResource(), env.draftCoords())
  }

  function estCompletPourValider(spec: CahierFigureSpec): boolean {
    return descripteurBarres.estComplet(spec, { requis: [], estValide: (c) => env.celluleValide(c) })
      || selectionPendanteComplete()
  }

  function libelleAction(): string | undefined {
    if (env.activeEncoding() === 'colour') return undefined
    const res = env.selectedResource()
    if (!res || !coordonneesCompletes(res, env.draftCoords())) return FIGURE_VALIDER_LABEL
    return cibleBarre.value.kind === 'nouvelle'
      ? FIGURE_AJOUTER_LABEL
      : cibleBarre.value.kind === 'groupe' ? FIGURE_BARRES_AJOUTER_DANS_GROUPE_LABEL : FIGURE_BARRES_EMPILER_LABEL
  }

  function reinitialiser(): void {
    cibleBarre.value = { kind: 'nouvelle' }
    draftFiltreFigure.value = filtreVide()
    brouillonsFiltreSegments.value = {}
    segmentsFiltreModifies.value = {}
    multiSelectionEdiee.value = false
    porteeFiltre.value = 'figure'
    segmentsFiltreChoisis.value = []
  }

  function entrerMarque(): void {
    porteeFiltre.value = 'figure'
    segmentsFiltreChoisis.value = []
    multiSelectionEdiee.value = false
    cibleBarre.value = { kind: 'nouvelle' }
    env.setActiveEncoding(null)
    env.resetDetail()
  }

  const controleur: ControleurPanneauBarres = {
    get onglets() { return onglets() },
    niveauVisible: false,
    ariaLabelOnglets: undefined,
    modeFiltre: 'barres',
    modeTerritoire: 'barres',
    get partieBars() { return barsActives() },
    get partieCourbe() { return env.brouillonActif().courbe ?? courbeVide() },
    get sourcesCouleur() { return sourcesCouleurToile(env) },
    get couleurEstDefaut() { return couleurToileEstDefaut(env) },
    get cibleBarre() { return cibleBarre.value },
    definirCibleBarre(cible: CibleBarre): void { cibleBarre.value = cible },
    get uniteBarres() { return uniteVerrouillee(barsActives(), env.discovery()) },
    get porteeFiltre() { return porteeFiltre.value },
    get segmentsFiltreChoisis() { return segmentsFiltreChoisis.value },
    surPorteeFigure,
    basculerSegmentModeleFiltre,
    reinitialiser,
    reinitialiserDetail(): void {},
    normaliserBrouillon(spec: CahierFigureSpec): CahierFigureSpec {
      return spec.bars ? { ...spec, bars: assurerIdsBarres(spec.bars) } : spec
    },
    signatureApercu(): string {
      return JSON.stringify([
        porteeFiltre.value, segmentsFiltreChoisis.value.join(','), draftFiltreFigure.value,
        brouillonsFiltreSegments.value, segmentsFiltreModifies.value, multiSelectionEdiee.value,
      ])
    },
    niveauInitial(): FigureLevel { return 'commune' },
    encodageInitial(): FigureEncoding | null { return null },
    quitterMarque(): void {
      if (porteeFiltre.value === 'segments') surPorteeFigure()
    },
    entrerMarque,
    changerPrereglageAuSeinMarque(next: FigurePrereglage): void {
      env.appliquerAuBrouillon((spec) => changerPrereglage(spec, next))
    },
    choisirRessource,
    confirmer(): 'valider' | 'handled' {
      if (env.activeEncoding() !== 'colour') commettreSegment()
      return 'handled'
    },
    commettreAvantValider,
    selectionPendanteComplete,
    estCompletPourValider,
    raisonIndisponible,
    libelleAction,
    surCoord(name: string, value: string): void {
      env.setDraftCoords({ ...env.draftCoords(), [name]: value })
    },
    valeursChoisies(coordName: string): string[] {
      const valeur = env.draftCoords()[coordName]
      return valeur ? [valeur] : []
    },
    aDesValeursMultiples(): boolean { return false },
    aideAxe(): string | null { return null },
    aideMulti(): string | null { return null },
    estCoordAxe(): boolean { return false },
    texteCoordAxe(): string | null { return null },
    peutChoisirAxe(): boolean { return false },
    libelleChoisirAxe(): string | null { return null },
    surOnglet,
    filtreFigure,
    synchroniserFiltreFigure(filtre: FiltreSpecData): void {
      draftFiltreFigure.value = copieFiltre(filtre)
    },
    surDraftFiltre,
    erreurFiltreSupplementaire,
    appliquerApercu(spec: CahierFigureSpec): CahierFigureSpec {
      return appliquerFiltresSegments(spec)
    },
    appliquerFiltresSegments,
    filtresSegmentsTerritoire,
    territoiresSegments,
    apercuFiltre,
    surSelectionTerritoireFiltre,
    surPartieBars(bars: FigureBarsSpec): void {
      env.appliquerAuBrouillon((spec) => definirPartieBarres(spec, bars))
    },
    surPartieCourbe(): void {},
    effacerEncodage(enc: FigureEncoding): void {
      effacerEncodageToile(env, enc)
    },
    niveauxCiblesCouleur(spec: CahierFigureSpec): FigureLevel[] {
      const niveauCahier = spec.rows.level
      const niveaux = new Set<FigureLevel>()
      const lecture = { reference: env.reference(), territoire: env.territoire() }
      for (const sous of sousBarres(spec.bars ?? barresVides())) {
        for (const segment of sous.barre.segments) {
          const binding = segment.territory
          if (binding.kind === 'generator') { niveaux.add(binding.level); continue }
          for (const t of territoiresDeBinding(binding, lecture)) niveaux.add(t.type)
        }
      }
      return [...(niveaux.size ? niveaux : [niveauCahier])]
    },
  }
  return controleur
}
</script>

<script setup lang="ts">
import { computed } from 'vue'

import CahierBarChart from '../marks/CahierBarChart.vue'
import BarresCanvas from './BarresCanvas.vue'
import type { PropsPanneau } from '../panneaux'

const props = defineProps<PropsPanneau>()
const ctl = computed(() => props.controleur as ControleurPanneauBarres)
</script>

<template>
  <div class="panneau-marque">
    <section v-if="props.onglet === 'filtre'" class="choix-donnees__portee" :aria-label="FIGURE_FILTRE_PORTEE_LABEL">
      <div class="choix-donnees__portee-entete">
        <span class="choix-donnees__label">{{ FIGURE_FILTRE_PORTEE_LABEL }}</span>
        <button
          type="button"
          class="choix-donnees__portee-toggle"
          data-portee-figure
          :aria-pressed="ctl.porteeFiltre === 'figure'"
          @click="ctl.surPorteeFigure"
        >{{ FIGURE_FILTRE_PORTEE_FIGURE_LABEL }}</button>
      </div>
      <div class="choix-donnees__portee-canvas" data-canvas-portee contenteditable="false">
        <CahierBarChart
          v-if="props.modele?.bars"
          :bars="props.modele.bars"
          height="normal"
          :height-px="150"
          mode="lecteur"
          interactive
          selection-seule
          selection-segments
          toile
          :loading="props.loading"
          :selected-segments="ctl.segmentsFiltreChoisis"
          @select-segment="(barId: string, index: number) => ctl.basculerSegmentModeleFiltre(barId, index, props.modele?.bars ?? null)"
        />
      </div>
      <p class="choix-donnees__portee-aide">{{ FIGURE_FILTRE_PORTEE_AIDE_TEXT }}</p>
    </section>

    <BarresCanvas
      v-if="props.onglet === 'donnees' && props.activeEncoding !== 'colour'"
      class="choix-donnees__barres"
      :spec="ctl.partieBars"
      :modele="props.modele?.bars ?? null"
      :reference="props.reference"
      :cahier="props.territoire"
      :discovery="props.discovery"
      :unite="ctl.uniteBarres"
      :loading="props.loading"
      :cible="ctl.cibleBarre"
      @update:spec="ctl.surPartieBars($event)"
      @ajouter="ctl.definirCibleBarre({ kind: 'nouvelle' })"
      @empiler="(barId: string) => ctl.definirCibleBarre({ kind: 'segment', barId })"
      @ajouter-dans-groupe="(groupeId: string) => ctl.definirCibleBarre({ kind: 'groupe', groupeId })"
    />
  </div>
</template>

<style scoped>
.panneau-marque { display: contents; }
.choix-donnees__label { display: block; color: var(--text-secondary); font: var(--type-figure-label); letter-spacing: var(--type-figure-label-tracking); margin-bottom: 4px; }
.choix-donnees__barres { grid-column: 1 / -1; }
.choix-donnees__portee { grid-column: 1 / -1; min-width: 0; display: grid; gap: 6px; border: 1px solid color-mix(in srgb, var(--cahier-default) 22%, transparent); padding: 8px 10px; margin: 0; }
.choix-donnees__portee-entete { display: flex; flex-wrap: wrap; align-items: center; gap: 6px 12px; }
.choix-donnees__portee-toggle { min-height: 2rem; padding: 0.25rem 0.7rem; border: 1px solid color-mix(in srgb, var(--cahier-default) 30%, transparent); background: transparent; color: inherit; font: 500 0.85rem/1.3 var(--font-body); cursor: pointer; }
.choix-donnees__portee-toggle[aria-pressed="true"] { background: var(--ink); color: var(--paper); border-color: var(--ink); }
.choix-donnees__portee-canvas { min-width: 0; }
.choix-donnees__portee-aide { margin: 0; color: var(--text-secondary); font: var(--type-figure-legend); }
</style>
