/**
 * La composition d'une Figure de Barres (#1369).
 *
 * Même loi que le Nuage pour les valeurs : une Cellule se lit dans sa cohorte,
 * au niveau de son territoire, et une valeur absente est comptée absente,
 * jamais zéro. Ce module possède les règles propres aux barres (tri, piles,
 * noms et couleurs, repère, échelle 0–100 %) ; `grammar.ts` ne fait que
 * dispatcher par type de Figure.
 */

import { celluleTexte, celluleUnit, resourceForCell } from '@/atelier/celluleLabels'
import { cellKey } from '@/atelier/state'
import type { AdmittedCohort, CohortSource } from '@/atelier/types'
import { valeurAffichage } from '@/payload/selectors'
import type { Territoire } from '@/payload/types'

import {
  FIGURE_BARRES_NON_DISPONIBLE_LABEL, FIGURE_DONNEES_INDISPONIBLES_TERRITOIRE_TEXT, FIGURE_REASON_FILTRE_AUCUN_MEMBRE,
  FIGURE_REASON_MISSING_ROW, FIGURE_TITRE_VIDE, PLURIELS_NIVEAUX,
} from '../../content'
import { paletteCategorielleFigure } from '../couleurFigure'
import type { ComposeFigureInput, FigureLegendEntry, FigureModel } from '../core/types'
import { domaineIncluantZero, indexCohorts, resolveCohortValue, sourcesOfCells, sourcesOfReads } from '../core/cohortes'
import {
  analyserFiltrePourCible, combinerFiltresEt, lecturesFiltre, niveauxMembresFiltre, recalculerValeurSurPassants,
  resolutionSousTitreFiltre, resoudreFiltre, verbaliserFiltre,
} from '../core/filtre'
import type { CahierFigureSpec, FigureCell, FigureLevel } from '../types'
import type { FigureRepereAxis } from '../repere/types'
import { FIGURE_ALIGNEMENT_DEFAUT } from '../types'
import type {
  FigureBar, FigureBarGroupModel, FigureBarLegendEntry, FigureBarModel, FigureBarSegmentModel, FigureBarTerritory,
  FigureBarsSpec, FigureTerritoryBinding,
} from './types'
import { groupesDesBarres, idBarre, idGroupe, sortSousBarresDe, sousBarres } from './types'
import type { FigureBarSort } from './types'

/**
 * Le territoire que la référence porte : sa région, jamais un identifiant ou
 * un nom écrit ici. La fiche fait de même pour son contexte « bretagne »
 * (comparisonContext.ts) : la référence est celle du produit.
 */
export function regionDeLaReference(reference: readonly Territoire[]): Territoire | null {
  return reference.find((candidate) => candidate.type === 'region') ?? null
}

export interface TerritoireResolu {
  territoire: Territoire
  niveau: FigureLevel
}

/** Résout le rattachement d'un segment : le Cahier (ou sa région) ou un fixe. */
export function resoudreTerritoire(
  binding: FigureTerritoryBinding,
  cahier: Territoire | null,
  reference: readonly Territoire[],
): TerritoireResolu | null {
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

/**
 * L'ordre montré des CRÉNEAUX (#1452, #1490) : le tri se fait sur le total de
 * la PREMIÈRE sous-barre ÉCRITE de chaque groupe (calculée avant tout tri
 * interne ; absente = toujours en dernier) ; en « manuel », l'ordre écrit des
 * groupes. Les sous-barres gardent l'ordre qu'on leur donne.
 */
export function trierGroupes<T extends { barres: FigureBarModel[]; sourceIndex: number }>(
  groupes: readonly T[],
  sort: FigureBarsSpec['sort'],
): T[] {
  if (sort === 'manuel') return [...groupes]
  const direction = sort === 'descendant' ? -1 : 1
  const cle = (groupe: T): { total: number | null; missing: boolean } => {
    const premiere = groupe.barres[0]
    return { total: premiere?.total ?? null, missing: premiere?.missing ?? true }
  }
  return [...groupes].sort((a, b) => {
    const ka = cle(a)
    const kb = cle(b)
    if (ka.missing !== kb.missing) return ka.missing ? 1 : -1
    if (ka.missing || kb.missing) return a.sourceIndex - b.sourceIndex
    return (ka.total! - kb.total!) * direction || a.sourceIndex - b.sourceIndex
  })
}

/**
 * La clé du tri des SOUS-BARRES (#1490) : la somme des segments, ou `null`
 * dès qu'UN segment manque (jamais zéro inventé) — distincte du total dessiné,
 * qui somme les seuls segments disponibles.
 */
export function cleSousBarre(barre: Pick<FigureBarModel, 'segments'>): number | null {
  if (!barre.segments.length) return null
  let total = 0
  for (const segment of barre.segments) {
    if (segment.value === null) return null
    total += segment.value
  }
  return total
}

/**
 * L'ordre montré des SOUS-BARRES dans un créneau (#1490) : tri sur le total de
 * la sous-barre, nulls derniers dans les deux sens, égalités dans l'ordre écrit.
 */
export function trierSousBarres(barres: readonly FigureBarModel[], sort: FigureBarSort): FigureBarModel[] {
  if (sort === 'manuel') return [...barres]
  const direction = sort === 'descendant' ? -1 : 1
  return barres
    .map((barre) => ({ barre, cle: cleSousBarre(barre) }))
    .sort((a, b) => {
      if ((a.cle === null) !== (b.cle === null)) return a.cle === null ? 1 : -1
      if (a.cle === null || b.cle === null) return a.barre.sourceIndex - b.barre.sourceIndex
      return (a.cle - b.cle) * direction || a.barre.sourceIndex - b.barre.sourceIndex
    })
    .map(({ barre }) => barre)
}

/**
 * Le préfixe commun, mot à mot, d'une liste de libellés : la part partagée
 * d'un axe. Vide quand un seul libellé ou aucun mot commun. Les séparateurs
 * de fin (`—`, `·`, `,`, `:`) ne font pas partie de la part partagée.
 */
export function prefixeCommun(labels: readonly string[]): string {
  const propres = labels.map((label) => label.trim()).filter(Boolean)
  if (propres.length < 2) return ''
  const mots = propres.map((label) => label.split(/\s+/))
  const premier = mots[0]!
  let n = 0
  while (n < premier.length && mots.every((liste) => liste[n] === premier[n])) n += 1
  return n ? premier.slice(0, n).join(' ').replace(/[\s·—–,:-]+$/, '') : ''
}

/** Le libellé sans son préfixe partagé, séparateurs de tête retirés. */
export function sansPrefixe(label: string, prefixe: string): string {
  if (!prefixe || !label.startsWith(prefixe)) return label
  const reste = label.slice(prefixe.length).replace(/^[\s·—–,:-]+/, '').trim()
  return reste || label
}

/**
 * La légende des Barres est celle du Nuage (#1369 r7) : une entrée = son glyphe
 * (un carré, la teinte de sa clé) suivi de SON texte, dans l'ordre dessiné.
 * Le libellé propre ne porte pas le suffixe d'absence ; les entrées rendues,
 * si. Aucun texte de légende joint.
 */
export function entreesLegendeBarres(legend: readonly FigureBarLegendEntry[]): FigureLegendEntry[] {
  return legend.map((entree) => ({
    key: entree.key,
    label: entree.missing ? `${entree.label} (${FIGURE_BARRES_NON_DISPONIBLE_LABEL})` : entree.label,
    marker: 'square' as const,
  }))
}

/** Les Cellules d'une spec de barres, une fois chacune. */
export function cellulesDesBarres(spec: FigureBarsSpec): FigureCell[] {
  const seen = new Set<string>()
  const out: FigureCell[] = []
  for (const groupe of groupesDesBarres(spec)) {
    for (const barre of groupe.barres) {
      for (const segment of barre.segments) {
        const key = `${segment.cell.resource}|${JSON.stringify(segment.cell.coordinates)}`
        if (seen.has(key)) continue
        seen.add(key)
        out.push(segment.cell)
      }
    }
  }
  return out
}

/** Les sources servies d'une Figure de Barres, une fois chacune. */
export function sourcesDesBarres(spec: CahierFigureSpec, cohorts: readonly AdmittedCohort[]): CohortSource[] {
  const byKey = new Map(cohorts.map((cohort) => [cohort.key, cohort]))
  const seen = new Set<string>()
  const sources: CohortSource[] = []
  const ajoute = (liste: CohortSource[]) => {
    for (const source of liste) {
      const key = `${source.sourceId}|${source.vintageId ?? ''}|${source.version ?? ''}`
      if (seen.has(key)) continue
      seen.add(key)
      sources.push(source)
    }
  }
  for (const groupe of spec.bars ? groupesDesBarres(spec.bars) : []) {
    for (const barre of groupe.barres) {
      for (const segment of barre.segments) {
      const niveau = segment.territory.kind === 'fixed' ? segment.territory.type : spec.rows.level
      ajoute(sourcesOfCells([segment.cell], niveau, byKey))
      // Filtre de population (#1089) : prédicat et lectures de recalcul à leurs niveaux.
      ajoute(sourcesOfReads([
        ...lecturesFiltre(spec.filtre),
        // Filtre de la sous-barre (#1453) : prédicat et recalcul à leurs niveaux, par ce segment.
        ...lecturesFiltre(barre.filtre),
        ...niveauxMembresFiltre(spec.filtre, niveau).map((niv) => ({ cell: segment.cell, level: niv })),
        ...niveauxMembresFiltre(barre.filtre, niveau).map((niv) => ({ cell: segment.cell, level: niv })),
      ], byKey))
      }
    }
  }
  return sources
}

/** Compose une Figure de Barres : une barre par Cellule ou pile, jamais un zéro inventé. */
export function composeFigureBarres(input: ComposeFigureInput): FigureModel {
  const { spec, reference, cohorts: admitted, discovery } = input
  const barsSpec = spec.bars!
  const cahier = input.cahierTerritory ?? null
  const index = indexCohorts(admitted)
  const parCle = new Map(admitted.map((cohort) => [cohort.key, cohort]))
  // Le libellé de légende de chaque occurrence (sous-barre, segment), capturé à la composition (#1452).
  const libelleLegendeParOccurrence = new Map<string, string>()
  const couleurCellule = new Map<string, number>()
  const couleurTerritoire = new Map<string, number>()
  const sources: CohortSource[] = []
  const sourcesVues = new Set<string>()
  let unite: string | null = null
  const barres: FigureBarModel[] = []
  // Filtre de population (#1089) : Barres = membres seulement. La liste des
  // barres et des segments ne bouge jamais ; un segment agrégeant depuis le
  // niveau d'un prédicat se recalcule sur ses passants, un prédicat à son
  // niveau propre laisse la valeur publiée intacte.
  // Territoire focal du Cahier (#1463) : les prédicats relatifs (figure et par barre) se résolvent sur lui.
  const contexteFiltre = { reference, cohorts: index, discovery, territoireFocal: cahier }
  // Expression invalide (#1089 revue) : erreur honnête, jamais les valeurs publiées.
  const filtreResolu = resoudreFiltre(spec.filtre)
  // Filtres par sous-barre (#1453) : résolus une fois par barre, dans l'ordre
  // écrit. L'effectif d'un segment est figure ET sous-barre (combinerFiltresEt) ;
  // une erreur ne contamine que sa barre, celle de la figure reste globale.
  const platsEcrits = sousBarres(barsSpec)
  const filtresBarresResolus = platsEcrits.map((sous) => resoudreFiltre(sous.barre.filtre))
  // Revue 5 : une erreur de barre reste LOCALE à ses segments (raison du
  // segment) — jamais promue en erreur globale `filterInfo`/`emptyText`, qui
  // ne portent que l'erreur de la figure.
  const erreurFiltreGlobale = filtreResolu.erreur
  const verbalisationFiltreBarres = verbaliserFiltre(spec.filtre, { discovery, reference })
    ?? platsEcrits
      .map((sous) => verbaliserFiltre(sous.barre.filtre, { discovery, reference }))
      .find((texte): texte is string => Boolean(texte))
    ?? null
  let membresRetenusTotal = 0
  let membresCandidatsTotal = 0

  for (const sous of platsEcrits) {
    const barre = sous.barre
    const sourceIndex = sous.indexPlat
    const segments: FigureBarSegmentModel[] = []
    let territoireBarre: FigureBarTerritory | null = null
    for (const segment of barre.segments) {
      const resource = resourceForCell(discovery, segment.cell.resource)
      const resolu = resoudreTerritoire(segment.territory, cahier, reference)
      const uniteCellule = celluleUnit(resource, segment.cell)
      if (unite === null && uniteCellule) unite = uniteCellule
      let value: number | null = null
      let reason: string | null = null
      let passingMembers: number | undefined
      let memberTotal: number | undefined
      let memberLevel: FigureLevel | undefined
      let membresRetenus: number | undefined
      let membresTotal: number | undefined
      if (!resolu) {
        reason = FIGURE_REASON_MISSING_ROW
      } else {
        if (!territoireBarre) territoireBarre = { id: resolu.territoire.territoire, type: resolu.territoire.type, nom: resolu.territoire.nom }
        // Cumul #1453 : figure ET sous-barre de ce segment, un seul arbre évalué
        // par le moteur existant ; libre/vide d'un côté = l'autre seul.
        const filtreBarreResolu = filtresBarresResolus[sous.indexPlat]!
        const erreurEffective = filtreResolu.erreur ?? filtreBarreResolu.erreur
        const arbreEffectif = combinerFiltresEt(filtreResolu.arbre, filtreBarreResolu.arbre)
        const analyseFiltre = analyserFiltrePourCible(arbreEffectif, resolu.territoire, 'barres', contexteFiltre)
        if (erreurEffective) {
          passingMembers = 0
          memberTotal = 0
          membresRetenus = 0
          membresTotal = 0
          reason = erreurEffective.message
        } else if (analyseFiltre.effet === 'membres') {
          membresCandidatsTotal += analyseFiltre.candidats.length
          membresRetenusTotal += analyseFiltre.passants.length
          memberTotal = analyseFiltre.candidats.length
          membresRetenus = analyseFiltre.passants.length
          membresTotal = analyseFiltre.candidats.length
          memberLevel = analyseFiltre.niveauCandidats ?? undefined
          if (analyseFiltre.passants.length === 0) {
            passingMembers = 0
            reason = FIGURE_REASON_FILTRE_AUCUN_MEMBRE
          } else {
            const recalcule = recalculerValeurSurPassants(segment.cell, analyseFiltre, contexteFiltre)
            // Éligibles réellement utilisés par la poolée — distincts des retenus ci-dessus.
            passingMembers = recalcule.eligibles
            reason = recalcule.raison
            if (recalcule.valeur !== null) { value = valeurAffichage(recalcule.valeur, uniteCellule); reason = null }
          }
        } else {
          const lecture = resolveCohortValue(segment.cell, resolu.niveau, resolu.territoire.territoire, index)
          reason = lecture.reason
          if (lecture.value !== null) { value = valeurAffichage(lecture.value, uniteCellule); reason = null }
        }
        const cohort = parCle.get(`${cellKey(segment.cell)}|${resolu.niveau}`)
        if (cohort && cohort.availability.status === 'available') {
          for (const ligne of cohort.values) {
            for (const source of ligne.sources) {
              const key = `${source.sourceId}|${source.vintageId ?? ''}|${source.version ?? ''}`
              if (sourcesVues.has(key)) continue
              sourcesVues.add(key)
              sources.push(source)
            }
          }
        }
      }
      const cellLabel = celluleTexte(resource, segment.cell)
      // Le nom d'un territoire vient de la référence, jamais d'un code (#1369 r7).
      const nomTerritoire = resolu && resolu.territoire.nom !== resolu.territoire.territoire
        ? resolu.territoire.nom
        : reference.find((candidat) => candidat.territoire === resolu?.territoire.territoire)?.nom ?? resolu?.territoire.nom
      const label = barsSpec.colourSource === 'cellule' ? cellLabel : (nomTerritoire ?? cellLabel)
      const legendKey = barsSpec.colourSource === 'cellule'
        ? cellKey(segment.cell)
        : (resolu?.territoire.territoire ?? cellKey(segment.cell))
      let fill: string
      // Même système de couleurs que le Nuage (#1369) : la couleur enregistrée
      // pour cette clé de catégorie (#1336), sinon la palette catégorielle
      // par défaut du Nuage, au rang de la clé — une clé personnalisée garde
      // son rang, les autres ne bougent pas.
      const rangs = barsSpec.colourSource === 'cellule' ? couleurCellule : couleurTerritoire
      if (!rangs.has(legendKey)) rangs.set(legendKey, rangs.size)
      const palette = paletteCategorielleFigure()
      fill = spec.colours?.categories?.[legendKey]
        ?? palette[rangs.get(legendKey)! % Math.max(1, palette.length)]
        ?? 'currentColor'
      // Demi-teinte (#1452) : même teinte à ~45 %, le motif color-mix des barres comparées d'AEDAR.
      if (barre.demiTeinte) fill = `color-mix(in srgb, ${fill} 45%, transparent)`
      libelleLegendeParOccurrence.set(`${idBarre(barre, sourceIndex)}#${segments.length}`, label)
      segments.push({
        key: legendKey, cellLabel, value, reason, unit: uniteCellule, fill, fraction: 0,
        ...(passingMembers !== undefined ? { passingMembers, memberTotal, memberLevel } : {}),
        ...(membresRetenus !== undefined ? { membresRetenus, membresTotal } : {}),
      })
    }
    const disponibles = segments.filter((segment) => segment.value !== null)
    const total = disponibles.length ? disponibles.reduce((sum, segment) => sum + segment.value!, 0) : null
    for (const segment of segments) segment.fraction = total ? (segment.value ?? 0) / total : 0
    const name = barsSpec.nameSource === 'cellule'
      ? (segments[0]?.cellLabel ?? '')
      : (territoireBarre?.nom ?? '')
    const id = idBarre(barre, sourceIndex)
    barres.push({
      id, key: id, name, territory: territoireBarre, segments, total, missing: total === null, sourceIndex,
      groupeId: idGroupe(sous.groupe, sous.indexGroupe), demiTeinte: barre.demiTeinte ?? false,
    })
  }

  // Les créneaux écrits (#1452), dans l'ordre d'écriture des groupes.
  const groupesEcrits: Array<{ id: string; libelle?: string; barres: FigureBarModel[]; sourceIndex: number }> = []
  for (const sous of platsEcrits) {
    const gid = idGroupe(sous.groupe, sous.indexGroupe)
    let courant = groupesEcrits[groupesEcrits.length - 1]
    if (!courant || courant.id !== gid) {
      courant = { id: gid, libelle: sous.groupe.libelle, barres: [], sourceIndex: sous.indexGroupe }
      groupesEcrits.push(courant)
    }
    courant.barres.push(barres[sous.indexPlat]!)
  }
  // Le tri des créneaux porte sur la première sous-barre ÉCRITE (#1452, #1490) ;
  // le tri interne des sous-barres vient APRÈS, sans toucher à cette clé ni au
  // nom du créneau (toujours la première sous-barre écrite).
  const groupesTries = trierGroupes(groupesEcrits, barsSpec.sort)
  const sortSousBarres = sortSousBarresDe(barsSpec)
  const groupesRendus = groupesTries.map((groupe) => ({
    ...groupe,
    barres: trierSousBarres(groupe.barres, sortSousBarres),
    premiere: groupe.barres[0]!,
  }))
  const triees = groupesRendus.flatMap((groupe) => groupe.barres)
  // Le nom d'une barre est la part qui la distingue des autres ; la part
  // commune devient le titre de la Figure, jamais répétée six fois.
  const prefixeBarres = barsSpec.nameSource === 'cellule' ? prefixeCommun(barres.map((barre) => barre.name)) : ''
  if (prefixeBarres) {
    for (const barre of barres) barre.name = sansPrefixe(barre.name, prefixeBarres)
  }
  // Deux barres au même nom (la même Cellule sur deux territoires) se
  // distinguent par leur territoire ; les autres n'y touchent pas.
  if (barsSpec.nameSource === 'cellule') {
    const occurrences = new Map<string, number>()
    for (const barre of barres) occurrences.set(barre.name, (occurrences.get(barre.name) ?? 0) + 1)
    for (const barre of barres) {
      if ((occurrences.get(barre.name) ?? 0) > 1 && barre.territory) barre.name = `${barre.name} · ${barre.territory.nom}`
    }
  }
  /** Le titre engendré : la part commune, sinon le premier libellé complet. */
  const titreFigure = prefixeBarres || triees[0]?.name || FIGURE_TITRE_VIDE
  // Le nom écrit par l'auteur sur une barre (par id) remplace l'auto ; le titre
  // engendré ci-dessus reste celui des noms automatiques. « Auto » = defaultName.
  for (const barre of barres) {
    barre.defaultName = barre.name
    const ecrit = barsSpec.labels?.[barre.id]?.trim()
    if (ecrit) {
      barre.name = ecrit
      barre.customLabel = true
    }
  }
  // Les créneaux rendus (#1452) : le libellé écrit du groupe prime, sinon le
  // nom (déjà traité) de la première sous-barre — en singleton, le créneau EST
  // sa barre et le rendu est inchangé.
  const groupesModele: FigureBarGroupModel[] = groupesRendus.map((groupe) => {
    const premier = groupe.premiere
    const libelleEcrit = groupe.libelle?.trim()
    return {
      id: groupe.id,
      name: libelleEcrit || premier.name,
      defaultName: premier.name,
      customLabel: Boolean(libelleEcrit),
      barres: groupe.barres,
      sourceIndex: groupe.sourceIndex,
      missing: premier.missing,
    }
  })
  const toutesIndisponibles = triees.every((barre) => barre.missing)
  const valeurs = triees.flatMap((barre) => (barre.total === null ? [] : [barre.total]))
  // Le repère dessiné est celui de l'axe de mesure (#1369 r15). Variable
  // (#1369 r16) : lu comme un segment lié au Cahier (région par défaut) ;
  // valeur absente → aucun repère dessiné.
  const axeMesure: FigureRepereAxis = barsSpec.orientation === 'colonnes' ? 'y' : 'x'
  const repereMesure = barsSpec.reperes?.[axeMesure]
  const repereResoluBarres = (() => {
    if (!repereMesure) return null
    const libelle = repereMesure.label?.trim()
    if ('value' in repereMesure) {
      return { value: repereMesure.value, ...(libelle ? { label: libelle } : {}), axis: axeMesure }
    }
    const resolu = resoudreTerritoire({ kind: 'cahier' }, cahier, reference)
    if (!resolu) return null
    const ressource = resourceForCell(discovery, repereMesure.cellule.resource)
    const uniteRepere = celluleUnit(ressource, repereMesure.cellule)
    // Filtre de population (#1089 revue item 4) : le repère variable suit la
    // même loi que les segments — recalculé sur les passantes quand son
    // territoire agrège depuis le niveau d'un prédicat, sinon valeur publiée ;
    // incomputable sous filtre ⇒ aucun repère, jamais l'agrégat non filtré.
    if (filtreResolu.erreur) return null
    const analyseFiltre = analyserFiltrePourCible(filtreResolu.arbre, resolu.territoire, 'barres', contexteFiltre)
    if (analyseFiltre.effet === 'membres') {
      if (analyseFiltre.passants.length === 0) return null
      const recalcule = recalculerValeurSurPassants(repereMesure.cellule, analyseFiltre, contexteFiltre)
      if (recalcule.valeur === null || !Number.isFinite(recalcule.valeur)) return null
      const valeur = valeurAffichage(recalcule.valeur, uniteRepere)
      return { value: valeur, ...(libelle ? { label: libelle } : {}), axis: axeMesure }
    }
    const lecture = resolveCohortValue(repereMesure.cellule, resolu.niveau, resolu.territoire.territoire, index)
    if (lecture.value === null || !Number.isFinite(lecture.value)) return null
    const valeur = valeurAffichage(lecture.value, uniteRepere)
    return { value: valeur, ...(libelle ? { label: libelle } : {}), axis: axeMesure }
  })()
  if (repereResoluBarres) valeurs.push(repereResoluBarres.value)
  const domaine = barsSpec.percentScale ? { minimum: 0, maximum: 100 } : domaineIncluantZero(valeurs)
  const ticks = barsSpec.percentScale
    ? [0, 25, 50, 75, 100]
    : Array.from({ length: 5 }, (_, i) => domaine.minimum + ((domaine.maximum - domaine.minimum) * i) / 4)

  const axeCellule = platsEcrits[0]?.barre.segments[0]?.cell
  const valeurEncoding = barsSpec.orientation === 'colonnes' ? 'y' : 'x'
  const categorieEncoding = barsSpec.orientation === 'colonnes' ? 'x' : 'y'
  const axes: FigureModel['axes'] = {}
  if (axeCellule) {
    // Le titre de l'axe des valeurs est l'unité seule ; l'axe des catégories
    // n'a pas de titre par défaut (les noms des barres parlent d'eux-mêmes).
    const valeurTitre = unite ?? ''
    const valeurOverride = spec.texts[valeurEncoding]
    axes[valeurEncoding] = {
      encoding: valeurEncoding,
      cell: axeCellule,
      title: valeurOverride || valeurTitre,
      defaultTitle: valeurTitre,
      generated: !valeurOverride,
      visible: spec.display.axisTitles,
      unit: unite,
      minimum: domaine.minimum,
      maximum: domaine.maximum,
    }
    const categorieOverride = spec.texts[categorieEncoding]
    axes[categorieEncoding] = {
      encoding: categorieEncoding,
      cell: axeCellule,
      title: categorieOverride || '',
      defaultTitle: '',
      generated: !categorieOverride,
      visible: spec.display.axisTitles,
      unit: null,
      minimum: 0,
      maximum: Math.max(1, groupesModele.length),
    }
  }

  // La légende suit l'ordre DESSINÉ des sous-barres (#1452) : une entrée par
  // couleur ET par teinte — une sous-barre en demi-teinte a sa propre entrée
  // (clé suffixée), la pleine couleur garde sa clé historique ; le rendu
  // singleton sans demi-teinte reste identique à avant les groupes.
  const legend: FigureBarLegendEntry[] = []
  const legendeParCle = new Map<string, FigureBarLegendEntry>()
  for (const barre of triees) {
    barre.segments.forEach((segment, segmentIndex) => {
      const cle = barre.demiTeinte ? `${segment.key}#demi-teinte` : segment.key
      const existante = legendeParCle.get(cle)
      if (!existante) {
        const entree: FigureBarLegendEntry = {
          key: cle,
          categoryKey: segment.key,
          demiTeinte: barre.demiTeinte ?? false,
          label: libelleLegendeParOccurrence.get(`${barre.id}#${segmentIndex}`) ?? segment.cellLabel,
          color: segment.fill,
          missing: segment.value === null,
        }
        legendeParCle.set(cle, entree)
        legend.push(entree)
      } else if (segment.value === null) {
        existante.missing = true
      }
    })
  }
  // Même règle pour la légende : la part qui distingue chaque entrée.
  if (barsSpec.colourSource === 'cellule') {
    const prefixeLegende = prefixeCommun(legend.map((entry) => entry.label))
    if (prefixeLegende) {
      for (const entry of legend) entry.label = sansPrefixe(entry.label, prefixeLegende)
    }
  }

  const titre = titreFigure
  const nonTracees = triees.filter((barre) => barre.missing).map((barre) => ({
    territory: barre.territory ?? { id: '', type: spec.rows.level, nom: barre.name },
    reasons: barre.segments.map((segment) => segment.reason).filter((raison): raison is string => Boolean(raison)),
  }))

  // Noms rendus des sous-barres pour le sous-titre auto (#1453 revue) : le
  // libellé écrit de la barre prime dans la résolution, sinon ce nom rendu.
  const sousTitre = resolutionSousTitreFiltre(
    spec,
    { discovery, reference },
    new Map(triees.map((barre) => [barre.id, barre.name])),
  )
  return {
    mark: spec.mark,
    level: spec.rows.level,
    title: spec.texts.title || titre,
    titleGenerated: !spec.texts.title,
    titleVisible: spec.display.title,
    subtitle: sousTitre.texte,
    subtitleVisible: sousTitre.visible,
    filterInfo: {
      // Verbalisation de figure, sinon celle de la première barre filtrée (#1453) :
      // elle ne sert qu'à ouvrir l'aperçu, les comptes restent par segment.
      verbalisation: verbalisationFiltreBarres,
      retenues: membresRetenusTotal,
      total: membresCandidatsTotal,
      erreur: erreurFiltreGlobale?.message ?? null,
    },
    titleAlign: spec.alignments?.title ?? FIGURE_ALIGNEMENT_DEFAUT,
    subtitleAlign: spec.alignments?.subtitle ?? FIGURE_ALIGNEMENT_DEFAUT,
    axes,
    points: [],
    nonTracees: { count: nonTracees.length, rows: nonTracees },
    legend: {
      visible: spec.display.legend,
      entries: legend.length
        ? entreesLegendeBarres(legend).map((entree, i) => ({ ...entree, color: legend[i]!.color }))
        : [{ key: 'series', label: PLURIELS_NIVEAUX[spec.rows.level], marker: 'dot' as const }],
    },
    sources: { visible: spec.display.sources, entries: sources },
    emptyText: erreurFiltreGlobale ? erreurFiltreGlobale.message : (toutesIndisponibles ? FIGURE_DONNEES_INDISPONIBLES_TERRITOIRE_TEXT : null),
    bars: {
      orientation: barsSpec.orientation,
      sort: barsSpec.sort,
      sortSousBarres,
      percentScale: barsSpec.percentScale,
      inclineLabels: barsSpec.inclineLabels ?? false,
      barWidth: barsSpec.barWidth ?? 'moyenne',
      repere: repereResoluBarres,
      nameSource: barsSpec.nameSource,
      colourSource: barsSpec.colourSource,
      sharedName: prefixeBarres,
      unit: unite,
      minimum: domaine.minimum,
      maximum: domaine.maximum,
      ticks,
      bars: triees,
      groupes: groupesModele,
      legend,
      emptyText: erreurFiltreGlobale ? erreurFiltreGlobale.message : (toutesIndisponibles ? FIGURE_DONNEES_INDISPONIBLES_TERRITOIRE_TEXT : null),
      toutesIndisponibles,
    },
  }
}

/** Une barre ajoutée par l'auteur : un segment complet, jamais une valeur. */
export function barreDe(cell: FigureCell, territory: FigureTerritoryBinding): FigureBar {
  return { segments: [{ cell, territory }] }
}
