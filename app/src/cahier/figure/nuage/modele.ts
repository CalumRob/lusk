/**
 * La composition d'une Figure de type Nuage (#1272), module Nuage (#1375).
 *
 * Même loi que les Barres pour les valeurs : une Cellule se lit dans sa
 * cohorte, au niveau de ses lignes, et une valeur absente est comptée
 * « non tracée », jamais tracée comme zéro. Ce module possède les règles
 * propres au Nuage (filtre de population, couleur par attribut de référence,
 * résolution des repères) ; le noyau commun est lu dans ../core/.
 */

import { celluleTexte, celluleTitreAxe, celluleTitreFigure, celluleUnit } from '@/atelier/celluleLabels'
import { cellKey } from '@/atelier/state'
import { celluleStatusReason } from '@/payload/celluleStatus'
import { valeurAffichage } from '@/payload/selectors'
import type { Territoire } from '@/payload/types'

import {
  FIGURE_AUCUN_POINT_TEXT, FIGURE_REASON_ABSENT, FIGURE_REASON_FILTRE_AUCUN_MEMBRE, FIGURE_REASON_MISSING_ROW,
  FIGURE_REASON_NOT_ACQUIRED, FIGURE_REASON_PUBLICATION, FIGURE_REASON_SHAPE,
  FIGURE_TITRE_VIDE, PLURIELS_NIVEAUX,
} from '../../content'
import { computeNumericColourScale } from '../core/echelleNumerique'
import { domaineIncluantZero, indexCohorts, resolveCohortValue, sourcesOfReads } from '../core/cohortes'
import {
  analyserFiltrePourCible, lecturesFiltre, niveauxMembresFiltre, recalculerValeurSurPassants,
  resolutionSousTitreFiltre, resoudreFiltre, verbaliserFiltre,
} from '../core/filtre'
import type { CohortIndexMap } from '../core/cohortes'
import type {
  ComposeFigureInput, FigureAxis, FigureColourLegend, FigureLegendEntry, FigureModel,
  FigureNonTracee, FigurePoint, FigureTerritory,
} from '../core/types'
import type { FigureDiscoveryResource } from '../discovery'
import { ECHELLE_COULEUR_DEFAUT, paletteCategorielleParDefaut } from '../echellesCouleur'
import { attributReference, categoriesReference, indexReference, type CategorieReference } from '../referencesCouleur'
import type { FigureRepere, FigureRepereAxis } from '../repere/types'
import { FIGURE_ALIGNEMENT_DEFAUT } from '../types'
import type { CahierFigureSpec, FigureLevel } from '../types'

interface ColourResolution {
  value: number | null
  reason: string | null
}

function resolveColour(
  cell: NonNullable<CahierFigureSpec['encodings']['x']>,
  level: FigureLevel,
  territory: { territoire: string },
  cohorts: CohortIndexMap,
): ColourResolution {
  const cohort = cohorts.get(`${cellKey(cell)}|${level}`)
  if (!cohort) return { value: null, reason: FIGURE_REASON_NOT_ACQUIRED }
  if (cohort.availability.status === 'publication_unavailable') return { value: null, reason: FIGURE_REASON_PUBLICATION }
  if (cohort.availability.status === 'unsupported_shape') return { value: null, reason: FIGURE_REASON_SHAPE }
  const row = cohort.rows.get(territory.territoire)
  if (!row) return { value: null, reason: FIGURE_REASON_MISSING_ROW }
  if (row.value === null) return { value: null, reason: celluleStatusReason(row.status) ?? FIGURE_REASON_ABSENT }
  return { value: row.value, reason: null }
}

function resourceOf(
  discovery: readonly FigureDiscoveryResource[],
  resourceId: string,
): FigureDiscoveryResource | undefined {
  return discovery.find((resource) => resource.resource_id === resourceId)
}

function territoryIdentity(territory: Territoire): FigureTerritory {
  return { id: territory.territoire, type: territory.type, nom: territory.nom }
}

/** Toutes les Cellules liées d'un Nuage, dans un ordre stable, sans doublon. */
export function cellulesDuNuage(spec: CahierFigureSpec): NonNullable<CahierFigureSpec['encodings']['x']>[] {
  const cells: NonNullable<CahierFigureSpec['encodings']['x']>[] = []
  const seen = new Set<string>()
  for (const encoding of ['x', 'y', 'size', 'colour'] as const) {
    const cell = spec.encodings[encoding]
    if (!cell) continue
    // Une Couleur référence ne se lit pas : aucune cohorte à planifier (#1369 r17).
    if ('kind' in cell) continue
    const key = cellKey(cell)
    if (seen.has(key)) continue
    seen.add(key)
    cells.push(cell)
  }
  return cells
}

function axis(
  encoding: 'x' | 'y',
  cell: NonNullable<CahierFigureSpec['encodings']['x']>,
  spec: CahierFigureSpec,
  discovery: readonly FigureDiscoveryResource[],
  values: readonly number[],
): FigureAxis {
  const resource = resourceOf(discovery, cell.resource)
  const defaultTitle = celluleTitreAxe(resource, cell)
  const override = spec.texts[encoding]
  const domain = domaineIncluantZero(values)
  return {
    encoding,
    cell,
    title: override || defaultTitle,
    defaultTitle,
    generated: !override,
    visible: spec.display.axisTitles,
    unit: celluleUnit(resource, cell),
    minimum: domain.minimum,
    maximum: domain.maximum,
  }
}

/** Starts a generated title's second clause in lower case, unless it is an acronym. */
function minusculeInitiale(text: string): string {
  if (!text) return text
  const first = text.charAt(0)
  const second = text.charAt(1)
  if (second && second === second.toLocaleUpperCase('fr-FR') && second !== second.toLocaleLowerCase('fr-FR')) {
    return text
  }
  return first.toLocaleLowerCase('fr-FR') + text.slice(1)
}

/**
 * Compose le modèle d'une Figure de type Nuage : le dispatch par type vit
 * dans `grammar.ts`. Le Préréglage n'est pas lu : seuls les
 * `mark` et `encodings` décident du rendu, ce qui garde les Préréglages en
 * données au-dessus de la grammaire.
 */
export function composeFigureNuage(input: ComposeFigureInput): FigureModel {
  const { spec, reference, cohorts: admitted, discovery } = input
  const level = spec.rows.level
  const focusTerritoryId = input.focusTerritoryId ?? null
  // Les lignes sont la cohorte entière au niveau de la Figure, restreinte par
  // le seul Filtre de population de la Figure (#1465) ; le focal n'est qu'une
  // mise en évidence quand il survit à ce filtre.
  const rows = reference.filter((territory) => territory.type === level)
  const cohorts = new Map(admitted.map((cohort) => [cohort.key, cohort]))
  const index = indexCohorts(admitted)
  const xCell = spec.encodings.x
  const yCell = spec.encodings.y
  const colourSource = spec.encodings.colour
  const colourReference = colourSource && 'kind' in colourSource ? attributReference(colourSource.attribute) : undefined
  const colourCell = colourSource && !('kind' in colourSource) ? colourSource : undefined
  const xResource = xCell ? resourceOf(discovery, xCell.resource) : undefined
  const yResource = yCell ? resourceOf(discovery, yCell.resource) : undefined
  const colourResource = colourCell ? resourceOf(discovery, colourCell.resource) : undefined
  const xUnit = xCell ? celluleUnit(xResource, xCell) : null
  const yUnit = yCell ? celluleUnit(yResource, yCell) : null
  const colourUnit = colourCell ? celluleUnit(colourResource, colourCell) : null
  const points: FigurePoint[] = []
  const nonTracees: FigureNonTracee[] = []
  // Filtre de population (#1089) : le Nuage applique inclusion + membres. Une
  // ligne exclue est hors population — cachée, jamais comptée non tracée.
  // Territoire focal du Cahier (#1463) : les prédicats relatifs se résolvent sur lui.
  const contexteFiltre = { reference, cohorts: index, discovery, territoireFocal: input.cahierTerritory ?? null }
  // Expression invalide (#1089 revue) : erreur honnête, jamais de données non filtrées.
  const filtreResolu = resoudreFiltre(spec.filtre)
  const colourValuesByKey = new Map<string, number>()
  // Couleur référence (#1369 r17) : catégorie résolue par territoire, sans lecture.
  const referenceParId = colourReference ? indexReference(reference) : null
  const colourCategoryByKey = new Map<string, CategorieReference>()
  // Une échelle de couleur existe dès que Couleur est posée : l'échelle
  // enregistrée, sinon le défaut (une palette catégorielle choisie l'emporte).
  // Des catégories stockées ne peuvent viser que la variable courante : éditer
  // la Couleur purge `colours` (#1369 r15, specApresEditionFigure).
  const categories = spec.colours?.categories
  const hasCategories = Boolean(categories && Object.keys(categories).length)
  const colourScale = colourCell
    ? (spec.colours?.scale ?? (hasCategories ? undefined : ECHELLE_COULEUR_DEFAUT))
    : undefined

  for (const territory of rows) {
    const identity = territoryIdentity(territory)
    if (filtreResolu.erreur) continue
    const analyseFiltre = analyserFiltrePourCible(filtreResolu.arbre, territory, 'nuage', contexteFiltre)
    if (analyseFiltre.exclus) continue
    const recalculMembres = analyseFiltre.effet === 'membres'
    const reasons: string[] = []
    let x: number | null = null
    let y: number | null = null
    let colourValue: number | undefined
    if (recalculMembres && analyseFiltre.passants.length === 0) {
      reasons.push(FIGURE_REASON_FILTRE_AUCUN_MEMBRE)
    } else if (xCell) {
      if (recalculMembres) {
        const recalcule = recalculerValeurSurPassants(xCell, analyseFiltre, contexteFiltre)
        x = recalcule.valeur === null ? null : valeurAffichage(recalcule.valeur, xUnit)
        if (recalcule.raison) reasons.push(`${celluleTexte(xResource, xCell)} : ${recalcule.raison}`)
      } else {
        const resolved = resolveCohortValue(xCell, level, territory.territoire, index)
        x = resolved.value === null ? null : valeurAffichage(resolved.value, xUnit)
        if (resolved.reason) {
          reasons.push(`${celluleTexte(xResource, xCell)} : ${resolved.reason}`)
        }
      }
    }
    if (recalculMembres && analyseFiltre.passants.length === 0) {
      // Raison déjà posée ci-dessus : la ligne est non tracée, jamais la valeur publiée.
    } else if (yCell) {
      if (recalculMembres) {
        const recalcule = recalculerValeurSurPassants(yCell, analyseFiltre, contexteFiltre)
        y = recalcule.valeur === null ? null : valeurAffichage(recalcule.valeur, yUnit)
        if (recalcule.raison) reasons.push(`${celluleTexte(yResource, yCell)} : ${recalcule.raison}`)
      } else {
        const resolved = resolveCohortValue(yCell, level, territory.territoire, index)
        y = resolved.value === null ? null : valeurAffichage(resolved.value, yUnit)
        if (resolved.reason) {
          reasons.push(`${celluleTexte(yResource, yCell)} : ${resolved.reason}`)
        }
      }
    }
    if (colourCell && colourScale) {
      if (recalculMembres && analyseFiltre.passants.length > 0) {
        const recalcule = recalculerValeurSurPassants(colourCell, analyseFiltre, contexteFiltre)
        if (recalcule.valeur !== null && Number.isFinite(recalcule.valeur)) {
          colourValue = valeurAffichage(recalcule.valeur, colourUnit)
        }
      } else if (!recalculMembres) {
        const resolved = resolveColour(colourCell, level, territory, index)
        if (resolved.value !== null && Number.isFinite(resolved.value)) {
          colourValue = valeurAffichage(resolved.value, colourUnit)
        }
      }
      // Missing/non-numeric colour value must not exclude a plotted x/y point (#1336).
    }
    if (!reasons.length && x !== null && y !== null) {
      if (colourValue !== undefined && Number.isFinite(colourValue)) colourValuesByKey.set(territory.territoire, colourValue)
      if (colourReference && referenceParId) {
        const categorie = colourReference.resolve(territory, referenceParId)
        if (categorie) colourCategoryByKey.set(territory.territoire, categorie)
      }
      points.push({ key: territory.territoire, territory: identity, x, y,
        isFocal: focusTerritoryId === territory.territoire,
        ...(colourValue !== undefined && Number.isFinite(colourValue) ? { colourValue } : {}),
        ...(colourCategoryByKey.has(territory.territoire) ? { colourKey: colourCategoryByKey.get(territory.territoire)!.key } : {}) })
    } else {
      nonTracees.push({ territory: identity, reasons })
    }
  }

  const axes: FigureModel['axes'] = {}
  if (xCell) axes.x = axis('x', xCell, spec, discovery, points.map((point) => point.x))
  if (yCell) axes.y = axis('y', yCell, spec, discovery, points.map((point) => point.y))

  const xText = xCell ? celluleTitreFigure(xResource, xCell) : null
  const yText = yCell ? celluleTitreFigure(yResource, yCell) : null
  const generatedTitle = yText && xText
    ? `${yText} selon ${minusculeInitiale(xText)}`
    : yText ?? xText ?? FIGURE_TITRE_VIDE
  const titleOverride = spec.texts.title
  const sousTitre = resolutionSousTitreFiltre(spec, { discovery, reference })
  const legende = spec.texts.legend?.trim() || PLURIELS_NIVEAUX[level]
  // Les sources incluent les lectures du filtre et des recalculs, à leurs niveaux (#1089).
  const sources = sourcesOfReads([
    ...cellulesDuNuage(spec).map((cell) => ({ cell, level })),
    ...lecturesFiltre(spec.filtre),
    ...niveauxMembresFiltre(spec.filtre, level)
      .flatMap((niveau) => cellulesDuNuage(spec).map((cell) => ({ cell, level: niveau }))),
  ], cohorts)

  let colourLegend: FigureColourLegend | undefined
  const legendEntries: FigureLegendEntry[] = []
  if (colourScale && colourCell) {
    const scaleTitle = celluleTitreAxe(colourResource, colourCell)
    const computed = computeNumericColourScale(colourValuesByKey, colourScale, scaleTitle, colourUnit)
    if (computed) {
      for (const point of points) {
        const color = computed.pointColors.get(point.key)
        if (color) point.fill = color
      }
      colourLegend = computed.legend
      for (const band of computed.legend.bands) {
        legendEntries.push({ key: band.key, label: band.label, marker: 'dot', color: band.color })
      }
    }
  }
  if (colourReference && !colourLegend) {
    // Une branche, un mécanisme (#1369 r17) : catégories présentes dans l'ordre
    // du registre, palette catégorielle partagée par rang, couleurs choisies
    // par clé quand l'auteur les a nommées. Sans attribut résolu : pas de remplissage.
    const presentes = categoriesReference(colourReference, reference, level)
      .filter((categorie) => [...colourCategoryByKey.values()].some((v) => v.key === categorie.key))
    if (presentes.length) {
      const palette = paletteCategorielleParDefaut().colors
      const personnalisees = spec.colours?.categories ?? {}
      const couleurDe = new Map(presentes.map((categorie, rang) => [
        categorie.key,
        personnalisees[categorie.key] ?? palette[rang % Math.max(1, palette.length)] ?? '',
      ]))
      for (const point of points) {
        const categorie = colourCategoryByKey.get(point.key)
        const couleur = categorie ? couleurDe.get(categorie.key) : undefined
        if (couleur) point.fill = couleur
      }
      for (const categorie of presentes) {
        legendEntries.push({ key: categorie.key, label: categorie.label, marker: 'dot', color: couleurDe.get(categorie.key) })
      }
    }
  }
  if (!legendEntries.length) {
    legendEntries.push({ key: 'series', label: legende, marker: 'dot' })
  }

  // Les repères par axe (#1369 r15) : aucun libellé par défaut — sans libellé
  // écrit, seule la ligne se dessine ; l'emplacement fait foi pour l'axe.
  // Variable (#1369 r16) : lu sur le territoire du Cahier ; sans territoire ou
  // sans valeur servie, aucun repère — jamais une constante de repli.
  const resoudreRepere = (repere: FigureRepere | undefined, axe: FigureRepereAxis) => {
    if (!repere) return undefined
    const libelle = repere.label?.trim()
    let value: number
    if ('value' in repere) {
      value = repere.value
    } else {
      const focal = input.cahierTerritory ?? null
      if (!focal) return undefined
      // Filtre de population (#1089 revue B2) : le repère variable suit la même
      // analyse que les lignes — erreur ou focal exclu ⇒ aucun repère ; effet
      // membres ⇒ recalcul filtré (absent si incomputable) ; sinon valeur propre
      // intacte. Jamais la valeur publiée non filtrée sous filtre.
      if (filtreResolu.erreur) return undefined
      const analyseFiltre = analyserFiltrePourCible(filtreResolu.arbre, focal, 'nuage', contexteFiltre)
      if (analyseFiltre.exclus) return undefined
      const ressource = resourceOf(discovery, repere.cellule.resource)
      const uniteRepere = celluleUnit(ressource, repere.cellule)
      if (analyseFiltre.effet === 'membres') {
        if (analyseFiltre.passants.length === 0) return undefined
        const recalcule = recalculerValeurSurPassants(repere.cellule, analyseFiltre, contexteFiltre)
        if (recalcule.valeur === null || !Number.isFinite(recalcule.valeur)) return undefined
        value = valeurAffichage(recalcule.valeur, uniteRepere)
      } else {
        const lecture = resolveCohortValue(repere.cellule, focal.type as FigureLevel, focal.territoire, index)
        if (lecture.value === null || !Number.isFinite(lecture.value)) return undefined
        value = valeurAffichage(lecture.value, uniteRepere)
      }
    }
    return { value, ...(libelle ? { label: libelle } : {}), axis: axe }
  }
  const repereX = resoudreRepere(spec.reperes?.x, 'x')
  const repereY = resoudreRepere(spec.reperes?.y, 'y')
  const reperesResolus = (repereX || repereY)
    ? { ...(repereX ? { x: repereX } : {}), ...(repereY ? { y: repereY } : {}) }
    : undefined

  return {
    mark: spec.mark,
    level,
    title: titleOverride || generatedTitle,
    titleGenerated: !titleOverride,
    titleVisible: spec.display.title,
    subtitle: sousTitre.texte,
    subtitleVisible: sousTitre.visible,
    filterInfo: {
      verbalisation: verbaliserFiltre(spec.filtre, { discovery, reference }),
      // Le compte vient du modèle composé : les points réellement dessinés (#1089 revue b).
      retenues: points.length,
      total: rows.length,
      erreur: filtreResolu.erreur?.message ?? null,
    },
    titleAlign: spec.alignments?.title ?? FIGURE_ALIGNEMENT_DEFAUT,
    subtitleAlign: spec.alignments?.subtitle ?? FIGURE_ALIGNEMENT_DEFAUT,
    axes,
    points,
    nonTracees: { count: nonTracees.length, rows: nonTracees },
    legend: {
      visible: spec.display.legend,
      entries: legendEntries,
    },
    ...(colourLegend ? { colourLegend } : {}),
    ...(reperesResolus ? { reperes: reperesResolus } : {}),
    sources: { visible: spec.display.sources, entries: sources },
    emptyText: filtreResolu.erreur ? filtreResolu.erreur.message : (points.length ? null : FIGURE_AUCUN_POINT_TEXT),
  }
}
