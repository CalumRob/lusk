import { isRecord } from '@/payload/semanticRows'
import type { Territoire } from '@/payload/types'

import type { CahierDocument, CahierNode } from '../document'
import type { CahierPage } from '../cahier'
import type { ListeConditionsCahier } from '../conditions/listeCahier'
import type { FigureCell, FigureLevel } from '../figure/types'
import { entreesReferenceesRegle, evaluerChoix, type ResultatChoix } from './evaluer'
import { cellulesLuesConditions, type ContexteFiltre } from './registreConditions'
import type { ChoixSpecData } from './types'
import { regleEnAttente, type FaitsRegles } from './visibilitePage'

/**
 * Projection des nœuds Choix (#1657, ADR-0060 décision 6 — reprise nommée
 * de `issue/1632-choix`, adaptée à la liste unique des Conditions du Cahier
 * et à l'Évaluation du Cahier #1653) : remplace chaque `choix` par le
 * contenu de la Branche qui s'applique au territoire. Sans territoire,
 * « Sinon » (dernière Branche). Tant qu'un fait nécessaire à une expression
 * n'est ni lu ni en échec, rien n'est décidé : le Choix ne rend aucune
 * Branche (ADR-0060 décision 8 — jamais Inconnu déguisé en « Sinon »).
 *
 * Pur : ne modifie jamais le document d'entrée.
 */

function estNoeudCahier(value: unknown): value is CahierNode {
  return isRecord(value) && typeof value.type === 'string'
}

function noeudsCahier(value: unknown): CahierNode[] {
  if (!Array.isArray(value)) return []
  return value.filter(estNoeudCahier)
}

function brancheNodes(node: CahierNode): CahierNode[] {
  return noeudsCahier(node.content).filter((c) => c.type === 'branche')
}

export function estBrancheSinon(index: number, total: number): boolean {
  return index === total - 1
}

/**
 * La spec d'évaluation d'un nœud Choix lu dans le document : ses Branches
 * ordonnées (nom, expression), expressions sur les lettres de la liste du
 * Cahier — aucune Condition locale ne voyage sur le nœud (ADR-0060).
 */
export function specChoixDuNoeud(node: CahierNode): ChoixSpecData | null {
  if (node.type !== 'choix') return null
  const branches = brancheNodes(node).map((b) => {
    const attrs = isRecord(b.attrs) ? b.attrs : {}
    return {
      ...(typeof attrs.nom === 'string' && attrs.nom ? { nom: attrs.nom } : {}),
      ...(typeof attrs.expression === 'string' ? { expression: attrs.expression } : {}),
    }
  })
  return { branches }
}

/** Les expressions des Branches hors « Sinon » d'un nœud Choix, dans l'ordre. */
export function expressionsChoixDuNoeud(node: CahierNode): string[] {
  const spec = specChoixDuNoeud(node)
  if (!spec) return []
  return spec.branches.slice(0, -1).flatMap((b) => (b.expression?.trim() ? [b.expression] : []))
}

/**
 * L'évaluation complète d'un nœud Choix en UN passage : attente des faits
 * (même loi `regleEnAttente` que les Règles de Page et de Modèle, jamais une
 * seconde définition) puis le seul `evaluerChoix` (#1630). Sans `faits`
 * fournis (tests purs, cohortes complètes), l'absence d'une cohorte vaut
 * fait absent = Inconnu, comme pour une Règle lue sur le même contexte.
 */
/** Vrai quand un fait nécessaire à l'expression d'une Branche n'est ni lu ni en échec — même loi que les Règles. */
function brancheEnAttente(expression: string | undefined, faits: FaitsRegles, liste: ListeConditionsCahier): boolean {
  return Boolean(expression?.trim() && regleEnAttente(expression, faits, liste))
}

export function evaluerNoeudChoix(
  node: CahierNode,
  territoire: Territoire | null | undefined,
  ctx: ContexteFiltre,
  liste: ListeConditionsCahier,
  faits?: FaitsRegles,
): { indexChoisie: number | null; enAttente: boolean; resultat: ResultatChoix | null } {
  const spec = specChoixDuNoeud(node)
  if (!spec) return { indexChoisie: null, enAttente: false, resultat: null }
  const enAttente = Boolean(
    territoire && faits
    && spec.branches.slice(0, -1).some((b) => brancheEnAttente(b.expression, faits, liste)),
  )
  if (enAttente) return { indexChoisie: null, enAttente, resultat: null }
  const resultat = evaluerChoix(spec, territoire ?? null, ctx, liste)
  return { indexChoisie: resultat.brancheIndex, enAttente: false, resultat }
}

/** Vrai quand le document porte au moins un Choix. */
export function documentContientChoix(doc: CahierDocument): boolean {
  let trouve = false
  const walk = (nodes: readonly unknown[]): void => {
    for (const node of nodes) {
      if (trouve || !estNoeudCahier(node)) continue
      if (node.type === 'choix') { trouve = true; continue }
      if (Array.isArray(node.content)) walk(node.content)
    }
  }
  walk(noeudsCahier(doc?.content))
  return trouve
}

/** Vrai quand un Choix du document attend encore un fait de ses expressions. */
export function documentChoixEnAttente(
  doc: CahierDocument,
  territoire: Territoire | null | undefined,
  liste: ListeConditionsCahier,
  faits: FaitsRegles,
): boolean {
  if (!territoire) return false
  let enAttente = false
  const walk = (nodes: readonly unknown[]): void => {
    for (const node of nodes) {
      if (enAttente || !estNoeudCahier(node)) continue
      if (node.type === 'choix') {
        const spec = specChoixDuNoeud(node)
        if (spec?.branches.slice(0, -1).some((b) => brancheEnAttente(b.expression, faits, liste))) {
          enAttente = true
          continue
        }
      }
      if (Array.isArray(node.content)) walk(node.content)
    }
  }
  walk(noeudsCahier(doc?.content))
  return enAttente
}

function projeterNodes(
  nodes: readonly CahierNode[],
  territoire: Territoire | null | undefined,
  ctx: ContexteFiltre,
  liste: ListeConditionsCahier,
  faits?: FaitsRegles,
): CahierNode[] {
  const out: CahierNode[] = []
  for (const node of nodes) {
    if (!estNoeudCahier(node)) continue
    if (node.type === 'choix') {
      const branches = brancheNodes(node)
      // null = en attente (ou spec illisible) : ne rendre aucune Branche.
      const { indexChoisie } = evaluerNoeudChoix(node, territoire, ctx, liste, faits)
      if (indexChoisie === null) continue
      const choisie = branches[indexChoisie]
      out.push(...projeterNodes(noeudsCahier(choisie?.content), territoire, ctx, liste, faits))
      continue
    }
    if (Array.isArray(node.content)) {
      out.push({ ...node, content: projeterNodes(noeudsCahier(node.content), territoire, ctx, liste, faits) })
    } else {
      out.push(node)
    }
  }
  return out
}

/** Projette un document : chaque Choix est remplacé par le contenu de sa Branche retenue. */
export function projeterDocumentChoix(
  doc: CahierDocument,
  territoire: Territoire | null | undefined,
  ctx: ContexteFiltre,
  liste: ListeConditionsCahier,
  faits?: FaitsRegles,
): CahierDocument {
  if (!Array.isArray(doc?.content)) return doc
  return { ...doc, content: projeterNodes(noeudsCahier(doc.content), territoire, ctx, liste, faits) }
}

/** Les Pages projetées : chaque Page porte le document que le lecteur voit pour ce territoire. */
export function pagesProjeteesChoix(
  pages: readonly CahierPage[],
  territoire: Territoire | null | undefined,
  ctx: ContexteFiltre,
  liste: ListeConditionsCahier,
  faits?: FaitsRegles,
): CahierPage[] {
  return pages.map((page) => ({ ...page, document: projeterDocumentChoix(page.document, territoire, ctx, liste, faits) }))
}

/**
 * Constructeur unique d'un Choix neuf (#1657) : deux Branches — la première
 * incomplète (aucune expression : elle ne s'appliquera pas avant d'être
 * réglée dans « S'applique si… ») portant le contenu fourni, et « Sinon »
 * vide. Aucune Condition ne voyage sur le nœud : les expressions se lisent
 * sur la liste du Cahier.
 */
export function nouveauChoixDoc(contenuPremiereBranche: CahierNode[] = [{ type: 'paragraph' }]): CahierNode {
  const contenu = contenuPremiereBranche.length > 0 ? contenuPremiereBranche : [{ type: 'paragraph' }]
  return {
    type: 'choix',
    content: [
      { type: 'branche', content: contenu },
      { type: 'branche', content: [] },
    ],
  }
}

/** Collecte les lectures des Conditions de tous les Choix d'un document (Branche « Sinon » jamais évaluée). */
export function lecturesConditionsChoixDoc(
  doc: CahierDocument,
  liste: ListeConditionsCahier,
): Array<{ cell: FigureCell; level: FigureLevel }> {
  const out: Array<{ cell: FigureCell; level: FigureLevel }> = []
  const walk = (nodes: readonly unknown[]): void => {
    for (const node of nodes) {
      if (!estNoeudCahier(node)) continue
      if (node.type === 'choix') {
        for (const expression of expressionsChoixDuNoeud(node)) {
          out.push(...cellulesLuesConditions(entreesReferenceesRegle(expression, liste), liste))
        }
      }
      if (Array.isArray(node.content)) walk(node.content)
    }
  }
  walk(noeudsCahier(doc?.content))
  return out
}
