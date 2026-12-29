import type { JSONContent } from '@tiptap/core'
import type { Territoire } from '@/payload/types'

import type { CahierDocument, CahierNode } from '../document'
import type { FigureCell, FigureLevel } from '../figure/types'
import { cleIndexCohorte } from '../figure/core/cohortes'
import { evaluerChoix } from './evaluer'
import { cellulesLuesConditions, type ContexteFiltre } from './registreConditions'
import type { ChoixSpecData, ConditionRegleEntree } from './types'
import { estConditionsRegle } from './validation'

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

function estNoeudCahier(value: unknown): value is CahierNode {
  return asRecord(value) && typeof value.type === 'string'
}

function noeudsCahier(value: unknown): CahierNode[] {
  if (!Array.isArray(value)) return []
  return value.filter(estNoeudCahier)
}

function brancheNodes(node: CahierNode): CahierNode[] {
  return noeudsCahier(node.content).filter((c) => c.type === 'branche')
}

/** Index de la branche « Sinon » (toujours la dernière) — UN seul endroit. */
export function indexSinonBranches<T>(branches: readonly T[]): number {
  return branches.length - 1
}

export function estBrancheSinon(index: number, total: number): boolean {
  return index === total - 1
}

export function specChoixDuNoeud(node: CahierNode): ChoixSpecData | null {
  if (node.type !== 'choix' || !asRecord(node.attrs)) return null
  const conditions = estConditionsRegle(node.attrs.conditions) ? node.attrs.conditions : {}
  const branches = brancheNodes(node).map((b) => {
    const attrs = asRecord(b.attrs) ? b.attrs : {}
    return {
      ...(typeof attrs.nom === 'string' && attrs.nom ? { nom: attrs.nom } : {}),
      ...(typeof attrs.expression === 'string' ? { expression: attrs.expression } : {}),
    }
  })
  return { conditions, branches }
}

/**
 * Vrai quand une lecture de Conditions est EN VOL et pas encore acquise — UNE
 * règle d’attente pour la Règle de Page et le Choix (#1632 item 7, ex-
 * `pageRegleEnAttente`/`choixEnAttente` en double) : avec un jeu de clés en
 * vol, seule une clé en vol et absente des cohortes attend ; sans jeu fourni
 * (tests purs), toute Cellule pas encore acquise vaut attente.
 */
export function conditionsEnAttente(
  conditions: Record<string, ConditionRegleEntree>,
  ctx: ContexteFiltre,
  clesEnVol?: ReadonlySet<string>,
): boolean {
  const necessaires = cellulesLuesConditions(conditions).map(({ cell, level }) => cleIndexCohorte(cell, level))
  if (!necessaires.length) return false
  if (clesEnVol) return necessaires.some((cle) => clesEnVol.has(cle) && !ctx.cohorts.has(cle))
  return necessaires.some((cle) => !ctx.cohorts.has(cle))
}

/** Vrai si une condition du Choix est en vol (lecture en cours) - pas de choix, pas de figures. */
export function choixEnAttente(
  node: CahierNode,
  ctx: ContexteFiltre,
  clesEnVol: ReadonlySet<string>,
): boolean {
  const spec = specChoixDuNoeud(node)
  if (!spec) return false
  return conditionsEnAttente(spec.conditions, ctx, clesEnVol)
}

/**
 * L’évaluation complète d’un nœud Choix en UN passage (#1632 item 7) : une
 * seule lecture de la spec, une seule attente, un seul `evaluerChoix` — les
 * anciens `choixEnAttente` + `indexBrancheChoisie` appelaient l’attente deux
 * fois et revalidaient la spec à chaque appel.
 */
export function evaluerNoeudChoix(
  node: CahierNode,
  territoire: Territoire | null | undefined,
  ctx: ContexteFiltre,
  clesEnVol: ReadonlySet<string>,
): { indexChoisie: number | null; enAttente: boolean } {
  const spec = specChoixDuNoeud(node)
  if (!spec) return { indexChoisie: null, enAttente: false }
  const enAttente = conditionsEnAttente(spec.conditions, ctx, clesEnVol)
  if (enAttente) return { indexChoisie: null, enAttente }
  return { indexChoisie: evaluerChoix(spec, territoire ?? null, ctx).brancheIndex, enAttente }
}

export function indexBrancheChoisie(
  node: CahierNode,
  territoire: Territoire | null | undefined,
  ctx: ContexteFiltre,
  clesEnVol: ReadonlySet<string>,
): number | null {
  return evaluerNoeudChoix(node, territoire, ctx, clesEnVol).indexChoisie
}

function projeterNodes(
  nodes: readonly CahierNode[],
  territoire: Territoire | null | undefined,
  ctx: ContexteFiltre,
  clesEnVol: ReadonlySet<string>,
): CahierNode[] {
  const out: CahierNode[] = []
  for (const node of nodes) {
    if (!asRecord(node)) continue
    if (node.type === 'choix') {
      const branches = brancheNodes(node)
      // null = en attente ou spec invalide : ne rendre aucune branche (pas de figures).
      const idx = indexBrancheChoisie(node, territoire, ctx, clesEnVol)
      if (idx === null) continue
      const choisie = branches[idx]
      out.push(...projeterNodes(noeudsCahier(choisie?.content), territoire, ctx, clesEnVol))
      continue
    }
    if (Array.isArray(node.content)) {
      out.push({ ...node, content: projeterNodes(noeudsCahier(node.content), territoire, ctx, clesEnVol) })
    } else {
      out.push(node)
    }
  }
  return out
}

/** Projette un document : chaque Choix est remplace par le contenu de sa branche retenue. */
export function projeterDocumentChoix(
  doc: CahierDocument,
  territoire: Territoire | null | undefined,
  ctx: ContexteFiltre,
  clesEnVol: ReadonlySet<string>,
): CahierDocument {
  const content = noeudsCahier(doc?.content)
  return { ...doc, content: projeterNodes(content, territoire, ctx, clesEnVol) }
}

/** Constructeur unique d'un Choix par défaut (2 branches, dernière = Sinon). */
export function nouveauChoixDoc(contenuPremiereBranche: JSONContent[] = [{ type: 'paragraph' }]): JSONContent {
  const contenu = contenuPremiereBranche.length > 0 ? contenuPremiereBranche : [{ type: 'paragraph' }]
  return {
    type: 'choix',
    attrs: { conditions: { A: { condition: { kind: 'niveau', niveaux: ['commune'] } } } },
    content: [
      { type: 'branche', attrs: { expression: 'A' }, content: contenu },
      { type: 'branche', attrs: {}, content: [{ type: 'paragraph' }] },
    ],
  }
}

/** Collecte les lectures de conditions de tous les Choix d'un document. */
export function lecturesConditionsChoixDoc(doc: CahierDocument): Array<{ cell: FigureCell; level: FigureLevel }> {
  const out: Array<{ cell: FigureCell; level: FigureLevel }> = []
  const walk = (nodes: readonly unknown[]): void => {
    for (const node of nodes) {
      if (!estNoeudCahier(node)) continue
      if (node.type === 'choix') {
        const spec = specChoixDuNoeud(node)
        if (spec) out.push(...cellulesLuesConditions(spec.conditions))
      }
      if (Array.isArray(node.content)) walk(node.content)
    }
  }
  walk(noeudsCahier(doc?.content))
  return out
}
