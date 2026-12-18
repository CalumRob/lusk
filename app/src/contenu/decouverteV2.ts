/**
 * Le pont Référence / Catalogue v2 -> modèles de l'Atelier (#1504).
 *
 * L'Atelier ne lit plus l'ancien catalogue v1 : la découverte se construit depuis
 * le catalogue v2 et la table unique des libellés (`contenu/libellesV2.ts`) ;
 * la référence territoriale vient de `targets/tous_territoires` et garde ses
 * appartenances AAV/UU/BV et codes de catégorie (champs optionnels de
 * `Territoire`). Aucun identifiant technique n'est offert comme libellé
 * lecteur : ressource, axes et clés passent par la table des libellés.
 */

import type { SourceDescripteur, Descripteur, Catalogue, Reference, CelluleDeclaration } from '@/donnees'
import { libelleAxeV2, libelleCleV2, libelleRessourceV2 } from '@/contenu/libellesV2'
import { LIBELLES_DENSITE_V2 } from '@/contenu/territoireV2'
import type { FigureDiscoveryResource } from '@/cahier/figure/discovery'
import type { Territoire, TerritoireType } from '@/payload/types'
import type { CohortSource } from '@/cellules/types'
import { uniqueSources } from '@/fiche/content/sourceRegister'
import { avertirLibelleManquant } from './avertir'

function libelleHumain(libelle: string | undefined, contexte: string): string {
  const texte = libelle?.trim()
  if (texte) return texte
  avertirLibelleManquant(contexte)
  return ''
}

const sourcesDepuisDescripteur = new WeakMap<SourceDescripteur, CohortSource>()

/** Une source déclarée du descripteur devient la provenance lecteur d'une Cellule. */
export function sourceDepuisDescripteur(source: SourceDescripteur): CohortSource {
  const existante = sourcesDepuisDescripteur.get(source)
  if (existante) return existante
  const attribution = source.attribution?.trim()
  const url = source.url?.trim()
  const lue: CohortSource = {
    sourceId: source.source_id,
    // L'identifiant technique n'est jamais un nom lecteur : sans attribution
    // humaine, la source n'est pas nommée (sa version et ses dates restent).
    name: attribution || '',
    vintageId: source.vintage_id,
    version: source.vintage_id,
    ...(source.observation_date ? { referenceDate: source.observation_date } : {}),
    ...(source.publication_date ? { publicationDate: source.publication_date } : {}),
    ...(source.license ? { licence: source.license } : {}),
    ...(attribution ? { attribution } : {}),
    ...(url ? { url } : {}),
  }
  sourcesDepuisDescripteur.set(source, lue)
  return lue
}

function sourcesDeclareesDe(descripteur: Descripteur): CohortSource[] {
  return uniqueSources(descripteur.sources.map(sourceDepuisDescripteur))
}

/** La déclaration Cellule d'un descripteur v2 : axes, clés et libellés de la table. */
export function celluleDepuisDescripteur(descripteur: Descripteur): CelluleDeclaration {
  const coordinates = descripteur.axes.map((axe) => ({
    name: axe.name,
    label: libelleHumain(
      libelleAxeV2(descripteur.resource_id, axe.name),
      `axe ${descripteur.resource_id}.${axe.name}`,
    ),
    values: axe.keys.map((cle) => ({
      value: cle,
      label: libelleHumain(
        libelleCleV2(descripteur.resource_id, axe.name, cle),
        `clé ${descripteur.resource_id}.${axe.name}.${cle}`,
      ),
      unit: null,
    })),
  }))
  return { coordinates }
}

/** Chaque ressource du catalogue v2 est offerte, libellée par la table unique. */
export function decouverteDepuisCatalogue(catalogue: Catalogue): FigureDiscoveryResource[] {
  return catalogue.ressources.map((entree) => {
    const descripteur = entree.descripteur
    return {
      resource_id: descripteur.resource_id,
      label: libelleHumain(
        libelleRessourceV2(descripteur.resource_id),
        `ressource ${descripteur.resource_id}`,
      ),
      unit: descripteur.unit,
      sourcesDeclarees: sourcesDeclareesDe(descripteur),
      cellule: celluleDepuisDescripteur(descripteur),
    }
  })
}

const TYPES_ADMINISTRATIFS: readonly TerritoireType[] = ['commune', 'epci', 'departement', 'region']

/**
 * Les territoires administratifs de la référence v2, dans son ordre. Les
 * appartenances et catégories (AAV/UU/BV/ZE) voyagent avec chaque commune ;
 * les lignes zonage restent des niveaux de la référence (lues par la loi pour
 * les Cohortes), pas des `Territoire` administratifs de l'app.
 */
export function territoiresDepuisReference(reference: Reference): Territoire[] {
  const out: Territoire[] = []
  for (const membre of reference.membres) {
    if (!(TYPES_ADMINISTRATIFS as readonly string[]).includes(membre.type)) continue
    const type = membre.type as TerritoireType
    const densite = membre.classeDensiteCode ? LIBELLES_DENSITE_V2[membre.classeDensiteCode] : undefined
    out.push({
      territoire: membre.id,
      type,
      nom: membre.nom,
      departement: membre.departementId ?? (type === 'departement' ? membre.id : null),
      epci: type === 'commune' ? membre.epciId : null,
      classe_densite_code: membre.classeDensiteCode,
      classe_densite_libelle_insee: densite?.insee ?? null,
      classe_densite_libelle_public: densite?.public ?? null,
      littoral_code: membre.littoralCode === 'C' || membre.littoralCode === 'NC'
        ? membre.littoralCode
        : null,
      aav: membre.aavId,
      aav_categorie_code: membre.aavCategorieCode,
      uu: membre.uuId,
      uu_categorie_code: membre.uuCategorieCode,
      bv: membre.bvId,
      bv_categorie_code: membre.bvCategorieCode,
      ze: membre.zeId,
    })
  }
  return out
}
