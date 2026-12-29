import { celluleTexte, celluleUnit, resourceForCell } from '@/atelier/celluleLabels'
import type { FiltreCondition, ValeursAlignees, ValeurTriFiltre } from '@/comparaison/loi'
import { rangMembre, rangMembreDepuisBas } from '@/comparaison/loi'
import { TYPES_TERRITOIRE, type Territoire } from '@/payload/types'

import {
  NIVEAU_SINGULIER_LABELS,
  REGLE_CONDITION_ATTRIBUT_LABEL, REGLE_CONDITION_NIVEAU_LABEL, REGLE_CONDITION_RANG_LABEL, REGLE_CONDITION_VALEUR_LABEL,
  REGLE_NIVEAU_MESURE_ARTICULE,
  REGLE_VALEUR_LIBRE_LABEL,
  regleRangComparaisonLabel, regleRangSurLabel,
} from '../content'
import { etatLibre } from '../conditions/bornes'
import type { FigureCell, FigureLevel } from '../figure/types'
import type {
  ConditionAttribut, ConditionKind, ConditionNiveau, ConditionRang, ConditionRegleEntree, ConditionRegleStockee,
  ConditionValeur,
} from './types'

import type { ContexteVerbalisationFiltre } from '../figure/core/filtreNotions'
import {
  contrepartieAuNiveau, filtrerTerritoiresParFiltre, indexDe, lecturesFiltre, libelleConditionFiltre, minuscule, resoudreFiltre, resoudrePredicatSurTerritoire, verbaliserFiltre,
  type ContexteFiltre, type FiltrePredicat,
} from '../figure/core/filtreNotions'
import { cleIndexCohorte, resolveCohortValue } from '../figure/core/cohortes'
import { attributReference } from '../figure/referencesCouleur'
import { isFigureCell, validateFiltreSpec } from '../document'

export type { ContexteFiltre, ContexteVerbalisationFiltre }
export type { ValeurTriFiltre }

/**
 * Le contrat d'éditeur d'un kind (#1631, amendé 2026-12-28) : le panneau des
 * Conditions rend les composants PARTAGÉS avec le Filtre de population
 * (`cahier/conditions/`) ; ce contrat déclare seulement comment le kind
 * s'offre dans le sélecteur partagé, sa Condition par défaut et sa valeur
 * lue. Un nouvel éditeur de kind = une entrée ici et sa forme dans
 * `types.ts` ; l'évaluation et le validateur fermé ne changent pas. Aucun
 * composant Vue ne vit ici : l'entrée du registre reste importable par le
 * bundle de production (qui évalue les Règles), pendant que le panneau
 * lui-même n'existe que derrière le chargeur dev-only
 * (`chargerComposantConditionsPage.ts`).
 */

/**
 * Comment le kind s'offre dans le sélecteur de variable PARTAGÉ avec le
 * Filtre de population (amendement ADR-0059, 2026-12-28) : les attributs de
 * référence et les Cellules y ont déjà leur entrée ; un kind nouveau sans
 * variable publiée s'y ajoute comme entrée propre (« kind »).
 */
export type EntreeSelecteurCondition = 'kind' | 'attribut-reference' | 'cellule'

export interface EditeurCondition<C extends ConditionRegleStockee> {
  /** Une Condition neuve de ce kind, prête à régler dans le panneau. */
  defaut: () => C
  /** L'entrée du sélecteur de variable partagé par laquelle ce kind se choisit. */
  entreeSelecteur: EntreeSelecteurCondition
  /**
   * Le mode de détail du panneau partagé : categories/numérique (rendu par
   * DetailCondition) ou personnalisé (facette éditeur dev-only dans `editeurs/`).
   */
  modeDetail: 'categories' | 'numerique' | 'personnalise'
  /**
   * La valeur lue sur le territoire mesuré, pour le panneau (« Commune »,
   * « Rural dispersé », « 5 000 hab. ») ; null quand rien n'a pu être lu —
   * le panneau montre alors Oui/Non/Inconnu sans valeur inventée.
   */
  valeurLue: (condition: C, territoire: Territoire, ctx: ContexteFiltre) => string | null
  /**
   * Remplace la Cellule (et son niveau mesuré) sur une condition qui en porte une.
   * Les kinds qui réinitialisent d'autres champs au changement de variable (ex. Valeur
   * remet le seuil) l'encodent ici. Défaut (absent) : conserver le kind et tous les
   * autres champs, ne mettre à jour que cellule + niveauMesure.
   */
  avecCellule?: (condition: C, cellule: FigureCell, niveauMesure: FigureLevel) => C
}

/**
 * Le registre des Conditions d'une Règle (#1630, ADR-0059 décision 2) : un
 * kind = une entrée (forme stockée fermée, validateur, évaluateur, Cellules
 * lues, verbalisation, éditeur #1631). Ajouter un kind = ajouter une entrée
 * ici et sa forme dans `types.ts` — l'évaluation d'une Règle et d'un Choix ne
 * regardent jamais les kinds.
 */
export interface EntreeRegistreCondition<C extends ConditionRegleStockee = ConditionRegleStockee> {
  kind: ConditionKind
  /** Libellé du kind pour l'auteur (« Niveau », « Attribut », « Valeur »). */
  libelleKind: string
  /** Le contrat du panneau d'édition de ce kind (#1631), jamais un composant. */
  editeur: EditeurCondition<C>
  /** Les seules clés de la forme stockée fermée (ADR-0052, validateur #1631). */
  clesAutorisees: readonly string[]
  /** Erreurs de forme de la Condition stockée ; liste vide = valide. */
  valider: (condition: C) => string[]
  /** Oui / Non / Inconnu de la Condition sur ce territoire — jamais un quatrième état. */
  evaluer: (condition: C, territoire: Territoire, ctx: ContexteFiltre) => ValeurTriFiltre
  /** Les Cellules publiées lues par la Condition, avec leur niveau mesuré. */
  cellulesLues: (condition: C) => Array<{ cell: FigureCell; level: FigureLevel }>
  /** La verbalisation de la Condition pour l'auteur. */
  verbaliser: (condition: C, ctx: ContexteVerbalisationFiltre) => string
}

const FORMAT_VALEUR_LUE = new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 2 })

export type RegistreConditions = {
  [K in ConditionKind]: EntreeRegistreCondition<Extract<ConditionRegleStockee, { kind: K }>>
}

const estNiveauTerritorial = (valeur: unknown): valeur is FigureLevel =>
  typeof valeur === 'string' && (TYPES_TERRITOIRE as readonly string[]).includes(valeur)

function validerNiveaux(niveaux: FigureLevel[]): string[] {
  const erreurs: string[] = []
  if (!Array.isArray(niveaux) || niveaux.length === 0) {
    erreurs.push('Une Condition Niveau nomme au moins un niveau.')
  }
  if (Array.isArray(niveaux)) {
    for (const niveau of niveaux) {
      if (!estNiveauTerritorial(niveau)) erreurs.push(`Niveau inconnu : « ${String(niveau)} ».`)
    }
    if (new Set(niveaux).size !== niveaux.length) erreurs.push('Niveau répété dans la Condition.')
  }
  return erreurs
}

const entreeNiveau: EntreeRegistreCondition<ConditionNiveau> = {
  kind: 'niveau',
  libelleKind: REGLE_CONDITION_NIVEAU_LABEL,
  editeur: {
    defaut: () => ({ kind: 'niveau', niveaux: ['commune'] }),
    entreeSelecteur: 'kind',
    modeDetail: 'personnalise',
    valeurLue: (_condition, territoire) => {
      const texte = NIVEAU_SINGULIER_LABELS[territoire.type as FigureLevel] ?? null
      return texte ? texte.charAt(0).toLocaleUpperCase('fr-FR') + texte.slice(1) : null
    },
  },
  clesAutorisees: ['kind', 'niveaux'],
  valider: (condition) => validerNiveaux(condition.niveaux),
  evaluer: (condition, territoire) =>
    (Array.isArray(condition.niveaux) && condition.niveaux.includes(territoire.type) ? 'oui' : 'non'),
  cellulesLues: () => [],
  verbaliser: (condition) => {
    // La carte partagée des niveaux singuliers (`content.ts`), jamais une
    // seconde : seul le début du fragment est capitalisé (« Commune ou
    // EPCI »), l'acronyme reste intact.
    const texte = (Array.isArray(condition.niveaux) ? condition.niveaux : [])
      .filter(estNiveauTerritorial)
      .map((niveau) => NIVEAU_SINGULIER_LABELS[niveau])
      .join(' ou ')
    return texte ? texte.charAt(0).toLocaleUpperCase('fr-FR') + texte.slice(1) : texte
  },
}

/**
 * Le territoire effectivement mesuré : lui-même ou son ancêtre unique au
 * niveau demandé — la MÊME résolution que le Filtre (`contrepartieAuNiveau`).
 * Null = pas d'ancêtre à ce niveau : la Condition est Inconnu, jamais neutre
 * (une Règle ne connaît pas l'état neutre du Filtre, ADR-0059 décision 4).
 */
function territoireMesure(
  territoire: Territoire,
  niveauMesure: FigureLevel,
  ctx: ContexteFiltre,
): Territoire | null {
  return contrepartieAuNiveau(territoire, niveauMesure, ctx.reference)
}

function predicatAttribut(condition: ConditionAttribut): FiltrePredicat {
  return {
    kind: 'predicat',
    source: { kind: 'reference', attribut: condition.attribut, niveau: condition.niveauMesure },
    condition: { kind: 'dans', valeurs: condition.valeurs },
  }
}

function validerAttribut(condition: ConditionAttribut): string[] {
  const erreurs: string[] = []
  const attribut = typeof condition.attribut === 'string' && condition.attribut
    ? attributReference(condition.attribut)
    : undefined
  if (typeof condition.attribut !== 'string' || !condition.attribut) {
    erreurs.push('Une Condition Attribut nomme un attribut de la référence territoriale.')
  } else if (!attribut) {
    erreurs.push(`Attribut inconnu : « ${condition.attribut} ».`)
  }
  if (!estNiveauTerritorial(condition.niveauMesure)) {
    erreurs.push(`Niveau mesuré inconnu : « ${String(condition.niveauMesure)} ».`)
  } else if (attribut && !attribut.niveaux.includes(condition.niveauMesure)) {
    // Même loi que le Filtre (validateFiltreSource) : hors de ses niveaux,
    // l’attribut ne se résout jamais — la Condition vaudrait Inconnu partout.
    erreurs.push(`L’attribut « ${attribut.label} » n’est pas porté au niveau « ${NIVEAU_SINGULIER_LABELS[condition.niveauMesure]} ».`)
  }
  if (!Array.isArray(condition.valeurs) || condition.valeurs.length === 0
    || condition.valeurs.some((v) => typeof v !== 'string' || !v)) {
    erreurs.push('Une Condition Attribut nomme au moins une valeur possible.')
  }
  return erreurs
}

const entreeAttribut: EntreeRegistreCondition<ConditionAttribut> = {
  kind: 'attribut',
  libelleKind: REGLE_CONDITION_ATTRIBUT_LABEL,
  editeur: {
    defaut: () => ({ kind: 'attribut', attribut: 'classe-densite', niveauMesure: 'commune', valeurs: [] }),
    entreeSelecteur: 'attribut-reference',
    modeDetail: 'categories',
    valeurLue: (condition, territoire, ctx) => {
      const mesure = territoireMesure(territoire, condition.niveauMesure, ctx)
      if (!mesure) return null
      const attribut = attributReference(condition.attribut)
      if (!attribut) return null
      return attribut.resolve(mesure, indexDe(ctx.reference).parTypeId)?.label ?? null
    },
  },
  clesAutorisees: ['kind', 'attribut', 'niveauMesure', 'valeurs'],
  valider: validerAttribut,
  evaluer: (condition, territoire, ctx) => {
    if (!Array.isArray(condition.valeurs)) return 'inconnu'
    const mesure = territoireMesure(territoire, condition.niveauMesure, ctx)
    if (!mesure) return 'inconnu'
    // Même résolution de prédicat sur un territoire que le Filtre de population.
    return resoudrePredicatSurTerritoire(
      predicatAttribut(condition), mesure, ctx, indexDe(ctx.reference).parTypeId, new Map(),
    )
  },
  cellulesLues: () => [],
  verbaliser: (condition, ctx) => {
    const predicat = predicatAttribut(condition)
    return libelleConditionFiltre({ source: predicat.source, condition: predicat.condition }, ctx)
  },
}

function predicatValeur(condition: ConditionValeur): FiltrePredicat {
  // Même forme d'édition que le Filtre (`{ condition, libre? }`) : le prédicat
  // porte le drapeau tel quel et la verbalisation du Filtre s'arrête au nom de
  // la Cellule en libre (jamais un seuil inventé). L'évaluation d'une Valeur
  // libre est gardée plus bas (Inconnu) ; une Règle stockée ne peut pas le
  // porter (validateur fermé).
  return {
    kind: 'predicat',
    source: { kind: 'cellule', cellule: condition.cellule, niveau: condition.niveauMesure },
    condition: condition.condition,
    ...(condition.libre ? { libre: true } : {}),
  }
}

const OPERATEURS_VALEUR = ['au-moins', 'au-plus', 'entre'] as const

function validerValeur(condition: ConditionValeur): string[] {
  const erreurs: string[] = []
  const cellule: unknown = condition.cellule
  if (!isFigureCell(cellule)) {
    if (typeof cellule !== 'object' || cellule === null || !('resource' in cellule) || typeof cellule.resource !== 'string' || !cellule.resource) {
      erreurs.push('Une Condition Valeur nomme une Cellule publiée (ressource).')
    } else {
      erreurs.push('Les coordonnées de la Cellule d’une Condition Valeur sont toutes textuelles.')
    }
  }
  if (!estNiveauTerritorial(condition.niveauMesure)) {
    erreurs.push(`Niveau mesuré inconnu : « ${String(condition.niveauMesure)} ».`)
  }
  const seuil = condition.condition as FiltreCondition | undefined
  if (condition.libre) {
    erreurs.push(`${REGLE_VALEUR_LIBRE_LABEL} pour la Condition Valeur.`)
  }
  if (!seuil || !(OPERATEURS_VALEUR as readonly string[]).includes(seuil.kind)) {
    erreurs.push('Une Condition Valeur compare par ≥, ≤ ou entre — les seuils du Filtre de population.')
  } else if (seuil.kind === 'entre') {
    if (!Number.isFinite(seuil.minimum) || !Number.isFinite(seuil.maximum)) {
      erreurs.push('Les bornes d’une Condition Valeur « entre » sont des nombres finis.')
    } else if (seuil.minimum > seuil.maximum) {
      erreurs.push('La borne basse d’une Condition Valeur « entre » ne dépasse pas la borne haute.')
    }
  } else if (seuil.kind === 'au-moins' || seuil.kind === 'au-plus') {
    if (!Number.isFinite(seuil.valeur)) {
      erreurs.push('Le seuil d’une Condition Valeur est un nombre fini.')
    }
  }
  return erreurs
}

const entreeValeur: EntreeRegistreCondition<ConditionValeur> = {
  kind: 'valeur',
  libelleKind: REGLE_CONDITION_VALEUR_LABEL,
  editeur: {
    defaut: () => ({
      kind: 'valeur',
      cellule: { resource: '', coordinates: {} },
      niveauMesure: 'commune',
      // Aucun seuil encore posé : l'état libre partagé (placeholder du helper seul).
      ...etatLibre(),
    }),
    entreeSelecteur: 'cellule',
    modeDetail: 'numerique',
    avecCellule: (_condition, cellule, niveauMesure) => ({
      kind: 'valeur',
      cellule,
      niveauMesure,
      ...etatLibre(),
    }),
    valeurLue: (condition, territoire, ctx) => {
      const mesure = territoireMesure(territoire, condition.niveauMesure, ctx)
      if (!mesure) return null
      const lecture = resolveCohortValue(condition.cellule, condition.niveauMesure, mesure.territoire, ctx.cohorts)
      if (lecture.value === null) return null
      const ressource = resourceForCell(ctx.discovery, condition.cellule.resource)
      const unite = celluleUnit(ressource, condition.cellule)
      return `${FORMAT_VALEUR_LUE.format(lecture.value)}${unite ? ` ${unite}` : ''}`
    },
  },
  clesAutorisees: ['kind', 'cellule', 'niveauMesure', 'condition'],
  valider: validerValeur,
  evaluer: (condition, territoire, ctx) => {
    // Brouillon libre (jamais stocké) : pas encore un test — Inconnu, jamais Oui.
    if (condition.libre) return 'inconnu'
    const mesure = territoireMesure(territoire, condition.niveauMesure, ctx)
    if (!mesure) return 'inconnu'
    // Même résolution de prédicat sur un territoire que le Filtre de population :
    // Cellule absente ou sans valeur = Inconnu, seuil de `comparaison/loi`.
    return resoudrePredicatSurTerritoire(
      predicatValeur(condition), mesure, ctx, indexDe(ctx.reference).parTypeId, new Map(),
    )
  },
  // Aucune Cellule choisie encore (brouillon frais) : rien à lire, jamais de clé creuse.
  cellulesLues: (condition) => (condition.cellule.resource
    ? [{ cell: condition.cellule, level: condition.niveauMesure }]
    : []),
  verbaliser: (condition, ctx) => {
    const predicat = predicatValeur(condition)
    // Le `libre` du prédicat traverse jusqu'à la verbalisation du Filtre (nom
    // de la Cellule seul) — pour un brouillon libre comme pour un seuil posé.
    return libelleConditionFiltre(
      { source: predicat.source, condition: predicat.condition, ...(predicat.libre ? { libre: true } : {}) },
      ctx,
    )
  },
}

/** Le groupe d’un Rang résolu : candidats au niveau mesuré, passants du Filtre, erreur de parse. */
export interface GroupeRangResolu {
  candidats: Territoire[]
  passants: Territoire[]
  /** Le message du parseur partagé si l’expression du groupe est inparsable, sinon null. */
  erreur: string | null
}

/**
 * L’UNIQUE résolution du groupe d’un Rang — candidats (tous les territoires au
 * niveau mesuré) filtrés par le Filtre de population du groupe — partagée par
 * l’évaluateur (`rangDuTerritoire`) et le résumé de l’éditeur (`EditeurRang`),
 * jamais deux copies qui divergeraient sur un prédicat relatif ou plus fin.
 * Expression inparsable : erreur nommée et aucun passant, jamais le niveau entier.
 */
export function resoudreGroupeRang(condition: ConditionRang, ctx: ContexteFiltre): GroupeRangResolu {
  const candidats = ctx.reference.filter((t) => t.type === condition.niveauMesure)
  const { arbre, erreur } = resoudreFiltre(condition.groupe)
  if (erreur) return { candidats, passants: [], erreur: erreur.message }
  return { candidats, passants: filtrerTerritoiresParFiltre(candidats, arbre, ctx), erreur: null }
}

function rangDuTerritoire(condition: ConditionRang, territoire: Territoire, ctx: ContexteFiltre) {
  const mesure = territoireMesure(territoire, condition.niveauMesure, ctx)
  if (!mesure) return null
  const resolu = resoudreGroupeRang(condition, ctx)
  // Expression de groupe inparsable : Inconnu, jamais un groupe élargi au niveau entier.
  if (resolu.erreur) return null
  const passants = resolu.passants
  const indexMesure = passants.findIndex((t) => t.territoire === mesure.territoire)
  if (indexMesure < 0) return { mesure, passants, rang: null, rangBas: null }
  const cohort = ctx.cohorts.get(cleIndexCohorte(condition.cellule, condition.niveauMesure))
  const valeurs: (number | null)[] = []
  const statuts: ValeursAlignees['statuts'][number][] = []
  for (const t of passants) {
    const row = cohort?.rows.get(t.territoire)
    valeurs.push(row?.value ?? null)
    statuts.push(row?.status ?? 'not_available')
  }
  const groupe = passants.map((_, i) => i)
  const alignees = { valeurs, statuts }
  const rang = rangMembre(alignees, groupe, indexMesure)
  const rangBas = rangMembreDepuisBas(alignees, groupe, indexMesure)
  return { mesure, passants, rang, rangBas, indexMesure }
}

function comparaisonRangOk(condition: ConditionRang, info: { rang: { position: number; exAequo: number; eligibles: number }; rangBas: { position: number; exAequo: number; eligibles: number } | null }): boolean {
  const c = condition.comparaison
  if (c.kind === 'top-pourcent') return info.rang.position <= (c.pourcentage / 100) * info.rang.eligibles
  if (c.kind === 'bottom-pourcent') return !!info.rangBas && info.rangBas.position <= (c.pourcentage / 100) * info.rangBas.eligibles
  if (c.kind === 'rang-max') return info.rang.position <= c.rang
  if (c.kind === 'rang-min') return info.rang.position >= c.rang
  return false
}

function validerComparaisonRang(condition: ConditionRang): string[] {
  const c: unknown = condition.comparaison
  if (!c || typeof c !== 'object' || Array.isArray(c)) return ['Une Condition Rang nomme une comparaison.']
  const o = c as Record<string, unknown>
  if (o.kind === 'top-pourcent' || o.kind === 'bottom-pourcent') {
    const keys = Object.keys(o).sort().join(',')
    if (keys !== 'kind,pourcentage') return ['La comparaison de rang a une forme fermée (kind, pourcentage).']
    if (typeof o.pourcentage !== 'number' || !Number.isFinite(o.pourcentage) || o.pourcentage <= 0 || o.pourcentage > 100) {
      return ['Le pourcentage d’une Condition Rang est un nombre entre 0 (exclu) et 100.']
    }
    return []
  }
  if (o.kind === 'rang-max' || o.kind === 'rang-min') {
    const keys = Object.keys(o).sort().join(',')
    if (keys !== 'kind,rang') return ['La comparaison de rang a une forme fermée (kind, rang).']
    if (typeof o.rang !== 'number' || !Number.isInteger(o.rang) || o.rang < 1) return ['Le rang d’une Condition Rang est un entier ≥ 1.']
    return []
  }
  return ['Comparaison de rang inconnue.']
}

const entreeRang: EntreeRegistreCondition<ConditionRang> = {
  kind: 'rang',
  libelleKind: REGLE_CONDITION_RANG_LABEL,
  editeur: {
    defaut: () => ({
      kind: 'rang',
      cellule: { resource: '', coordinates: {} },
      niveauMesure: 'commune',
      groupe: { conditions: {}, expression: '', auto: true },
      comparaison: { kind: 'top-pourcent', pourcentage: 10 },
    }),
    entreeSelecteur: 'kind',
    modeDetail: 'personnalise',
    valeurLue: (condition, territoire, ctx) => {
      const info = rangDuTerritoire(condition, territoire, ctx)
      if (!info || !info.rang) return null
      // Même seuil que l’évaluateur : moins de 2 valeurs = Inconnu, jamais « rang 1 sur 1 ».
      if (info.rang.eligibles < 2) return null
      return regleRangSurLabel(info.rang.position, info.rang.eligibles)
    },
  },
  clesAutorisees: ['kind', 'cellule', 'niveauMesure', 'groupe', 'comparaison'],
  valider: (condition) => {
    const erreurs: string[] = []
    const cellule: unknown = condition.cellule
    if (!isFigureCell(cellule)) {
      if (typeof cellule !== 'object' || cellule === null || !('resource' in cellule) || typeof cellule.resource !== 'string' || !cellule.resource) {
        erreurs.push('Une Condition Rang nomme une Cellule publiée (ressource).')
      } else {
        erreurs.push('Les coordonnées de la Cellule d’une Condition Rang sont toutes textuelles.')
      }
    }
    if (!estNiveauTerritorial(condition.niveauMesure)) {
      erreurs.push(`Niveau mesuré inconnu : « ${String(condition.niveauMesure)} ».`)
    }
    const groupeErr = validateFiltreSpec(condition.groupe, 'groupe')
    if (groupeErr) {
      erreurs.push('Groupe de rang invalide.')
    } else {
      // Même refus que l'expression de la Règle (validation.ts) : une expression
      // de groupe inparsable ne se charge jamais — sans ce garde, la Condition
      // vaudrait Inconnu partout et sa Page disparaîtrait en silence. Le parse
      // est celui du Filtre (resoudreFiltre → parserExpressionLettres), jamais
      // un second parseur ; en mode auto, le texte tapé est ignoré comme lui.
      const { erreur } = resoudreFiltre(condition.groupe)
      if (erreur) erreurs.push(erreur.message)
    }
    erreurs.push(...validerComparaisonRang(condition))
    return erreurs
  },
  evaluer: (condition, territoire, ctx) => {
    if (!condition.cellule?.resource) return 'inconnu'
    const info = rangDuTerritoire(condition, territoire, ctx)
    if (!info || !info.rang) return 'inconnu'
    if (info.rang.eligibles < 2) return 'inconnu'
    return comparaisonRangOk(condition, { rang: info.rang, rangBas: info.rangBas }) ? 'oui' : 'non'
  },
  cellulesLues: (condition) => {
    const out: Array<{ cell: FigureCell; level: FigureLevel }> = []
    if (condition.cellule?.resource) out.push({ cell: condition.cellule, level: condition.niveauMesure })
    for (const lecture of lecturesFiltre(condition.groupe)) {
      out.push({ cell: lecture.cell, level: lecture.level })
    }
    return out
  },
  verbaliser: (condition, ctx) => {
    const ressource = resourceForCell(ctx.discovery, condition.cellule.resource)
    const nom = (ressource ? celluleTexte(ressource, condition.cellule) : '') || ressource?.label?.trim() || condition.cellule.resource || ''
    const comp = regleRangComparaisonLabel(condition.comparaison)
    const tete = nom ? (comp ? `${nom} : ${comp}` : nom) : comp
    // Le groupe (verbalisation du Filtre) et le niveau mesuré sont nommés, comme
    // les autres kinds nomment leur variable et leur seuil — sans eux, « dans les
    // 10 premiers % » ne dit ni de qui ni mesuré où (ADR-0057 : aucun groupe de Page).
    const groupeTexte = verbaliserFiltre(condition.groupe, ctx)
    const avecGroupe = groupeTexte
      ? (tete ? `${tete} parmi ${minuscule(groupeTexte)}` : minuscule(groupeTexte))
      : tete
    if (!avecGroupe) return ''
    return `${avecGroupe} — mesurée sur ${REGLE_NIVEAU_MESURE_ARTICULE[condition.niveauMesure]}`
  },
}

export const REGISTRE_CONDITIONS: RegistreConditions = {
  niveau: entreeNiveau,
  attribut: entreeAttribut,
  valeur: entreeValeur,
  rang: entreeRang,
}

/* ------------------------------------------------------------ dispatch */

function entreePour(
  condition: ConditionRegleStockee,
  registre: RegistreConditions,
): EntreeRegistreCondition | undefined {
  // Le SEUL endroit où un kind est regardé : tout le reste passe par le registre.
  return registre[condition.kind as ConditionKind] as EntreeRegistreCondition | undefined
}

/** L'entrée du registre pour un kind, ou undefined si le kind n'y est pas déclaré. */
export function descripteurCondition(
  kind: string,
  registre: RegistreConditions = REGISTRE_CONDITIONS,
): EntreeRegistreCondition | undefined {
  return registre[kind as ConditionKind] as EntreeRegistreCondition | undefined
}

/** Oui / Non / Inconnu d'une Condition stockée sur un territoire ; kind inconnu = Inconnu, jamais Oui. */
export function evaluerCondition(
  condition: ConditionRegleStockee,
  territoire: Territoire,
  ctx: ContexteFiltre,
  registre: RegistreConditions = REGISTRE_CONDITIONS,
): ValeurTriFiltre {
  const entree = entreePour(condition, registre)
  return entree ? entree.evaluer(condition, territoire, ctx) : 'inconnu'
}

/** Les erreurs de forme d'une Condition stockée ; kind inconnu = une erreur nommée. */
export function validerCondition(
  condition: ConditionRegleStockee,
  registre: RegistreConditions = REGISTRE_CONDITIONS,
): string[] {
  const entree = entreePour(condition, registre)
  return entree ? entree.valider(condition) : [`Kind de Condition inconnu : « ${String(condition.kind)} ».`]
}

/** Les Cellules lues par une Condition stockée ; kind inconnu = aucune. */
export function cellulesLuesCondition(
  condition: ConditionRegleStockee,
  registre: RegistreConditions = REGISTRE_CONDITIONS,
): Array<{ cell: FigureCell; level: FigureLevel }> {
  const entree = entreePour(condition, registre)
  return entree ? entree.cellulesLues(condition) : []
}

/** La valeur lue d'une Condition stockée sur le territoire mesuré ; kind inconnu = aucune. */
export function valeurLueCondition(
  condition: ConditionRegleStockee,
  territoire: Territoire,
  ctx: ContexteFiltre,
  registre: RegistreConditions = REGISTRE_CONDITIONS,
): string | null {
  const entree = entreePour(condition, registre)
  return entree ? entree.editeur.valeurLue(condition, territoire, ctx) : null
}

/** La verbalisation d'une Condition stockée ; kind inconnu = texte vide. */
export function verbaliserCondition(
  condition: ConditionRegleStockee,
  ctx: ContexteVerbalisationFiltre,
  registre: RegistreConditions = REGISTRE_CONDITIONS,
): string {
  const entree = entreePour(condition, registre)
  return entree ? entree.verbaliser(condition, ctx) : ''
}

/** Garde structurelle : la condition porte une Cellule publiée (kind ouvert). */
export function porteUneCellule(
  condition: ConditionRegleStockee,
): condition is Extract<ConditionRegleStockee, { cellule: FigureCell }> {
  return 'cellule' in condition
}

/**
 * Remplace la Cellule d'une condition qui en porte une, en déléguant au
 * descripteur du registre. Si le descripteur déclare `avecCellule`, il décide
 * (ex. Valeur repart à zéro) ; sinon défaut structurel : même kind, mêmes
 * autres champs, seule cellule + niveauMesure changent. Retourne null si la
 * condition ne porte pas de Cellule.
 */
export function remplaceCelluleCondition(
  condition: ConditionRegleStockee,
  cellule: FigureCell,
  niveauMesure: FigureLevel,
  registre: RegistreConditions = REGISTRE_CONDITIONS,
): ConditionRegleStockee | null {
  if (!porteUneCellule(condition)) return null
  const desc = descripteurCondition(condition.kind, registre)
  const avec = desc?.editeur.avecCellule
  if (avec) return avec(condition, cellule, niveauMesure)
  return { ...condition, cellule, niveauMesure }
}

/** Les Cellules lues par les Conditions d'une Règle, sans doublon, par lettre. */
export function cellulesLuesConditions(
  conditions: Record<string, ConditionRegleEntree>,
  registre: RegistreConditions = REGISTRE_CONDITIONS,
): Array<{ cell: FigureCell; level: FigureLevel }> {
  const seen = new Set<string>()
  const out: Array<{ cell: FigureCell; level: FigureLevel }> = []
  for (const lettre of Object.keys(conditions).sort()) {
    for (const lecture of cellulesLuesCondition(conditions[lettre]!.condition, registre)) {
      const key = cleIndexCohorte(lecture.cell, lecture.level)
      if (seen.has(key)) continue
      seen.add(key)
      out.push(lecture)
    }
  }
  return out
}
