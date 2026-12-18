<script setup lang="ts">
import { ref } from 'vue'

import { FIGURE_AJOUTER_LABEL, FIGURE_BARRES_AJOUTER_DANS_GROUPE_LABEL, FIGURE_BARRES_EMPILER_LABEL, FIGURE_VALIDER_LABEL } from '@/cahier/content'
import { resoudreFiltre, type FiltreSpecData } from '../core/filtre'
import { appliquerFiltreSegmentsBarres, definirFiltreFigure, definirPartieBarres } from '../operations'
import { ajouterBarre, ajouterBarreDansGroupe, barresVides, empilerSegment, segmentDe } from './brouillon'
import { cleCibleSegment, idBarre, parserCibleSegment, sousBarres, type FigureBarsSpec } from './types'
import { cibleModeleDepuisSegment } from '../core/territoireOnglet'
import type { FigureModel } from '../grammar'
import type { ChoixRessource, ContextePanneau, ResultatChoixRessource } from '../panneaux/contrat'
import type { CahierFigureSpec, FigureCell } from '../types'

export type CibleBarre = { kind: 'nouvelle' } | { kind: 'segment'; barId: string } | { kind: 'groupe'; groupeId: string }

function copieFiltre(filtre: FiltreSpecData): FiltreSpecData { return JSON.parse(JSON.stringify(filtre)) as FiltreSpecData }
function filtreVide(): FiltreSpecData { return { conditions: {}, expression: '', auto: true } }

const cibleBarre = ref<CibleBarre>({ kind: 'nouvelle' })

const draftFiltreFigure = ref<FiltreSpecData>(filtreVide())
const brouillonsFiltreSegments = ref<Record<string, FiltreSpecData>>({})
const segmentsFiltreModifies = ref<Record<string, true>>({})
const multiSelectionEditee = ref(false)
const porteeFiltre = ref<'figure' | 'segments'>('figure')
const segmentsFiltreChoisis = ref<string[]>([])

function barsActives(spec: CahierFigureSpec): FigureBarsSpec { return spec.bars ?? barresVides() }

function idsSegmentsDansLordre(bars: FigureBarsSpec, cles: readonly string[]): string[] {
  const choisis = new Set(cles)
  return sousBarres(bars).flatMap((sous) => {
    const barId = idBarre(sous.barre, sous.indexPlat)
    return sous.barre.segments
      .map((_, segmentIndex) => cleCibleSegment(barId, segmentIndex))
      .filter((cle) => choisis.has(cle))
  })
}
let _barsCourants: FigureBarsSpec = barresVides()
function idsSegmentsDansLordreCourant(): string[] { return idsSegmentsDansLordre(_barsCourants, segmentsFiltreChoisis.value) }

function clePorteeCourante(): string {
  if (porteeFiltre.value === 'figure') return 'figure'
  const premier = idsSegmentsDansLordreCourant()[0]
  return premier ? `segment:${premier}` : 'figure'
}
function rangerBrouillon(cle: string, draftFiltre: FiltreSpecData): void {
  const copie = copieFiltre(draftFiltre)
  if (cle === 'figure') { draftFiltreFigure.value = copie; return }
  if (cle.startsWith('segment:')) {
    const id = cle.slice('segment:'.length)
    brouillonsFiltreSegments.value = { ...brouillonsFiltreSegments.value, [id]: copie }
  }
}
function chargerBrouillon(cle: string, bars: FigureBarsSpec): FiltreSpecData {
  if (cle === 'figure') return copieFiltre(draftFiltreFigure.value)
  const id = cle.slice('segment:'.length)
  const existant = brouillonsFiltreSegments.value[id]
  if (existant) return copieFiltre(existant)
  const cible = parserCibleSegment(id)
  const sous = cible ? sousBarres(bars).find((s) => idBarre(s.barre, s.indexPlat) === cible.barId) : undefined
  const stocke = cible ? sous?.barre.segments[cible.segmentIndex]?.filtre : undefined
  const initial = stocke ? copieFiltre(stocke) : filtreVide()
  brouillonsFiltreSegments.value = { ...brouillonsFiltreSegments.value, [id]: copieFiltre(initial) }
  return copieFiltre(initial)
}
function basculerContexteFiltre(cleAvant: string, bars: FigureBarsSpec, draftFiltre: FiltreSpecData): FiltreSpecData | null {
  const cleApres = clePorteeCourante()
  if (cleApres === cleAvant) return null
  rangerBrouillon(cleAvant, draftFiltre)
  return chargerBrouillon(cleApres, bars)
}
function scellerMultiSelectionEditee(draftFiltre: FiltreSpecData): void {
  if (!multiSelectionEditee.value) return
  const choisies = idsSegmentsDansLordreCourant()
  if (!choisies.length) { multiSelectionEditee.value = false; return }
  const brouillons = { ...brouillonsFiltreSegments.value }
  const modifiees = { ...segmentsFiltreModifies.value }
  for (const id of choisies) { brouillons[id] = copieFiltre(draftFiltre); modifiees[id] = true }
  brouillonsFiltreSegments.value = brouillons
  segmentsFiltreModifies.value = modifiees
  multiSelectionEditee.value = false
}

function surPorteeFigure(ctx: { spec: CahierFigureSpec; draftFiltre: FiltreSpecData }): FiltreSpecData | null {
  _barsCourants = barsActives(ctx.spec)
  const cleAvant = clePorteeCourante()
  scellerMultiSelectionEditee(ctx.draftFiltre)
  porteeFiltre.value = 'figure'
  segmentsFiltreChoisis.value = []
  multiSelectionEditee.value = false
  return basculerContexteFiltre(cleAvant, _barsCourants, ctx.draftFiltre)
}

function surSelectionTerritoireFiltre(clesSegments: readonly string[], ctx: { spec: CahierFigureSpec; draftFiltre: FiltreSpecData }): FiltreSpecData | null {
  _barsCourants = barsActives(ctx.spec)
  const cible = idsSegmentsDansLordre(_barsCourants, clesSegments)
  const porteeCible: 'figure' | 'segments' = cible.length ? 'segments' : 'figure'
  if (porteeFiltre.value === porteeCible && segmentsFiltreChoisis.value.join(',') === cible.join(',')) return null
  const cleAvant = clePorteeCourante()
  scellerMultiSelectionEditee(ctx.draftFiltre)
  segmentsFiltreChoisis.value = cible
  porteeFiltre.value = porteeCible
  multiSelectionEditee.value = false
  return basculerContexteFiltre(cleAvant, _barsCourants, ctx.draftFiltre)
}

function basculerSegmentModeleFiltre(modelBarId: string, modelSegmentIndex: number, ctx: { spec: CahierFigureSpec; modeleBrouillon: FigureModel | null; draftFiltre: FiltreSpecData }): FiltreSpecData | null {
  _barsCourants = barsActives(ctx.spec)
  const cible = cibleModeleDepuisSegment(_barsCourants, ctx.modeleBrouillon?.bars, modelBarId, modelSegmentIndex)
  if (!cible) return null
  const cleAvant = clePorteeCourante()
  scellerMultiSelectionEditee(ctx.draftFiltre)
  const restants = new Set(segmentsFiltreChoisis.value)
  if (restants.has(cible.key)) restants.delete(cible.key)
  else restants.add(cible.key)
  segmentsFiltreChoisis.value = idsSegmentsDansLordre(_barsCourants, [...restants])
  porteeFiltre.value = segmentsFiltreChoisis.value.length ? 'segments' : 'figure'
  multiSelectionEditee.value = false
  return basculerContexteFiltre(cleAvant, _barsCourants, ctx.draftFiltre)
}

function surDraftFiltre(next: FiltreSpecData, ctx: { spec: CahierFigureSpec; draftFiltre: FiltreSpecData }): void {
  _barsCourants = barsActives(ctx.spec)
  if (porteeFiltre.value !== 'segments') return
  const premier = idsSegmentsDansLordreCourant()[0]
  if (!premier) return
  brouillonsFiltreSegments.value = { ...brouillonsFiltreSegments.value, [premier]: copieFiltre(next) }
  segmentsFiltreModifies.value = { ...segmentsFiltreModifies.value, [premier]: true }
  if (segmentsFiltreChoisis.value.length > 1) multiSelectionEditee.value = true
}

function filtresSegmentsEffectifs(bars: FigureBarsSpec, draftFiltre: FiltreSpecData): Record<string, FiltreSpecData> {
  _barsCourants = bars
  const effectifs: Record<string, FiltreSpecData> = {}
  for (const id of Object.keys(segmentsFiltreModifies.value)) {
    const filtre = brouillonsFiltreSegments.value[id]
    if (filtre) effectifs[id] = copieFiltre(filtre)
  }
  if (porteeFiltre.value === 'segments') {
    const choisies = idsSegmentsDansLordreCourant()
    if (choisies.length > 1 && multiSelectionEditee.value) {
      for (const id of choisies) effectifs[id] = copieFiltre(draftFiltre)
    } else {
      const premier = choisies[0]
      if (premier && segmentsFiltreModifies.value[premier]) effectifs[premier] = copieFiltre(draftFiltre)
    }
  }
  return effectifs
}

function erreurExpressionFiltre(args: { draftFiltre: FiltreSpecData; porteeFiltre: 'figure'|'segments'; draftFiltreFigure: FiltreSpecData; segmentsFiltreModifies: Record<string,true>; brouillonsFiltreSegments: Record<string, FiltreSpecData> } | FiltreSpecData): { message: string } | null {
  const a = ('conditions' in (args as any))
    ? { draftFiltre: args as FiltreSpecData, porteeFiltre: porteeFiltre.value, draftFiltreFigure: draftFiltreFigure.value, segmentsFiltreModifies: segmentsFiltreModifies.value, brouillonsFiltreSegments: brouillonsFiltreSegments.value }
    : args as { draftFiltre: FiltreSpecData; porteeFiltre: 'figure'|'segments'; draftFiltreFigure: FiltreSpecData; segmentsFiltreModifies: Record<string,true>; brouillonsFiltreSegments: Record<string, FiltreSpecData> }
  const erreurDe = (filtre: FiltreSpecData | null | undefined) =>
    filtre && Object.keys(filtre.conditions).length ? resoudreFiltre(filtre).erreur : null
  const active = erreurDe(a.draftFiltre)
  if (active) return active
  if (a.porteeFiltre === 'segments') {
    const figure = erreurDe(a.draftFiltreFigure)
    if (figure) return figure
  }
  for (const id of Object.keys(a.segmentsFiltreModifies)) {
    const err = erreurDe(a.brouillonsFiltreSegments[id])
    if (err) return err
  }
  return null
}

function filtreFigureBrouillon(draftFiltre: FiltreSpecData): FiltreSpecData {
  return porteeFiltre.value === 'segments' ? draftFiltreFigure.value : draftFiltre
}

function coordonneesCompletes(res: { cellule?: { coordinates?: ReadonlyArray<{ name: string }> } | null } | null, draftCoords: Record<string, string>): boolean {
  if (!res) return false
  return (res.cellule?.coordinates ?? []).every((coord) => !!draftCoords[coord.name])
}

function commettreSegment(ctx: ContextePanneau): boolean {
  const res = ctx.selectedResource
  if (!res) return false
  if (!coordonneesCompletes(res, ctx.draftCoords)) return false
  const bars = barsActives(ctx.spec)
  const segment = segmentDe({ resource: res.resource_id, coordinates: { ...ctx.draftCoords } } as FigureCell)
  const nextBars = cibleBarre.value.kind === 'nouvelle'
    ? ajouterBarre(bars, segment)
    : cibleBarre.value.kind === 'groupe'
      ? ajouterBarreDansGroupe(bars, cibleBarre.value.groupeId, segment)
      : empilerSegment(bars, cibleBarre.value.barId, segment)
  if (nextBars === bars) return false
  ctx.appliquer((spec) => definirPartieBarres(spec, nextBars))
  cibleBarre.value = { kind: 'nouvelle' }
  ctx.resetDetail()
  return true
}

function choisirRessource(hit: ChoixRessource, ctx: ContextePanneau): ResultatChoixRessource {
  const r = hit.resource
  const coords: Record<string, string> = {}
  for (const coord of r.cellule?.coordinates ?? []) {
    const fromSearch = hit.preselect && hit.preselect.coordinate === coord.name ? hit.preselect.value : null
    const fromDefault = r.cellule?.default_point?.[coord.name]
    const chosen = fromSearch ?? fromDefault ?? null
    if (chosen) coords[coord.name] = chosen
  }
  const hasDetails = (r.cellule?.coordinates ?? []).length > 0
  if (ctx.activeEncoding !== 'colour' && !hasDetails) {
    return { draftCoords: coords, appliqueSansDetails: true }
  }
  return { draftCoords: coords, mobileDetails: hasDetails }
}

function confirmer(ctx: ContextePanneau): 'valider' | 'continue' | 'handled' {
  if (ctx.activeEncoding === 'colour') return 'valider'
  commettreSegment(ctx)
  return 'handled'
}

function commettreAvantValider(ctx: ContextePanneau): void {
  if (ctx.activeEncoding === 'colour') return
  if (ctx.selectedResource && coordonneesCompletes(ctx.selectedResource, ctx.draftCoords)) commettreSegment(ctx)
}

function selectionPendanteComplete(ctx: ContextePanneau): boolean {
  if (ctx.activeEncoding === 'colour') return false
  return Boolean(ctx.selectedResource) && coordonneesCompletes(ctx.selectedResource, ctx.draftCoords)
}

function raisonBlocage(ctx: ContextePanneau): string | null {
  return erreurExpressionFiltre(ctx.draftFiltre)?.message ?? null
}

function libelleAction(ctx: ContextePanneau): string | null {
  if (ctx.activeEncoding === 'colour') return null
  if (!ctx.selectedResource || !coordonneesCompletes(ctx.selectedResource, ctx.draftCoords)) return FIGURE_VALIDER_LABEL
  return cibleBarre.value.kind === 'nouvelle'
    ? FIGURE_AJOUTER_LABEL
    : cibleBarre.value.kind === 'groupe' ? FIGURE_BARRES_AJOUTER_DANS_GROUPE_LABEL : FIGURE_BARRES_EMPILER_LABEL
}

function reinitialiser(): void { cibleBarre.value = { kind: 'nouvelle' } }
function onCoordChange(): null { return null }
function aDesValeursMultiples(): boolean { return false }
function valeursChoisies(_coordName: string, ctx: ContextePanneau): string[] {
  const valeur = ctx.draftCoords[_coordName]
  return valeur ? [valeur] : []
}

function commettreBufferDansBrouillon(ctx: ContextePanneau): void {
  if (erreurExpressionFiltre(ctx.draftFiltre)) return
  const filtreFigure = filtreFigureBrouillon(ctx.draftFiltre)
  ctx.appliquer((spec) => {
    let next = definirFiltreFigure(spec, filtreFigure)
    const bars = barsActives(spec)
    for (const [cle, filtre] of Object.entries(filtresSegmentsEffectifs(bars, ctx.draftFiltre))) {
      next = appliquerFiltreSegmentsBarres(next, [cle], filtre)
    }
    return next
  })
}

defineExpose({
  choisirRessource,
  confirmer,
  commettreAvantValider,
  selectionPendanteComplete,
  raisonBlocage,
  libelleAction,
  reinitialiser,
  onCoordChange,
  aDesValeursMultiples,
  valeursChoisies,
  // barres-specific
  cibleBarre,
  porteeFiltre,
  segmentsFiltreChoisis,
  draftFiltreFigure,
  brouillonsFiltreSegments,
  segmentsFiltreModifies,
  multiSelectionEditee,
  surPorteeFigure,
  surSelectionTerritoireFiltre,
  basculerSegmentModeleFiltre,
  surDraftFiltre,
  erreurExpressionFiltre,
  filtreFigureBrouillon,
  filtresSegmentsEffectifs,
  commettreBufferDansBrouillon,
  idsSegmentsDansLordre,
  commettreSegment,
  coordonneesCompletes,
})
</script>

<template>
  <span data-panneau-marque="barres" style="display:none" />
</template>
