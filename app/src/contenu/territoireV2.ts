/**
 * Présentation des faits de la Référence territoriale vivante v2 (#1504).
 *
 * La référence v2 publie les codes de densité sans leurs libellés (faits
 * seuls) ; ces libellés sont de la présentation stable, possédée par
 * l'application. Repris du référentiel territorial existant
 * (`territoires-metadata.json`, classes 1 à 7).
 */

export interface LibelleDensiteV2 {
  readonly insee: string
  readonly public: string
}

export const LIBELLES_DENSITE_V2: Readonly<Record<string, LibelleDensiteV2>> = Object.freeze({
  '1': { insee: 'Grands centres urbains', public: 'grands centres urbains bretons' },
  '2': { insee: 'Centres urbains intermédiaires', public: 'centres urbains intermédiaires bretons' },
  '3': { insee: 'Petites villes', public: 'petites villes bretonnes' },
  '4': { insee: 'Ceintures urbaines', public: 'ceintures urbaines bretonnes' },
  '5': { insee: 'Bourgs ruraux', public: 'bourgs ruraux bretons' },
  '6': { insee: 'Rural à habitat dispersé', public: 'communes rurales à habitat dispersé en Bretagne' },
  '7': { insee: 'Rural à habitat très dispersé', public: 'communes rurales à habitat très dispersé en Bretagne' },
})
