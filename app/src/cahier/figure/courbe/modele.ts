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

import { celluleCoordinateLabel, celluleTexte, celluleTitreAxe, celluleUnit, resourceForCell } from '@/atelier/celluleLabels'
import { cellKey } from '@/atelier/state'
import type { AdmittedCohort, CohortSource } from '@/atelier/types'

import {
  FIGURE_BARRES_NON_DISPONIBLE_LABEL, FIGURE_COURBE_VIDE_TEXT, FIGURE_DONNEES_INDISPONIBLES_TERRITOIRE_TEXT,
  FIGURE_REASON_FILTRE_AUCUN_MEMBRE, FIGURE_REASON_MISSING_ROW, FIGURE_TITRE_VIDE, PLURIELS_NIVEAUX,
} from '../../content'
import { paletteCategorielleFigure } from '../couleurFigure'
import { alphaModele, couleurAvecAlpha, dedupliquerEntreesLegende } from '../core/alpha'
import { computeNumericColourScale } from '../core/echelleNumerique'
import { estChoixSourceCouleur, estReferenceCouleur } from '../core/source'
import { ECHELLE_COULEUR_DEFAUT, paletteCategorielleParDefaut } from '../echellesCouleur'
import { attributReference, indexReference } from '../referencesCouleur'
import type { ComposeFigureInput, FigureLegendEntry, FigureModel } from '../core/types'
import { domaineIncluantZero, indexCohorts, resolveCohortValue, sourcesOfReads } from '../core/cohortes'
import {
  analyserFiltrePourCible, lecturesFiltre, niveauxMembresFiltre, recalculerValeurSurPassants,
  resolutionSousTitreFiltre, resoudreFiltre, verbaliserFiltre,
} from '../core/filtre'
import type { FigureRepereAxis } from '../repere/types'
import { FIGURE_ALIGNEMENT_DEFAUT } from '../types'
import type { CahierFigureSpec, FigureCell, FigureLevel } from '../types'
import { resoudreTerritoire } from '../barres/modele'
import { prefixeCommun, resoudreNoms, sansPrefixe } from '../core/noms'
import { deployerCourbes, niveauLecteurBinding, totaliserComptesGenerateurs } from '../core/generateur'
import type { FigureBarTerritory } from '../barres/types'
import {
  axeVerrouille, celluleDeSerie, coordonneeAxe, libelleAxe, uniteAxe, uniteSerie,
} from './brouillon'
import type {
  FigureCourbeLegendEntry, FigureCourbePointModel, FigureCourbeSerieModel, FigureCourbeSpec,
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
    const level = niveauLecteurBinding(serie.territory, niveauCahier)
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
  // Variable de Couleur (#1539) : lue au territoire de chaque série.
  // Lecture tolérante du legacy courbe.colourSource quand la normalisation n'a pas tourné.
  const legacyColourSource = (courbe as unknown as { colourSource?: unknown }).colourSource
  const couleur = spec.encodings.colour
    ?? (legacyColourSource === 'territoire' || legacyColourSource === 'cellule'
      ? { kind: 'source' as const, par: legacyColourSource }
      : undefined)
  const couleurCellule = couleur && !estChoixSourceCouleur(couleur) && !estReferenceCouleur(couleur) ? couleur : null
  if (couleurCellule) {
    for (const serie of courbe.series) {
      const level = niveauLecteurBinding(serie.territory, spec.rows.level)
      reads.push({ cell: couleurCellule, level })
      reads.push(...niveauxMembresFiltre(spec.filtre, level).map((niveau) => ({ cell: couleurCellule, level: niveau })))
    }
  }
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
  // Couleur (#1539) : encodage partagé (source par territoire/indicateur, référence, ou Cellule numérique).
  // Lecture tolérante du legacy courbe.colourSource quand la normalisation n'a pas tourné.
  const legacyColourSource = (courbe as unknown as { colourSource?: unknown }).colourSource
  const sourceCouleur = spec.encodings.colour
    ?? (legacyColourSource === 'territoire' || legacyColourSource === 'cellule'
      ? { kind: 'source' as const, par: legacyColourSource }
      : undefined)
  const choixSource = estChoixSourceCouleur(sourceCouleur) ? sourceCouleur.par : null
  const refCouleur = estReferenceCouleur(sourceCouleur) ? attributReference(sourceCouleur.attribute) : undefined
  const celluleCouleurEnc = sourceCouleur && !estChoixSourceCouleur(sourceCouleur) && !estReferenceCouleur(sourceCouleur) ? sourceCouleur : undefined
  const ressourceCouleur = celluleCouleurEnc ? resourceForCell(discovery, celluleCouleurEnc.resource) : undefined
  const uniteCouleur = celluleCouleurEnc ? celluleUnit(ressourceCouleur, celluleCouleurEnc) : null
  const refParId = refCouleur ? indexReference(reference) : null
  const hasCategoriesCouleur = Boolean(spec.colours?.categories && Object.keys(spec.colours!.categories!).length)
  const echelleCouleur = celluleCouleurEnc ? (spec.colours?.scale ?? (hasCategoriesCouleur ? undefined : ECHELLE_COULEUR_DEFAUT)) : undefined
  const valeursCouleurParCle = new Map<string, number>()
  const modeCouleurSource = choixSource ?? (celluleCouleurEnc || refCouleur ? null : 'cellule')
  // Générateurs (#1487) : séries déployées avant la composition ordinaire ;
  // sans générateur, la part traverse le déploiement inchangée.
  const {
    series: seriesEffectives, generatedBy: genereParSerie, comptesMembres: comptesMembresGeneres,
    comptesGenerateurs,
  } = deployerCourbes(courbe, {
    reference,
    cahier,
    filtreFigure: filtreResolu.arbre,
    erreurFigure: erreurFiltre,
    cohorts: index,
    discovery,
  })
  const compteFiltreGenere = totaliserComptesGenerateurs(comptesGenerateurs)
  let segmentsGeneresAnalyses = false
  let membresRetenusTotal = 0
  let membresCandidatsTotal = 0

  // L'axe verrouillé de la Figure, et ses valeurs déclarées dans l'ordre du
  // catalogue — jamais un ordre calculé, jamais une valeur inventée.
  const premiereSerie = seriesEffectives[0] ?? courbe.series[0]
  const axe = axeVerrouille(courbe, discovery)
  const ressourceAxe = premiereSerie ? resourceForCell(discovery, premiereSerie.cell.resource) : undefined
  const axeLibelle = libelleAxe(ressourceAxe, axe)
  const axeUnite = uniteAxe(ressourceAxe, axe)
  const valeursAxe = coordonneeAxe(ressourceAxe, axe)?.values ?? []

  const couleurCellule = new Map<string, number>()
  const couleurTerritoire = new Map<string, number>()
  const series: FigureCourbeSerieModel[] = []

  seriesEffectives.forEach((serie, sourceIndex) => {
    const id = idSerie(serie, sourceIndex)
    const parentGenere = genereParSerie.get(id)
    const compteGenere = comptesMembresGeneres.get(id)
    const resource = resourceForCell(discovery, serie.cell.resource)
    const resolu = resoudreTerritoire(serie.territory, cahier, reference)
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
      let memberLevel: FigureLevel | undefined = compteGenere?.level
      let membresRetenus: number | undefined = compteGenere?.retenus
      let membresTotal: number | undefined = compteGenere?.total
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
          if (compteGenere) segmentsGeneresAnalyses = true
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
            if (recalcule.valeur !== null) { value = recalcule.valeur; reason = null }
          }
        } else {
          const lecture = resolveCohortValue(cell, resolu.niveau, resolu.territoire.territoire, index)
          reason = lecture.reason
          if (lecture.value !== null) { value = lecture.value; reason = null }
        }
        const cohort = parCle.get(`${cellKey(cell)}|${resolu.niveau}`)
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
      points.push({
        key: `${id}|${valeur.value}`,
        axisValue: valeur.value,
        axisLabel: ressourceAxe
          ? celluleCoordinateLabel(ressourceAxe, axe ?? '', valeur.value)
          : (valeur.label ?? valeur.value),
        value,
        reason,
        unit: uniteCellule,
        ...(passingMembers !== undefined ? { passingMembers, memberTotal } : {}),
        ...(memberLevel !== undefined ? { memberLevel } : {}),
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
    const name = courbe.nameSource === 'cellule' ? cellLabel : (nomTerritoire ?? cellLabel)
    // Couleur (#1539) : variable lue au territoire de la série, référence, ou choix par territoire/indicateur.
    let categoryKey: string
    let color = 'currentColor'
    let valeurCouleur: number | undefined
    if (celluleCouleurEnc) {
      categoryKey = cellKey(serie.cell)
      if (resolu) {
        const lectureCouleur = resolveCohortValue(celluleCouleurEnc, resolu.niveau, resolu.territoire.territoire, index)
        if (lectureCouleur.value !== null && Number.isFinite(lectureCouleur.value)) valeurCouleur = lectureCouleur.value
      }
    } else if (refCouleur && refParId) {
      const cat = resolu ? refCouleur.resolve(resolu.territoire as any, refParId) : null
      categoryKey = cat?.key ?? (resolu?.territoire.territoire ?? cellKey(serie.cell))
      if (!couleurTerritoire.has(categoryKey)) couleurTerritoire.set(categoryKey, couleurTerritoire.size)
      const palette = paletteCategorielleParDefaut().colors
      color = spec.colours?.categories?.[categoryKey]
        ?? palette[couleurTerritoire.get(categoryKey)! % Math.max(1, palette.length)]
        ?? 'currentColor'
    } else {
      const par = choixSource ?? 'cellule'
      categoryKey = par === 'cellule'
        ? cellKey(serie.cell)
        : (resolu?.territoire.territoire ?? cellKey(serie.cell))
      const rangs = par === 'cellule' ? couleurCellule : couleurTerritoire
      if (!rangs.has(categoryKey)) rangs.set(categoryKey, rangs.size)
      const palette = paletteCategorielleFigure()
      color = spec.colours?.categories?.[categoryKey]
        ?? palette[rangs.get(categoryKey)! % Math.max(1, palette.length)]
        ?? 'currentColor'
    }
    // Alpha de la série (#1489) : même teinte éclaircie sur la couleur résolue, jamais une autre palette.
    const alpha = alphaModele(serie.alpha)
    color = couleurAvecAlpha(color, alpha)
    if (valeurCouleur !== undefined) valeursCouleurParCle.set(id, valeurCouleur)
    series.push({
      id,
      key: id,
      name,
      categoryKey,
      cellLabel,
      territory: territoireSerie,
      color,
      ...(alpha !== undefined ? { alpha } : {}),
      points,
      segments,
      isoles,
      missing: points.every((point) => point.value === null),
      sourceIndex,
      ...(parentGenere ? { generatedBy: parentGenere } : {}),
    })
  })
  if (!segmentsGeneresAnalyses) {
    membresRetenusTotal += compteFiltreGenere.retenus
    membresCandidatsTotal += compteFiltreGenere.total
  }

  // Le nom d'une série est la part qui la distingue des autres ; la part
  // commune monte dans le titre, jamais répétée série après série.
  const libellesCourbe = courbe.labels ?? {}
  const etiquetteParent = (serie: FigureCourbeSerieModel): string => (serie.generatedBy
    ? libellesCourbe[serie.generatedBy]?.trim() ?? ''
    : '')
  // Lois automatiques d'abord, sur les seuls noms automatiques (part commune
  // puis suffixe de territoire sur les doublons) : un nom écrit ne perturbe
  // jamais les noms laissés en automatique.
  const nomsAuto = resoudreNoms(
    series.map((serie) => ({ nom: serie.name, territoire: serie.territory?.nom ?? null })),
    courbe.nameSource,
  )
  // Un nom écrit — sur la série elle-même ou sur sa génératrice parente (#1488)
  // — est VERBATIM : il remplace l'auto, sans préfixe ni suffixe de territoire.
  const nomsEcrits = series.map((serie) =>
    libellesCourbe[serie.id]?.trim() || etiquetteParent(serie) || null)
  const tousEcrits = nomsEcrits.every((nom): nom is string => nom !== null)
  const prefixeSeries = tousEcrits
    ? (courbe.nameSource === 'cellule' ? prefixeCommun(nomsEcrits) : '')
    : nomsAuto.prefixe
  // « Auto » = defaultName ; le nom écrit reste exactement tel qu'écrit.
  for (const [index, serie] of series.entries()) {
    const ecrit = nomsEcrits[index]
    serie.name = ecrit ?? nomsAuto.noms[index]!
    serie.defaultName = nomsAuto.noms[index]!
    if (ecrit) serie.customLabel = true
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
    const analyseFiltre = analyserFiltrePourCible(filtreResolu.arbre, focal.territoire, 'courbe', contexteFiltre)
    if (analyseFiltre.effet === 'membres') {
      if (analyseFiltre.passants.length === 0) return null
      const recalcule = recalculerValeurSurPassants(repereMesure.cellule, analyseFiltre, contexteFiltre)
      if (recalcule.valeur === null || !Number.isFinite(recalcule.valeur)) return null
      const valeur = recalcule.valeur
      return { value: valeur, ...(libelle ? { label: libelle } : {}), axis: 'y' as FigureRepereAxis }
    }
    const lecture = resolveCohortValue(repereMesure.cellule, focal.niveau, focal.territoire.territoire, index)
    if (lecture.value === null || !Number.isFinite(lecture.value)) return null
    const valeur = lecture.value
    return { value: valeur, ...(libelle ? { label: libelle } : {}), axis: 'y' as FigureRepereAxis }
  })()
  if (repere) valeursTracees.push(repere.value)
  const domaine = domaineIncluantZero(valeursTracees)
  const ticks = Array.from({ length: 5 }, (_, i) => domaine.minimum + ((domaine.maximum - domaine.minimum) * i) / 4)

  // Variable de Couleur numérique (#1539) : échelle partagée, comme le Nuage.
  let colourLegend: FigureModel['colourLegend'] | undefined
  if (celluleCouleurEnc && echelleCouleur) {
    const titreEchelle = celluleTitreAxe(ressourceCouleur, celluleCouleurEnc)
    const computed = computeNumericColourScale(valeursCouleurParCle, echelleCouleur, titreEchelle, uniteCouleur)
    if (computed) {
      for (const serie of series) {
        const color = computed.pointColors.get(serie.id)
        if (color) serie.color = couleurAvecAlpha(color, alphaModele(serie.alpha))
      }
      colourLegend = computed.legend
    }
  }

  let legend: FigureCourbeLegendEntry[] = []
  const seriesPourPrefixe: FigureCourbeSerieModel[] = []
  const generatricesVues = new Set<string>()
  const pousserLegendeCourbe = (serie: FigureCourbeSerieModel, label: string, key = serie.id): void => {
    legend.push({
      key,
      categoryKey: serie.categoryKey,
      ...(serie.alpha !== undefined ? { alpha: serie.alpha } : {}),
      label,
      color: serie.color,
      missing: serie.missing,
    })
    seriesPourPrefixe.push(serie)
  }
  const parSource = choixSource ?? 'cellule'
  if (!celluleCouleurEnc) {
  for (const serie of series) {
    if (!serie.generatedBy) {
      pousserLegendeCourbe(serie, serie.name)
      continue
    }
    const parentId = serie.generatedBy
    if (parSource === 'territoire' || refCouleur) {
      // Légende Territoire : chaque membre est un territoire distinct (couleur/identité propres).
      pousserLegendeCourbe(serie, serie.name)
      continue
    }
    // Légende Variable (cellule) : les membres générés partagent la variable.
    // Une seule entrée par unité d'auteur (le parent), jamais les membres (#1489 ronde 5).
    if (generatricesVues.has(parentId)) continue
    generatricesVues.add(parentId)
    const membres = series.filter((s) => s.generatedBy === parentId)
    const authoredIndex = courbe.series.findIndex((a, i) => idSerie(a, i) === parentId)
    const authored = authoredIndex >= 0 ? courbe.series[authoredIndex] : null
    const ecrit = authored ? courbe.labels?.[parentId]?.trim() : undefined
    const premier = membres[0] ?? serie
    const source = authored?.territory.kind === 'generator' ? authored.territory.source : authored?.territory
    const resoluSource = source ? resoudreTerritoire(source, cahier, reference) : null
    const nomSource = resoluSource
      ? (resoluSource.territoire.nom !== resoluSource.territoire.territoire
        ? resoluSource.territoire.nom
        : reference.find((c) => c.territoire === resoluSource.territoire.territoire)?.nom ?? resoluSource.territoire.nom)
      : null
    const nomAutoParent = authored
      ? (courbe.nameSource === 'cellule'
        ? celluleTexte(resourceForCell(discovery, authored.cell.resource), authored.cell)
        : (nomSource ?? celluleTexte(resourceForCell(discovery, authored.cell.resource), authored.cell)))
      : premier.name
    const nomParent = ecrit || nomAutoParent
    legend.push({
      key: parentId,
      categoryKey: premier.categoryKey,
      ...(premier.alpha !== undefined ? { alpha: premier.alpha } : {}),
      label: nomParent,
      color: premier.color,
      missing: membres.every((m) => m.missing),
    })
    // Le préfixe commun ne doit pas rogner un nom écrit (verbatim).
    seriesPourPrefixe.push({ ...premier, customLabel: Boolean(ecrit) })
  }
  }
  const prefixeLegende = (!celluleCouleurEnc && parSource === 'cellule' && !refCouleur) ? prefixeCommun(legend.map((e) => e.label)) : ''
  if (prefixeLegende) {
    // Un nom écrit reste verbatim dans la légende aussi (#1488) : seule la part
    // automatique en est retirée.
    for (const [index, entree] of legend.entries()) {
      if (!seriesPourPrefixe[index]?.customLabel) entree.label = sansPrefixe(entree.label, prefixeLegende)
    }
  }
  // Filet de sécurité : déduplique les doublons explicites identiques (#1489 ronde 2).
  legend = dedupliquerEntreesLegende(legend)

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
  const titreFigure = prefixeSeries || series[0]?.name || FIGURE_TITRE_VIDE
  const vide = series.length === 0
  const texteVide = erreurFiltre
    ? erreurFiltre
    : vide
      ? FIGURE_COURBE_VIDE_TEXT
      : toutesIndisponibles ? FIGURE_DONNEES_INDISPONIBLES_TERRITOIRE_TEXT : null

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
      ...(compteFiltreGenere.memberLevel !== undefined ? { memberLevel: compteFiltreGenere.memberLevel } : {}),
    },
    titleAlign: spec.alignments?.title ?? FIGURE_ALIGNEMENT_DEFAUT,
    subtitleAlign: spec.alignments?.subtitle ?? FIGURE_ALIGNEMENT_DEFAUT,
    axes,
    points: [],
    nonTracees: { count: nonTracees.length, rows: nonTracees },
    legend: {
      visible: spec.display.legend,
      entries: colourLegend
        ? colourLegend.bands.map((band) => ({ key: band.key, label: band.label, marker: 'dot' as const, color: band.color }))
        : legend.length
          ? entreesLegendeCourbes(legend)
          : [{ key: 'series', label: PLURIELS_NIVEAUX[spec.rows.level], marker: 'line' as const }],
    },
    ...(colourLegend ? { colourLegend } : {}),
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
      colourSource: modeCouleurSource,
      points: spec.display.points === true,
      sharedName: prefixeSeries,
      unit: unite,
      minimum: domaine.minimum,
      maximum: domaine.maximum,
      ticks,
      series,
      legend,
      emptyText: texteVide,
      toutesIndisponibles,
    },
  }
}
