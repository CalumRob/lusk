import type { CahierDocument } from '@/cahier/document'
import { nextFigureId } from '@/cahier/document'
import { commettreFigure } from '@/cahier/figure/operations'
import type { CahierFigureSpec } from '@/cahier/figure/types'

/**
 * InsÃ¨re une Figure dans un document de Cahier (chemin hors Â« modifier Â»).
 * La CohÃ©rence de figure s'applique au commit (avant = null) : une figure
 * filtrÃ©e dÃ©marre donc avec son sous-titre actif.
 */
export function insererFigureDansDocument(doc: CahierDocument, spec: CahierFigureSpec): CahierDocument {
  // avant = null : figure neuve. commettreFigure purge les couleurs d'une
  // spec hÃ©ritÃ©e (pas de cellule Couleur Â« avant Â» Ã  comparer) â€” c'est la
  // rÃ¨gle d'insertion voulue ; une figure insÃ©rÃ©e repart sans palette.
  const specFinale = commettreFigure(null, spec)
  const copie = JSON.parse(JSON.stringify(doc)) as CahierDocument & { content: unknown[] }
  copie.content = Array.isArray(copie.content) ? copie.content : []
  copie.content.push({
    type: 'figure',
    attrs: { spec: specFinale, id: nextFigureId() },
    content: [
      { type: 'figureTitle' },
      { type: 'figureSubtitle' },
      { type: 'figureAxisX' },
      { type: 'figureAxisY' },
      { type: 'figureLegend' },
      { type: 'figureSource' },
    ],
  })
  return copie
}

