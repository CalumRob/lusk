/**
 * Le rattachement générateur partagé des Figures (#1487) : résolution de sa
 * source, comptage pur des membres retenus/éligibles, et déploiement du modèle
 * pour les Barres et les Courbes.
 *
 * Un générateur ne stocke jamais ses membres : sa source se résout comme un
 * rattachement ordinaire (`resoudreTerritoire`), ses membres sont les
 * descendants de cette source au niveau explicite demandé, retenus par le
 * filtre effectif via le moteur existant de `filtre.ts`. Inconnu et Non ne
 * sont jamais retenus.
 */

import type { Territoire } from '@/payload/types'

import {
  FIGURE_BARRES_TERRITOIRE_DEFAUT_LABEL, figureTerritoireDeveloppeLabel,
} from '../../content'
import type {
  FigureBar, FigureBarGroup, FigureBarPlacement, FigureBarSegment, FigureBarsSpec, FigureTerritoryBinding,
  FigureTerritorySource,
} from '../barres/types'
import {
  FIGURE_BAR_PLACEMENT_DEFAUT, groupesDesBarres, idBarre, idGroupe, sousBarres,
} from '../barres/types'
import type { FigureCourbeSerie, FigureCourbeSpec } from '../courbe/types'
import { idSerie } from '../courbe/types'
import type { FigureLevel } from '../types'
import type { CohortIndexMap } from './cohortes'
import type { ContexteFiltre, FiltreExpression, FiltreSpecData } from './filtreNotions'
import { combinerFiltresEt, membresAuNiveau, rangNiveau, resoudreFiltre } from './filtreNotions'
import type { FigureDiscoveryResource } from '../discovery'

/** Le territoire que la référence porte : sa région, jamais un identifiant ou un nom écrit ici. */
export function regionDeLaReference(reference: readonly Territoire[]): Territoire | null {
  return reference.find((candidate) => candidate.type === 'region') ?? null
}

interface TerritoireResolu {
  territoire: Territoire
  niveau: FigureLevel
}

/** Résout le rattachement d'un segment ou d'une série : Cahier, fixe ou source génératrice. */
export function resoudreTerritoire(
  binding: FigureTerritoryBinding,
  cahier: Territoire | null,
  reference: readonly Territoire[],
): TerritoireResolu | null {
  if (binding.kind === 'generator') return resoudreTerritoire(binding.source, cahier, reference)
  if (binding.kind === 'fixed') {
    const trouve = reference.find((candidate) => candidate.type === binding.type && candidate.territoire === binding.id)
    return {
      territoire: trouve ?? { territoire: binding.id, type: binding.type, nom: binding.id, departement: null, epci: null },
      niveau: binding.type,
    }
  }
  const defaut = cahier ?? regionDeLaReference(reference)
  if (!defaut) return null
  return { territoire: defaut, niveau: defaut.type }
}

/** Deux sources désignent-elles le même territoire (Cahier, ou même type et même id) ? */
export function memeSourceTerritoire(a: FigureTerritorySource, b: FigureTerritorySource): boolean {
  if (a.kind !== b.kind) return false
  if (a.kind === 'cahier') return true
  return b.kind === 'fixed' && a.type === b.type && a.id === b.id
}

/** La source d'un binding : celle du générateur, ou le binding lui-même. */
export function sourceDeBinding(binding: FigureTerritoryBinding): FigureTerritorySource {
  return binding.kind === 'generator' ? binding.source : binding
}

/**
 * L'id de l'unité écrite que désigne un membre du modèle (#1487) : son parent
 * générateur (`generatedBy`) s'il est généré, sinon son propre id.
 */
export function idParentModele(
  membres: readonly { id?: string; generatedBy?: string }[] | null | undefined,
  id: string,
): string {
  return membres?.find((membre) => membre.id === id)?.generatedBy ?? id
}

/** Copie défensive d'une source de rattachement (jamais partagée entre deux écritures). */
export function copierSource(source: FigureTerritorySource): FigureTerritorySource {
  return source.kind === 'cahier'
    ? { kind: 'cahier' }
    : { kind: 'fixed', type: source.type, id: source.id }
}

/** Le libellé d'affichage d'un rattachement territorial (#1487), partagé par les toiles. */
export function libelleTerritoireBinding(
  binding: FigureTerritoryBinding,
  reference: readonly Territoire[],
): string {
  if (binding.kind === 'cahier') return FIGURE_BARRES_TERRITOIRE_DEFAUT_LABEL
  if (binding.kind === 'generator') {
    const source = binding.source
    const sourceLabel = source.kind === 'cahier'
      ? FIGURE_BARRES_TERRITOIRE_DEFAUT_LABEL
      : reference.find((t) => t.type === source.type && t.territoire === source.id)?.nom ?? source.id
    return figureTerritoireDeveloppeLabel(sourceLabel, binding.level)
  }
  return reference.find((t) => t.type === binding.type && t.territoire === binding.id)?.nom ?? binding.id
}

/** Le niveau de lecture d'un binding : fixe → son type, générateur → son niveau membre, Cahier → défaut. */
export function niveauLecteurBinding(
  binding: FigureTerritoryBinding,
  niveauCahier: FigureLevel,
): FigureLevel {
  if (binding.kind === 'generator') return binding.level
  if (binding.kind === 'fixed') return binding.type
  return niveauCahier
}

interface OptionsMembresGenerateur {
  cahier?: Territoire | null
  cohorts?: CohortIndexMap
  discovery?: readonly FigureDiscoveryResource[]
  territoireFocal?: Territoire | null
}

interface MembresGenerateur {
  eligibles: readonly Territoire[]
  retenus: readonly Territoire[]
}

/**
 * Helper pur de comptage (#1487) : retenus / éligibles par (source, niveau,
 * filtre effectif, référence). Aucune donnée n'est chargée : les candidats
 * viennent de la référence et le filtre effectif du moteur existant.
 */
export function compterMembresGenerateur(
  source: FigureTerritorySource,
  niveau: FigureLevel,
  filtreEffectif: FiltreExpression | null | undefined,
  reference: readonly Territoire[],
  options: OptionsMembresGenerateur = {},
): MembresGenerateur {
  const sourceResolu = resoudreTerritoire(source, options.cahier ?? null, reference)
  if (!sourceResolu) return { eligibles: [], retenus: [] }
  // Les membres sont strictement sous la source : même niveau ou plus haut = aucun membre.
  if (rangNiveau(niveau) >= rangNiveau(sourceResolu.niveau)) return { eligibles: [], retenus: [] }
  const ctx: ContexteFiltre = {
    reference,
    cohorts: options.cohorts ?? new Map(),
    discovery: options.discovery ?? [],
    territoireFocal: options.territoireFocal ?? options.cahier ?? null,
  }
  const { candidats, passants } = membresAuNiveau(filtreEffectif, sourceResolu.territoire, niveau, ctx)
  return { eligibles: candidats, retenus: passants }
}

/* --------------------------------------------------- déploiement au modèle */

interface ContexteDeploiement {
  reference: readonly Territoire[]
  cahier: Territoire | null
  filtreFigure: FiltreExpression | null | undefined
  erreurFigure?: string | null
  cohorts: CohortIndexMap
  discovery: readonly FigureDiscoveryResource[]
}

/** Le compte d'appartenance d'un générateur déployé (#1488) : retenus/éligibles au niveau membre. */
interface CompteMembresGeneres {
  retenus: number
  total: number
  level: FigureLevel
}

/** Totalise les comptes des générateurs déployés, et le niveau membre s'il est unique (#1488). */
export function totaliserComptesGenerateurs(
  comptes: readonly CompteMembresGeneres[],
): { retenus: number; total: number; memberLevel: FigureLevel | null | undefined } {
  let retenus = 0
  let total = 0
  let memberLevel: FigureLevel | null | undefined
  for (const compte of comptes) {
    retenus += compte.retenus
    total += compte.total
    if (memberLevel === undefined) memberLevel = compte.level
    else if (memberLevel !== compte.level) memberLevel = null
  }
  return { retenus, total, memberLevel }
}

interface DeploiementBarres {
  bars: FigureBarGroup[]
  generatedBy: ReadonlyMap<string, string>
  /**
   * Comptes des segments de chaque barre membre générée, alignés sur ses
   * segments (#1488) : une pile peut retenir des membres différents par
   * segment (filtres par segment), donc chaque segment porte SON compte.
   */
  comptesMembres: ReadonlyMap<string, readonly CompteMembresGeneres[]>
  /** Comptes de tous les générateurs déployés, y compris quand aucun membre n'est retenu. */
  comptesGenerateurs: readonly CompteMembresGeneres[]
}

/** Copie profonde d'un filtre de segment, pour qu'aucun membre ne partage son objet source (#1488). */
function copieFiltreSegment(filtre: FiltreSpecData | undefined): FiltreSpecData | undefined {
  return filtre ? JSON.parse(JSON.stringify(filtre)) as FiltreSpecData : undefined
}

/** Un id libre dans l'ensemble pris : `base`, sinon `base-2`, `base-3`… (un seul propriétaire de la boucle). */
function idLibre(base: string, pris: Set<string>): string {
  let candidat = base
  if (pris.has(candidat)) {
    let suffixe = 2
    while (pris.has(`${base}-${suffixe}`)) suffixe += 1
    candidat = `${base}-${suffixe}`
  }
  pris.add(candidat)
  return candidat
}

function membresDuGenerateur(
  source: FigureTerritorySource,
  niveau: FigureLevel,
  filtreEffectif: FiltreExpression | null | undefined,
  erreur: boolean,
  ctx: ContexteDeploiement,
): { membres: readonly Territoire[]; compte: CompteMembresGeneres } {
  if (erreur) return { membres: [], compte: { retenus: 0, total: 0, level: niveau } }
  const compte = compterMembresGenerateur(source, niveau, filtreEffectif, ctx.reference, {
    cahier: ctx.cahier,
    cohorts: ctx.cohorts,
    discovery: ctx.discovery,
    territoireFocal: ctx.cahier,
  })
  return {
    membres: compte.retenus,
    compte: { retenus: compte.retenus.length, total: compte.eligibles.length, level: niveau },
  }
}

interface ConfigurationGeneratricePile {
  source: FigureTerritorySource
  level: FigureLevel
  placement: FigureBarPlacement
}

/**
 * La configuration génératrice commune à TOUS les segments d'une sous-barre,
 * quand elle existe : même source, même niveau, même placement effectif.
 * C'est la condition de la réplication de pile (sinon : sémantique par segment).
 */
function configurationGeneratricePile(barre: FigureBar): ConfigurationGeneratricePile | null {
  const segments = barre.segments
  if (!segments.length) return null
  const premier = segments[0]!
  if (premier.territory.kind !== 'generator') return null
  const placement = premier.placement ?? FIGURE_BAR_PLACEMENT_DEFAUT
  for (const segment of segments) {
    if (segment.territory.kind !== 'generator') return null
    if (segment.territory.level !== premier.territory.level) return null
    if (!memeSourceTerritoire(segment.territory.source, premier.territory.source)) return null
    if ((segment.placement ?? FIGURE_BAR_PLACEMENT_DEFAUT) !== placement) return null
  }
  return { source: premier.territory.source, level: premier.territory.level, placement }
}

/**
 * Déploie les segments générateurs d'une part Barres (#1487) en sous-barres
 * ou créneaux membres, avant la composition ordinaire : les lois de noms,
 * couleurs, légendes et filtres restent celles du modèle existant. Un document
 * sans générateur traverse ce déploiement tel quel.
 *
 * Une PILE entière de générateurs identiques (même source, niveau, placement)
 * se réplique par membre : un membre reçoit une sous-barre (dans-groupe) ou un
 * créneau (nouveaux-groupes) contenant toute la pile d'origine, dans l'ordre
 * écrit. Les autres cas (sélection partielle, sources ou niveaux différents)
 * gardent la sémantique par segment.
 */
export function deployerBarres(spec: FigureBarsSpec, ctx: ContexteDeploiement): DeploiementBarres {
  const plats = sousBarres(spec)
  const aGenerateur = plats.some((sous) => sous.barre.segments.some((segment) => segment.territory.kind === 'generator'))
  if (!aGenerateur) {
    return { bars: spec.bars, generatedBy: new Map(), comptesMembres: new Map(), comptesGenerateurs: [] }
  }

  const generatedBy = new Map<string, string>()
  const comptesMembres = new Map<string, readonly CompteMembresGeneres[]>()
  const comptesGenerateurs: CompteMembresGeneres[] = []
  const pris = new Set<string>()
  for (const sous of plats) {
    pris.add(idBarre(sous.barre, sous.indexPlat))
    pris.add(idGroupe(sous.groupe, sous.indexGroupe))
  }
  const indexPlatParBarre = new Map<FigureBar, number>(plats.map((sous) => [sous.barre, sous.indexPlat]))
  const groupes = groupesDesBarres(spec)
  const out: FigureBarGroup[] = []

  for (const [indexGroupe, groupe] of groupes.entries()) {
    const groupeId = idGroupe(groupe, indexGroupe)
    let barresEnCours: FigureBar[] = []
    let residuelEmis = false
    /** Émet les barres résiduelles au fil de la séquence ; un groupe scindé après un premier morceau reçoit un id dérivé stable. */
    const emettreResiduel = (): void => {
      if (!barresEnCours.length) return
      const id = residuelEmis ? idLibre(`${groupeId}::suite`, pris) : groupeId
      residuelEmis = true
      out.push({ ...groupe, id, barres: barresEnCours })
      barresEnCours = []
    }

    for (const barre of groupe.barres) {
      const parentId = idBarre(barre, indexPlatParBarre.get(barre) ?? 0)
      const aUnGenerateur = barre.segments.some((segment) => segment.territory.kind === 'generator')
      if (!aUnGenerateur) {
        barresEnCours.push(barre)
        continue
      }
      const pile = configurationGeneratricePile(barre)
      if (pile) {
        // Chaque segment source garde SON filtre et son compte (#1488) : un
        // membre n'est gardé que par les segments qui le retiennent — les
        // piles partielles restent honnêtes, jamais complétées d'un membre inventé.
        const parSegment = barre.segments.map((segment) => {
          const filtreSegment = resoudreFiltre(segment.filtre)
          const arbreEffectif = combinerFiltresEt(ctx.filtreFigure, filtreSegment.arbre)
          const erreur = Boolean(ctx.erreurFigure || filtreSegment.erreur)
          const { membres, compte } = membresDuGenerateur(pile.source, pile.level, arbreEffectif, erreur, ctx)
          comptesGenerateurs.push(compte)
          return { segment, membres, compte }
        })
        if (pile.placement === 'nouveaux-groupes') emettreResiduel()
        const parMembre = new Map<string, { membre: Territoire; indexSegments: number[] }>()
        parSegment.forEach(({ membres }, indexSegment) => {
          for (const membre of membres) {
            const entree = parMembre.get(membre.territoire) ?? { membre, indexSegments: [] }
            entree.indexSegments.push(indexSegment)
            parMembre.set(membre.territoire, entree)
          }
        })
        for (const { membre, indexSegments } of parMembre.values()) {
          const id = idLibre(`${parentId}::${membre.territoire}`, pris)
          generatedBy.set(id, parentId)
          comptesMembres.set(id, indexSegments.map((indexSegment) => parSegment[indexSegment]!.compte))
          const segmentsMembre: FigureBarSegment[] = indexSegments.map((indexSegment) => {
            const source = parSegment[indexSegment]!.segment
            const filtre = copieFiltreSegment(source.filtre)
            return {
              cell: source.cell,
              territory: { kind: 'fixed' as const, type: pile.level, id: membre.territoire },
              ...(filtre ? { filtre } : {}),
              // Chaque segment source garde SON alpha (#1489), même sur une pile répliquée.
              ...(source.alpha !== undefined ? { alpha: source.alpha } : {}),
            }
          })
          const barreMembre: FigureBar = {
            id,
            segments: segmentsMembre,
            ...(barre.showName !== undefined ? { showName: barre.showName } : {}),
          }
          if (pile.placement === 'nouveaux-groupes') {
            const idGroupeMembre = idLibre(`${groupeId}::${parentId}::${membre.territoire}`, pris)
            out.push({
              id: idGroupeMembre,
              barres: [barreMembre],
              ...(groupe.showName !== undefined ? { showName: groupe.showName } : {}),
            })
          } else {
            barresEnCours.push(barreMembre)
          }
        }
        continue
      }

      const segmentsOrdinaires = barre.segments.filter((segment) => segment.territory.kind !== 'generator')
      if (segmentsOrdinaires.length) {
        barresEnCours.push({ ...barre, segments: segmentsOrdinaires })
      }

      for (const segment of barre.segments) {
        if (segment.territory.kind !== 'generator') continue
        const binding = segment.territory
        const placement = segment.placement ?? FIGURE_BAR_PLACEMENT_DEFAUT
        // Filtre effectif du SEGMENT source (#1488) : figure ET filtre du segment.
        const filtreSegment = resoudreFiltre(segment.filtre)
        const arbreEffectif = combinerFiltresEt(ctx.filtreFigure, filtreSegment.arbre)
        const erreur = Boolean(ctx.erreurFigure || filtreSegment.erreur)
        const { membres, compte } = membresDuGenerateur(binding.source, binding.level, arbreEffectif, erreur, ctx)
        comptesGenerateurs.push(compte)
        if (placement === 'nouveaux-groupes') {
          // Les créneaux membres prennent la place du parent : les barres
          // résiduelles précédentes sont émises avant eux, les suivantes après.
          emettreResiduel()
        }
        for (const membre of membres) {
          const id = idLibre(`${parentId}::${membre.territoire}`, pris)
          generatedBy.set(id, parentId)
          comptesMembres.set(id, [compte])
          const filtre = copieFiltreSegment(segment.filtre)
          const membreSegment: FigureBarSegment = {
            cell: segment.cell,
            territory: { kind: 'fixed', type: binding.level, id: membre.territoire },
            ...(filtre ? { filtre } : {}),
            ...(segment.alpha !== undefined ? { alpha: segment.alpha } : {}),
          }
          const barreMembre: FigureBar = {
            id,
            segments: [membreSegment],
            ...(barre.showName !== undefined ? { showName: barre.showName } : {}),
          }
          if (placement === 'nouveaux-groupes') {
            const idGroupeMembre = idLibre(`${groupeId}::${parentId}::${membre.territoire}`, pris)
            out.push({
              id: idGroupeMembre,
              barres: [barreMembre],
              ...(groupe.showName !== undefined ? { showName: groupe.showName } : {}),
            })
          } else {
            barresEnCours.push(barreMembre)
          }
        }
      }
    }

    emettreResiduel()
  }
  return { bars: out, generatedBy, comptesMembres, comptesGenerateurs }
}

interface DeploiementCourbes {
  series: FigureCourbeSerie[]
  generatedBy: ReadonlyMap<string, string>
  /** Compte porté par chaque série membre générée (ses points en héritent). */
  comptesMembres: ReadonlyMap<string, CompteMembresGeneres>
  /** Comptes de tous les générateurs déployés, y compris quand aucun membre n'est retenu. */
  comptesGenerateurs: readonly CompteMembresGeneres[]
}

/**
 * Déploie les séries génératrices d'une part Courbe (#1487) en séries membres
 * contiguës à leur place, avant la composition ordinaire : les lois de noms,
 * couleurs, légendes et filtres restent celles du modèle existant. Un document
 * sans générateur traverse ce déploiement tel quel.
 */
export function deployerCourbes(courbe: FigureCourbeSpec, ctx: ContexteDeploiement): DeploiementCourbes {
  const aGenerateur = courbe.series.some((serie) => serie.territory.kind === 'generator')
  if (!aGenerateur) {
    return { series: courbe.series, generatedBy: new Map(), comptesMembres: new Map(), comptesGenerateurs: [] }
  }
  const generatedBy = new Map<string, string>()
  const comptesMembres = new Map<string, CompteMembresGeneres>()
  const comptesGenerateurs: CompteMembresGeneres[] = []
  const pris = new Set<string>(courbe.series.map((serie, index) => idSerie(serie, index)))
  const out: FigureCourbeSerie[] = []
  courbe.series.forEach((serie, index) => {
    if (serie.territory.kind !== 'generator') {
      out.push(serie)
      return
    }
    const parentId = idSerie(serie, index)
    const binding = serie.territory
    const { membres, compte } = membresDuGenerateur(
      binding.source, binding.level, ctx.filtreFigure, Boolean(ctx.erreurFigure), ctx,
    )
    comptesGenerateurs.push(compte)
    for (const membre of membres) {
      const id = idLibre(`${parentId}::${membre.territoire}`, pris)
      generatedBy.set(id, parentId)
      comptesMembres.set(id, compte)
      out.push({
        id,
        cell: serie.cell,
        territory: { kind: 'fixed', type: binding.level, id: membre.territoire },
        ...(serie.alpha !== undefined ? { alpha: serie.alpha } : {}),
      })
    }
  })
  return { series: out, generatedBy, comptesMembres, comptesGenerateurs }
}
