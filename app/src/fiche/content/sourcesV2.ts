/**
 * Sources v2 partagées par les lecteurs du Cahier (#1505).
 *
 * Une seule traduction descripteur -> source lecteur (`sourceDepuisDescripteur`)
 * et un seul dédoublonnage (`uniqueSources`), pour les faits des pages 2/3, les
 * synthèses AEDAR et les cellules par source.
 */
import type { Descripteur, LigneRessource, RessourceLue, SourceDescripteur } from '@/donnees'
import { sourceDepuisDescripteur } from '@/contenu/decouverteV2'
import { uniqueSources } from './sourceRegister'

type SourceLecteur = ReturnType<typeof sourceDepuisDescripteur>

export function sourcesDescripteur(descripteur: Descripteur): SourceLecteur[] {
  return uniqueSources(descripteur.sources.map(sourceDepuisDescripteur))
}

export function sourcesDeCellule(
  ressourceLue: RessourceLue,
  ligne: LigneRessource,
  position: number,
): SourceLecteur[] {
  const indexJeu = ligne.indexJeuxSources[position]
  const jeu = indexJeu === undefined ? undefined : ressourceLue.descripteur.source_sets[indexJeu - 1]
  const sources = (jeu ?? [])
    .map((index) => ressourceLue.descripteur.sources[index - 1])
    .filter((source): source is SourceDescripteur => source !== undefined)
  return uniqueSources(sources.map(sourceDepuisDescripteur))
}
