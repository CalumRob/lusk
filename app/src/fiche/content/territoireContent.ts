/**
 * Copy lecteur de la page Territoire (#1505).
 *
 * Les messages d'état de la fiche sont de la présentation stable : ils vivent
 * ici, jamais comme des chaînes d'une erreur technique ni comme le vocabulaire
 * de l'ancienne fiche à onglets.
 */
export const TERRITOIRE_TEXTES = {
  chargement: 'Chargement de la fiche',
  chargementContenu: 'Chargement du contenu de la fiche',
  erreurChargement: 'Impossible de charger les données de la fiche.',
  erreurDonnees: 'Les données de mobilité de ce territoire ne sont pas disponibles.',
  reessayer: 'Réessayer',
  introuvable: 'Territoire introuvable.',
  explorerCommunes: 'Explorer les fiches',
  ouvrirAtelier: 'Ouvrir dans l’Atelier',
} as const
