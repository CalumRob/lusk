// @vitest-environment node
/**
 * Aucun éditeur dev-only dans le bundle de production (#1279 dépôt, #1655
 * Règle) : un vrai build de l’entrée réelle de l’app — une fixture qui
 * n’importe que les chargeurs laisserait passer une fuite par import statique
 * depuis les vues. Le même build sert les deux gardes (revue #1677) :
 * ni l’éditeur de Règle (« S’applique si… »), ni « Enregistrer dans le
 * dépôt » n’y figurent ; l’évaluation des Règles, elle, y reste livrée.
 */
import { describe, expect, it } from 'vitest'

import { POINT_ENTREE_DEPOT } from '../../scripts/depot-publie'
import { buildAppProduction, textesDuDist } from './helpers/buildProduction'

describe('bundle de production — aucun éditeur dev-only (Règle #1655, dépôt #1279)', () => {
  it('le build réel ne contient ni l’éditeur de Règle ni l’enregistrement dans le dépôt, mais garde l’évaluation', () => {
    const textes = textesDuDist(buildAppProduction())
    // Sanity : le dist est bien celui de l’app (sinon l’absence ne prouve rien).
    expect(textes).toContain('Ce modèle ne s’applique pas à ce territoire')
    expect(textes).toContain('Ce modèle ne serait pas proposé pour ce territoire')
    // L’éditeur de Règle : ni ses libellés propres, ni ses points d’entrée.
    expect(textes).not.toContain('S’applique si…')
    expect(textes).not.toContain('+ Nouvelle condition')
    expect(textes).not.toContain('Retirer la règle de ce modèle')
    expect(textes).not.toContain('Retirer la règle de cette page')
    expect(textes).not.toContain('data-regle-modele-ouvrir')
    expect(textes).not.toContain('data-conditions-page-appliquer')
    expect(textes).not.toContain('La page ne paraît')
    expect(textes).not.toContain('PanneauConditionsPage')
    // Le dépôt (#1279) : même build, même garde.
    expect(textes).not.toContain('Enregistrer dans le dépôt')
    expect(textes).not.toContain(POINT_ENTREE_DEPOT)
  }, 180_000)
})
