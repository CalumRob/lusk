import { describe, expect, it } from 'vitest'

import { textesParDefautDeFigure } from '../cahier/figure/defaultTexts'
import type { EtatTextesFigure } from '../cahier/figure/defaultTexts'
import { sourceEvidence, sourcesTexte, sourceTexte } from '../cahier/figure/sources'
import type { FigureModel } from '../cahier/figure/grammar'
import { FIGURE_SANS_SOURCE_TEXT, FIGURE_SOURCES_CHARGEMENT_TEXT, SOURCES_LABEL } from '../cahier/content'
import type { CohortSource } from '../atelier/types'

const SOURCE: CohortSource = {
  sourceId: 'bpe', name: 'BPE - INSEE', vintageId: '2026-v1', version: '2026',
}

function modeleAvecSource(sources: readonly CohortSource[] = [SOURCE]): FigureModel {
  return {
    mark: 'point', level: 'commune',
    title: 'Structure par âge', titleGenerated: true, titleVisible: true,
    subtitle: null, subtitleVisible: false, titleAlign: 'gauche', subtitleAlign: 'gauche',
    axes: {
      x: { encoding: 'x', cell: undefined, title: 'Accès', defaultTitle: 'Accès', unit: '', visible: true, generated: false, minimum: 0, maximum: 1 },
      y: { encoding: 'y', cell: undefined, title: 'Âge', defaultTitle: 'Âge', unit: '%', visible: true, generated: false, minimum: 0, maximum: 1 },
    },
    points: [], nonTracees: { count: 0, rows: [] },
    legend: { visible: true, entries: [{ key: 'series', label: 'Communes', marker: 'dot' }] },
    sources: { visible: true, entries: sources },
    emptyText: null,
  }
}

describe('textes par défaut de figure (#1325 r6)', () => {
  it('calcule les défauts sans Vue ni Tiptap', () => {
    const chargement = textesParDefautDeFigure(null, [], { loading: true })
    expect(chargement).toEqual({
      figureTitle: '', figureSubtitle: '', figureAxisX: '', figureAxisY: '',
      figureLegend: '', figureSource: `${SOURCES_LABEL} : ${FIGURE_SOURCES_CHARGEMENT_TEXT}`,
    })
    const vide = textesParDefautDeFigure(modeleAvecSource([]), [], { loading: false })
    expect(vide.figureSource).toBe(`${SOURCES_LABEL} : ${FIGURE_SANS_SOURCE_TEXT}`)
    expect(vide.figureAxisY).toBe('Âge')

    const avecDonnees = textesParDefautDeFigure(modeleAvecSource(), [SOURCE], { loading: false })
    expect(avecDonnees).toEqual({
      figureTitle: 'Structure par âge', figureSubtitle: '', figureAxisX: 'Accès',
      figureAxisY: 'Âge', figureLegend: 'Communes', figureSource: `${SOURCES_LABEL} : BPE - INSEE 2026`,
    })

    const ecrit: EtatTextesFigure = { loading: false, ecrit: { title: true, y: true, source: true } }
    const surcharge = textesParDefautDeFigure(modeleAvecSource(), [SOURCE], ecrit)
    expect(surcharge.figureTitle).toBe('')
    expect(surcharge.figureAxisY).toBe('')
    expect(surcharge.figureSource).toBe('')
    expect(surcharge.figureAxisX).toBe('Accès')
  })

  it('omet une attribution absente sans jamais montrer l’identifiant technique de source', () => {
    const sansAttribution: CohortSource = {
      sourceId: 'aedar_bretagne', name: '', vintageId: '2026-v1', version: '2026-v1',
      referenceDate: '2026-01-01', publicationDate: '2026-09-30',
    }
    expect(sourceTexte(sansAttribution)).toBe('2026-v1')
    expect(sourcesTexte([sansAttribution])).toBe('2026-v1')
    expect(sourcesTexte([sansAttribution])).not.toContain('aedar_bretagne')
    expect(sourceTexte({ sourceId: 'x', name: '', referenceDate: '2023-01-01' })).toBe('2023-01-01')
    const avecAttribution: CohortSource = {
      sourceId: 'insee_rp', name: 'INSEE - Recensement', vintageId: '2023', version: '2023',
    }
    expect(sourcesTexte([avecAttribution])).toBe('INSEE - Recensement (2023)')
    const defauts = textesParDefautDeFigure(modeleAvecSource([sansAttribution]), [sansAttribution], { loading: false })
    expect(defauts.figureSource).toBe(`${SOURCES_LABEL} : 2026-v1`)
    expect(defauts.figureSource).not.toContain('aedar_bretagne')
  })

  it('porte url et attribution une seule fois dans le tampon v2 (#1514)', () => {
    const source: CohortSource = {
      sourceId: 'insee_rp', name: 'INSEE, RP', vintageId: '2023', version: '2023',
      attribution: 'INSEE, RP', url: 'https://www.insee.fr/fr/statistiques/9002680',
    }
    expect(sourceEvidence(source)).toMatchObject({
      label: 'INSEE, RP',
      version: '2023',
      url: 'https://www.insee.fr/fr/statistiques/9002680',
      credit: null,
    })
    expect(sourceTexte(source)).toBe('INSEE, RP (2023)')
    expect(sourcesTexte([source])).not.toContain('insee_rp')
  })
})
