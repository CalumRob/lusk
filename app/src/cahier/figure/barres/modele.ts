/**
 * La composition d'une Figure de Barres (#1369).
 *
 * Même loi que le Nuage pour les valeurs : une Cellule se lit dans sa cohorte,
 * au niveau de son territoire, et une valeur absente est comptée absente,
 * jamais zéro. Ce module possède les règles propres aux barres (tri, piles,
 * noms et couleurs, repère, échelle 0–100 %) ; `grammar.ts` ne fait que
 * dispatcher par type de Figure.
 */

import { celluleTexte, celluleTitreAxe, celluleUnit, resourceForCell } from '@/atelier/celluleLabels'
import { cellKey } from '@/atelier/state'
import type { AdmittedCohort, CohortSource } from '@/atelier/types'

import {
  FIGURE_BARRES_NON_DISPONIBLE_LABEL, FIGURE_DONNEES_INDISPONIBLES_TERRITOIRE_TEXT, FIGURE_REASON_FILTRE_AUCUN_MEMBRE,
  FIGURE_REASON_MISSING_ROW, FIGURE_TITRE_VIDE, PLURIELS_NIVEAUX,
} from '../../content'
import { paletteCategorielleFigure } from '../couleurFigure'
import { alphaModele, cleLegendeAlpha, couleurAvecAlpha, dedupliquerEntreesLegende } from '../core/alpha'
import { computeNumericColourScale } from '../core/echelleNumerique'
import { estChoixSourceCouleur, estReferenceCouleur } from '../core/source'
import { ECHELLE_COULEUR_DEFAUT, paletteCategorielleParDefaut } from '../echellesCouleur'
import { attributReference, indexReference } from '../referencesCouleur'
import type { ComposeFigureInput, FigureLegendEntry, FigureModel } from '../core/types'
import { domaineIncluantZero, indexCohorts, resolveCohortValue, sourcesOfCells, sourcesOfReads } from '../core/cohortes'
import {
  analyserFiltrePourCible, combinerFiltresEt, lecturesFiltre, niveauxMembresFiltre, recalculerValeurSurPassants,
  resolutionSousTitreFiltre, resoudreFiltre, verbaliserFiltre,
} from '../core/filtre'
import type { CahierFigureSpec, FigureCell, FigureLevel } from '../types'
import type { FigureRepereAxis } from '../repere/types'
import { FIGURE_ALIGNEMENT_DEFAUT } from '../types'
import {
  deployerBarres, niveauLecteurBinding, regionDeLaReference, resoudreTerritoire, totaliserComptesGenerateurs,
  type TerritoireResolu,
} from '../core/generateur'
import { prefixeCommun, resoudreNoms, sansPrefixe } from '../core/noms'
import type {
  FigureBar, FigureBarGroupModel, FigureBarLegendEntry, FigureBarModel, FigureBarSegmentModel, FigureBarTerritory,
  FigureBarsSpec, FigureTerritoryBinding,
} from './types'
import { groupesDesBarres, idBarre, idGroupe, sortSousBarresDe, sousBarres } from './types'
import type { FigureBarSort } from './types'

export { regionDeLaReference, resoudreTerritoire }
export type { TerritoireResolu }
export { prefixeCommun, sansPrefixe }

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
  const couleur = spec.encodings.colour
  const couleurCellule = couleur && !('kind' in couleur) ? couleur : null
  for (const groupe of spec.bars ? groupesDesBarres(spec.bars) : []) {
    for (const barre of groupe.barres) {
      for (const segment of barre.segments) {
      const niveau = niveauLecteurBinding(segment.territory, spec.rows.level)
      ajoute(sourcesOfCells([segment.cell], niveau, byKey))
      if (couleurCellule) ajoute(sourcesOfCells([couleurCellule], niveau, byKey))
      // Filtre de population (#1089) : prédicat et lectures de recalcul à leurs niveaux.
      ajoute(sourcesOfReads([
        ...lecturesFiltre(spec.filtre),
        // Filtre du segment (#1488) : prédicat et recalcul à leurs niveaux, par ce segment.
        ...lecturesFiltre(segment.filtre),
        ...niveauxMembresFiltre(spec.filtre, niveau).map((niv) => ({ cell: segment.cell, level: niv })),
        ...niveauxMembresFiltre(segment.filtre, niveau).map((niv) => ({ cell: segment.cell, level: niv })),
        ...(couleurCellule ? niveauxMembresFiltre(spec.filtre, niveau).map((niv) => ({ cell: couleurCellule, level: niv })) : []),
        ...(couleurCellule ? niveauxMembresFiltre(segment.filtre, niveau).map((niv) => ({ cell: couleurCellule, level: niv })) : []),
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
  const erreurFiltreGlobale = filtreResolu.erreur
  // Couleur (#1539) : encodage partagé (source par territoire/indicateur, référence, ou Cellule numérique).
  // Lecture tolérante du legacy bars.colourSource quand la normalisation n'a pas tourné (spec brute en mémoire).
  const legacyColourSource = (barsSpec as unknown as { colourSource?: unknown }).colourSource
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
  // Générateurs (#1487) : déployés avant la composition ordinaire ; sans
  // générateur, la part traverse le déploiement inchangée.
  const {
    bars: barsDeployees, generatedBy: genereParBarre, comptesMembres: comptesMembresGeneres,
    comptesGenerateurs,
  } = deployerBarres(barsSpec, {
    reference,
    cahier,
    filtreFigure: filtreResolu.arbre,
    erreurFigure: erreurFiltreGlobale?.message ?? null,
    cohorts: index,
    discovery,
  })
  const compteFiltreGenere = totaliserComptesGenerateurs(comptesGenerateurs)
  let segmentsGeneresAnalyses = false
  const barsEffective: FigureBarsSpec = { ...barsSpec, bars: barsDeployees }
  // Filtres par SEGMENT (#1488) : l'effectif d'un segment est figure ET
  // segment (combinerFiltresEt) ; une erreur ne contamine que son segment,
  // celle de la figure reste globale.
  const platsEcrits = sousBarres(barsEffective)
  let verbalisationFiltreBarres = verbaliserFiltre(spec.filtre, { discovery, reference })
  if (!verbalisationFiltreBarres) {
    for (const sous of platsEcrits) {
      for (const segment of sous.barre.segments) {
        const texte = verbaliserFiltre(segment.filtre, { discovery, reference })
        if (texte) { verbalisationFiltreBarres = texte; break }
      }
      if (verbalisationFiltreBarres) break
    }
  }
  verbalisationFiltreBarres ??= null
  let membresRetenusTotal = 0
  let membresCandidatsTotal = 0

  for (const sous of platsEcrits) {
    const barre = sous.barre
    const sourceIndex = sous.indexPlat
    const id = idBarre(barre, sourceIndex)
    const comptesSegments = comptesMembresGeneres.get(id)
    const segments: FigureBarSegmentModel[] = []
    let territoireBarre: FigureBarTerritory | null = null
    for (const [segmentIndex, segment] of barre.segments.entries()) {
      const compteGenere = comptesSegments?.[segmentIndex]
      const resource = resourceForCell(discovery, segment.cell.resource)
      const resolu = resoudreTerritoire(segment.territory, cahier, reference)
      const uniteCellule = celluleUnit(resource, segment.cell)
      if (unite === null && uniteCellule) unite = uniteCellule
      let value: number | null = null
      let reason: string | null = null
      let passingMembers: number | undefined
      let memberTotal: number | undefined
      let memberLevel: FigureLevel | undefined = compteGenere?.level
      let membresRetenus: number | undefined = compteGenere?.retenus
      let membresTotal: number | undefined = compteGenere?.total
      if (!resolu) {
        reason = FIGURE_REASON_MISSING_ROW
      } else {
        if (!territoireBarre) territoireBarre = { id: resolu.territoire.territoire, type: resolu.territoire.type, nom: resolu.territoire.nom }
        // Cumul #1488 : figure ET filtre de CE segment, un seul arbre évalué
        // par le moteur existant ; libre/vide d'un côté = l'autre seul.
        const filtreSegmentResolu = resoudreFiltre(segment.filtre)
        const erreurEffective = filtreResolu.erreur ?? filtreSegmentResolu.erreur
        const arbreEffectif = combinerFiltresEt(filtreResolu.arbre, filtreSegmentResolu.arbre)
        const analyseFiltre = analyserFiltrePourCible(arbreEffectif, resolu.territoire, 'barres', contexteFiltre)
        if (erreurEffective) {
          passingMembers = 0
          memberTotal = 0
          membresRetenus = 0
          membresTotal = 0
          reason = erreurEffective.message
        } else if (analyseFiltre.effet === 'membres') {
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
            const recalcule = recalculerValeurSurPassants(segment.cell, analyseFiltre, contexteFiltre)
            // Éligibles réellement utilisés par la poolée — distincts des retenus ci-dessus.
            passingMembers = recalcule.eligibles
            reason = recalcule.raison
            if (recalcule.valeur !== null) { value = recalcule.valeur; reason = null }
          }
        } else {
          const lecture = resolveCohortValue(segment.cell, resolu.niveau, resolu.territoire.territoire, index)
          reason = lecture.reason
          if (lecture.value !== null) { value = lecture.value; reason = null }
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
      // Couleur (#1539) : variable lue au territoire du segment, référence, ou choix par territoire/indicateur.
      let label: string
      let legendKey: string
      let fill = 'currentColor'
      let valeurCouleur: number | undefined
      if (celluleCouleurEnc) {
        label = cellLabel
        legendKey = cellKey(segment.cell)
        if (resolu) {
          const lectureCouleur = resolveCohortValue(celluleCouleurEnc, resolu.niveau, resolu.territoire.territoire, index)
          if (lectureCouleur.value !== null && Number.isFinite(lectureCouleur.value)) valeurCouleur = lectureCouleur.value
        }
      } else if (refCouleur && refParId) {
        const cat = resolu ? refCouleur.resolve(resolu.territoire as any, refParId) : null
        label = cat?.label ?? (nomTerritoire ?? cellLabel)
        legendKey = cat?.key ?? (resolu?.territoire.territoire ?? cellKey(segment.cell))
        if (!couleurTerritoire.has(legendKey)) couleurTerritoire.set(legendKey, couleurTerritoire.size)
        const palette = paletteCategorielleParDefaut().colors
        fill = spec.colours?.categories?.[legendKey]
          ?? palette[couleurTerritoire.get(legendKey)! % Math.max(1, palette.length)]
          ?? 'currentColor'
      } else {
        const par = choixSource ?? 'cellule'
        label = par === 'cellule' ? cellLabel : (nomTerritoire ?? cellLabel)
        legendKey = par === 'cellule'
          ? cellKey(segment.cell)
          : (resolu?.territoire.territoire ?? cellKey(segment.cell))
        // Même système de couleurs que le Nuage (#1369) : la couleur enregistrée
        // pour cette clé de catégorie (#1336), sinon la palette catégorielle
        // par défaut du Nuage, au rang de la clé — une clé personnalisée garde
        // son rang, les autres ne bougent pas.
        const rangs = par === 'cellule' ? couleurCellule : couleurTerritoire
        if (!rangs.has(legendKey)) rangs.set(legendKey, rangs.size)
        const palette = paletteCategorielleFigure()
        fill = spec.colours?.categories?.[legendKey]
          ?? palette[rangs.get(legendKey)! % Math.max(1, palette.length)]
          ?? 'currentColor'
      }
      // Alpha du SEGMENT (#1489) : même teinte éclaircie sur la couleur résolue, jamais une autre palette.
      const alpha = alphaModele(segment.alpha)
      fill = couleurAvecAlpha(fill, alpha)
      const cleSegment = `${id}::${segments.length}`
      if (valeurCouleur !== undefined) valeursCouleurParCle.set(cleSegment, valeurCouleur)
      libelleLegendeParOccurrence.set(`${id}#${segments.length}`, label)
      segments.push({
        key: legendKey, cellLabel, value, reason, unit: uniteCellule, fill, fraction: 0,
        ...(alpha !== undefined ? { alpha } : {}),
        ...(passingMembers !== undefined ? { passingMembers, memberTotal } : {}),
        ...(memberLevel !== undefined ? { memberLevel } : {}),
        ...(membresRetenus !== undefined ? { membresRetenus, membresTotal } : {}),
      })
    }
    const disponibles = segments.filter((segment) => segment.value !== null)
    const total = disponibles.length ? disponibles.reduce((sum, segment) => sum + segment.value!, 0) : null
    for (const segment of segments) segment.fraction = total ? (segment.value ?? 0) / total : 0
    const name = barsSpec.nameSource === 'cellule'
      ? (segments[0]?.cellLabel ?? '')
      : (territoireBarre?.nom ?? '')
    const parentGenere = genereParBarre.get(id)
    barres.push({
      id, key: id, name, territory: territoireBarre, segments, total, missing: total === null, sourceIndex,
      groupeId: idGroupe(sous.groupe, sous.indexGroupe),
      ...(parentGenere ? { generatedBy: parentGenere } : {}),
    })
  }
  if (!segmentsGeneresAnalyses) {
    membresRetenusTotal += compteFiltreGenere.retenus
    membresCandidatsTotal += compteFiltreGenere.total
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
  const libellesEcrits = barsSpec.labels ?? {}
  const etiquetteParent = (barre: FigureBarModel): string => (barre.generatedBy
    ? libellesEcrits[barre.generatedBy]?.trim() ?? ''
    : '')
  // Lois automatiques d'abord, sur les seuls noms automatiques (part commune
  // puis suffixe de territoire sur les doublons) : un nom écrit ne perturbe
  // jamais les noms laissés en automatique.
  const nomsAuto = resoudreNoms(
    barres.map((barre) => ({ nom: barre.name, territoire: barre.territory?.nom ?? null })),
    barsSpec.nameSource,
  )
  // Un nom écrit — sur la barre elle-même ou sur son générateur parent (#1488)
  // — est VERBATIM : il remplace l'auto, sans préfixe ni suffixe de territoire.
  const nomsEcrits = barres.map((barre) =>
    libellesEcrits[barre.id]?.trim() || etiquetteParent(barre) || null)
  const tousEcrits = nomsEcrits.every((nom): nom is string => nom !== null)
  const prefixeBarres = tousEcrits
    ? (barsSpec.nameSource === 'cellule' ? prefixeCommun(nomsEcrits) : '')
    : nomsAuto.prefixe
  /** Le titre engendré : la part commune, sinon le premier libellé complet. */
  const titreFigure = prefixeBarres || triees[0]?.name || FIGURE_TITRE_VIDE
  // « Auto » = defaultName ; le nom écrit reste exactement tel qu'écrit.
  for (const [index, barre] of barres.entries()) {
    const ecrit = nomsEcrits[index]
    barre.name = ecrit ?? nomsAuto.noms[index]!
    barre.defaultName = nomsAuto.noms[index]!
    if (ecrit) barre.customLabel = true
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
      const valeur = recalcule.valeur
      return { value: valeur, ...(libelle ? { label: libelle } : {}), axis: axeMesure }
    }
    const lecture = resolveCohortValue(repereMesure.cellule, resolu.niveau, resolu.territoire.territoire, index)
    if (lecture.value === null || !Number.isFinite(lecture.value)) return null
    const valeur = lecture.value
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

  // Variable de Couleur numérique (#1539) : échelle partagée, comme le Nuage.
  let colourLegend: FigureModel['colourLegend'] | undefined
  if (celluleCouleurEnc && echelleCouleur) {
    const titreEchelle = celluleTitreAxe(ressourceCouleur, celluleCouleurEnc)
    const computed = computeNumericColourScale(valeursCouleurParCle, echelleCouleur, titreEchelle, uniteCouleur)
    if (computed) {
      for (const barre of barres) {
        for (let si = 0; si < barre.segments.length; si++) {
          const seg = barre.segments[si]!
          const cleSegment = `${barre.id}::${si}`
          const color = computed.pointColors.get(cleSegment)
          if (color) seg.fill = couleurAvecAlpha(color, alphaModele(seg.alpha))
        }
      }
      colourLegend = computed.legend
    }
  }

  // La légende suit l'ordre DESSINÉ des sous-barres (#1452) : une entrée par
  // couleur ET par valeur d'alpha (#1489) — une unité éclaircie a sa propre
  // entrée (clé suffixée `#alpha-<valeur>`), la pleine couleur garde sa clé
  // historique ; le rendu singleton sans alpha reste identique à avant.
  let legend: FigureBarLegendEntry[] = []
  const legendeParCle = new Map<string, FigureBarLegendEntry>()
  const generatricesVues = new Set<string>()
  const parSource = choixSource ?? 'cellule'
  if (!celluleCouleurEnc) {
  for (const barre of triees) {
    const parentGenere = barre.generatedBy
    if (parentGenere && (parSource === 'cellule' && !refCouleur)) {
      // Légende Variable (cellule) : les membres générés partagent la variable.
      // Une seule entrée par unité d'auteur (le parent), jamais les membres (#1489 ronde 5).
      if (generatricesVues.has(parentGenere)) continue
      generatricesVues.add(parentGenere)
      const membres = triees.filter((b) => b.generatedBy === parentGenere)
      const ecritParent = barsSpec.labels?.[parentGenere]?.trim()
      barre.segments.forEach((segment, segmentIndex) => {
        const cle = cleLegendeAlpha(segment.key, segment.alpha)
        const label = ecritParent || (libelleLegendeParOccurrence.get(`${barre.id}#${segmentIndex}`) ?? segment.cellLabel)
        legend.push({
          key: cle,
          categoryKey: segment.key,
          ...(segment.alpha !== undefined ? { alpha: segment.alpha } : {}),
          label,
          color: segment.fill,
          missing: membres.every((m) => m.segments[segmentIndex]?.value === null),
        })
      })
      continue
    }
    // Territoire : chaque membre est un territoire distinct (couleur/identité propres).
    // Non généré : comportement inchangé.
    barre.segments.forEach((segment, segmentIndex) => {
      const cle = cleLegendeAlpha(segment.key, segment.alpha)
      const existante = legendeParCle.get(cle)
      if (!existante) {
        const entree: FigureBarLegendEntry = {
          key: cle,
          categoryKey: segment.key,
          ...(segment.alpha !== undefined ? { alpha: segment.alpha } : {}),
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
  }
  // Même règle pour la légende : la part qui distingue chaque entrée.
  if (!celluleCouleurEnc && parSource === 'cellule' && !refCouleur) {
    const labelsEcrits = new Set(Object.values(barsSpec.labels ?? {}).map((v) => v?.trim()).filter(Boolean) as string[])
    const prefixeLegende = prefixeCommun(legend.map((entry) => entry.label))
    if (prefixeLegende) {
      for (const entry of legend) {
        if (!labelsEcrits.has(entry.label)) entry.label = sansPrefixe(entry.label, prefixeLegende)
      }
    }
  }
  // Filet de sécurité : déduplique les doublons explicites identiques (#1489 ronde 2).
  legend = dedupliquerEntreesLegende(legend)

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
          ? entreesLegendeBarres(legend).map((entree, i) => ({ ...entree, color: legend[i]!.color }))
          : [{ key: 'series', label: PLURIELS_NIVEAUX[spec.rows.level], marker: 'dot' as const }],
    },
    ...(colourLegend ? { colourLegend } : {}),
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
      colourSource: modeCouleurSource,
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
