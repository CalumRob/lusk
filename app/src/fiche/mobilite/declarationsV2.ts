/**
 * Outils partagés des déclarations de Cellules Mobilité v2 (#1505) : un seul
 * collecteur qui refuse les doublons par `cleDemandeCellule` et ignore les
 * ressources absentes du catalogue, et la lecture des clés d'un axe déclaré
 * par le descripteur — jamais une liste recopiée dans le code.
 */
import { cleDemandeCellule, type CelluleLevel, type CelluleRefRead, type CelluleScope } from '@/cellules'
import type { Catalogue } from '@/donnees'

export interface CollecteurDeclarations {
  readonly reads: readonly CelluleRefRead[]
  ajouter(
    resource: string,
    coordinates: Readonly<Record<string, string>>,
    level: CelluleLevel,
    scope: CelluleScope,
  ): void
}

export function creerCollecteurDeclarations(catalogue: Catalogue): CollecteurDeclarations {
  const reads: CelluleRefRead[] = []
  const vus = new Set<string>()
  return {
    reads,
    ajouter(resource, coordinates, level, scope) {
      if (!catalogue.parId.has(resource)) return
      const cell = { resource, coordinates: { ...coordinates } }
      const key = cleDemandeCellule(cell, level, scope)
      if (vus.has(key)) return
      vus.add(key)
      reads.push({ cell, level, scope })
    },
  }
}

/**
 * Les clés de l'axe d'un descripteur v2. Une ressource absente du catalogue ne
 * déclare rien (lecture partielle honnête) ; un axe manquant sur un descripteur
 * présent est une rupture de contrat, refusée bruyamment.
 */
export function clesAxe(catalogue: Catalogue, resource: string, axe: string): readonly string[] {
  const descripteur = catalogue.parId.get(resource)?.descripteur
  if (!descripteur) return []
  const trouve = descripteur.axes.find((candidat) => candidat.name === axe)
  if (!trouve) throw new Error(`L’axe ${axe} manque au descripteur de la ressource ${resource}.`)
  return trouve.keys
}
