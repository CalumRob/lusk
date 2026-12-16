/**
 * La déclaration producteur d'une ressource adressable par Cellule (#1075).
 *
 * Forme partagée v1/v2 : l'Atelier construit la sienne depuis le descripteur
 * v2 (`decouverteV2`) et le graphique n'importe aucun client sémantique v1.
 */
export interface CelluleCoordinateValue {
  value: string
  label: string
  unit?: string | null
}

export interface CelluleCoordinate {
  name: string
  /** Libellé lecteur de l'axe (table des libellés v2). */
  label?: string
  values: readonly CelluleCoordinateValue[]
}

export interface CelluleDeclaration {
  coordinates: readonly CelluleCoordinate[]
  valid_combinations?: readonly Record<string, string>[]
  default_point?: Record<string, string> | null
}
