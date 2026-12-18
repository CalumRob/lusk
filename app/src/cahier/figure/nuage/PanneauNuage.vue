<script setup lang="ts">
import { definirEncodage } from '../operations'
import type { PanneauMarqueExpose, ChoixRessource, ContextePanneau, ResultatChoixRessource } from '../panneaux/contrat'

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
  const enc = ctx.activeEncoding
  if (enc && !hasDetails) {
    ctx.appliquer((spec) => definirEncodage(spec, enc, { resource: r.resource_id, coordinates: { ...coords } }))
    const next = ctx.nextRequiredEmpty(enc)
    if (next) ctx.selectEncoding(next)
    return { draftCoords: coords, appliqueSansDetails: true }
  }
  return { draftCoords: coords, mobileDetails: hasDetails }
}

function confirmer(ctx: ContextePanneau): 'valider' | 'continue' | 'handled' {
  if (!ctx.applyCurrentToEncoding()) return 'handled'
  const next = ctx.nextRequiredEmpty(ctx.activeEncoding)
  if (next) {
    ctx.selectEncoding(next)
    return 'continue'
  }
  return 'valider'
}

function commettreAvantValider(ctx: ContextePanneau): void {
  if (ctx.activeEncoding && ctx.selectedResource) {
    const res = ctx.selectedResource
    const coords = res.cellule?.coordinates ?? []
    const complete = coords.every((c) => !!ctx.draftCoords[c.name])
    if (complete) {
      ctx.appliquer((spec) => definirEncodage(spec, ctx.activeEncoding!, { resource: res.resource_id, coordinates: { ...ctx.draftCoords } }))
    }
  }
}

function selectionPendanteComplete(_ctx: ContextePanneau): boolean { return false }
function raisonBlocage(_ctx: ContextePanneau): string | null { return null }
function libelleAction(_ctx: ContextePanneau): string | null { return null }
function reinitialiser(): void {}
function onCoordChange(): null { return null }
function aDesValeursMultiples(): boolean { return false }
function valeursChoisies(_coordName: string, ctx: ContextePanneau): string[] {
  const valeur = ctx.draftCoords[_coordName]
  return valeur ? [valeur] : []
}

defineExpose<PanneauMarqueExpose>({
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
})
</script>

<template>
  <span data-panneau-marque="nuage" style="display:none" />
</template>
