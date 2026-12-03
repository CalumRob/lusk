/**
 * La latence de lecture au niveau commune (#1081/#1272), mesurée sur le
 * chemin applicatif : composer un nuage de 1 218 communes × 2 Cellules.
 *
 * Le transport n'est pas mesuré ici (aucune lecture du Pi depuis un test) :
 * les cohortes arrivent du client partagé. C'est la partie que l'app possède
 * — jointure et modèle de figure — que #1081 nomme comme risque de lenteur.
 */
import { describe, expect, it } from 'vitest'

import { cellKey } from '@/atelier/state'
import type { AdmittedCohort } from '@/atelier/types'
import type { FigureDiscoveryResource } from '../cahier/figure/discovery'
import { composeFigure } from '../cahier/figure/grammar'
import { searchCellules } from '../cahier/figure/search'
import type { CahierFigureSpec } from '../cahier/figure/types'
import type { Territoire } from '@/payload/types'
import { nativeResources } from './helpers/semanticApiFixtures'

const COMMUNES = 1218

const reference: Territoire[] = Array.from({ length: COMMUNES }, (_, index) => ({
  territoire: `C${index}`,
  type: 'commune',
  nom: `Commune ${index}`,
  departement: '22',
  epci: '200000001',
}))

const xCell = {
  resource: 'aedar_territorial_aggregate',
  coordinates: { typequ: 'D265', horizon: '15', mode: 'bike_lts2', statistic: 'share' },
}
const yCell = { resource: 'structure_age', coordinates: { detail: '65-79', sex: 'F' } }

const discovery: FigureDiscoveryResource[] = [
  {
    resource_id: 'aedar_territorial_aggregate', label: 'Accès aux équipements', unit: '',
    cellule: {
      coordinates: [
        { name: 'typequ', values: [{ value: 'D265', label: 'Médecin généraliste' }] },
        { name: 'horizon', values: [{ value: '15', label: '15 min', unit: 'minutes' }] },
        { name: 'mode', values: [{ value: 'bike_lts2', label: 'Vélo LTS2' }] },
        { name: 'statistic', values: [{ value: 'share', label: 'Part' }] },
      ],
    },
  },
  {
    resource_id: 'structure_age', label: 'Structure par âge', unit: '%',
    cellule: {
      coordinates: [
        { name: 'detail', values: [{ value: '65-79', label: '65 à 79 ans', unit: '%' }] },
        { name: 'sex', values: [{ value: 'F', label: 'Femmes' }] },
      ],
    },
  },
]

const source = { sourceId: 'insee-rp', name: 'INSEE — Recensement', version: '2023' }

function cohort(cell: typeof xCell | typeof yCell, scale: number): AdmittedCohort {
  return {
    key: `${cellKey(cell)}|commune`,
    cell,
    level: 'commune',
    availability: { status: 'available' },
    values: reference.map((territory, index) => ({
      territory: territory.territoire,
      type: 'commune',
      nom: territory.nom,
      value: index % 17 === 0 ? null : ((index * 13) % 100) / scale,
      status: index % 17 === 0 ? 'suppressed' : 'measured',
      sources: [source],
    })),
  }
}

const spec: CahierFigureSpec = {
  prereglage: 'nuage',
  mark: 'point',
  rows: { kind: 'level', level: 'commune' },
  encodings: { x: xCell, y: yCell },
  display: { title: true, axisTitles: true, legend: true, sources: true },
  texts: {},
}

function median(values: readonly number[]): number {
  const sorted = [...values].sort((left, right) => left - right)
  return sorted[Math.floor(sorted.length / 2)]!
}

describe('latence du nuage au niveau commune', () => {
  it(`compose ${COMMUNES} communes × 2 Cellules dans un temps de lecture`, () => {
    const cohorts = [cohort(xCell, 1), cohort(yCell, 100)]
    const mesures: number[] = []
    let model = composeFigure({ spec, reference, cohorts, discovery })
    for (let run = 0; run < 7; run += 1) {
      const debut = performance.now()
      model = composeFigure({ spec, reference, cohorts, discovery })
      mesures.push(performance.now() - debut)
    }
    const temps = median(mesures)
    console.log(
      `[latence] compose ${COMMUNES} communes × 2 Cellules : ${temps.toFixed(2)} ms ` +
      `(médiane de 7, min ${Math.min(...mesures).toFixed(2)} ms, max ${Math.max(...mesures).toFixed(2)} ms) ; ` +
      `${model.points.length} points, ${model.nonTracees.count} non tracés.`,
    )
    expect(model.points.length).toBeGreaterThan(1000)
    expect(model.nonTracees.count).toBeGreaterThan(0)
    // Garde-fou large : une régression de jointure doit se voir, jamais un
    // budget machine. La mesure réelle est consignée dans la PR.
    expect(temps).toBeLessThan(250)
  })

  it('classe les déclarations producteur sous 50 ms pour une requête', () => {
    const discoveryReelle = nativeResources() as unknown as FigureDiscoveryResource[]
    const mesures: number[] = []
    for (let run = 0; run < 5; run += 1) {
      const debut = performance.now()
      searchCellules(discoveryReelle, 'médecin vélo 15', { level: 'commune' })
      mesures.push(performance.now() - debut)
    }
    const temps = median(mesures)
    console.log(`[latence] recherche « médecin vélo 15 » : ${temps.toFixed(2)} ms (médiane de 5).`)
    expect(temps).toBeLessThan(50)
  })
})
