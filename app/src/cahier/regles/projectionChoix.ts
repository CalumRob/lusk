import type { Territoire } from '@/payload/types'

import type { CahierDocument, CahierNode } from '../document'
import type { FigureCell, FigureLevel } from '../figure/types'
import { evaluerChoix } from './evaluer'
import { cellulesLuesConditions, type ContexteFiltre } from './registreConditions'
import type { ChoixSpecData, ConditionRegleEntree } from './types'

/**
 * Projection des nœuds Choix (#1632) : remplace chaque `choix` par le contenu
 * de la Branche retenue. Sans territoire, la branche « Sinon » (dernière) est
 * retenue (ADR-0059). Avec territoire, la première branche dont l'expression
 * est Oui gagne, sinon « Sinon ».
 *
 * Pur : ne modifie jamais le document d'entrée.
 */

function asRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function brancheNodes(node: CahierNode): CahierNode[] {
  const content = node.content
  if (!Array.isArray(content)) return []
  return content.filter((c): c is CahierNode => asRecord(c) && c.type === 'branche') as CahierNode[]
}

export function specChoixDuNoeud(node: CahierNode): ChoixSpecData | null {
  if (node.type !== 'choix' || !asRecord(node.attrs)) return null
  const conditions = asRecord(node.attrs.conditions)
    ? (node.attrs.conditions as Record<string, ConditionRegleEntree>)
    : {}
  const branches = brancheNodes(node).map((b) => {
    const attrs = asRecord(b.attrs) ? b.attrs : {}
    return {
      ...(typeof attrs.nom === 'string' && attrs.nom ? { nom: attrs.nom } : {}),
      ...(typeof attrs.expression === 'string' ? { expression: attrs.expression } : {}),
    }
  })
  return { conditions, branches }
}

export function indexBrancheChoisie(
  node: CahierNode,
  territoire: Territoire | null | undefined,
  ctx: ContexteFiltre,
): number | null {
  const spec = specChoixDuNoeud(node)
  if (!spec) return null
  return evaluerChoix(spec, territoire ?? null, ctx).brancheIndex
}

function projeterNodes(
  nodes: readonly CahierNode[],
  territoire: Territoire | null | undefined,
  ctx: ContexteFiltre,
): CahierNode[] {
  const out: CahierNode[] = []
  for (const node of nodes) {
    if (!asRecord(node)) continue
    if (node.type === 'choix') {
      const branches = brancheNodes(node)
      const idx = indexBrancheChoisie(node, territoire, ctx)
      const choisie = idx !== null ? branches[idx] : branches[branches.length - 1]
      const contenu = Array.isArray(choisie?.content) ? (choisie!.content as CahierNode[]) : []
      out.push(...projeterNodes(contenu, territoire, ctx))
      continue
    }
    if (Array.isArray(node.content)) {
      out.push({ ...node, content: projeterNodes(node.content as CahierNode[], territoire, ctx) })
    } else {
      out.push(node)
    }
  }
  return out
}

/** Projette un document : chaque Choix est remplacé par le contenu de sa branche retenue. */
export function projeterDocumentChoix(
  doc: CahierDocument,
  territoire: Territoire | null | undefined,
  ctx: ContexteFiltre,
): CahierDocument {
  const content = Array.isArray(doc?.content) ? (doc.content as CahierNode[]) : []
  return { ...doc, content: projeterNodes(content, territoire, ctx) }
}

/** Collecte les lectures de conditions de tous les Choix d'un document. */
export function lecturesConditionsChoixDoc(doc: CahierDocument): Array<{ cell: FigureCell; level: FigureLevel }> {
  const out: Array<{ cell: FigureCell; level: FigureLevel }> = []
  const walk = (nodes: readonly unknown[]): void => {
    for (const node of nodes) {
      if (!asRecord(node)) continue
      if (node.type === 'choix') {
        const spec = specChoixDuNoeud(node as CahierNode)
        if (spec) out.push(...cellulesLuesConditions(spec.conditions))
      }
      if (Array.isArray(node.content)) walk(node.content)
    }
  }
  walk(Array.isArray(doc?.content) ? doc.content : [])
  return out
}
