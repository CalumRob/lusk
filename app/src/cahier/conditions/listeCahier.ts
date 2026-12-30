/**
 * La liste des Conditions du Cahier (#1654, ADR-0060 décisions 1–2) : UNE
 * liste par Cahier, des lettres permanentes (A… Z, AA, AB…) jamais
 * réutilisées, un nom facultatif par Condition. Les Filtres de population
 * des Figures (et de leurs segments) comme les Règles de Page ne sont plus
 * que des expressions sur ces lettres — le stockage ne porte que le texte.
 *
 * Module pur : aucune forme de Condition ne vit ailleurs — le test d'une
 * Condition est celui du registre des Règles (`ConditionRegleStockee`),
 * seule loi de seuil et de kinds ; la conversion vers l'entrée de filtre
 * du moteur de figure (`FiltreConditionEntree`) est la seule couture entre
 * les deux mondes, jamais une seconde grammaire.
 */
import { TYPES_TERRITOIRE } from '@/payload/types'

import {
  borneManquanteLabel, FIGURE_FILTRE_CONDITION_NIVEAU_TEXT, rangIncompletLabel, territoireManquantLabel,
  type MotifIncompletRang,
} from '../content'
import {
  expressionAutomatique, lettresReferenceesExpression, parserExpressionFiltre, renommerLettresExpression,
  type FiltreConditionEntree,
  type FiltreSpecData, type GenreRefusFiltre,
} from '../figure/core/filtreNotions'
import { groupesDesBarres } from '../figure/barres/types'
import type { CahierFigureSpec, CahierFigureSpecResolu } from '../figure/types'
import { motifIncompletRang, predicatAttribut, predicatTerritoire, predicatValeur } from '../regles/registreConditions'

export { resoudreGroupeRang, type GroupeRangResolu } from '../regles/registreConditions'
import type { ConditionRegleEntree, ConditionRegleStockee } from '../regles/types'

export type { ConditionRegleEntree, ConditionRegleStockee }

/** La liste stockée au niveau du Cahier : entrées par lettre + compteur. */
export interface ListeConditionsCahier {
  /** Les Conditions présentes, par lettre permanente. */
  entrees: Record<string, ConditionRegleEntree>
  /**
   * Le nombre de lettres déjà attribuées : la prochaine lettre est celle-ci.
   * Une lettre supprimée n'est jamais réattribuée (ADR-0060 décision 1) —
   * le compteur survit à toutes les suppressions.
   */
  allouees: number
}

/** La liste vide d'un Cahier neuf (absente du stockage tant qu'elle est vide). */
export const LISTE_CONDITIONS_VIDE: ListeConditionsCahier = { entrees: {}, allouees: 0 }

/** Copie profonde d'une liste (les brouillons d'édition ne partagent jamais la liste stockée). */
export function clonerListeConditions(liste: ListeConditionsCahier): ListeConditionsCahier {
  return JSON.parse(JSON.stringify(liste)) as ListeConditionsCahier
}

/* ------------------------------------------------------------ lettres */

/** La lettre permanente d'indice n (0 → A, 25 → Z, 26 → AA, 27 → AB…). */
export function lettrePourIndice(indice: number): string {
  let n = indice
  let lettre = ''
  do {
    lettre = String.fromCharCode(65 + (n % 26)) + lettre
    n = Math.floor(n / 26) - 1
  } while (n >= 0)
  return lettre
}

/** L'indice d'une lettre permanente (A → 0, Z → 25, AA → 26…). */
export function indiceLettre(lettre: string): number {
  let indice = 0
  for (const caractere of lettre) indice = indice * 26 + (caractere.charCodeAt(0) - 64)
  return indice - 1
}

/** La prochaine lettre attribuée par la liste — jamais une lettre déjà utilisée. */
export function prochaineLettre(liste: ListeConditionsCahier): string {
  return lettrePourIndice(liste.allouees)
}

/** Les lettres présentes, dans l'ordre permanent (A, B, …, Z, AA…). */
export function lettresDeLaListe(liste: ListeConditionsCahier): string[] {
  return Object.keys(liste.entrees).sort((a, b) => indiceLettre(a) - indiceLettre(b))
}

/** Une Condition incomplète de la liste : sa lettre, le motif et le message lecteur (#1656). */
export interface ConditionIncomplete {
  lettre: string
  motif: 'borne-manquante' | 'territoire-manquant' | MotifIncompletRang
  message: string
}

/**
 * Les Conditions incomplètes de la liste, dans l'ordre des lettres — qu'une
 * expression les cite ou non. UNE loi pour tous les kinds (#1656, #1665) : une
 * Valeur sans borne (« libre »), une Territoire sans territoire choisi et un
 * Rang auquel il manque un champ (indicateur, « Parmi » illisible ou
 * cyclique, comparaison) sont « incomplets » au même titre. Le Filtre et le panneau les gardent en
 * brouillon ; une telle Condition ne se stocke jamais (le validateur fermé
 * du stockage la refuse et le rechargement jetterait le Cahier entier).
 * Les dialogues désactivent Valider / Appliquer via `premiereConditionIncomplete` (construite sur cette loi).
 */
export function conditionsIncompletes(liste: ListeConditionsCahier): ConditionIncomplete[] {
  const out: ConditionIncomplete[] = []
  for (const lettre of lettresDeLaListe(liste)) {
    const test = liste.entrees[lettre]!.condition
    if (test.kind === 'valeur' && test.libre === true) {
      out.push({ lettre, motif: 'borne-manquante', message: borneManquanteLabel([lettre]) })
    } else if (test.kind === 'territoire' && (!Array.isArray(test.territoires) || test.territoires.length === 0)) {
      out.push({ lettre, motif: 'territoire-manquant', message: territoireManquantLabel([lettre]) })
    } else if (test.kind === 'rang') {
      const motif = motifIncompletRang(test, liste, lettre)
      if (motif) out.push({ lettre, motif: motif.motif, message: rangIncompletLabel(lettre, motif.motif, motif.message) })
    }
  }
  return out
}

/** Les lettres incomplètes de la liste (toute kind), dans l'ordre permanent. */
export function lettresIncompletes(liste: ListeConditionsCahier): string[] {
  return conditionsIncompletes(liste).map((incomplete) => incomplete.lettre)
}

/**
 * La raison unique affichée par Valider / Appliquer tant qu'une Condition est
 * incomplète : les Valeurs sans borne groupées en une phrase (« Posez une
 * borne pour B et D… »), puis chaque Rang incomplet nommé par son champ.
 */
export function raisonConditionsIncompletes(liste: ListeConditionsCahier): string | null {
  const incompletes = conditionsIncompletes(liste)
  if (!incompletes.length) return null
  const parties: string[] = []
  const sansBorne = incompletes.filter((i) => i.motif === 'borne-manquante').map((i) => i.lettre)
  if (sansBorne.length) parties.push(borneManquanteLabel(sansBorne))
  const sansTerritoire = incompletes.filter((i) => i.motif === 'territoire-manquant').map((i) => i.lettre)
  if (sansTerritoire.length) parties.push(territoireManquantLabel(sansTerritoire))
  for (const incomplete of incompletes) {
    if (incomplete.motif !== 'borne-manquante' && incomplete.motif !== 'territoire-manquant') parties.push(incomplete.message)
  }
  return parties.join(' ')
}

/**
 * Les Conditions de Valeur dont aucune borne n'est posée (« libres »), dans
 * l'ordre des lettres — cas particulier de `conditionsIncompletes` (#1656) :
 * le nom survit pour les appelants qui ne jugent que des bornes.
 */
export function lettresSansBorne(liste: ListeConditionsCahier): string[] {
  return conditionsIncompletes(liste)
    .filter((incomplete) => incomplete.motif === 'borne-manquante')
    .map((incomplete) => incomplete.lettre)
}

/**
 * Les Conditions Territoire sans aucun territoire choisi, dans l'ordre des
 * lettres (#1665) : même garde que `lettresSansBorne` — une telle liste ne se
 * stocke jamais (le validateur fermé la refuse et le rechargement jetterait
 * le Cahier entier).
 */
export function lettresSansTerritoire(liste: ListeConditionsCahier): string[] {
  return conditionsIncompletes(liste)
    .filter((incomplete) => incomplete.motif === 'territoire-manquant')
    .map((incomplete) => incomplete.lettre)
}

export interface PremiereConditionIncomplete {
  /** Les lettres incomplètes de la famille de la première, dans l'ordre des lettres. */
  lettres: string[]
  /** La raison lecteur nommée par lettres pour cette famille. */
  raison: string
}

/**
 * La première Condition incomplète de la liste (revue #1675, étendue aux Rang
 * #1656) : celle dont la lettre vient en premier — Valeur sans borne,
 * Territoire sans territoire choisi ou Rang incomplet, citée ou non par une
 * expression — et la raison lecteur de SA famille. Construite sur l'unique
 * loi `conditionsIncompletes` : le dialogue de figure (Valider) et le panneau
 * de Règle (Appliquer) lisent la même garde, et une telle Condition ne se
 * stocke jamais (le validateur fermé la refuse et le rechargement jetterait
 * le Cahier entier).
 */
export function premiereConditionIncomplete(liste: ListeConditionsCahier): PremiereConditionIncomplete | null {
  const incompletes = conditionsIncompletes(liste)
  const premiere = incompletes[0]
  if (!premiere) return null
  if (premiere.motif === 'borne-manquante') {
    const lettres = lettresSansBorne(liste)
    return { lettres, raison: borneManquanteLabel(lettres) }
  }
  if (premiere.motif === 'territoire-manquant') {
    const lettres = lettresSansTerritoire(liste)
    return { lettres, raison: territoireManquantLabel(lettres) }
  }
  const rangs = incompletes.filter((i) => i.motif !== 'borne-manquante' && i.motif !== 'territoire-manquant')
  return { lettres: rangs.map((i) => i.lettre), raison: rangs.map((i) => i.message).join(' ') }
}

/**
 * La couture d'écriture de la liste de session : une liste portant une
 * Condition incomplète (sans borne, sans territoire choisi, ou Rang sans
 * champ) n'entre jamais dans le Cahier. Les dialogues l'empêchent en
 * désactivant Valider / Appliquer ; ceci est l'assertion de dernier recours,
 * construite sur l'unique loi `conditionsIncompletes`.
 */
export function verifierListeStockable(liste: ListeConditionsCahier): void {
  const incompletes = conditionsIncompletes(liste)
  if (!incompletes.length) return
  const raisons: string[] = []
  const sansBorne = incompletes.filter((i) => i.motif === 'borne-manquante').map((i) => i.lettre)
  if (sansBorne.length) raisons.push(`${borneManquanteLabel(sansBorne)} (Condition sans borne : ${sansBorne.join(', ')})`)
  const sansTerritoire = incompletes.filter((i) => i.motif === 'territoire-manquant').map((i) => i.lettre)
  if (sansTerritoire.length) raisons.push(`${territoireManquantLabel(sansTerritoire)} (Condition sans territoire choisi : ${sansTerritoire.join(', ')})`)
  const rangs = incompletes.filter((i) => i.motif !== 'borne-manquante' && i.motif !== 'territoire-manquant')
  for (const incomplete of rangs) raisons.push(`${incomplete.message} (Condition Rang incomplète : ${incomplete.lettre})`)
  throw new Error(`Liste de Conditions non stockable : ${raisons.join(' ')}`)
}

/* ------------------------------------------------------------ mutations */

/** Ajoute une Condition à la liste : la lettre est la prochaine, jamais réutilisée. */
export function ajouterCondition(
  liste: ListeConditionsCahier,
  condition: ConditionRegleStockee,
  nom?: string,
): { liste: ListeConditionsCahier; lettre: string } {
  const lettre = prochaineLettre(liste)
  const nomNettoye = nom?.trim() ?? ''
  return {
    liste: {
      entrees: {
        ...liste.entrees,
        [lettre]: { condition, ...(nomNettoye ? { nom: nomNettoye } : {}) },
      },
      allouees: liste.allouees + 1,
    },
    lettre,
  }
}

/**
 * Modifie une Condition de la liste (test et/ou nom) : lettre inchangée,
 * donc toutes les expressions qui la nomment changent de sens partout.
 * `nom: null` retire le nom ; `nom` absent le conserve.
 */
export function modifierConditionDuCahier(
  liste: ListeConditionsCahier,
  lettre: string,
  patch: { nom?: string | null; condition?: ConditionRegleStockee },
): ListeConditionsCahier {
  const actuelle = liste.entrees[lettre]
  if (!actuelle) return liste
  const nom = (patch.nom === null ? '' : (patch.nom ?? actuelle.nom ?? '')).trim()
  const entree: ConditionRegleEntree = {
    condition: patch.condition ?? actuelle.condition,
    ...(nom ? { nom } : {}),
  }
  return { ...liste, entrees: { ...liste.entrees, [lettre]: entree } }
}

/**
 * Copie une Condition sous une NOUVELLE lettre (« Modifier pour cette
 * figure seulement ») : la copie rejoint la liste, l'originale ne bouge pas.
 */
export function copierCondition(
  liste: ListeConditionsCahier,
  lettre: string,
): { liste: ListeConditionsCahier; lettre: string } | null {
  const source = liste.entrees[lettre]
  if (!source) return null
  return ajouterCondition(liste, source.condition, source.nom)
}

/**
 * Retire une Condition de la liste. Le compteur ne recule jamais : sa
 * lettre ne sera jamais réattribuée. C'est à l'appelant de refuser une
 * suppression encore utilisée (les usages viennent d'`utilisationsParLettre`).
 */
export function retirerCondition(liste: ListeConditionsCahier, lettre: string): ListeConditionsCahier {
  if (!liste.entrees[lettre]) return liste
  const entrees = { ...liste.entrees }
  delete entrees[lettre]
  return { entrees, allouees: liste.allouees }
}

/**
 * Retire une Condition d'un BROUILLON de liste (#1654, revue propriétaire).
 * Une lettre n'est permanente qu'une fois COMMISE (Valider, ADR-0060) :
 * `commises` est le compteur de la liste commise à l'ouverture du brouillon.
 * Une lettre au-delà de ce compteur n'a jamais existé dans le Cahier — retirée,
 * elle est rendue, jusqu'à la plus haute lettre encore présente (une lettre
 * au-dessous d'une présente reste un trou, jamais réattribuée en dessous
 * d'elle). Une lettre déjà commise, elle, ne revient jamais : c'est
 * `retirerCondition`, compteur inchangé.
 */
export function retirerConditionDuBrouillon(
  liste: ListeConditionsCahier,
  lettre: string,
  commises: number,
): ListeConditionsCahier {
  const retiree = retirerCondition(liste, lettre)
  if (retiree === liste || indiceLettre(lettre) < commises) return retiree
  const plusHaute = Math.max(-1, ...Object.keys(retiree.entrees).map(indiceLettre))
  return { entrees: retiree.entrees, allouees: Math.min(liste.allouees, Math.max(commises, plusHaute + 1)) }
}

/* --------------------------------------------------- couture avec le Filtre */

/** Le contexte de conversion d'un Rang vers le moteur de filtre (#1656) : sa lettre et sa liste. */
export interface ContexteConversionRang {
  lettre: string
  liste: ListeConditionsCahier
}

/**
 * Le test d'une Condition de la liste en entrée du moteur de Filtre de
 * population : Attribut → référence + « dans », Valeur → Cellule + seuil,
 * Rang → prédicat Rang résolu par le registre (incomplet = libre, inerte).
 * Une Condition de niveau n'a pas d'équivalent en population (toutes les
 * lignes d'une figure partagent un niveau) : null, jamais un prédicat inventé.
 * Un Rang sans `contexte` (lettre + liste) ne peut pas être converti : null.
 */
export function entreeFiltreDepuisTest(
  test: ConditionRegleStockee,
  contexte?: ContexteConversionRang,
): FiltreConditionEntree | null {
  // Même conversion que l'évaluation des Règles (`predicatAttribut`/`predicatValeur`
  // du registre, libre compris) : une seule couture test → prédicat du moteur.
  if (test.kind === 'attribut') {
    const predicat = predicatAttribut(test)
    return { source: predicat.source, condition: predicat.condition }
  }
  if (test.kind === 'valeur') {
    const predicat = predicatValeur(test)
    return {
      source: predicat.source,
      condition: predicat.condition,
      ...(predicat.libre ? { libre: true } : {}),
    }
  }
  if (test.kind === 'territoire') {
    // Même conversion que l'évaluation des Règles (`predicatTerritoire` du
    // registre) : une seule couture test → prédicat du moteur.
    const predicat = predicatTerritoire(test)
    return { source: predicat.source, condition: predicat.condition }
  }
  if (test.kind === 'rang') {
    if (!contexte) return null
    const incomplet = motifIncompletRang(test, contexte.liste, contexte.lettre) !== null
    return {
      source: {
        kind: 'rang', rang: test, lettre: contexte.lettre,
        niveau: test.niveauMesure, liste: contexte.liste,
      },
      // Le seuil factice n'est jamais lu : la branche Rang du moteur juge le
      // Rang lui-même ; `libre` (incomplet) le rend inerte comme une Valeur libre.
      condition: { kind: 'au-moins', valeur: 0 },
      ...(incomplet ? { libre: true } : {}),
    }
  }
  return null
}

/**
 * L'inverse, pour créer une Condition de la liste depuis le sélecteur de
 * variable partagé : référence + « dans » → Attribut, Cellule + seuil →
 * Valeur. Les autres combinaisons n'existent pas dans les éditeurs : null.
 */
export function testDepuisEntreeFiltre(entree: FiltreConditionEntree): ConditionRegleStockee | null {
  if (entree.source.kind === 'rang') return entree.source.rang
  if (entree.source.kind === 'territoire') {
    if (entree.condition.kind !== 'dans') return null
    const territoires: Array<{ type: (typeof TYPES_TERRITOIRE)[number]; territoire: string }> = []
    for (const cle of entree.condition.valeurs) {
      const separateur = cle.indexOf(':')
      const type = separateur > 0 ? cle.slice(0, separateur) : ''
      const id = separateur > 0 ? cle.slice(separateur + 1) : ''
      if (!(TYPES_TERRITOIRE as readonly string[]).includes(type) || !id) return null
      territoires.push({ type: type as (typeof TYPES_TERRITOIRE)[number], territoire: id })
    }
    return { kind: 'territoire', territoires }
  }
  if (entree.source.kind === 'reference') {
    if (entree.condition.kind !== 'dans') return null
    return {
      kind: 'attribut',
      attribut: entree.source.attribut,
      niveauMesure: entree.source.niveau,
      valeurs: [...entree.condition.valeurs],
    }
  }
  if (entree.condition.kind === 'dans') return null
  return {
    kind: 'valeur',
    cellule: entree.source.cellule,
    niveauMesure: entree.source.niveau,
    condition: entree.condition,
    ...(entree.libre ? { libre: true } : {}),
  }
}

export interface ResultatResolutionFiltreListe {
  /** Le filtre résolu pour le moteur de figure (conditions référencées seulement). */
  filtre: FiltreSpecData
  erreur: { message: string; position: number } | null
}

/**
 * Résout le texte d'expression d'un filtre (ou d'un segment) sur la liste
 * du Cahier : vide = aucune restriction ; lettre inconnue ou Condition de
 * niveau = erreur nommée, jamais un filtre élargi en silence. Le filtre
 * rendu ne porte que les Conditions référencées convertibles — les
 * lectures et effets du moteur ne voient que ce que l'expression nomme.
 */
export function resoudreFiltreDepuisListe(
  expression: string | null | undefined,
  liste: ListeConditionsCahier,
): ResultatResolutionFiltreListe {
  const texte = expression ?? ''
  if (!texte.trim()) {
    return { filtre: { conditions: {}, expression: '', auto: true }, erreur: null }
  }
  const referencees = lettresReferenceesExpression(texte)
  for (const lettre of referencees) {
    const test = liste.entrees[lettre]?.condition
    // Une Condition Territoire nommée sans aucun territoire choisi (#1665) :
    // erreur nommée plutôt qu'un filtre inerte — sans territoire, elle ne se
    // stocke pas, et le dialogue bloque Valider sur cette erreur.
    if (test?.kind === 'territoire' && (!Array.isArray(test.territoires) || test.territoires.length === 0)) {
      return {
        filtre: { conditions: {}, expression: texte, auto: false },
        erreur: {
          message: territoireManquantLabel([lettre]),
          position: Math.max(0, texte.toUpperCase().indexOf(lettre)),
        },
      }
    }
  }
  for (const lettre of referencees) {
    if (liste.entrees[lettre]?.condition.kind === 'niveau') {
      return {
        filtre: { conditions: {}, expression: texte, auto: false, refus: 'niveau' },
        erreur: {
          message: FIGURE_FILTRE_CONDITION_NIVEAU_TEXT,
          position: Math.max(0, texte.toUpperCase().indexOf(lettre)),
        },
      }
    }
  }
  const conditions: Record<string, FiltreConditionEntree> = {}
  for (const lettre of referencees) {
    const entree = liste.entrees[lettre]
    if (!entree) continue
    const converted = entreeFiltreDepuisTest(entree.condition, { lettre, liste })
    if (converted) conditions[lettre] = converted
  }
  const resolu = parserExpressionFiltre(texte, conditions, { exigerToutesLesLettres: false })
  // La cause se décide ICI, une seule fois : une lettre que la liste ne
  // définit pas prime sur une expression illisible (dans les deux cas l'auteur
  // ouvre le filtre, mais le premier message nomme le vrai manque).
  const refus: GenreRefusFiltre | undefined = referencees.some((lettre) => !conditions[lettre])
    ? 'lettre-absente'
    : resolu.ok ? undefined : 'illisible'
  const filtre: FiltreSpecData = { conditions, expression: texte, auto: false, ...(refus ? { refus } : {}) }
  return { filtre, erreur: resolu.ok ? null : resolu.erreur }
}

/* ---------------------------------------------- spec stockée ⇔ résolue */

/**
 * Le texte stocké d'un filtre résolu : l'expression verbatim, ou — en mode
 * automatique (forme d'édition interne) — l'expression suivie des lettres.
 * Vide = absent : aucune restriction ne s'écrit jamais.
 */
export function expressionDepuisFiltreResolu(filtre: FiltreSpecData | undefined): string | undefined {
  if (!filtre) return undefined
  const texte = filtre.auto ? expressionAutomatique(filtre.conditions) : (filtre.expression ?? '')
  return texte.trim() ? texte : undefined
}

/**
 * La spec du moteur depuis la spec stockée (#1654) : chaque expression —
 * figure, segments de Barres, parts d'Anneau — résolue sur la liste du
 * Cahier. C'est l'UNIQUE couture lecture ; l'inverse est ci-dessous.
 */
export function resoudreSpecFigure(
  spec: CahierFigureSpec,
  liste: ListeConditionsCahier,
): CahierFigureSpecResolu {
  const { filtre: _f, bars, anneau, ...reste } = spec
  void _f
  const resolu: CahierFigureSpecResolu = { ...reste }
  if (spec.filtre?.trim()) resolu.filtre = resoudreFiltreDepuisListe(spec.filtre, liste).filtre
  if (bars) resolu.bars = resoudrePartBarres(bars, liste)
  if (anneau) resolu.anneau = resoudrePartAnneau(anneau, liste)
  return resolu
}

/** La part Barres résolue depuis sa forme stockée (segments au filtre résolu). */
export function resoudrePartBarres(
  bars: import('../figure/barres/types').FigureBarsSpec,
  liste: ListeConditionsCahier,
): import('../figure/barres/types').FigureBarsSpecResolu {
  return {
    ...bars,
    bars: groupesDesBarres(bars).map((groupe) => ({
      ...groupe,
      barres: groupe.barres.map((barre) => ({
        ...barre,
        segments: barre.segments.map((segment) => {
          const { filtre: texte, ...sansFiltre } = segment
          return texte?.trim()
            ? { ...sansFiltre, filtre: resoudreFiltreDepuisListe(texte, liste).filtre }
            : sansFiltre
        }),
      })),
    })),
  }
}

/** La part Anneau résolue depuis sa forme stockée (parts au filtre résolu). */
export function resoudrePartAnneau(
  anneau: NonNullable<CahierFigureSpec['anneau']>,
  liste: ListeConditionsCahier,
): NonNullable<CahierFigureSpecResolu['anneau']> {
  return {
    ...anneau,
    groupes: anneau.groupes.map((groupe) => ({
      ...groupe,
      rings: groupe.rings.map((ring) => ({
        ...ring,
        parts: ring.parts.map((part) => {
          const { filtre: texte, ...sansFiltre } = part
          return texte?.trim()
            ? { ...sansFiltre, filtre: resoudreFiltreDepuisListe(texte, liste).filtre }
            : sansFiltre
        }),
      })),
    })),
  }
}

/**
 * La forme stockée d'une spec résolue AVEC sa liste de Conditions : l'inverse
 * de `resoudreSpecFigure` pour qui n'a que la forme résolue en main
 * (fixtures). Chaque entrée de filtre résolu redevient une Condition de la
 * liste ; deux entrées de MÊME lettre mais de tests différents (lettres
 * locales de l'ancien format) sont renumérotées — la seconde reçoit une
 * lettre neuve et les expressions sont réécrites en conséquence, jamais
 * fusionnées en silence.
 */
export function specStockeeAvecListeDepuisResolue(spec: CahierFigureSpecResolu): {
  spec: CahierFigureSpec
  liste: ListeConditionsCahier
} {
  const entrees: Record<string, ConditionRegleEntree> = {}
  const lettresParTest = new Map<string, string>()
  let allouees = 0
  const convertir = (filtre: FiltreSpecData | undefined): string | undefined => {
    if (!filtre || !Object.keys(filtre.conditions).length) return undefined
    const correspondance = new Map<string, string>()
    for (const lettre of Object.keys(filtre.conditions).sort((a, b) => indiceLettre(a) - indiceLettre(b))) {
      const test = testDepuisEntreeFiltre(filtre.conditions[lettre]!)
      if (!test) continue
      const cle = `${lettre}|${JSON.stringify(test)}`
      let nouvelle = lettresParTest.get(cle)
      if (!nouvelle) {
        nouvelle = lettrePourIndice(allouees)
        allouees += 1
        lettresParTest.set(cle, nouvelle)
        entrees[nouvelle] = { condition: test }
      }
      correspondance.set(lettre, nouvelle)
    }
    if (!correspondance.size) return undefined
    const texte = filtre.auto ? expressionAutomatique(filtre.conditions) : (filtre.expression ?? '')
    return renommerLettresExpression(texte, correspondance)
  }
  // L'unique marche résolu → stocké (#1654 revue) : chaque filtre (figure,
  // segments, parts) passe par `convertir` ci-dessus.
  const { filtre: _filtreResolu, bars: barsResolus, anneau: anneauResolu, ...reste } = spec
  void _filtreResolu
  const stockee: CahierFigureSpec = { ...reste }
  const filtreFigure = convertir(spec.filtre)
  if (filtreFigure !== undefined) stockee.filtre = filtreFigure
  if (barsResolus) {
    stockee.bars = {
      ...barsResolus,
      bars: barsResolus.bars.map((groupe) => ({
        ...groupe,
        barres: groupe.barres.map((barre) => ({
          ...barre,
          segments: barre.segments.map((segment) => {
            const { filtre: _avant, ...sansFiltre } = segment
            void _avant
            const texte = convertir(segment.filtre)
            return texte !== undefined ? { ...sansFiltre, filtre: texte } : sansFiltre
          }),
        })),
      })),
    }
  }
  if (anneauResolu) {
    stockee.anneau = {
      ...anneauResolu,
      groupes: anneauResolu.groupes.map((groupe) => ({
        ...groupe,
        rings: groupe.rings.map((ring) => ({
          ...ring,
          parts: ring.parts.map((part) => {
            const { filtre: _avant, ...sansFiltre } = part
            void _avant
            const texte = convertir(part.filtre)
            return texte !== undefined ? { ...sansFiltre, filtre: texte } : sansFiltre
          }),
        })),
      })),
    }
  }
  return { spec: stockee, liste: { entrees, allouees } }
}

/* ------------------------------------------- copie de figure / collage */

/** Les expressions d'une spec stockée (figure, segments, parts), dans l'ordre. */
export function expressionsDuneSpec(spec: CahierFigureSpec): string[] {
  const out: string[] = []
  if (spec.filtre?.trim()) out.push(spec.filtre)
  if (spec.bars) {
    for (const groupe of groupesDesBarres(spec.bars)) {
      for (const barre of groupe.barres) {
        for (const segment of barre.segments) {
          if (segment.filtre?.trim()) out.push(segment.filtre)
        }
      }
    }
  }
  for (const groupe of spec.anneau?.groupes ?? []) {
    for (const ring of groupe.rings) {
      for (const part of ring.parts) {
        if (part.filtre?.trim()) out.push(part.filtre)
      }
    }
  }
  return out
}

/** Réécrit chaque expression d'une spec stockée par la correspondance de lettres (une passe, `renommerLettresExpression`). */
export function renommerSpecFigure(
  spec: CahierFigureSpec,
  correspondance: ReadonlyMap<string, string>,
): CahierFigureSpec {
  if (!correspondance.size) return spec
  const renommer = (texte: string | undefined): string | undefined =>
    (texte?.trim() ? renommerLettresExpression(texte, correspondance) : texte)
  const next: CahierFigureSpec = { ...spec }
  if (spec.filtre?.trim()) next.filtre = renommer(spec.filtre)
  if (spec.bars) {
    next.bars = {
      ...spec.bars,
      bars: groupesDesBarres(spec.bars).map((groupe) => ({
        ...groupe,
        barres: groupe.barres.map((barre) => ({
          ...barre,
          segments: barre.segments.map((segment) => (segment.filtre?.trim()
            ? { ...segment, filtre: renommer(segment.filtre) }
            : segment)),
        })),
      })),
    }
  }
  if (spec.anneau) {
    next.anneau = {
      ...spec.anneau,
      groupes: spec.anneau.groupes.map((groupe) => ({
        ...groupe,
        rings: groupe.rings.map((ring) => ({
          ...ring,
          parts: ring.parts.map((part) => (part.filtre?.trim()
            ? { ...part, filtre: renommer(part.filtre) }
            : part)),
        })),
      })),
    }
  }
  return next
}

/** Ce que le presse-papiers porte pour une figure copiée (#1654 revue) : l'identité du Cahier source et ses Conditions référencées. */
export interface RefConditionsCopiees {
  cahierId: string
  entrees: Record<string, ConditionRegleEntree>
}

/** La forme canonique d'une valeur JSON (clés triées, jamais l'ordre d'écriture). */
function canonique(valeur: unknown): string {
  if (Array.isArray(valeur)) return `[${valeur.map(canonique).join(',')}]`
  if (valeur && typeof valeur === 'object') {
    return `{${Object.entries(valeur)
      .sort(([x], [y]) => (x < y ? -1 : 1))
      .map(([cle, v]) => `${JSON.stringify(cle)}:${canonique(v)}`)
      .join(',')}}`
  }
  return JSON.stringify(valeur) ?? 'null'
}

/** Égalité structurelle de deux entrées. */
function entreeEgale(a: ConditionRegleEntree, b: ConditionRegleEntree): boolean {
  return canonique(a) === canonique(b)
}

/**
 * Importe dans `cible` les Conditions référencées par `expressions`, depuis la
 * copie d'une figure d'un autre (ou du même) Cahier (#1654 revue) : une lettre
 * de la cible au contenu IDENTIQUE est gardée telle quelle ; sinon la Condition
 * source rejoint la liste sous une nouvelle lettre permanente et la
 * correspondance dit comment réécrire — jamais de réattribution silencieuse à
 * une autre Condition de même lettre, jamais d'élargissement (une lettre sans
 * entrée source reste lettre morte, l'erreur de résolution la nommera).
 *
 * Un collage de plusieurs figures est UNE passe : `dejaImportees` (lettre
 * source + contenu → lettre cible) est partagée entre les appels, si bien que
 * deux figures qui nomment la même Condition source partagent UNE lettre cible.
 */
export function importerConditionsReferences(
  cible: ListeConditionsCahier,
  source: RefConditionsCopiees,
  expressions: readonly string[],
  dejaImportees: Map<string, string> = new Map(),
): { liste: ListeConditionsCahier; correspondance: Map<string, string>; importe: boolean } {
  let liste = cible
  const correspondance = new Map<string, string>()
  const dejaVues = new Set<string>()
  for (const expression of expressions) {
    for (const lettre of lettresReferenceesExpression(expression)) {
      if (dejaVues.has(lettre)) continue
      dejaVues.add(lettre)
      const entreeSource = source.entrees[lettre]
      if (!entreeSource) continue
      const entreeCible = liste.entrees[lettre]
      if (entreeCible && entreeEgale(entreeCible, entreeSource)) continue
      const cle = `${lettre}|${canonique(entreeSource)}`
      const importee = dejaImportees.get(cle)
      if (importee) {
        correspondance.set(lettre, importee)
        continue
      }
      const ajout = ajouterCondition(liste, entreeSource.condition, entreeSource.nom)
      liste = ajout.liste
      dejaImportees.set(cle, ajout.lettre)
      correspondance.set(lettre, ajout.lettre)
    }
  }
  return { liste, correspondance, importe: correspondance.size > 0 }
}

/* ------------------------------------------------------------ utilisations */

/**
 * Un usage d'une lettre (#1654 revue) : sa portée dans le Cahier (`clef` —
 * figure `${pageId}:${figureId}`, segment/part dessous, Règle
 * `${pageId}:regle`) et son libellé lecteur. La clef permet aux éditeurs
 * d'écarter l'usage stocké de la portée en cours d'édition, que le
 * brouillon remplace — le reste compte tel quel.
 */
export interface UtilisationCondition {
  clef: string
  libelle: string
}

/** Une expression nommée du Cahier (figure, segment ou Règle de Page), pour « utilisée par… ». */
export interface SourceUtilisationCondition {
  clef: string
  libelle: string
  expression: string
}

/**
 * Les utilisations de chaque lettre : lettre → usages des expressions qui la
 * nomment (sans doublon de portée, dans l'ordre des sources). Sert au refus
 * de suppression et au « utilisée par… » des éditeurs — une seule loi.
 */
export function utilisationsParLettre(
  sources: readonly SourceUtilisationCondition[],
): Record<string, UtilisationCondition[]> {
  const out: Record<string, UtilisationCondition[]> = {}
  for (const source of sources) {
    for (const lettre of lettresReferenceesExpression(source.expression)) {
      ajouterUsage(out, lettre, { clef: source.clef, libelle: source.libelle })
    }
  }
  return out
}

/** Pose un usage sous sa lettre, sans doublon de portée ni de libellé. */
function ajouterUsage(out: Record<string, UtilisationCondition[]>, lettre: string, usage: UtilisationCondition): void {
  const usages = out[lettre] ?? []
  if (!usages.some((u) => u.clef === usage.clef && u.libelle === usage.libelle)) usages.push(usage)
  out[lettre] = usages
}

/**
 * Les usages que voit l'éditeur d'UNE portée en cours d'édition (#1654
 * revue 2) : les usages enregistrés de toutes les portées SAUF la sienne
 * (`clefPortee` et ses sous-portées — son brouillon la remplace, l'éditeur
 * compte son expression courante), PLUS les brouillons de sous-portées de la
 * session (`brouillons`, mêmes sources que le Cahier), qui comptent comme des
 * usages à part entière — groupés par la même loi, `utilisationsParLettre`.
 */
export function utilisationsHorsPortee(
  enregistrees: Readonly<Record<string, readonly UtilisationCondition[]>>,
  clefPortee: string | undefined,
  brouillons: readonly SourceUtilisationCondition[],
): Record<string, UtilisationCondition[]> {
  const out: Record<string, UtilisationCondition[]> = {}
  for (const [lettre, usages] of Object.entries(enregistrees)) {
    for (const usage of usages) {
      if (clefPortee && (usage.clef === clefPortee || usage.clef.startsWith(`${clefPortee}:`))) continue
      ajouterUsage(out, lettre, usage)
    }
  }
  for (const [lettre, usages] of Object.entries(utilisationsParLettre(brouillons))) {
    for (const usage of usages) ajouterUsage(out, lettre, usage)
  }
  return out
}
