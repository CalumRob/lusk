/**
 * La table unique des libellés v2 (#1366 Q8, #1502).
 *
 * Les producteurs v2 ne publient que des identifiants (ressource, axes, clés) ;
 * leur libellé lecteur est de la présentation, possédée par l'application.
 * Cette table — et elle seule — porte le libellé français de chaque ressource,
 * de chaque axe et de chaque clé des 44 ressources publiées. `publication_v2.R`
 * lit le même fichier (`app/src/contenu/libelles-v2.json`) et refuse de publier
 * une ressource dont un identifiant n'y est pas libellé.
 *
 * Les libellés existants de l'app (contenu mobilité, fichiers de thème, registre
 * TYPEQU BPE officiel) ont été repris ; les copies v1 restent jusqu'à leur
 * retrait (#1507), cette table est le seul propriétaire des libellés v2.
 */

import table from './libelles-v2.json'

export interface LibelleAxeV2 {
  readonly libelle: string
  readonly cles: Readonly<Record<string, string>>
}

export interface LibelleRessourceV2 {
  readonly libelle: string
  readonly axes: Readonly<Record<string, LibelleAxeV2>>
}

export interface LibellesV2 {
  readonly ressources: Readonly<Record<string, LibelleRessourceV2>>
}

export const LIBELLES_V2: LibellesV2 = table as LibellesV2

export function libelleRessourceV2(resourceId: string): string | undefined {
  return LIBELLES_V2.ressources[resourceId]?.libelle
}

export function libelleAxeV2(resourceId: string, axe: string): string | undefined {
  return LIBELLES_V2.ressources[resourceId]?.axes[axe]?.libelle
}

export function libelleCleV2(resourceId: string, axe: string, cle: string): string | undefined {
  return LIBELLES_V2.ressources[resourceId]?.axes[axe]?.cles[cle]
}

/**
 * Casse de phrase pour l'affichage : « MÉDECIN GÉNÉRALISTE » → « Médecin généraliste ».
 * La table reste verbatim (registre officiel BPE) ; l'affichage seul applique
 * cette casse, partagée par l'Atelier et la carte.
 */
export function sentenceCaseLabel(label: string): string {
  const trimmed = label.trim()
  if (!trimmed) return ''
  const hasLower = trimmed !== trimmed.toLocaleUpperCase('fr-FR')
  const base = hasLower ? trimmed : trimmed.toLocaleLowerCase('fr-FR')
  return base.charAt(0).toLocaleUpperCase('fr-FR') + base.slice(1)
}
