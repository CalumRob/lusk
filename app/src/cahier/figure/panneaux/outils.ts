import { compterMembresGenerateur, regionDeLaReference, sourceDeBinding } from '../core/generateur'
import { resoudreFiltre, type FiltreSpecData } from '../core/filtre'
import type { FigureTerritoryBinding } from '../barres/types'
import type { Territoire } from '@/payload/types'
import type { ChoixRessource, EnvironnementPanneau } from './contrat'
import type { FigureDiscoveryResource } from '../discovery'
import type { FigureCouleurSourcePar, FigureEncoding } from '../types'
import { definirEncodage, retirerEncodage as retirerEncodageSpec } from '../operations'
import { barresVides } from '../barres/brouillon'
import { courbeVide } from '../courbe/brouillon'
import { FIGURE_COULEUR_PAR_INDICATEUR_LABEL, FIGURE_COULEUR_PAR_TERRITOIRE_LABEL } from '@/cahier/content'
import type { FigureBarsSpec } from '../barres/types'
import type { FigureCourbeSpec } from '../courbe/types'

/** Partie Barres neutre (vide) pour l'hôte quand le panneau actif n'en porte pas. */
export function partieBarsVide(): FigureBarsSpec { return barresVides() }
/** Partie Courbe neutre (vide) pour l'hôte quand le panneau actif n'en porte pas. */
export function partieCourbeVide(): FigureCourbeSpec { return courbeVide() }

/** Copie profonde d'un brouillon de filtre (jamais partagé entre portées). */
export function copieFiltre(filtre: FiltreSpecData): FiltreSpecData {
  return JSON.parse(JSON.stringify(filtre)) as FiltreSpecData
}

/** Un brouillon de filtre vide. */
export function filtreVide(): FiltreSpecData {
  return { conditions: {}, expression: '', auto: true }
}

/** Les coordonnées initiales d'une ressource choisie : valeur de recherche, sinon défaut déclaré. */
export function coordonneesInitiales(hit: ChoixRessource): Record<string, string> {
  const r = hit.resource
  const coords: Record<string, string> = {}
  for (const coord of r.cellule?.coordinates ?? []) {
    const fromSearch = hit.preselect && hit.preselect.coordinate === coord.name ? hit.preselect.value : null
    const fromDefault = r.cellule?.default_point?.[coord.name]
    const chosen = fromSearch ?? fromDefault ?? null
    if (chosen) coords[coord.name] = chosen
  }
  return coords
}

/** La lecture d'une coordonnée déclare-t-elle des valeurs (l'écran de détails a du sens) ? */
export function aDesDetails(resource: FigureDiscoveryResource): boolean {
  return (resource.cellule?.coordinates ?? []).length > 0
}

/**
 * Un encodage actif sans écran de détails s'applique au clic ; on passe au
 * requis suivant s'il en reste un. Renvoie true quand la sélection a avancé
 * vers l'encodage suivant (l'appelant n'ouvre alors pas les détails mobiles).
 */
export function appliquerEncodageSansDetails(env: EnvironnementPanneau, hit: ChoixRessource, coords: Record<string, string>): boolean {
  const enc = env.activeEncoding()
  if (!enc || aDesDetails(hit.resource)) return false
  env.appliquerAuBrouillon((spec) => definirEncodage(spec, enc, { resource: hit.resource.resource_id, coordinates: { ...coords } }))
  const next = env.nextRequiredEmpty(enc)
  if (!next) return false
  env.selectEncoding(next)
  return true
}

/** L'erreur d'expression d'un brouillon de filtre (conditions non vides), ou null. */
export function erreurExpressionDeFiltre(filtre: FiltreSpecData | null | undefined): { message: string } | null {
  return filtre && Object.keys(filtre.conditions).length ? resoudreFiltre(filtre).erreur : null
}

export interface LectureTerritoire {
  reference: readonly Territoire[]
  territoire: Territoire | null
}

/** Navigation commune des onglets Données / Territoire(s) / Couleur / Filtre des marques à toile. */
export function basculerOngletToile(env: EnvironnementPanneau, id: string): void {
  const quitteCouleur = env.activeEncoding() === 'colour' && id !== 'colour'
  if (id === 'colour') {
    env.setOnglet('donnees')
    env.setActiveEncoding('colour')
    env.resetDetail()
    env.chargerEncodageDansDetail('colour')
    return
  }
  if (quitteCouleur) env.resetDetail()
  if (id === 'filtre') { env.setOnglet('filtre'); env.setActiveEncoding(null); return }
  if (id === 'territoire') { env.setOnglet('territoire'); env.setActiveEncoding(null); return }
  env.setOnglet('donnees')
  env.setActiveEncoding(null)
}

/** La Couleur d'une marque à toile est-elle restée sur son défaut ({ kind: 'source', par: 'cellule' }) ? */
export function couleurToileEstDefaut(env: EnvironnementPanneau): boolean {
  const colour = env.encodagesActifs().colour
  if (!colour || !('kind' in colour)) return false
  const c = colour as { kind: string; par?: string }
  return c.kind === 'source' && c.par === 'cellule'
}

/** Les deux choix « par territoire » / « par indicateur » de la Couleur d'une marque à toile. */
export function sourcesCouleurToile(env: EnvironnementPanneau): readonly { par: FigureCouleurSourcePar; label: string; actif: boolean }[] {
  const cell = env.encodagesActifs().colour
  const sourcePar = cell && 'kind' in cell && (cell as { kind: string }).kind === 'source'
    ? (cell as { par?: string }).par
    : null
  return [
    { par: 'territoire', label: FIGURE_COULEUR_PAR_TERRITOIRE_LABEL, actif: sourcePar === 'territoire' },
    { par: 'cellule', label: FIGURE_COULEUR_PAR_INDICATEUR_LABEL, actif: sourcePar === 'cellule' },
  ]
}

/** La marque à toile remet sa Couleur au défaut plutôt que de la retirer. */
export function effacerEncodageToile(env: EnvironnementPanneau, enc: FigureEncoding): void {
  if (enc === 'colour') {
    env.appliquerAuBrouillon((spec) => definirEncodage(spec, 'colour', { kind: 'source', par: 'cellule' }))
  } else {
    env.appliquerAuBrouillon((spec) => retirerEncodageSpec(spec, enc))
  }
}

/** Les territoires résolus d'un rattachement, comme la composition. */
export function territoiresDeBinding(binding: FigureTerritoryBinding, lecture: LectureTerritoire): Territoire[] {
  if (binding.kind === 'generator') {
    return [...compterMembresGenerateur(binding.source, binding.level, null, lecture.reference, {
      cahier: lecture.territoire,
    }).eligibles]
  }
  const territoire = sourceDeBinding(binding)
  if (territoire.kind === 'fixed') {
    const { type, id } = territoire
    const trouve = lecture.reference.find((t) => t.type === type && t.territoire === id)
    // Même résolution que la composition : un fixe absent de la référence garde son niveau déclaré, jamais rien.
    return [trouve ?? { territoire: id, type, nom: id, departement: null, epci: null }]
  }
  // Lié au Cahier sans territoire de page : la région de la référence, comme `resoudreTerritoire`.
  const resolu = lecture.territoire ?? regionDeLaReference(lecture.reference)
  return resolu ? [resolu] : []
}
