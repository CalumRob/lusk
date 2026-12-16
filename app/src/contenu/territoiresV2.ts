/**
 * La projection « référence territoriale v2 -> modèles Territoire » (#1504/#1505).
 *
 * Partagée entre l'Atelier et le Cahier Mobilité sans dépendance à l'Atelier :
 * seuls les territoires administratifs de la référence vivante sont projetés ;
 * les appartenances et catégories (AAV/UU/BV/ZE) voyagent avec chaque commune.
 * Les libellés de densité sont de la présentation stable (`territoireV2.ts`).
 */
import type { MembreReference, Reference } from '@/donnees'
import { LIBELLES_DENSITE_V2 } from '@/contenu/territoireV2'
import type { Territoire, TerritoireType } from '@/payload/types'

const TYPES_ADMINISTRATIFS: readonly TerritoireType[] = ['commune', 'epci', 'departement', 'region']

export function territoiresDepuisReference(reference: Reference): Territoire[] {
  const out: Territoire[] = []
  for (const membre of reference.membres) {
    if (!(TYPES_ADMINISTRATIFS as readonly string[]).includes(membre.type)) continue
    out.push(territoireDepuisMembre(membre, membre.type as TerritoireType))
  }
  return out
}

function territoireDepuisMembre(membre: MembreReference, type: TerritoireType): Territoire {
  const densite = membre.classeDensiteCode ? LIBELLES_DENSITE_V2[membre.classeDensiteCode] : undefined
  return {
    territoire: membre.id,
    type,
    nom: membre.nom,
    departement: membre.departementId ?? (type === 'departement' ? membre.id : null),
    epci: type === 'commune' ? membre.epciId : null,
    ...(membre.classeDensiteCode ? { classe_densite_code: membre.classeDensiteCode } : {}),
    ...(densite ? {
      classe_densite_libelle_insee: densite.insee,
      classe_densite_libelle_public: densite.public,
    } : {}),
    ...(membre.littoralCode === 'C' || membre.littoralCode === 'NC'
      ? { littoral_code: membre.littoralCode }
      : {}),
    aav: membre.aavId,
    aav_categorie_code: membre.aavCategorieCode,
    uu: membre.uuId,
    uu_categorie_code: membre.uuCategorieCode,
    bv: membre.bvId,
    bv_categorie_code: membre.bvCategorieCode,
    ze: membre.zeId,
  }
}
