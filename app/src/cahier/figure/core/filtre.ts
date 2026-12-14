/**
 * Le filtre de population d'une Figure (#1089, essai propriétaire) : le moteur
 * partagé des Figures (types de l'arbre sérialisé, évaluation à trois valeurs,
 * verbalisation, effets par niveau). Nuage et Barres déclarent chacun comment
 * cet arbre s'applique ; aucune règle propre à un type ne vit ici au-delà de
 * cette mécanique commune.
 *
 * Trois valeurs par territoire : Oui / Non / Inconnu. Une valeur de prédicat
 * absente (Cellule non publiée à ce niveau, Statut sans valeur, ligne absente)
 * est Inconnu. Logique de Kleene : NOT Inconnu = Inconnu, un ET exige chaque
 * enfant définitivement vrai, un OU passe sur un seul vrai définitif. Seul un
 * Oui au sommet inclut ; Non ≠ Inconnu à l'intérieur de l'arbre.
 *
 * Les agrégats filtrés se recalculent sur les membres passants par la loi
 * partagée ADR-0053 (`comparaison/loi.ts`) — jamais une seconde implémentation,
 * jamais un repli sur l'agrégat publié non filtré.
 */

import { celluleTexte, celluleUnit, resourceForCell } from '@/atelier/celluleLabels'
import { cellKey } from '@/atelier/state'
import { moyennePoolee } from '@/comparaison/loi'
import { developperMembresNiveau } from '@/fiche/comparisonContext'
import { valeurAffichage } from '@/payload/selectors'
import { TYPES_TERRITOIRE, type Territoire } from '@/payload/types'

import {
  FIGURE_FILTRE_EFFET_AUCUN_LABEL, FIGURE_FILTRE_EFFET_INCLUSION_LABEL, FIGURE_FILTRE_EFFET_MEMBRES_LABEL,
  FIGURE_FILTRE_VARIABLE_INDISPONIBLE_LABEL, FIGURE_REASON_ABSENT, FIGURE_REASON_FILTRE_AUCUN_MEMBRE,
  FIGURE_REASON_FILTRE_NON_CALCULABLE, figureFiltreRetenuLabel, figureFiltreRetenusLabel,
} from '../../content'
import { attributReference, categoriesReference, indexReference } from '../referencesCouleur'
import type { FigureDiscoveryResource } from '../discovery'
import type { CahierFigureSpec, FigureCell, FigureLevel } from '../types'
import { resolveCohortValue, type CohortIndexMap } from './cohortes'
import type { FigureModel } from './types'

/* ------------------------------------------------------------ types */

export type ValeurTriFiltre = 'oui' | 'non' | 'inconnu'

export type FiltreCondition =
  | { kind: 'dans'; valeurs: string[] }
  | { kind: 'au-moins'; valeur: number }
  | { kind: 'au-plus'; valeur: number }
  | { kind: 'entre'; minimum: number; maximum: number }

export type FiltreSource =
  | { kind: 'cellule'; cellule: FigureCell; niveau: FigureLevel }
  | { kind: 'reference'; attribut: string; niveau: FigureLevel }

export interface FiltrePredicat {
  kind: 'predicat'
  source: FiltreSource
  condition: FiltreCondition
  /** « ne pas » : la négation survit dans l'arbre sérialisé. */
  neg?: boolean
}

export interface FiltreGroupe {
  kind: 'groupe'
  operateur: 'et' | 'ou'
  enfants: FiltreExpression[]
  neg?: boolean
}

export type FiltreExpression = FiltrePredicat | FiltreGroupe

/** Rang des niveaux dans la chaîne territoriale : commune ⊂ EPCI ⊂ département ⊂ région. */
export function rangNiveau(niveau: FigureLevel): number { return TYPES_TERRITOIRE.indexOf(niveau) }

/* ------------------------------------------------------------ évaluation pure */

function nieTri(tri: ValeurTriFiltre): ValeurTriFiltre {
  return tri === 'oui' ? 'non' : tri === 'non' ? 'oui' : 'inconnu'
}

/**
 * Évalue l'arbre en logique de Kleene. `resoudre` donne le tri d'un prédicat
 * AVANT sa négation propre ; la condition fait déjà partie de cette lecture.
 */
export function evaluerFiltre(
  expr: FiltreExpression,
  resoudre: (predicat: FiltrePredicat) => ValeurTriFiltre,
): ValeurTriFiltre {
  let base: ValeurTriFiltre
  if (expr.kind === 'predicat') {
    base = resoudre(expr)
  } else if (expr.enfants.length === 0) {
    base = 'inconnu'
  } else {
    const tris = expr.enfants.map((enfant) => evaluerFiltre(enfant, resoudre))
    base = expr.operateur === 'et'
      ? (tris.includes('non') ? 'non' : tris.includes('inconnu') ? 'inconnu' : 'oui')
      : (tris.includes('oui') ? 'oui' : tris.includes('inconnu') ? 'inconnu' : 'non')
  }
  return expr.neg ? nieTri(base) : base
}

/**
 * Quatrième état d'évaluation pour une cible donnée : « neutre » quand un
 * prédicat est sans effet pour cette cible (revue #1089 item 3). Le neutre ne
 * décide rien chez son parent — vrai-neutre dans un ET, faux-neutre dans un
 * OU — et NOT du neutre reste neutre. Contrairement à un élagage, l'arbre
 * complet est évalué : aucune valeur de vérité ne change.
 */
export type ValeurFiltreCible = ValeurTriFiltre | 'neutre'

export function evaluerFiltreNeutre(
  expr: FiltreExpression,
  resoudre: (predicat: FiltrePredicat) => ValeurFiltreCible,
): ValeurFiltreCible {
  let base: ValeurFiltreCible
  if (expr.kind === 'predicat') {
    base = resoudre(expr)
  } else {
    const tris = expr.enfants
      .map((enfant) => evaluerFiltreNeutre(enfant, resoudre))
      .filter((tri): tri is ValeurTriFiltre => tri !== 'neutre')
    base = tris.length === 0
      ? 'neutre'
      : expr.operateur === 'et'
        ? (tris.includes('non') ? 'non' : tris.includes('inconnu') ? 'inconnu' : 'oui')
        : (tris.includes('oui') ? 'oui' : tris.includes('inconnu') ? 'inconnu' : 'non')
  }
  return expr.neg ? (base === 'neutre' ? 'neutre' : nieTri(base)) : base
}

/** Le tri d'une condition sur une observation résolue ; absent ou inattendu = Inconnu. */
export function conditionTriFiltre(condition: FiltreCondition, observe: unknown): ValeurTriFiltre {
  if (observe === null || observe === undefined) return 'inconnu'
  if (condition.kind === 'dans') {
    if (typeof observe !== 'string') return 'inconnu'
    return condition.valeurs.includes(observe) ? 'oui' : 'non'
  }
  if (typeof observe !== 'number' || !Number.isFinite(observe)) return 'inconnu'
  switch (condition.kind) {
    case 'au-moins': return observe >= condition.valeur ? 'oui' : 'non'
    case 'au-plus': return observe <= condition.valeur ? 'oui' : 'non'
    case 'entre': return observe >= condition.minimum && observe <= condition.maximum ? 'oui' : 'non'
  }
}

/** Vrai quand l'arbre ne porte aucun prédicat : absent = aucun filtre. */
export function filtreVide(expr: FiltreExpression | null | undefined): boolean {
  if (!expr) return true
  if (expr.kind === 'predicat') return false
  return expr.enfants.every((enfant) => filtreVide(enfant))
}

/** Tous les prédicats dans l'ordre de l'arbre. */
export function predicatsFiltre(expr: FiltreExpression | null | undefined): FiltrePredicat[] {
  if (!expr) return []
  if (expr.kind === 'predicat') return [expr]
  return expr.enfants.flatMap((enfant) => predicatsFiltre(enfant))
}

/** Les Cellules des prédicats Cellule, une fois chacune (le plan de lecture les joint). */
export function cellulesFiltre(expr: FiltreExpression | null | undefined): FigureCell[] {
  const seen = new Set<string>()
  const out: FigureCell[] = []
  for (const predicat of predicatsFiltre(expr)) {
    if (predicat.source.kind !== 'cellule') continue
    const key = cellKey(predicat.source.cellule)
    if (seen.has(key)) continue
    seen.add(key)
    out.push(predicat.source.cellule)
  }
  return out
}

/** Les lectures (Cellule, niveau) des prédicats, sans doublon. */
export function lecturesFiltre(expr: FiltreExpression | null | undefined): Array<{ cell: FigureCell; level: FigureLevel }> {
  const seen = new Set<string>()
  const out: Array<{ cell: FigureCell; level: FigureLevel }> = []
  for (const predicat of predicatsFiltre(expr)) {
    if (predicat.source.kind !== 'cellule') continue
    const key = `${cellKey(predicat.source.cellule)}|${predicat.source.niveau}`
    if (seen.has(key)) continue
    seen.add(key)
    out.push({ cell: predicat.source.cellule, level: predicat.source.niveau })
  }
  return out
}

/** Les niveaux de prédicats plus fins que la cible : les niveaux candidats d'un recalcul. */
export function niveauxMembresFiltre(expr: FiltreExpression | null | undefined, niveauCible: FigureLevel): FigureLevel[] {
  const niveaux = new Set<FigureLevel>()
  for (const predicat of predicatsFiltre(expr)) {
    if (rangNiveau(predicat.source.niveau) < rangNiveau(niveauCible)) niveaux.add(predicat.source.niveau)
  }
  return [...niveaux]
}

/* ------------------------------------------------------------ effets */

export type EffetFiltre = 'inclusion' | 'membres' | 'aucun'

/**
 * L'effet dérivé d'un prédicat pour une cible à `niveauCible` : même niveau =
 * inclusion des lignes (Nuage) ou valeur propre intacte (Barres, sans effet) ;
 * plus fin = restriction des membres ; plus grossier que les lignes = sans
 * effet (la cascade descendante est différée, jamais silencieuse).
 */
export function effetPredicatFiltre(
  predicat: FiltrePredicat,
  niveauCible: FigureLevel,
  mode: 'nuage' | 'barres',
): EffetFiltre {
  const rang = rangNiveau(predicat.source.niveau)
  const cible = rangNiveau(niveauCible)
  if (rang > cible) return 'aucun'
  if (rang === cible) return mode === 'barres' ? 'aucun' : 'inclusion'
  return 'membres'
}

export function libelleEffetFiltre(effet: EffetFiltre): string {
  if (effet === 'inclusion') return FIGURE_FILTRE_EFFET_INCLUSION_LABEL
  if (effet === 'membres') return FIGURE_FILTRE_EFFET_MEMBRES_LABEL
  return FIGURE_FILTRE_EFFET_AUCUN_LABEL
}

/* ------------------------------------------------------------ contexte territorial */

export interface ContexteFiltre {
  reference: readonly Territoire[]
  cohorts: CohortIndexMap
  discovery: readonly FigureDiscoveryResource[]
}

/**
 * Index territorial construit UNE fois par référence (revue #1089 item 2) :
 * identités par type, chaînes d'ancêtres mémoïsées, expansions mémoïsées.
 * La chaîne suit les champs du territoire — commune → EPCI → département →
 * région quand la ligne département pointe sa région, et la région unique de
 * la référence quand il n'y en a qu'une (l'invariant produit actuel). Jamais
 * la première région de la liste rattachée à tous : sans lien porté par les
 * données, aucun ancêtre région n'est inventé.
 */
interface IndexTerritoiresFiltre {
  parTypeId: ReadonlyMap<string, Territoire>
  regions: readonly Territoire[]
  chaines: Map<string, Territoire[]>
  descendants: Map<string, Territoire[]>
}

const indexParReference = new WeakMap<readonly Territoire[], IndexTerritoiresFiltre>()

function indexDe(reference: readonly Territoire[]): IndexTerritoiresFiltre {
  const existant = indexParReference.get(reference)
  if (existant) return existant
  const index: IndexTerritoiresFiltre = {
    parTypeId: new Map(reference.map((t) => [`${t.type}:${t.territoire}`, t])),
    regions: reference.filter((t) => t.type === 'region'),
    chaines: new Map(),
    descendants: new Map(),
  }
  indexParReference.set(reference, index)
  return index
}

function chaineDe(territoire: Territoire, index: IndexTerritoiresFiltre): Territoire[] {
  const cle = `${territoire.type}:${territoire.territoire}`
  const memo = index.chaines.get(cle)
  if (memo) return memo
  const chaine: Territoire[] = [territoire]
  const ajoute = (type: string, id: string | null | undefined): Territoire | null => {
    if (!id) return null
    const trouve = index.parTypeId.get(`${type}:${id}`)
    if (trouve && !chaine.includes(trouve)) chaine.push(trouve)
    return trouve ?? null
  }
  const regionViaDepartement = (departement: Territoire | null): void => {
    if (departement && departement.departement && departement.departement !== departement.territoire) {
      ajoute('region', departement.departement)
    }
  }
  if (territoire.type === 'commune') {
    ajoute('epci', territoire.epci)
    regionViaDepartement(ajoute('departement', territoire.departement))
  } else if (territoire.type === 'epci') {
    regionViaDepartement(ajoute('departement', territoire.departement))
  } else if (territoire.type === 'departement') {
    regionViaDepartement(territoire)
  }
  if (!chaine.some((t) => t.type === 'region') && index.regions.length === 1) {
    chaine.push(index.regions[0]!)
  }
  index.chaines.set(cle, chaine)
  return chaine
}

/** L'ancêtre (ou soi-même) d'un candidat au niveau demandé, ou null. */
export function ancetreAuNiveau(candidat: Territoire, niveau: FigureLevel, reference: readonly Territoire[]): Territoire | null {
  return chaineDe(candidat, indexDe(reference)).find((t) => t.type === niveau) ?? null
}

/**
 * Les territoires au niveau demandé qui appartiennent à la cible. Hors région,
 * l'expansion partagée de la fiche (`developperMembresNiveau`) fait foi — pas
 * de seconde implémentation. Pour une cible région, son cas spécial (« tous
 * les candidats ») suppose la référence mono-région et réattacherait la
 * première région à tous : l'appartenance suit alors la chaîne portée par les
 * données (département → région, repli mono-région ci-dessus).
 */
export function descendantsAuNiveau(cible: Territoire, niveau: FigureLevel, reference: readonly Territoire[]): Territoire[] {
  const index = indexDe(reference)
  const cle = `${cible.type}:${cible.territoire}|${niveau}`
  const memo = index.descendants.get(cle)
  if (memo) return memo
  let out: Territoire[]
  if (cible.type === 'region') {
    out = reference.filter((t) =>
      t.type === niveau && chaineDe(t, index).some((a) => a.type === 'region' && a.territoire === cible.territoire))
  } else {
    const ids = new Set(developperMembresNiveau(
      [{ territory_type: cible.type, territory_id: cible.territoire }], reference, niveau,
    ).map((membre) => membre.territory_id))
    out = reference.filter((t) => t.type === niveau && ids.has(t.territoire))
  }
  index.descendants.set(cle, out)
  return out
}

function resoudrePredicatSurTerritoire(
  predicat: FiltrePredicat,
  territoire: Territoire,
  ctx: ContexteFiltre,
  parId: ReadonlyMap<string, Territoire>,
): ValeurTriFiltre {
  const { source, condition } = predicat
  if (source.kind === 'reference') {
    const attribut = attributReference(source.attribut)
    if (!attribut) return 'inconnu'
    const categorie = attribut.resolve(territoire, parId)
    if (!categorie) return 'inconnu'
    return conditionTriFiltre(condition, categorie.key)
  }
  const lecture = resolveCohortValue(source.cellule, source.niveau, territoire.territoire, ctx.cohorts)
  if (lecture.value === null) return 'inconnu'
  const ressource = resourceForCell(ctx.discovery, source.cellule.resource)
  const valeur = valeurAffichage(lecture.value, celluleUnit(ressource, source.cellule))
  return conditionTriFiltre(condition, valeur)
}

export interface AnalyseFiltreCible {
  /** `aucun` : arbre absent, vide ou sans effet pour cette cible (valeurs publiées intactes). */
  effet: EffetFiltre
  /**
   * L'arbre évalué pour cette cible (complet, jamais élagué — les prédicats
   * sans effet y valent « neutre ») ; null quand l'effet est `aucun`.
   */
  exprElaguee: FiltreExpression | null
  /** Niveau des candidats membres ; null quand aucun effet. */
  niveauCandidats: FigureLevel | null
  candidats: readonly Territoire[]
  /** Les candidats dont l'évaluation est définitivement vraie. */
  passants: readonly Territoire[]
  /**
   * Nuage seulement : la ligne est hors population (cachée, jamais comptée
   * non tracée) — décidé par la MÊME évaluation que les passants : aucun
   * candidat définitivement Oui. Règle d'essai : Non comme Inconnu excluent
   * au sommet (NOT Inconnu = Inconnu n'inclut jamais) ; seule l'incomputabilité
   * du RECALCUL (passants présents) laisse une absence honnête.
   */
  exclus: boolean
}

/**
 * Analyse le filtre pour une cible (ligne de Nuage ou territoire d'un segment
 * de Barres) : l'arbre complet est évalué par candidat (niveau membre le plus
 * fin parmi les prédicats applicables), les prédicats sans effet pour la
 * cible valant « neutre » chez leur parent — jamais supprimés.
 */
export function analyserFiltrePourCible(
  filtre: FiltreExpression | null | undefined,
  cible: Territoire,
  mode: 'nuage' | 'barres',
  ctx: ContexteFiltre,
): AnalyseFiltreCible {
  const aucun: AnalyseFiltreCible = { effet: 'aucun', exprElaguee: null, niveauCandidats: null, candidats: [], passants: [], exclus: false }
  if (!filtre || filtreVide(filtre)) return aucun
  const niveauCible = cible.type as FigureLevel
  const applicable = (predicat: FiltrePredicat) => effetPredicatFiltre(predicat, niveauCible, mode) !== 'aucun'
  const feuillesApplicables = predicatsFiltre(filtre).filter(applicable)
  if (feuillesApplicables.length === 0) return aucun

  const aMembres = feuillesApplicables.some((p) => rangNiveau(p.source.niveau) < rangNiveau(niveauCible))
  const niveauCandidats = aMembres
    ? feuillesApplicables.map((p) => p.source.niveau).sort((x, y) => rangNiveau(x) - rangNiveau(y))[0]!
    : niveauCible
  const candidats = aMembres ? descendantsAuNiveau(cible, niveauCandidats, ctx.reference) : [cible]
  const parId = indexReference(ctx.reference)
  const resoudrePour = (candidat: Territoire) => (predicat: FiltrePredicat): ValeurFiltreCible => {
    if (!applicable(predicat)) return 'neutre'
    const niveau = predicat.source.niveau
    if (niveau === candidat.type) return resoudrePredicatSurTerritoire(predicat, candidat, ctx, parId)
    if (rangNiveau(niveau) > rangNiveau(candidat.type as FigureLevel)) {
      const ancetre = ancetreAuNiveau(candidat, niveau, ctx.reference)
      return ancetre ? resoudrePredicatSurTerritoire(predicat, ancetre, ctx, parId) : 'inconnu'
    }
    return 'inconnu'
  }
  const evaluations = candidats.map((candidat) => evaluerFiltreNeutre(filtre, resoudrePour(candidat)))
  const passants = candidats.filter((_, index) => evaluations[index] === 'oui')
  const exclus = mode === 'nuage'
    && passants.length === 0
    && evaluations.every((evaluation) => evaluation !== 'oui')
  return {
    effet: aMembres ? 'membres' : 'inclusion',
    exprElaguee: filtre,
    niveauCandidats,
    candidats,
    passants,
    exclus,
  }
}

/**
 * Recalcule la valeur d'une Cellule sur les membres passants — décision
 * propriétaire (#1089 revue §1) : UNIQUEMENT par la Moyenne poolée de la loi
 * partagée, depuis les composantes servies. Si un passant ne les porte pas,
 * l'agrégat est ABSENT avec la raison honnête — jamais une moyenne devinée,
 * jamais la valeur publiée en repli.
 */
export function recalculerValeurSurPassants(
  cell: FigureCell,
  analyse: AnalyseFiltreCible,
  ctx: ContexteFiltre,
): { valeur: number | null; raison: string | null; eligibles: number } {
  if (!analyse.niveauCandidats || analyse.passants.length === 0) {
    return { valeur: null, raison: FIGURE_REASON_FILTRE_AUCUN_MEMBRE, eligibles: 0 }
  }
  const niveau = analyse.niveauCandidats
  const cohort = ctx.cohorts.get(`${cellKey(cell)}|${niveau}`)
  if (!cohort) {
    const lecture = resolveCohortValue(cell, niveau, analyse.passants[0]!.territoire, ctx.cohorts)
    return { valeur: null, raison: lecture.reason, eligibles: 0 }
  }
  const toutesComposantes = analyse.passants.every((passant) => {
    const ligne = cohort.rows.get(passant.territoire)
    return typeof ligne?.numerateur === 'number' && Number.isFinite(ligne.numerateur)
      && typeof ligne?.denominateur === 'number' && Number.isFinite(ligne.denominateur)
  })
  if (!toutesComposantes) {
    return { valeur: null, raison: FIGURE_REASON_FILTRE_NON_CALCULABLE, eligibles: 0 }
  }
  const groupe: number[] = []
  const numerateurs: (number | null)[] = []
  const denominateurs: (number | null)[] = []
  const statutsLus: Array<'measured' | 'suppressed' | 'not_available' | 'unsupported' | 'not_published'> = []
  const indicesPassants = new Set(analyse.passants.map((t) => t.territoire))
  analyse.candidats.forEach((candidat, index) => {
    const ligne = cohort.rows.get(candidat.territoire)
    statutsLus.push(ligne?.status ?? 'not_available')
    numerateurs.push(typeof ligne?.numerateur === 'number' ? ligne.numerateur : null)
    denominateurs.push(typeof ligne?.denominateur === 'number' ? ligne.denominateur : null)
    if (indicesPassants.has(candidat.territoire)) groupe.push(index)
  })
  const statistique = moyennePoolee({ numerateurs, denominateurs, statuts: statutsLus }, groupe)
  if (statistique.valeur === null) {
    const lecture = resolveCohortValue(cell, niveau, analyse.passants[0]!.territoire, ctx.cohorts)
    return { valeur: null, raison: lecture.reason ?? FIGURE_REASON_ABSENT, eligibles: statistique.eligibles }
  }
  return { valeur: statistique.valeur, raison: null, eligibles: statistique.eligibles }
}

/**
 * Le texte d'aperçu du panneau Filtre, dans le contexte de l'auteur : compte
 * retenu (lignes du Nuage, communes des Barres) et, quand l'agrégat sera
 * absent faute de composantes servies, l'absence dite plainement à côté.
 */
export function texteAppercuFiltre(modele: FigureModel | null): string | null {
  if (!modele?.filterInfo?.verbalisation) return null
  if (modele.bars) {
    const parties: string[] = []
    let absent = false
    for (const barre of modele.bars.bars) {
      for (const segment of barre.segments) {
        if (segment.passingMembers === undefined) continue
        parties.push(figureFiltreRetenusLabel(
          segment.passingMembers, segment.memberTotal ?? 0, segment.memberLevel ?? 'commune',
        ))
        if (segment.reason === FIGURE_REASON_FILTRE_NON_CALCULABLE) absent = true
      }
    }
    if (!parties.length) return null
    const texte = [...new Set(parties)].join(' · ')
    return absent ? `${texte} — ${FIGURE_REASON_FILTRE_NON_CALCULABLE}` : texte
  }
  const base = figureFiltreRetenuLabel(modele.filterInfo.retenues, modele.filterInfo.total)
  const absent = modele.nonTracees.rows.some((ligne) =>
    ligne.reasons.some((raison) => raison.includes(FIGURE_REASON_FILTRE_NON_CALCULABLE)))
  return absent ? `${base} — ${FIGURE_REASON_FILTRE_NON_CALCULABLE}` : base
}

/* ------------------------------------------------------------ verbalisation */

export interface ContexteVerbalisationFiltre {
  discovery: readonly FigureDiscoveryResource[]
  reference: readonly Territoire[]
}

const FORMAT_NOMBRE = new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 2 })
function nombreTexte(valeur: number): string { return FORMAT_NOMBRE.format(valeur) }

function libellePredicatFiltre(predicat: FiltrePredicat, ctx: ContexteVerbalisationFiltre): string {
  const { source, condition } = predicat
  if (source.kind === 'reference') {
    const attribut = attributReference(source.attribut)
    // Repli générique honnête (revue item 6) : jamais le code brut dans le texte lecteur.
    const nom = attribut?.label ?? FIGURE_FILTRE_VARIABLE_INDISPONIBLE_LABEL
    if (condition.kind !== 'dans') return nom
    const parCle = new Map<string, string>()
    if (attribut) {
      for (const categorie of categoriesReference(attribut, ctx.reference, source.niveau)) parCle.set(categorie.key, categorie.label)
    }
    const labels = condition.valeurs.map((cle) =>
      parCle.get(cle) ?? ctx.reference.find((t) => t.territoire === cle)?.nom ?? FIGURE_FILTRE_VARIABLE_INDISPONIBLE_LABEL)
    return `${nom} : ${labels.join(' ou ')}`
  }
  const ressource = resourceForCell(ctx.discovery, source.cellule.resource)
  const nom = celluleTexte(ressource, source.cellule) || ressource?.label?.trim() || FIGURE_FILTRE_VARIABLE_INDISPONIBLE_LABEL
  const unite = celluleUnit(ressource, source.cellule)
  const suffixe = unite ? ` ${unite}` : ''
  switch (condition.kind) {
    case 'au-moins': return `${minuscule(nom)} ≥ ${nombreTexte(condition.valeur)}${suffixe}`
    case 'au-plus': return `${minuscule(nom)} ≤ ${nombreTexte(condition.valeur)}${suffixe}`
    case 'entre': return `${minuscule(nom)} entre ${nombreTexte(condition.minimum)} et ${nombreTexte(condition.maximum)}${suffixe}`
    case 'dans': return `${nom} : ${FIGURE_FILTRE_VARIABLE_INDISPONIBLE_LABEL}`
  }
}

function minuscule(texte: string): string {
  if (!texte) return texte
  const deuxieme = texte.charAt(1)
  if (deuxieme && deuxieme === deuxieme.toLocaleUpperCase('fr-FR') && deuxieme !== deuxieme.toLocaleLowerCase('fr-FR')) return texte
  return texte.charAt(0).toLocaleLowerCase('fr-FR') + texte.slice(1)
}

function verbaliserNoeud(expr: FiltreExpression, imbrique: boolean, ctx: ContexteVerbalisationFiltre): string {
  if (expr.kind === 'predicat') {
    const texte = libellePredicatFiltre(expr, ctx)
    return expr.neg ? `hors ${texte}` : texte
  }
  const enfants = expr.enfants.filter((enfant) => !filtreVide(enfant))
  if (!enfants.length) return ''
  const jonction = expr.operateur === 'et' ? ' et ' : ' ou '
  const interne = enfants.map((enfant) => verbaliserNoeud(enfant, true, ctx)).filter(Boolean).join(jonction)
  if (expr.neg) return `hors (${interne})`
  return imbrique && enfants.length > 1 ? `(${interne})` : interne
}

/**
 * La verbalisation fidèle récursive du filtre pour le sous-titre auto :
 * « et » / « ou » entre enfants, parenthèses sur les groupes imbriqués,
 * « hors … » pour NOT. Null quand aucun filtre ne doit être décrit.
 * Aucun compte ici : il serait faux dans le contexte d'un autre lecteur.
 */
export function verbaliserFiltre(
  expr: FiltreExpression | null | undefined,
  ctx: ContexteVerbalisationFiltre,
): string | null {
  if (!expr || filtreVide(expr)) return null
  const texte = verbaliserNoeud(expr, false, ctx)
  return texte || null
}

/**
 * Le sous-titre résolu d'une Figure filtrée : un sous-titre écrit par l'auteur
 * gagne toujours (et reste régi par `display.subtitle`) ; sinon l'auto porte
 * la verbalisation du filtre, visible tant que le filtre existe.
 */
export function resolutionSousTitreFiltre(
  spec: CahierFigureSpec,
  ctx: ContexteVerbalisationFiltre,
): { texte: string | null; visible: boolean } {
  const ecrit = spec.texts.subtitle?.trim()
  if (ecrit) return { texte: ecrit, visible: spec.display.subtitle === true }
  const verbalisation = verbaliserFiltre(spec.filtre, ctx)
  if (verbalisation) return { texte: verbalisation, visible: true }
  return { texte: null, visible: spec.display.subtitle === true }
}
