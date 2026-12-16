/**
 * Fixture v2 de la page AEDAR (#1505) : deux synthèses composables
 * (`aedar_diversite`, `aedar_volume`) et les trois ressources par TYPEQU
 * (`aedar_part`, `aedar_moyenne`, `aedar_distribution`) sur quatre horizons et
 * cinq modes de synthèse (+ `transit_gain` sur les axes source), avec deux
 * types d'équipements et des sources déclarées.
 */
import type { RessourceV2Fixture, ValeurCelluleV2 } from './v2ApiFixture'

export const AEDAR_SOURCE = {
  source_id: 'aedar_aggregate_commune', vintage_id: '2026-v1', observation_date: null,
  publication_date: '2026-09-30', license: 'odbl',
  attribution: 'Lusk, d’après la BPE (INSEE), © les contributeurs d’OpenStreetMap',
  url: 'https://www.data.gouv.fr/datasets/acces-aux-equipements-depuis-les-adresses-residentielles-bretagne',
} as const
export const HORIZONS_AEDAR = ['5', '10', '15', '20'] as const
export const MODES_AEDAR = ['walk', 'transit', 'transit_gain', 'bike_lts2', 'bike_lts4', 'car'] as const
export const MODES_AEDAR_SYNTHESE = ['walk', 'transit', 'bike_lts2', 'bike_lts4', 'car'] as const
export const STATS_AEDAR = ['min', 'decile1', 'decile2', 'decile3', 'decile4', 'decile5',
  'decile6', 'decile7', 'decile8', 'decile9', 'max'] as const

const pct = (value: number): ValeurCelluleV2 => ({ numerateur: value, denominateur: 100, statut: 'measured' })
const ratio = (value: number): ValeurCelluleV2 => ({ numerateur: value * 100, denominateur: 100, statut: 'measured' })

function rangHorizon(horizon: string): number {
  return HORIZONS_AEDAR.indexOf(horizon as typeof HORIZONS_AEDAR[number])
}

function rangMode(mode: string): number {
  return MODES_AEDAR.indexOf(mode as typeof MODES_AEDAR[number])
}

function facteur(id: string): number {
  return id === '22001' ? 1 : id === '22002' ? 0.8 : id === '22003' ? 0.9 : 0.7
}

export function ressourcesAedarFixture(): RessourceV2Fixture[] {
  const axesTypequ = { typequ: ['A104', 'B207'], horizon: [...HORIZONS_AEDAR], mode: [...MODES_AEDAR] }
  return [
    {
      id: 'aedar_diversite', unit: 'types d’équipements', composable: true,
      axes: { horizon: [...HORIZONS_AEDAR], mode: [...MODES_AEDAR_SYNTHESE] },
      sources: [AEDAR_SOURCE],
      valeurs: (membre, coords) => ratio((50 + rangHorizon(coords.horizon!) * 10 + rangMode(coords.mode!)) * facteur(membre.id)),
    },
    {
      id: 'aedar_volume', unit: 'équipements / adresse', composable: true,
      axes: { horizon: [...HORIZONS_AEDAR], mode: [...MODES_AEDAR_SYNTHESE] },
      sources: [AEDAR_SOURCE],
      valeurs: (membre, coords) => ratio((100 + rangHorizon(coords.horizon!) * 40 + rangMode(coords.mode!)) * facteur(membre.id)),
    },
    {
      id: 'aedar_part', unit: '%', composable: true, axes: axesTypequ, sources: [AEDAR_SOURCE], refuseEntier: true,
      valeurs: (membre, coords) => pct(
        (coords.typequ === 'B207' ? 20 : 40) + rangHorizon(coords.horizon!) * 5 + rangMode(coords.mode!) * 2
        + (membre.id === '22001' ? 3 : 0),
      ),
    },
    {
      id: 'aedar_moyenne', unit: 'équipements / adresse', composable: true, axes: axesTypequ, sources: [AEDAR_SOURCE], refuseEntier: true,
      valeurs: (membre, coords) => ratio(
        ((coords.typequ === 'B207' ? 2 : 1) + rangHorizon(coords.horizon!) * 0.5 + rangMode(coords.mode!) * 0.2
          + (membre.id === '22001' ? 0.4 : 0)) * facteur(membre.id),
      ),
    },
    {
      id: 'aedar_distribution', unit: 'équipements', composable: false, axes: {
        ...axesTypequ, statistique: [...STATS_AEDAR],
      }, combinaison: Object.fromEntries(STATS_AEDAR.map((stat) => [
        stat, stat === 'min' ? 'minimum' : stat === 'max' ? 'maximum' : 'moyenne_des_valeurs',
      ])),
      sources: [{ ...AEDAR_SOURCE, attribution: null }], refuseEntier: true,
      valeurs: (membre, coords) => {
        const base = STATS_AEDAR.indexOf(coords.statistique as typeof STATS_AEDAR[number])
        return (base + rangHorizon(coords.horizon!) + (coords.typequ === 'B207' ? 1 : 0)) * facteur(membre.id)
      },
    },
  ]
}
