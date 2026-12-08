import { describe, expect, it } from 'vitest'

import { textesParDefautDeFigure } from '../cahier/figure/defaultTexts'
import type { EtatTextesFigure } from '../cahier/figure/defaultTexts'
import type { FigureModel } from '../cahier/figure/grammar'
import { FIGURE_SANS_SOURCE_TEXT, FIGURE_SOURCES_CHARGEMENT_TEXT, SOURCES_LABEL } from '../cahier/content'
import type { CohortSource } from '../atelier/types'

const SOURCE: CohortSource = {
  sourceId: 'bpe', name: 'BPE - INSEE', vintageId: '2026-v1', version: '2026',
}

function modeleAvecSource(sources: readonly CohortSource[] = [SOURCE]): FigureModel {
  return {
    mark: 'point', level: 'commune',
    rowsKind: 'level', focusTerritoryId: null, primary: null,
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
})
