/**
 * L'identité du périmètre de chargement d'un Cahier (#1286 / S7).
 *
 * Le propriétaire de chargement ne doit se réinitialiser que lorsqu'un vrai
 * périmètre change — thème, territoire, groupe de comparaison, référence de
 * publication, relance — jamais quand seule la Page ouverte change. Cette clé
 * explicite remplace un `JSON.stringify` de l'objet de portée entier : une
 * navigation entre Pages garde la même identité, donc le même objet de portée.
 */
import type { ThemeSelectionMember } from '@/payload/themeAcquisition'

export interface IdentitePerimetreCahier {
  theme: string | null
  type: string
  code: string
  /** Les membres de comparaison résolus ; null = sélection vide, undefined = défaut. */
  selection: readonly ThemeSelectionMember[] | null | undefined
  /** Les territoires de la référence dont l'identité borne la portée. */
  reference: readonly { type: string; territoire: string }[] | null | undefined
  retry: number
}

function cleSelection(selection: IdentitePerimetreCahier['selection']): string {
  if (selection === null) return 'vide'
  if (selection === undefined) return 'defaut'
  return selection.map((membre) => `${membre.territory_type}:${membre.territory_id}`).join(',')
}

function cleReference(reference: IdentitePerimetreCahier['reference']): string {
  return (reference ?? []).map((territoire) => `${territoire.type}:${territoire.territoire}`).join(',')
}

/** Une clé stable et bon marché ; le hash de Page n'en fait jamais partie. */
export function clePerimetreCahier(identite: IdentitePerimetreCahier): string {
  return [
    identite.theme ?? '',
    identite.type,
    identite.code,
    cleSelection(identite.selection),
    cleReference(identite.reference),
    String(identite.retry),
  ].join('|')
}
