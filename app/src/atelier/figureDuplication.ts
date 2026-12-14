/**
 * Copie profonde d'une Figure pour « Dupliquer » (#1448) : le nœud JSON de la
 * Figure est cloné (rien n'est partagé par référence — spec, filtre, textes et
 * leurs contenus compris), puis les identités sont régénérées comme à
 * l'insertion : un id neuf pour la Figure (`nextFigureId`, le même helper que
 * l'insertion et la conversion), et un id neuf pour tout nœud enfant qui en
 * porterait un (le schéma courant n'en met aucun sur les textes de Figure).
 * Les clés de légende ne sont pas des identités : elles restent telles quelles.
 */
import { isRecord } from '@/payload/semanticRows'
import { nextFigureId } from '@/cahier/document'

/** Régénère l'id d'un nœud enfant quand il en porte un, récursivement. */
function renouvelerIdsEnfants(node: Record<string, unknown>): void {
  if (!Array.isArray(node.content)) return
  for (const child of node.content) {
    if (!isRecord(child)) continue
    if (isRecord(child.attrs) && typeof child.attrs.id === 'string' && child.attrs.id) {
      child.attrs.id = nextFigureId()
    }
    renouvelerIdsEnfants(child)
  }
}

/** Le JSON d'une copie profonde de la Figure, prête à être insérée par l'éditeur. */
export function dupliquerFigureJson(node: unknown): Record<string, unknown> {
  const copie = JSON.parse(JSON.stringify(node ?? {})) as Record<string, unknown>
  const attrs = isRecord(copie.attrs) ? copie.attrs : {}
  copie.attrs = { ...attrs, id: nextFigureId() }
  renouvelerIdsEnfants(copie)
  return copie
}
