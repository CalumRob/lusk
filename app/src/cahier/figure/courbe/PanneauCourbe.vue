<script setup lang="ts">
import { ref } from 'vue'

import { FIGURE_COURBE_REMPLACER_LABEL, FIGURE_VALIDER_LABEL, figureCourbeAjouterSeriesLabel } from '@/cahier/content'
import { definirPartieCourbe } from '../operations'
import { ajouterSerie, axeVerrouille, courbeVide, definirCelluleSerie, serieDe } from './brouillon'
import type { ChoixRessource, ContextePanneau, ResultatChoixRessource } from '../panneaux/contrat'
import type { FigureCell } from '../types'

export type CibleCourbe = { kind: 'nouvelle' } | { kind: 'cellule'; serieId: string }

const cibleCourbe = ref<CibleCourbe>({ kind: 'nouvelle' })
const draftAxeCourbe = ref<string | null>(null)

function coordonneesSerie(coordNames: readonly string[], axe: string | null): string[] {
  return coordNames.filter((name) => name !== axe)
}
function axeSaisie(ctx: ContextePanneau): string | null {
  const axe = axeVerrouille(ctx.spec.courbe ?? courbeVide(), ctx.discovery)
  return axe ?? draftAxeCourbe.value
}
function coordonneesSerieCompletes(ctx: ContextePanneau): boolean {
  const res = ctx.selectedResource
  if (!res) return false
  return coordonneesSerie(res.cellule?.coordinates.map((c) => c.name) ?? [], axeSaisie(ctx)).every((name) => !!ctx.draftCoords[name])
}
function estMulti(ctx: ContextePanneau): boolean {
  return ctx.activeEncoding !== 'colour' && cibleCourbe.value.kind === 'nouvelle'
}
function valeursChoisies(coordName: string, ctx: ContextePanneau): string[] {
  if (!estMulti(ctx)) {
    const valeur = ctx.draftCoords[coordName]
    return valeur ? [valeur] : []
  }
  const explicite = ctx.draftMultiCourbe[coordName]
  if (explicite) return explicite
  const valeur = ctx.draftCoords[coordName]
  return valeur ? [valeur] : []
}

function cellulesSeriesEnCours(ctx: ContextePanneau): FigureCell[] {
  const res = ctx.selectedResource
  if (!res) return []
  const coords = res.cellule?.coordinates ?? []
  if (!coords.every((coord) => !!ctx.draftCoords[coord.name])) return []
  if (ctx.activeEncoding === 'colour') return [{ resource: res.resource_id, coordinates: { ...ctx.draftCoords } }]
  const axe = axeSaisie(ctx)
  const aChoisir = coordonneesSerie(coords.map((coord) => coord.name), axe)
  let combinaisons: Record<string, string>[] = [{}]
  for (const name of aChoisir) {
    const valeurs = valeursChoisies(name, ctx)
    combinaisons = combinaisons.flatMap((base) => valeurs.map((value) => ({ ...base, [name]: value })))
  }
  return combinaisons.map((combo) => {
    const coordinates = { ...combo }
    if (axe && ctx.draftCoords[axe]) coordinates[axe] = ctx.draftCoords[axe]
    return { resource: res.resource_id, coordinates }
  })
}

function commettreSerie(ctx: ContextePanneau): boolean {
  const res = ctx.selectedResource
  if (!res) return false
  if (!coordonneesSerieCompletes(ctx)) return false
  const cells = cellulesSeriesEnCours(ctx)
  if (!cells.length) return false
  const courbe = ctx.spec.courbe ?? courbeVide()
  const axe = axeSaisie(ctx) ?? ''
  let nextCourbe = courbe
  if (cibleCourbe.value.kind === 'cellule') {
    nextCourbe = definirCelluleSerie(courbe, cibleCourbe.value.serieId, cells[0]!)
  } else {
    for (const cell of cells) nextCourbe = ajouterSerie(nextCourbe, serieDe(cell), axe)
  }
  if (nextCourbe === courbe) return false
  ctx.appliquer((spec) => definirPartieCourbe(spec, nextCourbe))
  draftAxeCourbe.value = axeSaisie(ctx)
  cibleCourbe.value = { kind: 'nouvelle' }
  ctx.resetDetail()
  return true
}

function choisirRessource(hit: ChoixRessource, ctx: ContextePanneau): ResultatChoixRessource {
  const r = hit.resource
  if (draftAxeCourbe.value && !(r.cellule?.coordinates ?? []).some((coord) => coord.name === draftAxeCourbe.value)) {
    draftAxeCourbe.value = null
  }
  const coords: Record<string, string> = {}
  for (const coord of r.cellule?.coordinates ?? []) {
    const fromSearch = hit.preselect && hit.preselect.coordinate === coord.name ? hit.preselect.value : null
    const fromDefault = r.cellule?.default_point?.[coord.name]
    const chosen = fromSearch ?? fromDefault ?? null
    if (chosen) coords[coord.name] = chosen
  }
  const axe = axeSaisie({ ...ctx, draftCoords: coords })
  const multi: Record<string, string[]> = {}
  for (const coord of r.cellule?.coordinates ?? []) {
    if (axe === coord.name) continue
    const choisi = coords[coord.name]
    multi[coord.name] = choisi ? [choisi] : []
  }
  const aChoisir = coordonneesSerie(r.cellule?.coordinates.map((c) => c.name) ?? [], axe)
  if (ctx.activeEncoding !== 'colour') {
    if (!aChoisir.length) return { draftCoords: coords, draftMultiCourbe: multi, appliqueSansDetails: true, mobileDetails: false }
    return { draftCoords: coords, draftMultiCourbe: multi, mobileDetails: true }
  }
  return { draftCoords: coords, draftMultiCourbe: multi, mobileDetails: (r.cellule?.coordinates ?? []).length > 0 }
}

function confirmer(ctx: ContextePanneau): 'valider' | 'continue' | 'handled' {
  if (ctx.activeEncoding === 'colour') return 'valider'
  commettreSerie(ctx)
  return 'handled'
}

function commettreAvantValider(ctx: ContextePanneau): void {
  if (ctx.activeEncoding === 'colour') return
  if (ctx.selectedResource && coordonneesSerieCompletes(ctx)) commettreSerie(ctx)
}

function selectionPendanteComplete(ctx: ContextePanneau): boolean {
  if (ctx.activeEncoding === 'colour') return false
  return Boolean(ctx.selectedResource) && coordonneesSerieCompletes(ctx)
}

function raisonBlocage(): string | null { return null }

function libelleAction(ctx: ContextePanneau): string | null {
  if (ctx.activeEncoding === 'colour') return null
  if (!ctx.selectedResource || !coordonneesSerieCompletes(ctx)) return FIGURE_VALIDER_LABEL
  return cibleCourbe.value.kind === 'nouvelle'
    ? figureCourbeAjouterSeriesLabel(cellulesSeriesEnCours(ctx).length)
    : FIGURE_COURBE_REMPLACER_LABEL
}

function reinitialiser(): void { cibleCourbe.value = { kind: 'nouvelle' }; draftAxeCourbe.value = null }
function onCoordChange(name: string, value: string, ctx: ContextePanneau): { draftCoords: Record<string, string>; draftMultiCourbe?: Record<string, string[]> } | null {
  if (ctx.activeEncoding === 'colour') return null
  if (cibleCourbe.value.kind === 'cellule') {
    const nextCoords = { ...ctx.draftCoords, [name]: value }
    const nextMulti = { ...ctx.draftMultiCourbe, [name]: [value] }
    return { draftCoords: nextCoords, draftMultiCourbe: nextMulti }
  }
  const res = ctx.selectedResource
  const declarees = res?.cellule?.coordinates.find((c) => c.name === name)?.values.map((v) => v.value) ?? []
  const choisies = new Set(valeursChoisies(name, ctx))
  if (choisies.has(value)) choisies.delete(value)
  else choisies.add(value)
  const ordonnees = declarees.filter((v) => choisies.has(v))
  const nextCoords = { ...ctx.draftCoords }
  if (ordonnees.length) nextCoords[name] = ordonnees[0]!
  else delete nextCoords[name]
  const nextMulti = { ...ctx.draftMultiCourbe, [name]: ordonnees }
  return { draftCoords: nextCoords, draftMultiCourbe: nextMulti }
}
function aDesValeursMultiples(ctx: ContextePanneau): boolean {
  if (ctx.activeEncoding === 'colour') return false
  if (cibleCourbe.value.kind !== 'nouvelle') return false
  return Object.values(ctx.draftMultiCourbe).some((vals) => vals.length > 1)
}

function choisirAxeCourbe(nom: string): void { draftAxeCourbe.value = nom }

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
  // courbe-specific
  cibleCourbe,
  draftAxeCourbe,
  choisirAxeCourbe,
  axeSaisie,
  coordonneesSerie,
  coordonneesSerieCompletes,
  commettreSerie,
  cellulesSeriesEnCours,
  estMulti,
})
</script>

<template>
  <span data-panneau-marque="courbe" style="display:none" />
</template>
