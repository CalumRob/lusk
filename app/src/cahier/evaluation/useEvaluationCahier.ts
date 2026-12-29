/**
 * L'Évaluation du Cahier (#1653, ADR-0060 décisions 7–8) : UNE session par
 * (Cahier, territoire, mode quand il compte), qui tient l'état de chaque fait
 * nécessaire — Cellules des figures (via l'interface `lectures()` des marques,
 * inchangée) et des Règles de Page, référence territoriale, découverte,
 * contours par niveau — avec un état explicite par fait : en cours, lu, échec.
 *
 * Les plans se dérivent de l'état : un fait demandé sans état est lu ; un fait
 * en cours ou lu n'est jamais relu ; un fait en échec ne repart qu'au
 * « Réessayer » de l'utilisateur. Aucun compteur de version, aucune signature
 * de plan dans les vues : la dérivation lit les sources réactives et l'état.
 * Un changement de Cahier, de territoire ou de mode ouvre une nouvelle
 * génération — les réponses tardives de l'ancienne sont ignorées, jamais
 * fusionnées. « En attente » a une seule définition (`pageEnAttente`, via
 * `pageRegleEnAttente`), consommée par le sommaire, la pagination, l'Aperçu,
 * Modifier et le Cahier publié : tant qu'un fait nécessaire n'est ni lu ni en
 * échec, rien de ce qui en dépend n'est décidé.
 */
import { computed, onUnmounted, ref, watch, watchEffect, type ComputedRef, type Ref } from 'vue'

import { planifierLecturesCritiques } from '@/atelier/acquisition'
import { cohortKey, planifierLecturesFigures } from '@/atelier/figureReadPlan'
import { acquireCelluleRefs, planCelluleRefs, type CelluleRefRead } from '@/cellules'
import type { AdmittedCohort } from '@/cellules'
import { pageFigures, type Cahier, type CahierPage } from '@/cahier/cahier'
import {
  FIGURE_REFERENCE_INDISPONIBLE_TEXT, FIGURE_RECHERCHE_INDISPONIBLE_TEXT,
  FIGURE_VALEURS_INDISPONIBLES_TEXT,
} from '@/cahier/content'
import { decouverteDepuisCatalogue, territoiresDepuisReference } from '@/contenu/decouverteV2'
import { catalogue as chargerCatalogueV2, reference as chargerReferenceV2 } from '@/donnees'
import type { FigureDiscoveryResource } from '@/cahier/figure/discovery'
import type { FigureCell, FigureLevel } from '@/cahier/figure/types'
import { chargerContours, type NiveauContour } from '@/geo/chargerMasques'
import type { CollectionMasque } from '@/geo/types'
import type { Territoire } from '@/payload/types'
import { pageRegleEnAttente } from '@/cahier/regles/visibilitePage'

export type { NiveauContour }

/** L'état explicite d'un fait de l'Évaluation (#1653). */
export type EtatFait = 'en-cours' | 'lu' | 'echec'

/** L'état d'un contour de niveau : lu avec sa collection (null = niveau absent). */
export interface EtatContour {
  etat: EtatFait
  valeur?: CollectionMasque | null
}

export interface SourcesEvaluationCahier {
  cahier: () => Cahier | null
  territoire: () => Territoire | null
  /** Le mode fait partie de l'identité quand il change le plan ; absent = inchangé. */
  mode?: () => string
  /**
   * La Page critique (#1544) : ses Figures partent d'emblée avec les Règles de
   * toutes les Pages ; les Figures des autres Pages suivent, une fois les
   * critiques réglées. Absent = toutes les Pages sont critiques (Cahier publié).
   */
  pageCritique?: () => string | null
  chargerReference?: () => Promise<Territoire[]>
  chargerCatalogue?: () => Promise<FigureDiscoveryResource[]>
  lireCellules?: (reads: readonly CelluleRefRead[], signal: AbortSignal) => Promise<AdmittedCohort[]>
  chargerContour?: (niveau: NiveauContour) => Promise<CollectionMasque | null>
}

export interface EvaluationCahier {
  reference: Ref<Territoire[] | null>
  discovery: Ref<FigureDiscoveryResource[] | null>
  cohorts: ComputedRef<AdmittedCohort[]>
  catalogueEnChargement: ComputedRef<boolean>
  erreurCatalogue: ComputedRef<string | null>
  erreurReference: ComputedRef<string | null>
  /** Vrai tant qu'un fait du plan (hors brouillon) n'est ni lu ni en échec. */
  enAttente: ComputedRef<boolean>
  /** Le message d'échec du plan, nommé ; null sans échec réglé. */
  erreurLectures: ComputedRef<string | null>
  brouillonEnChargement: ComputedRef<boolean>
  brouillonErreur: ComputedRef<string | null>
  /** LA définition de « en attente » d'une Page à Règle (#1653, #1645). */
  pageEnAttente: (page: CahierPage) => boolean
  etatCellule: (cell: FigureCell, level: FigureLevel) => EtatFait | undefined
  /** Lectures supplémentaires (brouillon du panneau) : même état, même génération. */
  demanderLectures: (reads: readonly CelluleRefRead[]) => Promise<void>
  demanderContour: (niveau: NiveauContour) => void
  etatContour: (niveau: NiveauContour) => EtatContour | undefined
  contours: Ref<ReadonlyMap<NiveauContour, EtatContour>>
  assurerReference: () => Promise<void>
  assurerCatalogue: () => Promise<void>
  /** Le seul nouvel essai, sur action de l'utilisateur (« Réessayer »). */
  reessayer: () => void
}

type EtatPrerequis = 'absent' | EtatFait

interface EtatCelluleInterne {
  etat: EtatFait
  cohorte?: AdmittedCohort
}

export function useEvaluationCahier(sources: SourcesEvaluationCahier): EvaluationCahier {
  const chargerReference = sources.chargerReference
    ?? (async () => territoiresDepuisReference(await chargerReferenceV2()))
  const chargerCatalogue = sources.chargerCatalogue
    ?? (async () => decouverteDepuisCatalogue(await chargerCatalogueV2()))
  const lireCellules = sources.lireCellules
    ?? ((reads: readonly CelluleRefRead[], signal: AbortSignal) => acquireCelluleRefs(reads, { signal }))
  const chargerContour = sources.chargerContour ?? ((niveau: NiveauContour) => chargerContours(niveau))

  const reference = ref<Territoire[] | null>(null)
  const discovery = ref<FigureDiscoveryResource[] | null>(null)
  const etatReference = ref<EtatPrerequis>('absent')
  const etatCatalogue = ref<EtatPrerequis>('absent')
  const cellules = ref<Map<string, EtatCelluleInterne>>(new Map())
  /** Les lectures de brouillon demandées (`demanderLectures`), par clé de cohorte. */
  const brouillon = ref<Map<string, CelluleRefRead>>(new Map())
  const contours = ref<ReadonlyMap<NiveauContour, EtatContour>>(new Map())

  let generation = 0
  let detruit = false
  let promesseReference: Promise<void> | null = null
  let promesseCatalogue: Promise<void> | null = null
  const controleurs = new Set<AbortController>()
  const enVol = new Map<string, Promise<void>>()

  /* ---------------------------------------------------------- génération */

  const identite = computed(() => {
    const cahier = sources.cahier()
    if (!cahier) return 'aucun-cahier'
    const territoire = sources.territoire()
    const cleTerritoire = territoire ? `${territoire.type}:${territoire.territoire}` : 'sans-territoire'
    return `${cahier.id}|${cleTerritoire}|${sources.mode?.() ?? ''}`
  })

  watch(identite, () => {
    generation += 1
    for (const controleur of controleurs) controleur.abort()
    controleurs.clear()
    enVol.clear()
    cellules.value = new Map()
    brouillon.value = new Map()
  })

  onUnmounted(() => {
    detruit = true
    for (const controleur of controleurs) controleur.abort()
    controleurs.clear()
  })

  /* ---------------------------------------------------------- prérequis */

  function assurerReference(): Promise<void> {
    if (etatReference.value === 'lu' || etatReference.value === 'echec') return Promise.resolve()
    if (promesseReference) return promesseReference
    etatReference.value = 'en-cours'
    promesseReference = chargerReference()
      .then((lue) => { if (!detruit) { reference.value = lue; etatReference.value = 'lu' } })
      .catch(() => { if (!detruit) etatReference.value = 'echec' })
      .finally(() => { promesseReference = null })
    return promesseReference
  }

  function assurerCatalogue(): Promise<void> {
    if (etatCatalogue.value === 'lu' || etatCatalogue.value === 'echec') return Promise.resolve()
    if (promesseCatalogue) return promesseCatalogue
    etatCatalogue.value = 'en-cours'
    promesseCatalogue = chargerCatalogue()
      .then((lu) => { if (!detruit) { discovery.value = lu; etatCatalogue.value = 'lu' } })
      .catch(() => { if (!detruit) etatCatalogue.value = 'echec' })
      .finally(() => { promesseCatalogue = null })
    return promesseCatalogue
  }

  /* ---------------------------------------------------------- plan dérivé */

  /**
   * Le plan critique dérivé (#1544 conservé dans la session) : Figures de la
   * Page critique (toutes sans `pageCritique`) + Règles de toutes les Pages,
   * par l'unique planificateur (`planifierLecturesCritiques`). Les Figures des
   * autres Pages sont le plan suivant, lancé quand les critiques sont réglées.
   */
  const demandesCritiques = (avecBrouillon: readonly CelluleRefRead[]): CelluleRefRead[] => {
    const cahier = sources.cahier()
    if (!cahier) return []
    const niveau = sources.territoire()?.type ?? null
    const { missing } = planifierLecturesCritiques(
      cahier.pages, sources.pageCritique?.() ?? null, [], niveau, discovery.value ?? undefined, avecBrouillon,
    )
    return planCelluleRefs(missing).map((demande) => ({
      cell: demande.cell, level: demande.level, scope: demande.scope,
    }))
  }

  const demandesCritiquesHorsBrouillon = computed<CelluleRefRead[]>(() => demandesCritiques([]))

  const demandesAutresPages = computed<CelluleRefRead[]>(() => {
    const cahier = sources.cahier()
    const critiqueId = sources.pageCritique?.() ?? null
    if (!cahier || critiqueId === null || !discovery.value) return []
    const niveau = sources.territoire()?.type ?? null
    const autres = cahier.pages.filter((page) => page.id !== critiqueId).flatMap(pageFigures)
    return planifierLecturesFigures(autres, [], niveau, discovery.value).missing
  })

  const cleDe = (read: CelluleRefRead): string => cohortKey(read.cell, read.level)

  function fixerCellules(entrees: Array<readonly [string, EtatCelluleInterne]>): void {
    const suivant = new Map(cellules.value)
    for (const [cle, etat] of entrees) suivant.set(cle, etat)
    cellules.value = suivant
  }

  function lancerManquantes(demandes: readonly CelluleRefRead[]): void {
    if (detruit || !demandes.length) return
    const manquantes = demandes.filter((demande) => !cellules.value.has(cleDe(demande)))
    if (!manquantes.length) return
    fixerCellules(manquantes.map((demande) => [cleDe(demande), { etat: 'en-cours' }] as const))
    const controleur = new AbortController()
    controleurs.add(controleur)
    const generationAuLancement = generation
    const promesse = lireCellules(manquantes, controleur.signal)
      .then((lues) => {
        if (detruit || generationAuLancement !== generation) return
        const parCle = new Map(lues.map((cohorte) => [cohortKey(cohorte.cell, cohorte.level), cohorte]))
        fixerCellules(manquantes.map((demande) => {
          const cle = cleDe(demande)
          const cohorte = parCle.get(cle)
          return [cle, cohorte ? { etat: 'lu', cohorte } : { etat: 'lu' }] as const
        }))
      })
      .catch(() => {
        if (detruit || generationAuLancement !== generation) return
        fixerCellules(manquantes.map((demande) => [cleDe(demande), { etat: 'echec' }] as const))
      })
      .finally(() => {
        controleurs.delete(controleur)
        for (const demande of manquantes) {
          if (enVol.get(cleDe(demande)) === promesse) enVol.delete(cleDe(demande))
        }
      })
    for (const demande of manquantes) enVol.set(cleDe(demande), promesse)
  }

  /**
   * La dérivation du plan : prérequis lancés quand le Cahier a des Figures ou
   * des Règles ; lectures lancées — une fois, dédupliquées contre l'état —
   * quand la découverte (qui borne les lectures des marques) est lue. Un fait
   * en échec n'y est jamais relancé : seul `reessayer` l'y rend.
   */
  watchEffect(() => {
    if (detruit) return
    const cahier = sources.cahier()
    if (!cahier) return
    const aFigures = cahier.pages.some((page) => pageFigures(page).length > 0)
    const aRegles = cahier.pages.some((page) => page.regle)
    if (aFigures || aRegles || brouillon.value.size > 0) {
      void assurerReference()
      void assurerCatalogue()
    }
    if (etatCatalogue.value !== 'lu') return
    const critiques = demandesCritiques([...brouillon.value.values()])
    lancerManquantes(critiques)
    // Les autres Pages suivent quand les critiques sont réglées (lu ou échec) :
    // dérivé de l'état des faits, jamais d'un compteur ni d'un délai.
    const critiquesReglees = critiques.every((demande) => {
      const etat = cellules.value.get(cleDe(demande))?.etat
      return etat === 'lu' || etat === 'echec'
    })
    if (critiquesReglees) lancerManquantes(demandesAutresPages.value)
  })

  /* ---------------------------------------------------------- états lus */

  const cohorts = computed<AdmittedCohort[]>(() =>
    [...cellules.value.values()]
      .filter((etat) => etat.etat === 'lu' && etat.cohorte)
      .map((etat) => etat.cohorte!),
  )

  const enAttente = computed<boolean>(() => {
    const cahier = sources.cahier()
    if (!cahier) return false
    const aFigures = cahier.pages.some((page) => pageFigures(page).length > 0)
    const aRegles = cahier.pages.some((page) => page.regle)
    if (aFigures || aRegles) {
      if (etatReference.value === 'en-cours' || etatCatalogue.value === 'en-cours') return true
      if (etatCatalogue.value === 'absent' || etatReference.value === 'absent') return true
    }
    return demandesCritiquesHorsBrouillon.value.some((demande) => {
      const etat = cellules.value.get(cleDe(demande))
      return !etat || etat.etat === 'en-cours'
    })
  })

  const erreurCatalogue = computed(() => (etatCatalogue.value === 'echec' ? FIGURE_RECHERCHE_INDISPONIBLE_TEXT : null))
  const erreurReference = computed(() => (etatReference.value === 'echec' ? FIGURE_REFERENCE_INDISPONIBLE_TEXT : null))

  const erreurLectures = computed<string | null>(() => {
    if (etatReference.value === 'echec') return FIGURE_REFERENCE_INDISPONIBLE_TEXT
    if (etatCatalogue.value === 'echec') return FIGURE_RECHERCHE_INDISPONIBLE_TEXT
    const enEchec = demandesCritiquesHorsBrouillon.value.some((demande) => cellules.value.get(cleDe(demande))?.etat === 'echec')
    return enEchec ? FIGURE_VALEURS_INDISPONIBLES_TEXT : null
  })

  const brouillonEnChargement = computed(() =>
    etatCatalogue.value !== 'echec'
    && [...brouillon.value.keys()].some((cle) => {
      const etat = cellules.value.get(cle)
      return !etat || etat.etat === 'en-cours'
    }),
  )

  const brouillonErreur = computed<string | null>(() => {
    const enEchec = [...brouillon.value.keys()].some((cle) => cellules.value.get(cle)?.etat === 'echec')
    // Catalogue en échec : les lectures du brouillon ne peuvent pas partir —
    // l'échec est réglé et nommé ici aussi, jamais un « en cours » bloqué.
    const bloqueParCatalogue = etatCatalogue.value === 'echec' && brouillon.value.size > 0
    return enEchec || bloqueParCatalogue ? FIGURE_VALEURS_INDISPONIBLES_TEXT : null
  })

  function etatCellule(cell: FigureCell, level: FigureLevel): EtatFait | undefined {
    return cellules.value.get(cohortKey(cell, level))?.etat
  }

  function celluleReglee(cell: FigureCell, level: FigureLevel): boolean {
    const etat = etatCellule(cell, level)
    return etat === 'lu' || etat === 'echec'
  }

  function pageEnAttente(page: CahierPage): boolean {
    if (!sources.territoire()) return false
    return pageRegleEnAttente(page, {
      referenceReglee: etatReference.value === 'lu' || etatReference.value === 'echec',
      celluleReglee,
    })
  }

  /* ---------------------------------------------------------- demandes */

  function attendreReglement(cles: readonly string[]): Promise<void> {
    const reglees = () => cles.every((cle) => {
      const etat = cellules.value.get(cle)?.etat
      return etat === 'lu' || etat === 'echec'
    })
    if (reglees()) return Promise.resolve()
    const generationAuLancement = generation
    return new Promise<void>((resolve) => {
      const stop = watch([cellules, etatCatalogue], () => {
        if (generationAuLancement !== generation || reglees() || etatCatalogue.value === 'echec') { stop(); resolve() }
      })
    })
  }

  function demanderLectures(reads: readonly CelluleRefRead[]): Promise<void> {
    if (detruit || !reads.length) return Promise.resolve()
    void assurerReference()
    void assurerCatalogue()
    const suivant = new Map(brouillon.value)
    for (const read of reads) suivant.set(cleDe(read), read)
    brouillon.value = suivant
    if (etatCatalogue.value === 'lu') lancerManquantes(reads)
    return attendreReglement(reads.map(cleDe))
  }

  function demanderContour(niveau: NiveauContour): void {
    if (detruit || contours.value.has(niveau)) return
    const suivant = new Map(contours.value)
    suivant.set(niveau, { etat: 'en-cours' })
    contours.value = suivant
    chargerContour(niveau)
      .then((valeur) => {
        if (detruit) return
        const apres = new Map(contours.value)
        apres.set(niveau, { etat: 'lu', valeur })
        contours.value = apres
      })
      .catch(() => {
        if (detruit) return
        const apres = new Map(contours.value)
        apres.set(niveau, { etat: 'echec' })
        contours.value = apres
      })
  }

  function etatContour(niveau: NiveauContour): EtatContour | undefined {
    return contours.value.get(niveau)
  }

  function reessayer(): void {
    if (detruit) return
    if (etatReference.value === 'echec') etatReference.value = 'absent'
    if (etatCatalogue.value === 'echec') etatCatalogue.value = 'absent'
    const suivant = new Map(cellules.value)
    for (const [cle, etat] of suivant) {
      if (etat.etat === 'echec') suivant.delete(cle)
    }
    cellules.value = suivant
    const contoursEnEchec = [...contours.value.entries()]
      .filter(([, etat]) => etat.etat === 'echec')
      .map(([niveau]) => niveau)
    const contoursSuivants = new Map(contours.value)
    for (const niveau of contoursEnEchec) contoursSuivants.delete(niveau)
    contours.value = contoursSuivants
    void assurerReference()
    void assurerCatalogue()
    // Les contours en échec demandés repartent, eux aussi, seulement ici.
    for (const niveau of contoursEnEchec) demanderContour(niveau)
  }

  return {
    reference,
    discovery,
    cohorts,
    catalogueEnChargement: computed(() => etatCatalogue.value === 'en-cours'),
    erreurCatalogue,
    erreurReference,
    enAttente,
    erreurLectures,
    brouillonEnChargement,
    brouillonErreur,
    pageEnAttente,
    etatCellule,
    demanderLectures,
    demanderContour,
    etatContour,
    contours,
    assurerReference,
    assurerCatalogue,
    reessayer,
  }
}
