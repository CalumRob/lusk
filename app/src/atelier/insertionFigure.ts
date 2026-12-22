import type { CahierDocument } from '@/cahier/document'
import { contenuTexteFigureInitialJson, nextFigureId } from '@/cahier/document'
import { elementsTextePourMarque } from '@/cahier/figure/elementsTexte'
import { commettreFigure } from '@/cahier/figure/operations'
import type { CahierFigureSpec, OptionsInsertionFigure } from '@/cahier/figure/types'
import { noeudGroupesNomPourSpec, sansLibellesGroupesAnneau } from '@/cahier/figure/anneau/noms'

/**
 * Insère une Figure dans un document de Cahier (chemin hors « modifier »).
 * La Cohérence de figure s'applique au commit (avant = null). « Nue » (#1607)
 * insère une Figure sans aucun nœud de texte (le dessin seul).
 */
export function insererFigureDansDocument(
  doc: CahierDocument,
  spec: CahierFigureSpec,
  options: OptionsInsertionFigure = {},
): CahierDocument {
  // avant = null : figure neuve. commettreFigure purge les couleurs d'une
  // spec héritée (pas de cellule Couleur « avant » à comparer) — c'est la
  // règle d'insertion voulue ; une figure insérée repart sans palette.
  const specCommise = commettreFigure(null, spec)
  const nomsGroupes = noeudGroupesNomPourSpec(specCommise)
  const specFinale = sansLibellesGroupesAnneau(specCommise)
  const nue = options.nue === true
  const copie = JSON.parse(JSON.stringify(doc)) as CahierDocument & { content: unknown[] }
  copie.content = Array.isArray(copie.content) ? copie.content : []
  copie.content.push({
    type: 'figure',
    attrs: { spec: specFinale, id: nextFigureId() },
    content: nue
      ? []
      : contenuTexteFigureInitialJson({
        avecNomsGroupes: nomsGroupes,
        elements: elementsTextePourMarque(specFinale.mark),
      }),
  })
  return copie
}
