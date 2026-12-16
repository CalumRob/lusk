/**
 * Public interface of the v2 data layer (#1501).
 *
 *   reference()                       -> Promise<Reference>
 *   catalogue()                       -> Promise<Catalogue>
 *   ressource(id, filtre?)            -> Promise<RessourceLue>
 *   ressourcePourCibles(id, cibles, filtre?) -> Promise<RessourceLue>
 *   etatSession()                     -> Readonly<Ref<EtatSession>>
 *
 * This module is the only app code that calls `/api/v2/*`. Screens, the law
 * and the PDF consume these decoded facts; none fetches its own.
 */

export {
  catalogue, etatSession, reference, ressource, ressourcePourCibles, type EtatSession,
} from './couche'
export type {
  CelluleCoordinate, CelluleCoordinateValue, CelluleDeclaration,
} from './cellule'
export {
  cleTerritoire,
  GENRES_NOMBRE,
  TYPES_TERRITOIRE,
  type AxeDescripteur,
  type BlocCombinaisons,
  type Catalogue,
  type Descripteur,
  type EntreeCatalogue,
  type FiltreRessource,
  type GenreNombre,
  type LectureCellule,
  type LigneComposantes,
  type LigneRessource,
  type LigneValeurs,
  type MembreReference,
  type Reference,
  type RessourceLue,
  type SourceDescripteur,
  type TypeTerritoire,
} from './contrat'
export {
  ErreurContrat,
  ErreurDelaiDepasse,
  ErreurDonnees,
  ErreurFiltre,
  ErreurHttp,
  ErreurIntrouvable,
  ErreurReferencePerimee,
  ErreurReponseTropGrande,
  ErreurReseau,
  type CodeErreurDonnees,
  type OrigineReferencePerimee,
} from './erreurs'
