import { celluleTexte, celluleUnit, resourceForCell } from '@/atelier/celluleLabels'
import {
  rangs,
  type ExpressionKleene, type FiltreCondition, type ValeurTriFiltre, type ValeursAlignees,
} from '@/comparaison/loi'
import { TYPES_TERRITOIRE, type Territoire } from '@/payload/types'

import {
  FIGURE_FILTRE_NIVEAU_PLURIEL_ARTICULE, NIVEAU_SINGULIER_LABELS,
  REGLE_CONDITION_ATTRIBUT_LABEL, REGLE_CONDITION_NIVEAU_LABEL, REGLE_CONDITION_RANG_LABEL, REGLE_CONDITION_TERRITOIRE_LABEL, REGLE_CONDITION_VALEUR_LABEL,
  REGLE_NIVEAU_MESURE_ARTICULE, REGLE_VALEUR_LIBRE_LABEL,
  regleRangComparaisonLabel, regleRangSurLabel, type MotifIncompletRang,
} from '../content'
import { etatLibre } from '../conditions/bornes'
import type { ListeConditionsCahier } from '../conditions/listeCahier'
import type { FigureCell, FigureLevel } from '../figure/types'
import { CONDITION_KINDS } from './types'
import type {
  ConditionAttribut, ConditionComparaisonRang, ConditionKind, ConditionNiveau, ConditionRang, ConditionRegleEntree, ConditionRegleStockee,
  ConditionTerritoire, ConditionValeur, TerritoireChoisi,
} from './types'

import type { ContexteVerbalisationFiltre } from '../figure/core/filtreNotions'
import {
  contrepartieAuNiveau, indexDe, libelleConditionFiltre, resoudrePredicatSurTerritoire,
  type ContexteFiltre, type FiltrePredicat,
} from '../figure/core/filtreNotions'
import { cleIndexCohorte, resolveCohortValue } from '../figure/core/cohortes'
import { attributReference, indexReference, parTypeEtId, VALEUR_RELATIVE_TERRITOIRE } from '../figure/referencesCouleur'
import type { FeuilleExpressionRegle } from './evaluer'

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
   * Faux = ce kind ne s'offre PAS dans le sélecteur de kind du panneau (le
   * Rang, #1656 décision UX : il se choisit par la bascule Valeur | Rang du
   * détail, jamais comme entrée propre). Absent = offert selon
   * `entreeSelecteur`.
   */
  offrirDansSelecteur?: boolean
  /**
   * La valeur lue sur le territoire mesuré, pour le panneau (« Commune »,
   * « Rural dispersé », « 5 000 hab. ») ; null quand rien n'a pu être lu —
   * le panneau montre alors Oui/Non/Inconnu sans valeur inventée. `liste`
   * est la liste du Cahier du contrat générique, threadée telle quelle.
   */
  valeurLue: (condition: C, territoire: Territoire, ctx: ContexteFiltre, liste: ListeConditionsCahier) => string | null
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
  /** Erreurs de forme de la Condition stockée ; liste vide = valide. `liste` est celle du contrat générique. */
  valider: (condition: C, liste: ListeConditionsCahier) => string[]
  /**
   * Oui / Non / Inconnu de la Condition sur ce territoire — jamais un quatrième état.
   * `liste` est la liste du Cahier, threadée par le contrat générique (les
   * Branches d'un Choix la résolvent en amont, dans `evaluer.ts`) ; `lettrePropre`
   * nomme la Condition évaluée quand elle est connue.
   */
  evaluer: (condition: C, territoire: Territoire, ctx: ContexteFiltre, registre: RegistreConditions, liste: ListeConditionsCahier, lettrePropre?: string) => ValeurTriFiltre
  /** Les Cellules publiées lues par la Condition, avec leur niveau mesuré. `liste` est celle du contrat générique. */
  cellulesLues: (condition: C, liste: ListeConditionsCahier) => Array<{ cell: FigureCell; level: FigureLevel }>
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

export function predicatAttribut(condition: ConditionAttribut): FiltrePredicat {
  return {
    kind: 'predicat',
    source: { kind: 'reference', attribut: condition.attribut, niveau: condition.niveauMesure },
    condition: { kind: 'dans', valeurs: condition.valeurs },
  }
}

function validerAttribut(condition: ConditionAttribut): string[] {
  const erreurs: string[] = []
  if (typeof condition.attribut !== 'string' || !condition.attribut) {
    erreurs.push('Une Condition Attribut nomme un attribut de la référence territoriale.')
  } else if (!attributReference(condition.attribut)) {
    erreurs.push(`Attribut inconnu : « ${condition.attribut} ».`)
  }
  if (!estNiveauTerritorial(condition.niveauMesure)) {
    erreurs.push(`Niveau mesuré inconnu : « ${String(condition.niveauMesure)} ».`)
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

export function predicatValeur(condition: ConditionValeur): FiltrePredicat {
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
  const cellule = condition.cellule as { resource?: unknown; coordinates?: unknown } | undefined
  if (!cellule || typeof cellule.resource !== 'string' || !cellule.resource) {
    erreurs.push('Une Condition Valeur nomme une Cellule publiée (ressource).')
  }
  if (!cellule || typeof cellule.coordinates !== 'object' || cellule.coordinates === null
    || Array.isArray(cellule.coordinates)
    || Object.values(cellule.coordinates as Record<string, unknown>).some((v) => typeof v !== 'string')) {
    erreurs.push('Les coordonnées de la Cellule d’une Condition Valeur sont toutes textuelles.')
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

/* ------------------------------------------------------------ Rang (#1656, Parmi territorial revue round 11) */

/**
 * LA loi statique des catégories du « Parmi » (revue round 12, sans référence
 * chargée) : l'Attribut existe dans le registre publié de la référence ET
 * s'applique au niveau mesuré. Le validateur, l'évaluateur et l'éditeur la
 * partagent ; l'éditeur peut en plus masquer ce que la donnée chargée ne
 * porte pas (filtre de présentation, jamais une seconde loi).
 */
export function categorieParmiApplicable(id: string, niveau: FigureLevel): boolean {
  const attribut = attributReference(id)
  return !!attribut && attribut.niveaux.includes(niveau)
}

/**
 * Les Attributs de référence nommés par le « Parmi » d'un Rang, ou `null` si
 * l'un d'eux est inconnu ou inapplicable au niveau mesuré : l'évaluation est
 * alors Inconnu partout — jamais silencieusement élargie à la France.
 */
function attributsDuParmi(condition: ConditionRang) {
  const ids = Array.isArray(condition.parmi) ? condition.parmi : []
  const attributs: NonNullable<ReturnType<typeof attributReference>>[] = []
  for (const id of ids) {
    if (typeof id !== 'string' || !categorieParmiApplicable(id, condition.niveauMesure)) return null
    const attribut = attributReference(id)
    if (!attribut) return null
    attributs.push(attribut)
  }
  return attributs
}

/**
 * Un Rang dont le niveau mesuré change (revue round 12) : les catégories du
 * « Parmi » inapplicables au nouveau niveau tombent — jamais conservées en
 * silence vers un stockage que le validateur refuserait.
 */
export function rangAvecNiveau(condition: ConditionRang, niveau: FigureLevel): ConditionRang {
  return {
    ...condition,
    niveauMesure: niveau,
    parmi: (Array.isArray(condition.parmi) ? condition.parmi : []).filter((id) =>
      typeof id === 'string' && categorieParmiApplicable(id, niveau)),
  }
}

/**
 * La clé de partition d'un territoire pour un « Parmi » : ses valeurs résolues
 * (clés de catégories) jointes dans l'ordre choisi ; `null` si une valeur
 * manque — le territoire n'a alors pas de groupe (Inconnu, jamais un compte
 * élargi à un autre groupe). Sans catégorie : la clé vide, une seule
 * partition = le niveau entier.
 */
function cleParmi(
  territoire: Territoire,
  attributs: readonly NonNullable<ReturnType<typeof attributReference>>[],
  parId: ReadonlyMap<string, Territoire>,
): string | null {
  const parties: string[] = []
  for (const attribut of attributs) {
    const resolue = attribut.resolve(territoire, parId)
    if (!resolue) return null
    parties.push(resolue.key)
  }
  return parties.join('|')
}

/** Les erreurs d'une comparaison de Rang fermée (kind + son seul nombre). */
function erreursComparaisonRang(comparaison: unknown): string[] {
  if (!comparaison || typeof comparaison !== 'object' || Array.isArray(comparaison)) {
    return ['Une Condition Rang nomme une comparaison.']
  }
  const o = comparaison as Record<string, unknown>
  const cles = Object.keys(o).sort().join(',')
  if (o.kind === 'top-pourcent' || o.kind === 'bottom-pourcent') {
    if (cles !== 'kind,pourcentage') return ['La comparaison de rang a une forme fermée (kind, pourcentage).']
    if (typeof o.pourcentage !== 'number' || !Number.isFinite(o.pourcentage) || o.pourcentage <= 0 || o.pourcentage > 100) {
      return ['Le pourcentage d’une Condition Rang est un nombre entre 0 (exclu) et 100.']
    }
    return []
  }
  if (o.kind === 'rang-max' || o.kind === 'rang-bas-max' || o.kind === 'rang-min') {
    if (cles !== 'kind,rang') return ['La comparaison de rang a une forme fermée (kind, rang).']
    if (typeof o.rang !== 'number' || !Number.isInteger(o.rang) || o.rang < 1) {
      return ['Le rang d’une Condition Rang est un entier ≥ 1.']
    }
    return []
  }
  return ['Comparaison de rang inconnue.']
}

/**
 * Le premier champ manquant d'un Rang en brouillon, dans l'ordre de
 * l'éditeur (Indicateur → Comparaison) — la MÊME loi que la borne manquante
 * d'une Valeur (`conditionsIncompletes` la consomme, #1656). Le « Parmi »
 * territorial n'a pas d'état incomplet : vide = le niveau entier.
 */
export function motifIncompletRang(
  condition: ConditionRang,
): { motif: MotifIncompletRang } | null {
  const cellule = condition.cellule as { resource?: unknown } | undefined
  if (!cellule || typeof cellule.resource !== 'string' || !cellule.resource) return { motif: 'indicateur' }
  if (erreursComparaisonRang(condition.comparaison).length) return { motif: 'comparaison' }
  return null
}

/** Le groupe d'un Rang résolu : candidats au niveau mesuré et partition du territoire visé. */
export interface GroupeRangResolu {
  candidats: Territoire[]
  passants: Territoire[]
  /** Le territoire visé a-t-il une partition complète (toutes ses valeurs de catégories résolues) ? */
  complet: boolean
}

interface RangClasse {
  position: number
  exAequo: number
}

/**
 * Le mémo des partitions d'un Rang (revue O(n²), adaptée round 11) : les
 * candidats du niveau sont partitionnés UNE fois par passe selon leurs
 * valeurs des catégories choisies, et chaque partition est classée une fois
 * (loi ADR-0053, haut + bas) — les suivants répondent par lookup dans LEUR
 * partition. Portée = l'objet contexte de la passe : WeakMaps enracinés sur
 * LUI (puis la Condition), libérés avec la passe ; une Condition éditée est
 * un nouvel objet (nouvelle clé), des données rechargées un nouveau contexte.
 */
interface MemoRang {
  candidats: Territoire[]
  partitions: ReadonlyMap<string, Territoire[]>
  cleParTerritoire: ReadonlyMap<string, string | null>
  parTerritoire: ReadonlyMap<string, { haut: RangClasse; bas: RangClasse; eligibles: number }>
}

const MEMOS_RANG: WeakMap<object, WeakMap<object, MemoRang>> = new WeakMap()

function memoRang(condition: ConditionRang, ctx: ContexteFiltre): MemoRang {
  let parCondition = MEMOS_RANG.get(ctx as object)
  if (!parCondition) { parCondition = new WeakMap(); MEMOS_RANG.set(ctx as object, parCondition) }
  const existant = parCondition.get(condition as object)
  if (existant) return existant

  const candidats = ctx.reference.filter((t) => t.type === condition.niveauMesure)
  const attributs = attributsDuParmi(condition)
  const parId = indexReference(ctx.reference)
  const cleParTerritoire = new Map<string, string | null>()
  const partitions = new Map<string, Territoire[]>()
  for (const candidat of candidats) {
    const cle = attributs === null ? null : cleParmi(candidat, attributs, parId)
    cleParTerritoire.set(candidat.territoire, cle)
    if (cle === null) continue
    const membres = partitions.get(cle) ?? []
    membres.push(candidat)
    partitions.set(cle, membres)
  }
  const parTerritoire = new Map<string, { haut: RangClasse; bas: RangClasse; eligibles: number }>()
  const cohort = condition.cellule?.resource
    ? ctx.cohorts.get(cleIndexCohorte(condition.cellule, condition.niveauMesure))
    : undefined
  for (const membres of partitions.values()) {
    const valeurs: (number | null)[] = []
    const statuts: ValeursAlignees['statuts'][number][] = []
    for (const t of membres) {
      const row = cohort?.rows.get(t.territoire)
      valeurs.push(row?.value ?? null)
      statuts.push(row?.status ?? 'not_available')
    }
    // Le classement de la partition entière, une fois (loi ADR-0053 : `rangs`) —
    // le bas est le même classement sur les valeurs négées (ordre inversé,
    // ex æquo préservés), jamais un second calcul par membre.
    const groupeIndex = membres.map((_, i) => i)
    const alignees = { valeurs, statuts }
    const haut = rangs(alignees, groupeIndex)
    const bas = rangs(
      { valeurs: valeurs.map((v) => (v === null ? null : -v)), statuts },
      groupeIndex,
    )
    membres.forEach((t, i) => {
      const h = haut.rangs[i]
      const b = bas.rangs[i]
      if (h && b && h.position !== null && b.position !== null) {
        parTerritoire.set(t.territoire, {
          haut: { position: h.position, exAequo: h.exAequo ?? 1 },
          bas: { position: b.position, exAequo: b.exAequo ?? 1 },
          eligibles: haut.eligibles,
        })
      }
    })
  }
  const memo: MemoRang = { candidats, partitions, cleParTerritoire, parTerritoire }
  parCondition.set(condition as object, memo)
  return memo
}

/**
 * L'UNIQUE résolution du groupe d'un Rang (#1656, Parmi territorial round 11) :
 * la partition du territoire visé (fourni, sinon le focal du contexte) parmi
 * les candidats du niveau mesuré — servie par le mémo de la passe (éditeur,
 * résumé de groupe). Sans territoire visé ou avec une valeur de catégorie
 * manquante : aucun passant et `complet: false`, jamais le niveau élargi.
 */
export function resoudreGroupeRang(
  condition: ConditionRang,
  ctx: ContexteFiltre,
  territoire?: Territoire | null,
): GroupeRangResolu {
  const memo = memoRang(condition, ctx)
  const vise = territoire ?? ctx.territoireFocal
  if (!vise) return { candidats: memo.candidats, passants: [], complet: false }
  const mesure = territoireMesure(vise, condition.niveauMesure, ctx) ?? vise
  const attributs = attributsDuParmi(condition)
  if (attributs === null) return { candidats: memo.candidats, passants: [], complet: false }
  const cle = memo.cleParTerritoire.get(mesure.territoire)
    ?? cleParmi(mesure, attributs, indexReference(ctx.reference))
  if (cle === null) return { candidats: memo.candidats, passants: [], complet: false }
  return { candidats: memo.candidats, passants: memo.partitions.get(cle) ?? [], complet: true }
}

interface InfoRang {
  mesure: Territoire
  passants: Territoire[]
  /** Rang depuis le haut (1 = plus haute valeur) ; null sans valeur classée. */
  rangHaut: { position: number; exAequo: number; eligibles: number } | null
  /** Rang depuis le bas (1 = plus basse valeur) ; null sans valeur classée. */
  rangBas: { position: number; exAequo: number; eligibles: number } | null
}

function infoRang(
  condition: ConditionRang,
  territoire: Territoire,
  ctx: ContexteFiltre,
): InfoRang | null {
  const mesure = territoireMesure(territoire, condition.niveauMesure, ctx)
  if (!mesure) return null
  // La partition est celle du territoire CLASSÉ lui-même (revue round 11) :
  // jamais le focal du contexte — en Filtre, chaque candidat a la sienne.
  const memo = memoRang(condition, ctx)
  const classe = memo.parTerritoire.get(mesure.territoire)
  const cle = memo.cleParTerritoire.get(mesure.territoire) ?? null
  return {
    mesure,
    passants: cle === null ? [] : memo.partitions.get(cle) ?? [],
    rangHaut: classe ? { ...classe.haut, eligibles: classe.eligibles } : null,
    rangBas: classe ? { ...classe.bas, eligibles: classe.eligibles } : null,
  }
}

/**
 * La lecture publique du rang d'un territoire (« rang n sur m » de l'éditeur
 * et de la carte de Condition) : null = Inconnu — pas de mesure, valeur de
 * catégorie manquante, sans valeur, ou moins de 2 valeurs classées dans sa
 * partition (loi ADR-0053, jamais « rang 1 sur 1 »).
 */
export function rangDuTerritoire(
  condition: ConditionRang,
  territoire: Territoire,
  ctx: ContexteFiltre,
): { rang: number; total: number } | null {
  if (!condition.cellule?.resource) return null
  const info = infoRang(condition, territoire, ctx)
  if (!info?.rangHaut || info.rangHaut.eligibles < 2) return null
  return { rang: info.rangHaut.position, total: info.rangHaut.eligibles }
}

function comparaisonRangOk(
  comparaison: ConditionComparaisonRang,
  rangHaut: { position: number; eligibles: number },
  rangBas: { position: number; eligibles: number } | null,
): boolean {
  if (comparaison.kind === 'top-pourcent') return rangHaut.position <= (comparaison.pourcentage / 100) * rangHaut.eligibles
  if (comparaison.kind === 'bottom-pourcent') return !!rangBas && rangBas.position <= (comparaison.pourcentage / 100) * rangBas.eligibles
  if (comparaison.kind === 'rang-max') return rangHaut.position <= comparaison.rang
  if (comparaison.kind === 'rang-bas-max') return !!rangBas && rangBas.position <= comparaison.rang
  if (comparaison.kind === 'rang-min') return rangHaut.position >= comparaison.rang
  return false
}

function validerRang(condition: ConditionRang): string[] {
  const erreurs: string[] = []
  const cellule = condition.cellule as { resource?: unknown; coordinates?: unknown } | undefined
  if (!cellule || typeof cellule.resource !== 'string' || !cellule.resource) {
    erreurs.push('Une Condition Rang nomme une Cellule publiée (ressource).')
  }
  if (!cellule || typeof cellule.coordinates !== 'object' || cellule.coordinates === null
    || Array.isArray(cellule.coordinates)
    || Object.values(cellule.coordinates as Record<string, unknown>).some((v) => typeof v !== 'string')) {
    erreurs.push('Les coordonnées de la Cellule d’une Condition Rang sont toutes textuelles.')
  }
  if (!estNiveauTerritorial(condition.niveauMesure)) {
    erreurs.push(`Niveau mesuré inconnu : « ${String(condition.niveauMesure)} ».`)
  }
  // « Parmi » territorial (revue round 11) : une liste d'ids d'Attributs de
  // référence publiés, sans doublon — vide = le niveau entier. Forme fermée :
  // tout autre chose (texte hérité, id inconnu, doublon) refuse le fichier.
  const parmi = condition.parmi
  if (!Array.isArray(parmi)) {
    erreurs.push('Le « Parmi » d’une Condition Rang est une liste de catégories territoriales.')
  } else {
    const vus = new Set<string>()
    for (const id of parmi) {
      if (typeof id !== 'string' || !categorieParmiApplicable(id, condition.niveauMesure)) {
        erreurs.push(`Catégorie de « Parmi » inconnue ou inapplicable à ce niveau : « ${String(id)} ».`)
      } else if (vus.has(id)) {
        erreurs.push('Le « Parmi » d’une Condition Rang ne répète aucune catégorie.')
      }
      vus.add(String(id))
    }
  }
  erreurs.push(...erreursComparaisonRang(condition.comparaison))
  return erreurs
}

/** La verbalisation d'un arbre de lettres (Règle) : les feuilles par le fournisseur, ET/OU/NON en français. */
export function verbaliserArbreLettres(
  expr: ExpressionKleene<FeuilleExpressionRegle>,
  feuilleTexte: (lettre: string) => string,
  imbrique = false,
): string {
  if (expr.kind === 'predicat') {
    const texte = feuilleTexte(expr.lettre)
    return expr.neg ? `hors ${texte}` : texte
  }
  const jonction = expr.operateur === 'et' ? ' et ' : ' ou '
  const interne = expr.enfants
    .map((enfant) => verbaliserArbreLettres(enfant, feuilleTexte, true))
    .filter(Boolean)
    .join(jonction)
  if (expr.neg) return `hors (${interne})`
  return imbrique && expr.enfants.length > 1 ? `(${interne})` : interne
}

function minusculeFragment(texte: string): string {
  if (!texte) return texte
  const deuxieme = texte.charAt(1)
  if (deuxieme && deuxieme === deuxieme.toLocaleUpperCase('fr-FR') && deuxieme !== deuxieme.toLocaleLowerCase('fr-FR')) return texte
  return texte.charAt(0).toLocaleLowerCase('fr-FR') + texte.slice(1)
}

/**
 * La portée territoriale verbalisée (revue round 11) : « parmi les communes de
 * même EPCI et de même département » ; sans catégorie, le niveau entier —
 * « parmi les communes ».
 */
function verbaliserParmi(condition: ConditionRang): string {
  const pluriel = FIGURE_FILTRE_NIVEAU_PLURIEL_ARTICULE[condition.niveauMesure]
  const categories = (attributsDuParmi(condition) ?? []).map((attribut) => minusculeFragment(attribut.label))
  return categories.length
    ? `parmi ${pluriel} de même ${categories.join(' et de même ')}`
    : `parmi ${pluriel}`
}

function cellulesLuesRang(
  condition: ConditionRang,
): Array<{ cell: FigureCell; level: FigureLevel }> {
  // Le « Parmi » territorial ne lit que la référence (déjà au contexte) :
  // seule la Cellule classée entre dans le plan de lecture.
  return condition.cellule?.resource
    ? [{ cell: condition.cellule, level: condition.niveauMesure }]
    : []
}

const entreeRang: EntreeRegistreCondition<ConditionRang> = {
  kind: 'rang',
  libelleKind: REGLE_CONDITION_RANG_LABEL,
  editeur: {
    defaut: () => ({
      kind: 'rang',
      cellule: { resource: '', coordinates: {} },
      niveauMesure: 'commune',
      parmi: [],
      comparaison: { kind: 'top-pourcent', pourcentage: 10 },
    }),
    entreeSelecteur: 'kind',
    offrirDansSelecteur: false,
    valeurLue: (condition, territoire, ctx) => {
      const lecture = rangDuTerritoire(condition, territoire, ctx)
      return lecture ? regleRangSurLabel(lecture.rang, lecture.total) : null
    },
  },
  clesAutorisees: ['kind', 'cellule', 'niveauMesure', 'parmi', 'comparaison'],
  valider: validerRang,
  evaluer: (condition, territoire, ctx) => {
    if (!condition.cellule?.resource) return 'inconnu'
    const info = infoRang(condition, territoire, ctx)
    // Même seuil que la lecture : moins de 2 valeurs classées = Inconnu.
    if (!info?.rangHaut || info.rangHaut.eligibles < 2) return 'inconnu'
    return comparaisonRangOk(condition.comparaison, info.rangHaut, info.rangBas) ? 'oui' : 'non'
  },
  cellulesLues: (condition) => cellulesLuesRang(condition),
  verbaliser: (condition, ctx) => {
    const ressource = resourceForCell(ctx.discovery, condition.cellule?.resource ?? '')
    const nom = (ressource ? celluleTexte(ressource, condition.cellule) : '')
      || ressource?.label?.trim() || condition.cellule?.resource || ''
    const comparaison = condition.comparaison && typeof condition.comparaison === 'object'
      ? regleRangComparaisonLabel(condition.comparaison as ConditionComparaisonRang)
      : ''
    const tete = nom ? (comparaison ? `${nom} : ${comparaison}` : nom) : comparaison
    // La portée (« Parmi » territorial) et le niveau mesuré sont nommés, comme
    // les autres kinds nomment leur variable et leur seuil — sans eux, « dans
    // les 10 premiers % » ne dit ni de qui ni mesuré où (ADR-0057).
    const groupeTexte = verbaliserParmi(condition)
    const avecGroupe = tete ? `${tete} ${groupeTexte}` : groupeTexte
    if (!avecGroupe) return ''
    const articule = REGLE_NIVEAU_MESURE_ARTICULE[condition.niveauMesure]
    return articule ? `${avecGroupe} — mesurée sur ${articule}` : avecGroupe
  },
}

/**
 * Le prédicat du moteur de Filtre d'une Condition Territoire (#1665) : même
 * couture que `predicatAttribut`/`predicatValeur` — la liste choisie voyage en
 * valeurs « dans » (`type:identifiant`, la clé d'index de la référence), la
 * source ne porte aucun niveau : le territoire est jugé sur lui-même.
 */
export function predicatTerritoire(condition: ConditionTerritoire): FiltrePredicat {
  return {
    kind: 'predicat',
    source: { kind: 'territoire' },
    condition: {
      kind: 'dans',
      valeurs: (Array.isArray(condition.territoires) ? condition.territoires : [])
        .map((t) => parTypeEtId(t.type, t.territoire)),
    },
  }
}

function validerTerritoires(condition: ConditionTerritoire): string[] {
  const erreurs: string[] = []
  const liste = condition.territoires as unknown
  if (!Array.isArray(liste) || liste.length === 0) {
    erreurs.push('Une Condition Territoire nomme au moins un territoire.')
    return erreurs
  }
  const vus = new Set<string>()
  for (const entre of liste as TerritoireChoisi[]) {
    const type = (entre as TerritoireChoisi | undefined)?.type
    const id = (entre as TerritoireChoisi | undefined)?.territoire
    if (!estNiveauTerritorial(type) || typeof id !== 'string' || !id) {
      erreurs.push('Un territoire choisi nomme un type et un identifiant de territoire.')
      continue
    }
    const cle = parTypeEtId(type, id)
    if (vus.has(cle)) erreurs.push('Territoire répété dans la Condition.')
    vus.add(cle)
  }
  return erreurs
}

const entreeTerritoire: EntreeRegistreCondition<ConditionTerritoire> = {
  kind: 'territoire',
  libelleKind: REGLE_CONDITION_TERRITOIRE_LABEL,
  editeur: {
    // Aucun territoire choisi encore : le panneau bloque l'application tant
    // qu'elle dure (validateur ci-dessus), comme une Attribut sans valeur.
    defaut: () => ({ kind: 'territoire', territoires: [] }),
    entreeSelecteur: 'kind',
    valeurLue: (_condition, territoire) =>
      (territoire.territoire ? (territoire.nom?.trim() || null) : null),
  },
  clesAutorisees: ['kind', 'territoires'],
  valider: validerTerritoires,
  evaluer: (condition, territoire, ctx) => {
    if (!Array.isArray(condition.territoires)) return 'inconnu'
    // Même résolution de prédicat sur un territoire que le Filtre de population
    // (revue #1675 : une seule loi) — identité inconnue = Inconnu dans le moteur.
    return resoudrePredicatSurTerritoire(
      predicatTerritoire(condition), territoire, ctx, indexDe(ctx.reference).parTypeId, new Map(),
    )
  },
  cellulesLues: () => [],
  verbaliser: (condition, ctx) => {
    const predicat = predicatTerritoire(condition)
    return libelleConditionFiltre(
      { source: predicat.source, condition: predicat.condition },
      ctx,
    )
  },
}

export const REGISTRE_CONDITIONS: RegistreConditions = {
  niveau: entreeNiveau,
  attribut: entreeAttribut,
  valeur: entreeValeur,
  territoire: entreeTerritoire,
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

/**
 * Les kinds offerts comme entrées propres du sélecteur partagé — l'UNIQUE
 * filtre (revue round 9), pour le panneau de Règle comme pour le Filtre de
 * population : entrée par kind (`entreeSelecteur: 'kind'`) et non masquée
 * (`offrirDansSelecteur !== false` — le Rang s'y choisit par la bascule
 * Valeur | Rang du détail, jamais comme entrée propre). Un hôte peut durcir
 * (le Filtre exige en plus la conversion en prédicat), jamais desserrer.
 */
export function kindsOffertsDansSelecteur(
  registre: RegistreConditions = REGISTRE_CONDITIONS,
): EntreeRegistreCondition[] {
  // Même type d'élément que `descripteurCondition` expose déjà : chaque
  // entrée est relue par ce lookup, jamais par les valeurs brutes du registre
  // (leurs `editeur.valeurLue` sont contravariants par kind).
  return CONDITION_KINDS.flatMap((kind) => {
    const descripteur = descripteurCondition(kind, registre)
    return descripteur?.editeur.entreeSelecteur === 'kind' && descripteur.editeur.offrirDansSelecteur !== false
      ? [descripteur]
      : []
  })
}

/**
 * Oui / Non / Inconnu d'une Condition stockée sur un territoire ; kind inconnu = Inconnu, jamais Oui.
 * `liste` est la liste du Cahier, threadée telle quelle (jamais synthétisée).
 * `lettrePropre` nomme la Condition quand l'appelant la connaît.
 */
export function evaluerCondition(
  condition: ConditionRegleStockee,
  territoire: Territoire,
  ctx: ContexteFiltre,
  liste: ListeConditionsCahier,
  registre: RegistreConditions = REGISTRE_CONDITIONS,
  lettrePropre?: string,
): ValeurTriFiltre {
  const entree = entreePour(condition, registre)
  return entree ? entree.evaluer(condition, territoire, ctx, registre, liste, lettrePropre) : 'inconnu'
}

/** Les erreurs de forme d'une Condition stockée ; kind inconnu = une erreur nommée. `liste` est requise. */
export function validerCondition(
  condition: ConditionRegleStockee,
  liste: ListeConditionsCahier,
  registre: RegistreConditions = REGISTRE_CONDITIONS,
): string[] {
  const entree = entreePour(condition, registre)
  return entree ? entree.valider(condition, liste) : [`Kind de Condition inconnu : « ${String(condition.kind)} ».`]
}

/** Les Cellules lues par une Condition stockée ; kind inconnu = aucune. `liste` est requise. */
export function cellulesLuesCondition(
  condition: ConditionRegleStockee,
  liste: ListeConditionsCahier,
  registre: RegistreConditions = REGISTRE_CONDITIONS,
): Array<{ cell: FigureCell; level: FigureLevel }> {
  const entree = entreePour(condition, registre)
  return entree ? entree.cellulesLues(condition, liste) : []
}

/** La valeur lue d'une Condition stockée sur le territoire mesuré ; kind inconnu = aucune. `liste` est requise. */
export function valeurLueCondition(
  condition: ConditionRegleStockee,
  territoire: Territoire,
  ctx: ContexteFiltre,
  liste: ListeConditionsCahier,
  registre: RegistreConditions = REGISTRE_CONDITIONS,
): string | null {
  const entree = entreePour(condition, registre)
  return entree ? entree.editeur.valeurLue(condition, territoire, ctx, liste) : null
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

/**
 * Vrai quand l'évaluation de la Condition exige la référence territoriale
 * (#1653, #1645) : Attribut lit la référence ; Valeur résout le territoire
 * mesuré (lui-même ou un ancêtre) dans la référence. Niveau ne lit que le
 * type du territoire focal — jamais la référence ; Territoire ne compare que
 * l'identité portée par le territoire lui-même — jamais la référence non plus.
 */
export function conditionDependDeLaReference(condition: ConditionRegleStockee): boolean {
  return condition.kind === 'attribut' || condition.kind === 'valeur' || condition.kind === 'rang'
}

/**
 * Vrai quand la Condition est RELATIVE au territoire focal (« même EPCI que
 * le territoire »…, ADR-0060 décision 3) : l’entrée `@territoire` d’une
 * Condition Attribut. LA définition unique (#1655 revue) : le validateur
 * fermé la refuse dans une Règle (Page ou Modèle), le panneau ne la propose
 * pas dans une Règle, et le détail partagé ne rend son entrée relative que
 * pour les portées qui la proposent (Filtre).
 *
 * Un Rang n'est JAMAIS relatif (revue round 11) : son « Parmi » territorial
 * ne cite plus de Conditions — la portée est résolue sur le territoire classé
 * lui-même, en Règle comme en Filtre.
 */
export function conditionRelativeAuTerritoire(
  condition: ConditionRegleStockee,
): boolean {
  return condition.kind === 'attribut' && condition.valeurs.includes(VALEUR_RELATIVE_TERRITOIRE)
}

/**
 * Les Cellules lues par les Conditions d'une Règle, sans doublon, par lettre.
 * `liste` est la liste du Cahier du contrat générique, threadée telle quelle.
 */
export function cellulesLuesConditions(
  conditions: Record<string, ConditionRegleEntree>,
  liste: ListeConditionsCahier,
  registre: RegistreConditions = REGISTRE_CONDITIONS,
): Array<{ cell: FigureCell; level: FigureLevel }> {
  const seen = new Set<string>()
  const out: Array<{ cell: FigureCell; level: FigureLevel }> = []
  for (const lettre of Object.keys(conditions).sort()) {
    for (const lecture of cellulesLuesCondition(conditions[lettre]!.condition, liste, registre)) {
      const key = cleIndexCohorte(lecture.cell, lecture.level)
      if (seen.has(key)) continue
      seen.add(key)
      out.push(lecture)
    }
  }
  return out
}
