import type { Territoire, TerritoireType } from '@/payload/types'

export interface MembreGroupeComparaison {
  territory_type: string
  territory_id: string
}

/**
 * Les identités des territoires du groupe de comparaison actif, au niveau de la
 * Figure, résolues depuis la référence (Appartenances : une commune appartient
 * à son EPCI, à son département, à la région). Le territoire focal est toujours
 * inclus, même hors du groupe, puisqu'il est tracé et mis en évidence.
 *
 * `null` = aucun groupe à appliquer (Cahier ouvert, Région sans comparaison,
 * sélection vide ou non résolue) : la Figure garde sa cohorte entière.
 */
export function territoireIdsGroupeComparaison(options: {
  membres: readonly MembreGroupeComparaison[] | null | undefined
  niveau: TerritoireType
  reference: readonly Territoire[]
  focalId?: string | null
}): Set<string> | null {
  const { membres, niveau, reference, focalId } = options
  if (!membres || membres.length === 0) return null
  const regionId = reference.find((territoire) => territoire.type === 'region')?.territoire ?? null
  const chaine = (territoire: Territoire): string[] => {
    const ids = [territoire.territoire]
    if (territoire.epci) ids.push(territoire.epci)
    if (territoire.departement) ids.push(territoire.departement)
    if (regionId) ids.push(regionId)
    return ids
  }
  const ids = new Set<string>()
  for (const membre of membres) {
    if (membre.territory_type === 'region') {
      for (const territoire of reference) if (territoire.type === niveau) ids.add(territoire.territoire)
      continue
    }
    const membreTerritoire = reference.find((territoire) =>
      territoire.type === membre.territory_type && territoire.territoire === membre.territory_id)
    const membreChaine = membreTerritoire
      ? chaine(membreTerritoire)
      : membre.territory_type === 'region' && regionId
        ? [regionId]
        : [membre.territory_id]
    for (const territoire of reference) {
      if (territoire.type !== niveau) continue
      // Deux sens : le membre est un ancêtre du territoire, ou le territoire
      // (commune) est un descendant du membre (EPCI, département).
      const appartient = chaine(territoire).includes(membre.territory_id) ||
        membreChaine.includes(territoire.territoire)
      if (appartient) ids.add(territoire.territoire)
    }
  }
  if (focalId) ids.add(focalId)
  return ids
}
