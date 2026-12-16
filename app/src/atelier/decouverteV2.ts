/**
 * Ré-export de compatibilité (#1506) : le pont Référence / Catalogue v2 vers
 * les modèles de découverte vit désormais dans le module partagé
 * `contenu/decouverteV2.ts`, partagé par l'Atelier et la carte sans que la
 * carte importe le modèle de l'Atelier. Les appelants de l'Atelier restent
 * inchangés.
 */

export {
  celluleDepuisDescripteur,
  decouverteDepuisCatalogue,
  sourceDepuisDescripteur,
  territoiresDepuisReference,
} from '@/contenu/decouverteV2'
