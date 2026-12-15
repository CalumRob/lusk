/**
 * La composition d'une Figure Courbe (#1471).
 *
 * Même loi que le Nuage et les Barres pour les valeurs : une Cellule se lit
 * dans sa cohorte, au niveau du territoire que la série déclare, et une valeur
 * absente est comptée absente, jamais zéro. Ce module possède les règles
 * propres à la Courbe : l'axe verrouillé de la Figure, les points dans l'ordre
 * déclaré de l'axe, les traits coupés à chaque trou, les points isolés, les
 * noms et couleurs des séries, et le repère de l'axe de mesure.
 *
 * Une série explicite n'est JAMAIS cachée par le filtre de population : la
 * liste des séries est celle de l'auteur. Une condition plus fine que le
 * niveau du point le recalcule sur ses membres passants par la loi partagée
 * (ADR-0053) — absente honnêtement quand les composantes manquent.
 */

import { celluleCoordinateLabel, celluleTexte, celluleUnit, resourceForCell } from '@/atelier/celluleLabels'
import { cellKey } from '@/atelier/state'
import type { AdmittedCohort, CohortSource } from '@/atelier/types'
import { valeurAffichage } from '@/payload/selectors'

import {
  FIGURE_BARRES_NON_DISPONIBLE_LABEL, FIGURE_COURBE_POPULATION_LABEL, FIGURE_COURBE_POPULATION_SANS_NIVEAU_TEXT,
  FIGURE_COURBE_POPULATION_VIDE_TEXT, FIGURE_COURBE_VIDE_TEXT, FIGURE_DONNEES_INDISPONIBLES_TERRITOIRE_TEXT,
  FIGURE_REASON_FILTRE_AUCUN_MEMBRE, FIGURE_REASON_MISSING_ROW, FIGURE_TITRE_VIDE, PLURIELS_NIVEAUX,
} from '../../content'
import { paletteCategorielleFigure } from '../couleurFigure'
import type { ComposeFigureInput, FigureLegendEntry, FigureModel } from '../core/types'
import { domaineIncluantZero, indexCohorts, resolveCohortValue, sourcesOfReads } from '../core/cohortes'
import {
  analyserFiltrePourCible, lecturesFiltre, membresPopulationFiltre, niveauxMembresFiltre,
  recalculerValeurSurPassants, resolutionSousTitreFiltre, resoudreFiltre, verbaliserFiltre,
} from '../core/filtre'
import type { FigureRepereAxis } from '../repere/types'
import { FIGURE_ALIGNEMENT_DEFAUT } from '../types'
import type { CahierFigureSpec, FigureCell, FigureLevel } from '../types'
import type { Territoire } from '@/payload/types'
import { resoudreTerritoire, prefixeCommun, sansPrefixe } from '../barres/modele'
import type { FigureBarTerritory } from '../barres/types'
import {
  axeVerrouille, celluleDeSerie, coordonneeAxe, libelleAxe, uniteAxe, uniteSerie,
} from './brouillon'
import type {
  FigureCourbeLegendEntry, FigureCourbePointModel, FigureCourbeSerie, FigureCourbeSerieModel,
  FigureCourbeSpec,
} from './types'
import { idSerie } from './types'

/** Les Cellules de base des séries d'une Courbe, une fois chacune (l'axe n'est pas fixé). */
export function cellulesDesCourbes(spec: FigureCourbeSpec): FigureCell[] {
  const seen = new Set<string>()
  const out: FigureCell[] = []
  for (const serie of spec.series) {
    const key = cellKey(serie.cell)
    if (seen.has(key)) continue
    seen.add(key)
    out.push(serie.cell)
  }
  return out
}

/**
 * Les Cellules réellement lues par une Courbe : chaque série × chaque valeur
 * déclarée de l'axe, au niveau du territoire de la série. Sans découverte,
 * l'axe et ses valeurs sont inconnus : aucune lecture n'est inventée.
 */
export function lecturesDesCourbes(
  spec: CahierFigureSpec,
  discovery: readonly FigureComposeDiscovery[],
  niveauCahier: FigureLevel,
): Array<{ cell: FigureCell; level: FigureLevel }> {
  const courbe = spec.courbe
  if (!courbe) return []
  const axe = axeVerrouille(courbe, discovery)
  if (!axe) return []
  const out: Array<{ cell: FigureCell; level: FigureLevel }> = []
  for (const serie of courbe.series) {
    const resource = resourceForCell(discovery, serie.cell.resource)
    const valeurs = coordonneeAxe(resource, axe)?.values ?? []
    // Un rattachement population (#1472) se lit à SON niveau, jamais au niveau
    // du Cahier : le plan de lecture couvre les membres même sans série explicite.
    // Sans niveau choisi, aucune lecture de membre n'est planifiée.
    if (serie.territory.kind === 'population' && !serie.territory.level) continue
    const level = serie.territory.kind === 'population'
      ? serie.territory.level!
      : serie.territory.kind === 'fixed' ? serie.territory.type : niveauCahier
    for (const valeur of valeurs) out.push({ cell: celluleDeSerie(serie, axe, valeur.value), level })
  }
  return out
}

/** La découverte producteur, réduite à ce que ce module lit. */
type FigureComposeDiscovery = ComposeFigureInput['discovery'][number]

/** Les sources servies d'une Figure Courbe, une fois chacune. */
export function sourcesDesCourbes(
  spec: CahierFigureSpec,
  cohorts: readonly AdmittedCohort[],
  discovery: readonly FigureComposeDiscovery[],
): CohortSource[] {
  const courbe = spec.courbe
  if (!courbe) return []
  const byKey = new Map(cohorts.map((cohort) => [cohort.key, cohort]))
  const lectures = lecturesDesCourbes(spec, discovery, spec.rows.level)
  const reads = [
    ...lectures,
    ...lecturesFiltre(spec.filtre),
    ...lectures.flatMap((lecture) =>
      niveauxMembresFiltre(spec.filtre, lecture.level).map((niveau) => ({ cell: lecture.cell, level: niveau }))),
  ]
  return sourcesOfReads(reads, byKey)
}

/**
 * Les traits continus d'une série : les indices consécutifs disponibles. Un
 * trou coupe le trait ; un point seul reste un point isolé, jamais relié.
 */
export function traitsDeSerie(points: readonly { value: number | null }[]): { segments: number[][]; isoles: number[] } {
  const segments: number[][] = []
  const isoles: number[] = []
  let courant: number[] = []
  const fermer = (): void => {
    if (courant.length > 1) segments.push(courant)
    else if (courant.length === 1) isoles.push(courant[0]!)
    courant = []
  }
  points.forEach((point, index) => {
    if (point.value === null) { fermer(); return }
    courant.push(index)
  })
  fermer()
  return { segments, isoles }
}

/** La légende d'une Courbe : une entrée par série, dans l'ordre écrit. */
export function entreesLegendeCourbes(legend: readonly FigureCourbeLegendEntry[]): FigureLegendEntry[] {
  return legend.map((entree) => ({
    key: entree.key,
    label: entree.missing ? `${entree.label} (${FIGURE_BARRES_NON_DISPONIBLE_LABEL})` : entree.label,
    marker: 'line' as const,
    color: entree.color,
  }))
}

/** Compose une Figure Courbe : une ligne par série, jamais un zéro inventé. */
export function composeFigureCourbe(input: ComposeFigureInput): FigureModel {
  const { spec, reference, cohorts: admitted, discovery } = input
  const courbe = spec.courbe!
  const cahier = input.cahierTerritory ?? null
  const index = indexCohorts(admitted)
  const parCle = new Map(admitted.map((cohort) => [cohort.key, cohort]))
  const sources: CohortSource[] = []
  const sourcesVues = new Set<string>()
  let unite: string | null = null
  // Filtre de population (#1089) : la liste des séries ne bouge jamais ; un
  // point agrégé depuis le niveau d'un prédicat se recalcule sur ses passants.
  // Territoire focal du Cahier (#1463) : les prédicats relatifs se résolvent sur lui.
  const contexteFiltre = { reference, cohorts: index, discovery, territoireFocal: cahier }
  const filtreResolu = resoudreFiltre(spec.filtre)
  const erreurFiltre = filtreResolu.erreur?.message ?? null
  let membresRetenusTotal = 0
  let membresCandidatsTotal = 0

  // L'axe verrouillé de la Figure, et ses valeurs déclarées dans l'ordre du
  // catalogue — jamais un ordre calculé, jamais une valeur inventée.
  const premiereSerie = courbe.series[0]
  const axe = axeVerrouille(courbe, discovery)
  const ressourceAxe = premiereSerie ? resourceForCell(discovery, premiereSerie.cell.resource) : undefined
  const axeLibelle = libelleAxe(ressourceAxe, axe)
  const axeUnite = uniteAxe(ressourceAxe, axe)
  const valeursAxe = coordonneeAxe(ressourceAxe, axe)?.values ?? []

  const couleurCellule = new Map<string, number>()
  const couleurTerritoire = new Map<string, number>()
  const series: FigureCourbeSerieModel[] = []

  /** Compose une ligne de série : valeur publiée ou absence honnête, jamais un zéro inventé. */
  const construireSerie = (params: {
    baseSerie: FigureCourbeSerie
    id: string
    key: string
    resolu: { territoire: Territoire; niveau: FigureLevel } | null
    generatedBy?: { serieId: string; level: FigureLevel }
    focal: boolean
    sourceIndex: number
  }): void => {
    const { baseSerie: serie, id, key, resolu, generatedBy, focal, sourceIndex } = params
    const generated = generatedBy !== undefined
    const resource = resourceForCell(discovery, serie.cell.resource)
    const uniteCellule = uniteSerie(serie, discovery, axe)
    if (unite === null && uniteCellule) unite = uniteCellule
    const points: FigureCourbePointModel[] = []
    let territoireSerie: FigureBarTerritory | null = null
    if (resolu) {
      territoireSerie = { id: resolu.territoire.territoire, type: resolu.territoire.type, nom: resolu.territoire.nom }
    }
    for (const valeur of valeursAxe) {
      const cell = axe ? celluleDeSerie(serie, axe, valeur.value) : serie.cell
      let value: number | null = null
      let reason: string | null = null
      let passingMembers: number | undefined
      let memberTotal: number | undefined
      let memberLevel: FigureLevel | undefined
      let membresRetenus: number | undefined
      let membresTotal: number | undefined
      if (!resolu) {
        reason = FIGURE_REASON_MISSING_ROW
      } else if (erreurFiltre) {
        reason = erreurFiltre
        passingMembers = 0
        memberTotal = 0
        membresRetenus = 0
        membresTotal = 0
      } else {
        const analyseFiltre = analyserFiltrePourCible(filtreResolu.arbre, resolu.territoire, 'courbe', contexteFiltre)
        if (analyseFiltre.effet === 'membres') {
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
            const recalcule = recalculerValeurSurPassants(cell, analyseFiltre, contexteFiltre)
            passingMembers = recalcule.eligibles
            reason = recalcule.raison
            if (recalcule.valeur !== null) { value = valeurAffichage(recalcule.valeur, uniteCellule); reason = null }
          }
        } else {
          const lecture = resolveCohortValue(cell, resolu.niveau, resolu.territoire.territoire, index)
          reason = lecture.reason
          if (lecture.value !== null) { value = valeurAffichage(lecture.value, uniteCellule); reason = null }
        }
        const cohort = parCle.get(`${cellKey(cell)}|${resolu.niveau}`)
        if (cohort && cohort.availability.status === 'available') {
          for (const ligne of cohort.values) {
            for (const source of ligne.sources) {
              const sourceKey = `${source.sourceId}|${source.vintageId ?? ''}|${source.version ?? ''}`
              if (sourcesVues.has(sourceKey)) continue
              sourcesVues.add(sourceKey)
              sources.push(source)
            }
          }
        }
      }
      points.push({
        key: `${key}|${valeur.value}`,
        axisValue: valeur.value,
        axisLabel: ressourceAxe
          ? celluleCoordinateLabel(ressourceAxe, axe ?? '', valeur.value)
          : (valeur.label ?? valeur.value),
        value,
        reason,
        unit: uniteCellule,
        ...(passingMembers !== undefined ? { passingMembers, memberTotal, memberLevel } : {}),
        ...(membresRetenus !== undefined ? { membresRetenus, membresTotal } : {}),
      })
    }
    const { segments, isoles } = traitsDeSerie(points)
    const cellLabel = celluleTexte(resource, serie.cell)
    const nomTerritoire = resolu
      ? (resolu.territoire.nom !== resolu.territoire.territoire
        ? resolu.territoire.nom
        : reference.find((candidat) => candidat.territoire === resolu.territoire.territoire)?.nom ?? resolu.territoire.nom)
      : null
    // Une ligne générée par population (#1472) est nommée par son membre ;
    // la Cellule reste portée par `cellLabel` (en-tête d'infobulle).
    const name = generated
      ? (nomTerritoire ?? cellLabel)
      : (courbe.nameSource === 'cellule' ? cellLabel : (nomTerritoire ?? cellLabel))
    const categoryKey = courbe.colourSource === 'cellule'
      ? cellKey(serie.cell)
      : (resolu?.territoire.territoire ?? cellKey(serie.cell))
    const rangs = courbe.colourSource === 'cellule' ? couleurCellule : couleurTerritoire
    if (!rangs.has(categoryKey)) rangs.set(categoryKey, rangs.size)
    const palette = paletteCategorielleFigure()
    let color = spec.colours?.categories?.[categoryKey]
      ?? palette[rangs.get(categoryKey)! % Math.max(1, palette.length)]
      ?? 'currentColor'
    // Demi-teinte (#1452) : même teinte à ~45 %, le motif color-mix partagé.
    if (!generated && serie.demiTeinte) color = `color-mix(in srgb, ${color} 45%, transparent)`
    // Lignes générées (#1472) : le membre focal du Cahier reste pleine couleur,
    // les autres sont des pairs à ~45 % — visuel seulement, aucun drapeau
    // demiTeinte stocké (la demi-teinte manuelle reste propre aux explicites).
    if (generated && !focal) color = `color-mix(in srgb, ${color} 45%, transparent)`
    series.push({
      id,
      key,
      name,
      categoryKey,
      cellLabel,
      territory: territoireSerie,
      color,
      ...(!generated && serie.demiTeinte ? { demiTeinte: true } : {}),
      ...(generatedBy ? { generatedBy } : {}),
      ...(generated && focal ? { isFocal: true } : {}),
      points,
      segments,
      isoles,
      missing: points.every((point) => point.value === null),
      sourceIndex,
    })
  }

  courbe.series.forEach((serie, sourceIndex) => {
    const id = idSerie(serie, sourceIndex)
    if (serie.territory.kind === 'population') {
      // Un rattachement population (#1472) se déploie en une ligne par membre
      // du niveau qui passe le filtre ; un membre exclu n'a pas de ligne.
      // Sans niveau délibérément choisi : aucune expansion, aucune lecture.
      if (erreurFiltre) return
      const level = serie.territory.level
      if (!level) return
      for (const membre of membresPopulationFiltre(filtreResolu.arbre, level, contexteFiltre)) {
        const cle = `${id}|${membre.territoire}`
        construireSerie({
          baseSerie: serie,
          id: cle,
          key: cle,
          resolu: { territoire: membre, niveau: level },
          generatedBy: { serieId: id, level },
          focal: Boolean(cahier && cahier.type === membre.type && cahier.territoire === membre.territoire),
          sourceIndex,
        })
      }
      return
    }
    const resolu = resoudreTerritoire(serie.territory, cahier, reference)
    construireSerie({ baseSerie: serie, id, key: id, resolu, focal: false, sourceIndex })
  })

  // Les règles de nom des séries EXPLICITES (part commune, doublons, noms
  // écrits par id) restent inchangées ; une ligne générée garde le nom de son
  // membre et ne se surcharge pas (#1472).
  const explicites = series.filter((serie) => !serie.generatedBy)
  // Le nom d'une série est la part qui la distingue des autres ; la part
  // commune monte dans le titre, jamais répétée série après série.
  const prefixeSeries = courbe.nameSource === 'cellule'
    ? prefixeCommun(explicites.map((serie) => serie.name))
    : ''
  if (prefixeSeries) {
    for (const serie of explicites) serie.name = sansPrefixe(serie.name, prefixeSeries)
  }
  // Deux séries au même nom (la même Cellule sur deux territoires) se
  // distinguent par leur territoire ; les autres n'y touchent pas.
  if (courbe.nameSource === 'cellule') {
    const occurrences = new Map<string, number>()
    for (const serie of explicites) occurrences.set(serie.name, (occurrences.get(serie.name) ?? 0) + 1)
    for (const serie of explicites) {
      if ((occurrences.get(serie.name) ?? 0) > 1 && serie.territory) serie.name = `${serie.name} · ${serie.territory.nom}`
    }
  }
  // Le nom écrit par l'auteur (par id) remplace l'auto ; « Auto » = defaultName.
  for (const serie of series) {
    serie.defaultName = serie.name
    if (serie.generatedBy) continue
    const ecrit = courbe.labels?.[serie.id]?.trim()
    if (ecrit) {
      serie.name = ecrit
      serie.customLabel = true
    }
  }

  const toutesIndisponibles = series.length > 0 && series.every((serie) => serie.missing)
  const valeursTracees = series.flatMap((serie) =>
    serie.points.filter((point) => point.value !== null).map((point) => point.value!))

  // Le repère de l'axe de mesure (y), comme les Barres : valeur fixe, ou
  // Cellule variable lue sur le territoire focal et recalculée sous filtre.
  const repereMesure = courbe.reperes?.y
  const repere = (() => {
    if (!repereMesure) return null
    const libelle = repereMesure.label?.trim()
    if ('value' in repereMesure) {
      return { value: repereMesure.value, ...(libelle ? { label: libelle } : {}), axis: 'y' as FigureRepereAxis }
    }
    const focal = resoudreTerritoire({ kind: 'cahier' }, cahier, reference)
    if (!focal) return null
    if (filtreResolu.erreur) return null
    const ressource = resourceForCell(discovery, repereMesure.cellule.resource)
    const uniteRepere = celluleUnit(ressource, repereMesure.cellule)
    const analyseFiltre = analyserFiltrePourCible(filtreResolu.arbre, focal.territoire, 'courbe', contexteFiltre)
    if (analyseFiltre.effet === 'membres') {
      if (analyseFiltre.passants.length === 0) return null
      const recalcule = recalculerValeurSurPassants(repereMesure.cellule, analyseFiltre, contexteFiltre)
      if (recalcule.valeur === null || !Number.isFinite(recalcule.valeur)) return null
      const valeur = valeurAffichage(recalcule.valeur, uniteRepere)
      return { value: valeur, ...(libelle ? { label: libelle } : {}), axis: 'y' as FigureRepereAxis }
    }
    const lecture = resolveCohortValue(repereMesure.cellule, focal.niveau, focal.territoire.territoire, index)
    if (lecture.value === null || !Number.isFinite(lecture.value)) return null
    const valeur = valeurAffichage(lecture.value, uniteRepere)
    return { value: valeur, ...(libelle ? { label: libelle } : {}), axis: 'y' as FigureRepereAxis }
  })()
  if (repere) valeursTracees.push(repere.value)
  const domaine = domaineIncluantZero(valeursTracees)
  const ticks = Array.from({ length: 5 }, (_, i) => domaine.minimum + ((domaine.maximum - domaine.minimum) * i) / 4)

  // Légende (#1472) : une entrée par série explicite, et AU PLUS DEUX entrées
  // par population — le focal (nom du territoire, pleine couleur) et les pairs
  // agrégés (« Population », teinte à 45 %) — jamais une entrée par membre.
  const legend: FigureCourbeLegendEntry[] = []
  courbe.series.forEach((serieSpec, sourceIndex) => {
    const serieId = idSerie(serieSpec, sourceIndex)
    if (serieSpec.territory.kind === 'population') {
      if (!serieSpec.territory.level) return
      const lignes = series.filter((ligne) => ligne.generatedBy?.serieId === serieId)
      const focale = lignes.find((ligne) => ligne.isFocal)
      const pairs = lignes.filter((ligne) => !ligne.isFocal)
      if (focale) {
        legend.push({
          key: focale.key,
          categoryKey: focale.categoryKey,
          ...(focale.demiTeinte ? { demiTeinte: true } : {}),
          label: focale.name,
          color: focale.color,
          missing: focale.missing,
        })
      }
      if (pairs.length) {
        const premier = pairs[0]!
        legend.push({
          key: `${serieId}|population`,
          categoryKey: premier.categoryKey,
          label: FIGURE_COURBE_POPULATION_LABEL,
          color: premier.color,
          missing: pairs.every((pair) => pair.missing),
        })
      }
      return
    }
    const ligne = series.find((candidat) => !candidat.generatedBy && candidat.id === serieId)
    if (!ligne) return
    legend.push({
      key: ligne.key,
      categoryKey: ligne.categoryKey,
      ...(ligne.demiTeinte ? { demiTeinte: true } : {}),
      label: ligne.name,
      color: ligne.color,
      missing: ligne.missing,
    })
  })
  const clesExplicites = new Set(explicites.map((serie) => serie.key))
  const prefixeLegende = courbe.colourSource === 'cellule'
    ? prefixeCommun(legend.filter((entree) => clesExplicites.has(entree.key)).map((entree) => entree.label))
    : ''
  if (prefixeLegende) {
    for (const entree of legend) {
      if (clesExplicites.has(entree.key)) entree.label = sansPrefixe(entree.label, prefixeLegende)
    }
  }

  const axes: FigureModel['axes'] = {}
  if (premiereSerie) {
    const xTitreDefaut = [axeLibelle, axeUnite ? `(${axeUnite})` : null].filter(Boolean).join(' ')
    const xOverride = spec.texts.x
    const yTitreDefaut = unite ?? ''
    const yOverride = spec.texts.y
    axes.x = {
      encoding: 'x',
      cell: premiereSerie.cell,
      title: xOverride || xTitreDefaut,
      defaultTitle: xTitreDefaut,
      generated: !xOverride,
      visible: spec.display.axisTitles,
      unit: axeUnite,
      minimum: 0,
      maximum: Math.max(1, valeursAxe.length),
    }
    axes.y = {
      encoding: 'y',
      cell: premiereSerie.cell,
      title: yOverride || yTitreDefaut,
      defaultTitle: yTitreDefaut,
      generated: !yOverride,
      visible: spec.display.axisTitles,
      unit: unite,
      minimum: domaine.minimum,
      maximum: domaine.maximum,
    }
  }

  const sousTitre = resolutionSousTitreFiltre(
    spec,
    { discovery, reference },
    new Map(series.map((serie) => [serie.id, serie.name])),
  )
  const nonTracees = series.filter((serie) => serie.missing).map((serie) => ({
    territory: serie.territory ?? { id: '', type: spec.rows.level, nom: serie.name },
    reasons: [...new Set(serie.points.map((point) => point.reason).filter((raison): raison is string => Boolean(raison)))],
  }))
  // Sans série explicite, le titre auto d'une population est la Cellule commune
  // des lignes générées, jamais le nom d'un membre arbitraire.
  const premiereGeneree = series.find((serie) => serie.generatedBy)
  const titreFigure = prefixeSeries
    || (premiereGeneree && explicites.length === 0 ? premiereGeneree.cellLabel : series[0]?.name)
    || FIGURE_TITRE_VIDE
  const vide = series.length === 0
  const aPopulation = courbe.series.some((serie) => serie.territory.kind === 'population')
  const populationSansNiveau = courbe.series.some((serie) =>
    serie.territory.kind === 'population' && !serie.territory.level)
  const texteVide = erreurFiltre
    ? erreurFiltre
    : vide
      ? (populationSansNiveau
        ? FIGURE_COURBE_POPULATION_SANS_NIVEAU_TEXT
        : aPopulation ? FIGURE_COURBE_POPULATION_VIDE_TEXT : FIGURE_COURBE_VIDE_TEXT)
      : toutesIndisponibles ? FIGURE_DONNEES_INDISPONIBLES_TERRITOIRE_TEXT : null
  // Aperçu du filtre (#1472) : le compte agrégé d'une population — membres
  // retenus (lignes générées) sur les candidats du niveau de rattachement.
  const populationCounts = courbe.series.flatMap((serieSpec, sourceIndex) => {
    if (serieSpec.territory.kind !== 'population' || !serieSpec.territory.level) return []
    const level = serieSpec.territory.level
    const serieId = idSerie(serieSpec, sourceIndex)
    return [{
      level,
      total: reference.filter((territoire) => territoire.type === level).length,
      retenus: series.filter((ligne) => ligne.generatedBy?.serieId === serieId).length,
    }]
  })

  return {
    mark: spec.mark,
    level: spec.rows.level,
    title: spec.texts.title || titreFigure,
    titleGenerated: !spec.texts.title,
    titleVisible: spec.display.title,
    subtitle: sousTitre.texte,
    subtitleVisible: sousTitre.visible,
    filterInfo: {
      verbalisation: verbaliserFiltre(spec.filtre, { discovery, reference }),
      retenues: membresRetenusTotal,
      total: membresCandidatsTotal,
      erreur: erreurFiltre,
    },
    titleAlign: spec.alignments?.title ?? FIGURE_ALIGNEMENT_DEFAUT,
    subtitleAlign: spec.alignments?.subtitle ?? FIGURE_ALIGNEMENT_DEFAUT,
    axes,
    points: [],
    nonTracees: { count: nonTracees.length, rows: nonTracees },
    legend: {
      visible: spec.display.legend,
      entries: legend.length
        ? entreesLegendeCourbes(legend)
        : [{ key: 'series', label: PLURIELS_NIVEAUX[spec.rows.level], marker: 'line' as const }],
    },
    sources: { visible: spec.display.sources, entries: sources },
    emptyText: texteVide,
    courbe: {
      axe,
      axeLabel: axeLibelle,
      axeUnit: axeUnite,
      axisValues: valeursAxe.map((valeur) => valeur.value),
      axisLabels: series[0]?.points.map((point) => point.axisLabel) ?? valeursAxe.map((valeur) => valeur.label ?? valeur.value),
      inclineLabels: courbe.inclineLabels ?? false,
      repere,
      nameSource: courbe.nameSource,
      colourSource: courbe.colourSource,
      points: spec.display.points === true,
      sharedName: prefixeSeries,
      unit: unite,
      minimum: domaine.minimum,
      maximum: domaine.maximum,
      ticks,
      series,
      legend,
      ...(populationCounts.length ? { populationCounts } : {}),
      emptyText: texteVide,
      toutesIndisponibles,
    },
  }
}
