import type { Territoire } from '@/payload/types'

import type { CahierFigureSpec, FigureLevel } from '../types'
import type { FigureModel } from './types'
import { compositionMarqueOuNuage, compositionMarquePourSpec, markPourModeFiltre } from './registreCompositions'
import {
  contrepartieAuNiveau,
  descendantsAuNiveau,
  evaluerFiltreNeutre,
  filtreActif,
  filtreVide,
  indexDe,
  predicatDansVide,
  predicatsFiltre,
  rangNiveau,
  resoudrePredicatSurTerritoire,
  verbaliserFiltre,
} from './filtreNotions'
import type {
  AnalyseFiltreCible,
  ContexteFiltre,
  ContexteVerbalisationFiltre,
  EffetFiltre,
  FiltreExpression,
  FiltrePredicat,
  ValeurFiltreCible,
} from './filtreNotions'

export * from './filtreNotions'
export { markPourModeFiltre } from './registreCompositions'

function compositionPourMode(mode: 'nuage' | 'barres' | 'courbe') {
  return compositionMarqueOuNuage(markPourModeFiltre(mode))
}

/**
 * L'effet dérivé d'un prédicat pour une cible à `niveauCible` (revue #1089) :
 * plus fin que la cible = restriction des membres ; même niveau = inclusion
 * des lignes au Nuage, valeur propre intacte aux Barres ; plus grossier que
 * la cible = les unités sont jugées sur leur ancêtre unique au niveau mesuré
 * au Nuage (`contrepartieAuNiveau`, neutre quand il est introuvable), sans
 * effet aux Barres (membres seulement, jamais l'inverse).
 */
export function effetPredicatFiltre(
  predicat: FiltrePredicat,
  niveauCible: FigureLevel,
  mode: 'nuage' | 'barres' | 'courbe',
): EffetFiltre {
  const rang = rangNiveau(predicat.source.niveau)
  const cible = rangNiveau(niveauCible)
  if (rang < cible) return 'membres'
  return compositionPourMode(mode).effetPredicatHaut
}

/**
 * Analyse un filtre pour UN territoire de comparaison, au mode donné.
 * - Nuage : les prédicats fins/au-niveau/plus-grossiers pèsent sur
 *   l'inclusion (un ancêtre qui passe garde la ligne) ; un ancêtre « non »
 *   sans preuve locale garde la ligne.
 * - Barres : seul un prédicat plus fin filtre les membres (valeur recalculée).
 */
export function analyserFiltrePourCible(
  filtre: FiltreExpression | null | undefined,
  cible: Territoire,
  mode: 'nuage' | 'barres' | 'courbe',
  ctx: ContexteFiltre,
): AnalyseFiltreCible {
  const aucun: AnalyseFiltreCible = { effet: 'aucun', exprElaguee: null, niveauCandidats: null, candidats: [], passants: [], exclus: false }
  if (!filtre || filtreVide(filtre)) return aucun
  const niveauCible = cible.type as FigureLevel
  const applicable = (predicat: FiltrePredicat) =>
    !predicat.libre && !predicatDansVide(predicat) && effetPredicatFiltre(predicat, niveauCible, mode) !== 'aucun'
  const feuillesApplicables = predicatsFiltre(filtre).filter(applicable)
  if (feuillesApplicables.length === 0) return aucun

  const aMembres = feuillesApplicables.some((p) => rangNiveau(p.source.niveau) < rangNiveau(niveauCible))
  const niveauCandidats = aMembres
    ? feuillesApplicables.map((p) => p.source.niveau).sort((x, y) => rangNiveau(x) - rangNiveau(y))[0]!
    : niveauCible
  const candidats = aMembres ? descendantsAuNiveau(cible, niveauCandidats, ctx.reference) : [cible]
  // Index territorial mémoïsé par référence (#1089 revue S4) : jamais reconstruit par cible.
  const parId = indexDe(ctx.reference).parTypeId
  // Catégories focales des prédicats relatifs (#1463) : résolues une fois par attribut pour toute l'analyse.
  const cacheRelatif = new Map<string, string | null>()
  const resoudrePour = (candidat: Territoire) => (predicat: FiltrePredicat): ValeurFiltreCible => {
    if (!applicable(predicat) || predicat.libre) return 'neutre'
    const niveau = predicat.source.niveau
    if (niveau === candidat.type) return resoudrePredicatSurTerritoire(predicat, candidat, ctx, parId, cacheRelatif)
    if (rangNiveau(niveau) > rangNiveau(candidat.type as FigureLevel)) {
      // Unité sous le niveau mesuré : jugée sur son ancêtre unique, neutre sinon.
      const contrepartie = contrepartieAuNiveau(candidat, niveau, ctx.reference)
      return contrepartie ? resoudrePredicatSurTerritoire(predicat, contrepartie, ctx, parId, cacheRelatif) : 'neutre'
    }
    return 'inconnu'
  }
  const evaluations = candidats.map((candidat) => evaluerFiltreNeutre(filtre, resoudrePour(candidat)))
  // Tout neutre = aucune relation résolue pour cette cible : sans effet, jamais une exclusion.
  if (evaluations.length && evaluations.every((evaluation) => evaluation === 'neutre')) return aucun
  const passants = candidats.filter((_, index) => evaluations[index] === 'oui')
  const exclus = compositionPourMode(mode).exclutHorsFiltre
    && evaluations.length > 0
    && evaluations.every((evaluation) => evaluation === 'non' || evaluation === 'inconnu')
  return {
    effet: aMembres ? 'membres' : 'inclusion',
    exprElaguee: filtre,
    niveauCandidats,
    candidats,
    passants,
    exclus,
  }
}


/** Texte lu (aperçu) du filtre pour un modèle. */
export function texteAppercuFiltre(modele: FigureModel | null): string | null {
  if (modele?.filterInfo?.erreur) return modele.filterInfo.erreur
  if (!modele?.filterInfo?.verbalisation) return null
  return compositionMarqueOuNuage(modele.mark).texteAppercuFiltre(modele)
}

/**
 * Résolution du sous-titre d'un filtre : texte verbalisation + visibilité.
 */
export function resolutionSousTitreFiltre(
  spec: CahierFigureSpec,
  ctx: ContexteVerbalisationFiltre,
  libellesBarres?: ReadonlyMap<string, string>,
): { texte: string | null; visible: boolean } {
  const visible = spec.display.subtitle === true
  const ecrit = spec.texts.subtitle?.trim()
  if (ecrit) return { texte: ecrit, visible }
  const verbalisationFigure = verbaliserFiltre(spec.filtre, ctx)
  const parties: string[] = []
  if (verbalisationFigure) parties.push(verbalisationFigure)
  // Filtres d'unités (segments de barres, etc.) : verbalisés par la facette de composition.
  parties.push(...compositionMarquePourSpec(spec).verbaliserFiltresUnits(spec, ctx, libellesBarres))
  return { texte: parties.length ? parties.join(' · ') : null, visible }
}

/** Un filtre actif quelque part sur la spec : figure, ou l'un de ses segments de Barres (#1488). */
export function specAvecFiltreActif(
  spec: CahierFigureSpec | null | undefined,
): boolean {
  if (!spec) return false
  if (filtreActif(spec.filtre)) return true
  return compositionMarquePourSpec(spec).filtresUnits(spec).some((filtre) => filtreActif(filtre))
}

/**
 * Activation du sous-titre à l'ajout d'un filtre (#1089 revue, lien dur) —
 * transition pure appliquée au commit du dialogue : avant inactif → après
 * actif passe `display.subtitle` à `true` ; filtre déjà actif = le drapeau de
 * l'auteur est respecté tel quel (son OFF reste OFF) ; filtre retiré =
 * drapeau inchangé. « Actif » vaut pour la figure ET les créneaux (#1453).
 */
export function avecSousTitreActiveSiFiltreAjoute(
  avant: CahierFigureSpec | null | undefined,
  apres: CahierFigureSpec,
): CahierFigureSpec {
  if (specAvecFiltreActif(avant) || !specAvecFiltreActif(apres)) return apres
  if (apres.display.subtitle === true) return apres
  return { ...apres, display: { ...apres.display, subtitle: true } }
}
