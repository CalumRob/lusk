<script lang="ts">
/**
 * Panneau Barres du dialogue de données (#1556) : il possède le parcours de
 * sélection de la marque bar (barres, segments, cible, verrou d'unité,
 * libellés) ET l'état de session du filtre par segments (brouillons par
 * segment, portée, validité, commit). Le brouillon n'est changé que par les
 * opérations de figure.
 */
import { ref } from 'vue'

import {
  FIGURE_BARRES_MULTI_VALEURS_AIDE_TEXT, FIGURE_ENCODING_COURT_LABELS,
  FIGURE_FILTRE_PORTEE_AIDE_TEXT, FIGURE_FILTRE_PORTEE_FIGURE_LABEL,
  FIGURE_FILTRE_PORTEE_LABEL, FIGURE_RETIRER_VARIABLE_LABEL, FIGURE_SECTION_BARRES_LABEL,
  FIGURE_SECTION_FILTRE_LABEL, FIGURE_SECTION_TERRITOIRE_LABEL,
  FIGURE_SELECTION_DETAIL_INCOMPLET_TEXT, FIGURE_VALIDER_LABEL,
  figureBarresAjouterDansGroupeSegmentsLabel, figureBarresAjouterSegmentsLabel,
  figureBarresEmpilerSegmentsLabel, figureTerritoireSegmentsCountLabel,
} from '@/cahier/content'
import { cibleModeleDepuisSegment, selectionModeleDepuisSegments } from '../core/territoireOnglet'
import { texteAppercuFiltre, type FiltreSpecData } from '../core/filtre'
import { expressionDepuisFiltreResolu, resoudreFiltreDepuisListe } from '../../conditions/listeCahier'
import { axeCategorie, renommerCategorieFigure } from '../axesPresentation'
import type { FigureModel } from '../grammar'
import {
  appliquerFiltreSegmentsBarres, changerPrereglage, definirPartieBarres, axeCategorieRepereBrouillon,
} from '../operations'
import type { FigurePrereglage } from '../prereglages'
import {
  ajouterBarreSegments, ajouterBarreSegmentsDansGroupe, assurerIdsBarres, barresVides, empilerSegments,
  segmentDe, uniteVerrouillee,
} from './brouillon'
import { raisonUniteDifferente, uniteIndicateur } from '../core/unite'
import {
  cleCibleSegment, idBarre, parserCibleSegment, sousBarres, type FigureBarsModel,
  type FigureBarsSpec,
} from './types'
import { descripteurBarres } from './descripteur'
import {
  aDesDetails, appliquerEncodageSansDetails, basculerOngletToile, celluleCouranteDe, cellulesCombinees,
  coordonneesInitiales, copieFiltre, couleurToileEstDefaut, creerCommandesValeursDetail,
  creerSelectionMultiple, creerValeursDetailMulti, effacerEncodageToile,
  erreurExpressionDeFiltre, filtreVide, sourcesCouleurToile, synchroniserDraftCoordonnee,
  territoiresDeBinding, verrouUniteEffectif,
  type ChoixRessource, type ControleurPanneau, type EnvironnementPanneau, type OngletDonnee,
  type SelectionMultiplePanneau,
} from '../panneaux'
import type {
  CahierFigureSpec, FigureCell, FigureEncoding, FigureLevel,
} from '../types'
import type { FigureDiscoveryResource } from '../discovery'
import type { Territoire } from '@/payload/types'

export type CibleBarre = { kind: 'nouvelle' } | { kind: 'segment'; barId: string } | { kind: 'groupe'; groupeId: string }

export interface ControleurPanneauBarres extends ControleurPanneau {
  readonly cibleBarre: CibleBarre
  definirCibleBarre(cible: CibleBarre): void
  celluleCourante(): FigureCell | null
  readonly uniteBarres: string | null
  /** La liste des Conditions du Cahier en brouillon (#1654), pour la toile. */
  conditionsDuCahier(): import('../../conditions/listeCahier').ListeConditionsCahier
  readonly porteeFiltre: 'figure' | 'segments'
  readonly segmentsFiltreChoisis: readonly string[]
  readonly partieBars: FigureBarsSpec
  surPartieBars(bars: FigureBarsSpec): void
  /** Renomme un libellé de catégorie (barre ou créneau) dans la source partagée des axes. */
  surRenommerCategorie(cle: string, libelle: string | null): void
  surPorteeFigure(): void
  basculerSegmentModeleFiltre(modelBarId: string, modelSegmentIndex: number, modeleBars: FigureBarsModel | null): void
  raisonIndisponible(resource: FigureDiscoveryResource): string | null
  libelleAction(): string | undefined
  selectionPendanteComplete(): boolean
  surSelectionTerritoireFiltre(clesSegments: readonly string[]): void
  surDraftFiltre(next: FiltreSpecData): void
  erreurFiltreSupplementaire(): { message: string } | null
}

export function creerPanneauBarres(env: EnvironnementPanneau): ControleurPanneauBarres {
  const cibleBarre = ref<CibleBarre>({ kind: 'nouvelle' })
  const draftFiltreFigure = ref<FiltreSpecData>(filtreVide())
  const brouillonsFiltreSegments = ref<Record<string, FiltreSpecData>>({})
  const segmentsFiltreModifies = ref<Record<string, true>>({})
  const multiSelectionEdiee = ref(false)
  const porteeFiltre = ref<'figure' | 'segments'>('figure')
  const segmentsFiltreChoisis = ref<string[]>([])
  /** Les valeurs retenues par coordonnée du détail (état partagé, #1574/#1578). */
  const valeursDetail = creerValeursDetailMulti({ commettre: () => commettreSegment() })
  const commandesValeurs = creerCommandesValeursDetail(env, valeursDetail)

  function barsActives(): FigureBarsSpec { return env.brouillonActif().bars ?? barresVides() }

  function idsSegmentsDansLordre(cles: readonly string[], bars: FigureBarsSpec = barsActives()): string[] {
    const choisis = new Set(cles)
    return sousBarres(bars).flatMap((sous) => {
      const barId = idBarre(sous.barre, sous.indexPlat)
      return sous.barre.segments
        .map((_, segmentIndex) => cleCibleSegment(barId, segmentIndex))
        .filter((cle) => choisis.has(cle))
    })
  }
  function idsSegmentsChoisisDansLordre(): string[] {
    return idsSegmentsDansLordre(segmentsFiltreChoisis.value)
  }
  function clePorteeCourante(): string {
    if (porteeFiltre.value === 'figure') return 'figure'
    const premier = idsSegmentsChoisisDansLordre()[0]
    return premier ? `segment:${premier}` : 'figure'
  }
  function rangerBrouillon(cle: string, courant: FiltreSpecData): void {
    const copie = copieFiltre(courant)
    if (cle === 'figure') {
      draftFiltreFigure.value = copie
      return
    }
    if (cle.startsWith('segment:')) {
      const id = cle.slice('segment:'.length)
      brouillonsFiltreSegments.value = { ...brouillonsFiltreSegments.value, [id]: copie }
    }
  }
  function chargerBrouillon(cle: string): FiltreSpecData {
    if (cle === 'figure') return copieFiltre(draftFiltreFigure.value)
    const id = cle.slice('segment:'.length)
    const existant = brouillonsFiltreSegments.value[id]
    if (existant) return copieFiltre(existant)
    const cible = parserCibleSegment(id)
    const sous = cible
      ? sousBarres(barsActives()).find((s) => idBarre(s.barre, s.indexPlat) === cible.barId)
      : undefined
    const stocke = cible ? sous?.barre.segments[cible.segmentIndex]?.filtre : undefined
    const initial = stocke ? resoudreFiltreDepuisListe(stocke, env.conditionsDuCahier()).filtre : filtreVide()
    brouillonsFiltreSegments.value = { ...brouillonsFiltreSegments.value, [id]: copieFiltre(initial) }
    return copieFiltre(initial)
  }
  function basculerContexteFiltre(cleAvant: string): void {
    const cleApres = clePorteeCourante()
    if (cleApres === cleAvant) return
    rangerBrouillon(cleAvant, env.draftFiltre())
    env.setDraftFiltre(chargerBrouillon(cleApres))
  }
  function scellerMultiSelectionEditee(): void {
    if (!multiSelectionEdiee.value) return
    const choisies = idsSegmentsChoisisDansLordre()
    if (!choisies.length) { multiSelectionEdiee.value = false; return }
    const brouillons = { ...brouillonsFiltreSegments.value }
    const modifiees = { ...segmentsFiltreModifies.value }
    const courant = env.draftFiltre()
    for (const id of choisies) {
      brouillons[id] = copieFiltre(courant)
      modifiees[id] = true
    }
    brouillonsFiltreSegments.value = brouillons
    segmentsFiltreModifies.value = modifiees
    multiSelectionEdiee.value = false
  }

  function surPorteeFigure(): void {
    const cleAvant = clePorteeCourante()
    scellerMultiSelectionEditee()
    porteeFiltre.value = 'figure'
    segmentsFiltreChoisis.value = []
    multiSelectionEdiee.value = false
    basculerContexteFiltre(cleAvant)
  }
  function basculerSegmentFiltre(cle: string): void {
    const cleAvant = clePorteeCourante()
    scellerMultiSelectionEditee()
    const restants = new Set(segmentsFiltreChoisis.value)
    if (restants.has(cle)) restants.delete(cle)
    else restants.add(cle)
    segmentsFiltreChoisis.value = idsSegmentsDansLordre([...restants])
    porteeFiltre.value = segmentsFiltreChoisis.value.length ? 'segments' : 'figure'
    multiSelectionEdiee.value = false
    basculerContexteFiltre(cleAvant)
  }
  function basculerSegmentModeleFiltre(modelBarId: string, modelSegmentIndex: number, modeleBars: FigureBarsModel | null): void {
    const cible = cibleModeleDepuisSegment(barsActives(), modeleBars, modelBarId, modelSegmentIndex)
    if (cible) basculerSegmentFiltre(cible.key)
  }
  function surSelectionTerritoireFiltre(clesSegments: readonly string[]): void {
    const cible = idsSegmentsDansLordre(clesSegments)
    const porteeCible: 'figure' | 'segments' = cible.length ? 'segments' : 'figure'
    if (porteeFiltre.value === porteeCible && segmentsFiltreChoisis.value.join(',') === cible.join(',')) return
    const cleAvant = clePorteeCourante()
    scellerMultiSelectionEditee()
    segmentsFiltreChoisis.value = cible
    porteeFiltre.value = porteeCible
    multiSelectionEdiee.value = false
    basculerContexteFiltre(cleAvant)
  }
  function surDraftFiltre(next: FiltreSpecData): void {
    if (porteeFiltre.value !== 'segments') return
    const premier = idsSegmentsChoisisDansLordre()[0]
    if (!premier) return
    brouillonsFiltreSegments.value = { ...brouillonsFiltreSegments.value, [premier]: copieFiltre(next) }
    segmentsFiltreModifies.value = { ...segmentsFiltreModifies.value, [premier]: true }
    if (segmentsFiltreChoisis.value.length > 1) multiSelectionEdiee.value = true
  }

  function filtresSegmentsEffectifs(): Record<string, FiltreSpecData> {
    const effectifs: Record<string, FiltreSpecData> = {}
    for (const id of Object.keys(segmentsFiltreModifies.value)) {
      const filtre = brouillonsFiltreSegments.value[id]
      if (filtre) effectifs[id] = copieFiltre(filtre)
    }
    if (porteeFiltre.value === 'segments') {
      const choisies = idsSegmentsChoisisDansLordre()
      if (choisies.length > 1 && multiSelectionEdiee.value) {
        const courant = env.draftFiltre()
        for (const id of choisies) effectifs[id] = copieFiltre(courant)
      } else {
        const premier = choisies[0]
        if (premier && segmentsFiltreModifies.value[premier]) {
          effectifs[premier] = copieFiltre(env.draftFiltre())
        }
      }
    }
    return effectifs
  }

  function erreurFiltreSupplementaire(): { message: string } | null {
    if (porteeFiltre.value === 'segments') {
      const figure = erreurExpressionDeFiltre(draftFiltreFigure.value)
      if (figure) return figure
    }
    for (const id of Object.keys(segmentsFiltreModifies.value)) {
      const err = erreurExpressionDeFiltre(brouillonsFiltreSegments.value[id])
      if (err) return err
    }
    return null
  }

  function filtreFigure(): FiltreSpecData {
    return porteeFiltre.value === 'segments' ? draftFiltreFigure.value : env.draftFiltre()
  }
  function filtresSegmentsTerritoire(): Record<string, FiltreSpecData> {
    const effectifs = filtresSegmentsEffectifs()
    const out: Record<string, FiltreSpecData> = {}
    for (const sous of sousBarres(barsActives())) {
      const barId = idBarre(sous.barre, sous.indexPlat)
      sous.barre.segments.forEach((segment, segmentIndex) => {
        const cle = cleCibleSegment(barId, segmentIndex)
        const filtre = effectifs[cle]
          ?? (segment.filtre ? resoudreFiltreDepuisListe(segment.filtre, env.conditionsDuCahier()).filtre : undefined)
        if (filtre) out[cle] = copieFiltre(filtre)
      })
    }
    return out
  }
  function appliquerFiltresSegments(spec: CahierFigureSpec): CahierFigureSpec {
    let next = spec
    for (const [cle, filtre] of Object.entries(filtresSegmentsEffectifs())) {
      next = appliquerFiltreSegmentsBarres(next, [cle], expressionDepuisFiltreResolu(filtre) ?? '')
    }
    return next
  }
  function territoiresSegments(): Territoire[] {
    const resolus: Territoire[] = []
    const idsChoisis = porteeFiltre.value === 'segments' && segmentsFiltreChoisis.value.length
      ? new Set(idsSegmentsChoisisDansLordre())
      : null
    const lecture = { reference: env.reference(), territoire: env.territoire() }
    for (const sous of sousBarres(barsActives())) {
      const barId = idBarre(sous.barre, sous.indexPlat)
      sous.barre.segments.forEach((segment, segmentIndex) => {
        if (idsChoisis && !idsChoisis.has(cleCibleSegment(barId, segmentIndex))) return
        resolus.push(...territoiresDeBinding(segment.territory, lecture))
      })
    }
    return resolus
  }
  function apercuFiltre(modele: FigureModel | null, specApercu: CahierFigureSpec | null): string | null | undefined {
    if (!(porteeFiltre.value === 'segments' && modele?.bars && segmentsFiltreChoisis.value.length)) return undefined
    // Erreur de figure d'abord (globale, lue sur le modèle composé)…
    if (modele.filterInfo?.erreur) return modele.filterInfo.erreur
    const cibles = idsSegmentsChoisisDansLordre()
      .map(parserCibleSegment)
      .filter((cible): cible is NonNullable<typeof cible> => cible !== null)
    // …puis l'erreur d'UN segment choisi, lue sur la spec d'aperçu.
    const plats = specApercu?.bars ? sousBarres(specApercu.bars) : []
    for (const cible of cibles) {
      const segment = plats.find((s) => idBarre(s.barre, s.indexPlat) === cible.barId)
        ?.barre.segments[cible.segmentIndex]
      const erreur = resoudreFiltreDepuisListe(segment?.filtre, env.conditionsDuCahier()).erreur
      if (erreur) return erreur.message
    }
    const clesModele = new Set(selectionModeleDepuisSegments(barsActives(), modele.bars, cibles))
    const bars = modele.bars.bars
      .map((barre) => {
        const segments = barre.segments.filter((_, segmentIndex) =>
          clesModele.has(cleCibleSegment(barre.id ?? barre.key, segmentIndex)))
        return segments.length ? { ...barre, segments } : null
      })
      .filter((barre): barre is NonNullable<typeof barre> => barre !== null)
    const parId = new Map(bars.map((barre) => [barre.id, barre]))
    return texteAppercuFiltre({
      ...modele,
      bars: {
        ...modele.bars,
        bars,
        groupes: modele.bars.groupes
          .map((g) => ({ ...g, barres: g.barres.map((b) => parId.get(b.id)).filter((b): b is NonNullable<typeof b> => b !== undefined) }))
          .filter((g) => g.barres.length > 0),
      },
      filterInfo: modele.filterInfo ? { ...modele.filterInfo, erreur: null } : modele.filterInfo,
    })
  }

  /**
   * Les valeurs retenues d'une coordonnée du détail : en Couleur, une seule
   * valeur (celle du brouillon de couleurs) ; sinon la sélection multiple.
   */
  function valeursChoisies(coordName: string): string[] {
    if (env.activeEncoding() === 'colour') {
      const valeur = env.draftCoords()[coordName]
      return valeur ? [valeur] : []
    }
    if (valeursDetail.definie(coordName)) return valeursDetail.valeursChoisies(coordName)
    // Repli sur la valeur en cours quand le détail n'a pas encore été ouvert par le panneau.
    const valeur = env.draftCoords()[coordName]
    return valeur ? [valeur] : []
  }

  function coordonneesBarresCompletes(res: FigureDiscoveryResource | null): boolean {
    if (!res) return false
    return (res.cellule?.coordinates ?? []).every((coord) => valeursChoisies(coord.name).length > 0)
  }

  /** Les Cellules que la sélection de valeurs du détail produit, dans l'ordre déclaré des valeurs. */
  function cellulesBarresEnCours(): FigureCell[] {
    const res = env.selectedResource()
    if (!res || (descripteurBarres.raisonRessourceIneligible(res) ?? null)) return []
    const declarees = res.cellule?.coordinates ?? []
    const choisies: Record<string, string[]> = {}
    const noms: string[] = []
    for (const coord of declarees) {
      noms.push(coord.name)
      choisies[coord.name] = valeursChoisies(coord.name)
    }
    return cellulesCombinees(res.resource_id, noms, declarees, choisies)
  }

  /**
   * Ajoute au brouillon les Cellules en UN changement, quelle que soit leur
   * provenance (détail ou sélection multiple du catalogue) : un segment par
   * Cellule, ensemble sur la barre neuve (« + »), la sous-barre du groupe ou
   * la barre empilée, dans l'ordre reçu. Vide la sélection et le détail.
   */
  function ajouterCellules(cells: readonly FigureCell[]): boolean {
    if (!cells.length) return false
    const resDetail = env.selectedResource()
    const cible = cibleBarre.value
    env.appliquerAuBrouillon((spec) => {
      const bars = spec.bars ?? barresVides()
      const segments = cells.map((cell) => segmentDe(cell))
      const nextBars = cible.kind === 'nouvelle'
        ? ajouterBarreSegments(bars, segments)
        : cible.kind === 'groupe'
          ? ajouterBarreSegmentsDansGroupe(bars, cible.groupeId, segments)
          : empilerSegments(bars, cible.barId, segments)
      return definirPartieBarres(spec, nextBars)
    })
    cibleBarre.value = { kind: 'nouvelle' }
    valeursDetail.vider()
    // Commit du détail ou du catalogue : seule l'entrée de la ressource du
    // détail quitte la sélection (les autres ticks restent en attente) ; sur
    // le chemin catalogue, le modèle vide ensuite toute la sélection (#1578).
    if (resDetail) selection.retirerChoix({ resource: resDetail })
    env.resetDetail()
    return true
  }

  /** L'ajout du détail : une Cellule par combinaison des valeurs retenues. */
  function commettreSegment(): boolean {
    const res = env.selectedResource()
    if (!res || !coordonneesBarresCompletes(res)) return false
    return ajouterCellules(cellulesBarresEnCours())
  }

  /**
   * La Cellule d'un choix catalogue : sa valeur présélectionnée par la
   * recherche, sinon son point par défaut. Null quand une coordonnée déclarée
   * manque : ce choix-là s'ajoute par le détail, pas d'un clic multiple.
   */
  function cellulePourChoix(hit: ChoixRessource): FigureCell | null {
    const coords = coordonneesInitiales(hit)
    const declarees = hit.resource.cellule?.coordinates ?? []
    if (!declarees.every((coord) => Boolean(coords[coord.name]))) return null
    return { resource: hit.resource.resource_id, coordinates: coords }
  }

  function raisonCellule(hit: ChoixRessource): string | null {
    return cellulePourChoix(hit) ? null : FIGURE_SELECTION_DETAIL_INCOMPLET_TEXT
  }

  /**
   * Le verrou d'unité inclut la sélection multiple en cours (#1574) : sur une
   * figure vide, la première Cellule retenue pose le verrou de la sélection,
   * comme le ferait son ajout, et les suivantes sont jugées dans l'ordre.
   * `ignorerSelection` juge la figure seule (clic simple qui remplace, #1578).
   */
  function raisonIndisponibleAvec(resource: FigureDiscoveryResource, ignorerSelection: boolean): string | null {
    const raisonIneligible = descripteurBarres.raisonRessourceIneligible(resource) ?? null
    if (raisonIneligible) return raisonIneligible
    const bars = barsActives()
    const aDesBarres = sousBarres(bars).length > 0
    const premiereSelection = ignorerSelection ? undefined : selection.cellules[0]
    const ressourcePremiere = premiereSelection
      ? env.discovery().find((r) => r.resource_id === premiereSelection.resource)
      : undefined
    const uniteSelection = premiereSelection
      ? uniteIndicateur(ressourcePremiere, premiereSelection.resource, premiereSelection.coordinates)
      : null
    const { verrou, figureVide } = verrouUniteEffectif({
      aDesElementsFigure: aDesBarres,
      uniteFigure: aDesBarres ? uniteVerrouillee(bars, env.discovery()) : null,
      aUneSelection: !ignorerSelection && selection.nombre > 0,
      uniteSelection,
    })
    const unite = uniteIndicateur(resource, resource.resource_id, resource.cellule?.default_point)
    return raisonUniteDifferente(verrou, unite, figureVide)
  }
  function raisonIndisponible(resource: FigureDiscoveryResource): string | null {
    return raisonIndisponibleAvec(resource, false)
  }
  function raisonIndisponibleHorsSelection(resource: FigureDiscoveryResource): string | null {
    return raisonIndisponibleAvec(resource, true)
  }

  /** Le libellé compté de l'ajout de Barres, pour le détail comme la sélection multiple (#1574). */
  function libelleAjout(nombre: number): string {
    return cibleBarre.value.kind === 'nouvelle'
      ? figureBarresAjouterSegmentsLabel(nombre)
      : cibleBarre.value.kind === 'groupe'
        ? figureBarresAjouterDansGroupeSegmentsLabel(nombre)
        : figureBarresEmpilerSegmentsLabel(nombre)
  }

  /**
   * L'ajout multiple de Barres (#1574) : toutes les Cellules retenues entrent
   * dans la cible courante en UN changement du brouillon — les segments d'une
   * barre neuve (« + »), d'une sous-barre du groupe, ou empilés sur la barre
   * visée — dans l'ordre de sélection.
   */
  const selection: SelectionMultiplePanneau = creerSelectionMultiple({
    cellule: cellulePourChoix,
    raisonIndisponible: (hit) => raisonIndisponible(hit.resource),
    raisonCellule,
    ajouter: ajouterCellules,
    libelle: libelleAjout,
  })

  function onglets(): readonly OngletDonnee[] {
    const bars = barsActives()
    const actif = env.activeEncoding()
    const surFiltre = env.onglet() === 'filtre'
    const colour = env.encodagesActifs().colour
    return [
      {
        id: 'toile',
        label: FIGURE_SECTION_BARRES_LABEL,
        choix: `${sousBarres(bars).length} barre${sousBarres(bars).length > 1 ? 's' : ''}`,
        actif: env.onglet() === 'donnees' && actif !== 'colour',
      },
      {
        id: 'territoire',
        label: FIGURE_SECTION_TERRITOIRE_LABEL,
        choix: figureTerritoireSegmentsCountLabel(
          sousBarres(bars).reduce((nombre, sous) => nombre + sous.barre.segments.length, 0),
        ),
        actif: env.onglet() === 'territoire',
      },
      {
        id: 'colour',
        label: FIGURE_ENCODING_COURT_LABELS.colour,
        choix: env.etatEncodage('colour'),
        actif: actif === 'colour' && !surFiltre,
        requis: false,
        rempli: Boolean(colour),
        retirerLabel: colour != null && !couleurToileEstDefaut(env) ? FIGURE_RETIRER_VARIABLE_LABEL : null,
      },
      {
        id: 'filtre',
        label: FIGURE_SECTION_FILTRE_LABEL,
        choix: env.resumeFiltre(),
        actif: surFiltre,
        rempli: Object.values(env.draftFiltre().conditions).some((c) => !c.libre)
          || Object.values(draftFiltreFigure.value.conditions).some((c) => !c.libre)
          || Object.values(brouillonsFiltreSegments.value).some((filtre) =>
            Object.values(filtre.conditions).some((c) => !c.libre))
          || sousBarres(bars).some((sous) =>
            sous.barre.segments.some((segment) =>
              segment.filtre && Object.values(resoudreFiltreDepuisListe(segment.filtre, env.conditionsDuCahier()).filtre.conditions).some((c) => !c.libre))),
      },
    ]
  }

  function surOnglet(id: string): void {
    basculerOngletToile(env, id)
  }

  function choisirRessource(hit: Parameters<ControleurPanneau['choisirRessource']>[0]): void {
    const r = hit.resource
    const coords = coordonneesInitiales(hit)
    env.setSelectedResourceId(r.resource_id)
    env.setDraftCoords(coords)
    const aDetails = aDesDetails(r)
    if (env.activeEncoding() !== 'colour') {
      valeursDetail.initialiser(r, coords)
      // Un clic ne saute jamais dans le brouillon (#1578) : la sélection reste
      // en attente d'« Ajouter », d'Entrée ou d'un double-clic.
      if (!aDetails || env.isPhone()) env.setMobileStep('details')
      return
    }
    if (appliquerEncodageSansDetails(env, hit, coords)) return
    if (env.isPhone()) env.setMobileStep('details')
  }

  function commettreAvantValider(): boolean {
    if (env.activeEncoding() !== 'colour') {
      const res = env.selectedResource()
      if (res && coordonneesBarresCompletes(res)) return commettreSegment()
      return true
    }
    env.applyCurrentToEncoding()
    return true
  }

  function selectionPendanteComplete(): boolean {
    if (env.activeEncoding() === 'colour') return false
    return Boolean(env.selectedResource()) && coordonneesBarresCompletes(env.selectedResource())
  }

  function estCompletPourValider(spec: CahierFigureSpec): boolean {
    return descripteurBarres.estComplet(spec, { requis: [], estValide: (c) => env.celluleValide(c) })
      || selectionPendanteComplete()
  }

  function libelleAction(): string | undefined {
    if (env.activeEncoding() === 'colour') return undefined
    const res = env.selectedResource()
    if (!res || !coordonneesBarresCompletes(res)) return FIGURE_VALIDER_LABEL
    return libelleAjout(cellulesBarresEnCours().length)
  }

  function reinitialiser(): void {
    cibleBarre.value = { kind: 'nouvelle' }
    draftFiltreFigure.value = filtreVide()
    brouillonsFiltreSegments.value = {}
    segmentsFiltreModifies.value = {}
    multiSelectionEdiee.value = false
    porteeFiltre.value = 'figure'
    segmentsFiltreChoisis.value = []
    valeursDetail.vider()
    selection.vider()
  }

  function entrerMarque(): void {
    porteeFiltre.value = 'figure'
    segmentsFiltreChoisis.value = []
    multiSelectionEdiee.value = false
    cibleBarre.value = { kind: 'nouvelle' }
    valeursDetail.vider()
    env.setActiveEncoding(null)
    env.resetDetail()
  }

  const controleur: ControleurPanneauBarres = {
    get selectionCiblesDepuisToile() { return segmentsFiltreChoisis.value },
    get onglets() { return onglets() },
    niveauVisible: false,
    ariaLabelOnglets: undefined,
    get sourcesCouleur() { return sourcesCouleurToile(env) },
    get couleurEstDefaut() { return couleurToileEstDefaut(env) },
    get selectionMultiple() { return selection },
    get cibleBarre() { return cibleBarre.value },
    definirCibleBarre(cible: CibleBarre): void { cibleBarre.value = cible },
    celluleCourante: () => celluleCouranteDe(env),
    conditionsDuCahier: () => env.conditionsDuCahier(),
    get uniteBarres() { return uniteVerrouillee(barsActives(), env.discovery()) },
    get porteeFiltre() { return porteeFiltre.value },
    get segmentsFiltreChoisis() { return segmentsFiltreChoisis.value },
    get partieBars() { return barsActives() },
    surPartieBars(bars: FigureBarsSpec): void {
      env.appliquerAuBrouillon((spec) => definirPartieBarres(spec, bars))
    },
    surRenommerCategorie(cle: string, libelle: string | null): void {
      env.appliquerAuBrouillon((spec) => {
        // Le brouillon du dialogue garde ses axes dans le repère de
        // l'orientation d'origine jusqu'au commit, où `commettreFigure` les
        // échange si l'orientation change : écrire la clé de ce repère
        // garantit que le renommage atterrit sur l'axe des catégories commité.
        // Même loi que les lectures (`brouillonEnRepereCourant`).
        const axe = axeCategorieRepereBrouillon(spec, env.specOrigine?.() ?? null)
        if (!axe) return spec
        return renommerCategorieFigure(spec, axe, cle, libelle)
      })
    },
    surPorteeFigure,
    basculerSegmentModeleFiltre,
    reinitialiser,
    reinitialiserDetail(): void { valeursDetail.vider() },
    normaliserBrouillon(spec: CahierFigureSpec): CahierFigureSpec {
      return spec.bars ? { ...spec, bars: assurerIdsBarres(spec.bars) } : spec
    },
    signatureApercu(): string {
      return JSON.stringify([
        porteeFiltre.value, segmentsFiltreChoisis.value.join(','), draftFiltreFigure.value,
        brouillonsFiltreSegments.value, segmentsFiltreModifies.value, multiSelectionEdiee.value,
      ])
    },
    niveauInitial(): FigureLevel { return 'commune' },
    quitterMarque(): void {
      if (porteeFiltre.value === 'segments') surPorteeFigure()
    },
    entrerMarque,
    changerPrereglageAuSeinMarque(next: FigurePrereglage): void {
      env.appliquerAuBrouillon((spec) => changerPrereglage(spec, next))
    },
    choisirRessource,
    confirmer(): 'valider' | 'handled' {
      if (env.activeEncoding() !== 'colour') commettreSegment()
      return 'handled'
    },
    commettreAvantValider,
    selectionPendanteComplete,
    estCompletPourValider,
    raisonIndisponible,
    raisonIndisponibleHorsSelection,
    cellulesDetailEnCours: () => cellulesBarresEnCours(),
    libelleAction,
    surCoord(name: string, value: string): void {
      if (env.activeEncoding() !== 'colour') {
        const res = env.selectedResource()
        const declarees = res?.cellule?.coordinates.find((c) => c.name === name)?.values ?? []
        valeursDetail.basculer(name, value, declarees)
        synchroniserDraftCoordonnee(env, name, valeursDetail.valeursChoisies(name))
        return
      }
      env.setDraftCoords({ ...env.draftCoords(), [name]: value })
    },
    ...commandesValeurs,
    valeursChoisies,
    aideMulti(): string | null {
      if (env.activeEncoding() === 'colour') return null
      const res = env.selectedResource()
      if (!res) return null
      return (res.cellule?.coordinates ?? []).some((coord) => coord.values.length > 1)
        ? FIGURE_BARRES_MULTI_VALEURS_AIDE_TEXT
        : null
    },
    surOnglet,
    filtreFigure,
    synchroniserFiltreFigure(filtre: FiltreSpecData): void {
      draftFiltreFigure.value = copieFiltre(filtre)
    },
    surDraftFiltre,
    erreurFiltreSupplementaire,
    appliquerApercu(spec: CahierFigureSpec): CahierFigureSpec {
      return appliquerFiltresSegments(spec)
    },
    appliquerFiltresSegments,
    filtresSegmentsTerritoire,
    territoiresSegments,
    apercuFiltre,
    surSelectionTerritoireFiltre,
    effacerEncodage(enc: FigureEncoding): void {
      effacerEncodageToile(env, enc)
    },
    niveauxCiblesCouleur(spec: CahierFigureSpec): FigureLevel[] {
      const niveauCahier = spec.rows.level
      const niveaux = new Set<FigureLevel>()
      const lecture = { reference: env.reference(), territoire: env.territoire() }
      for (const sous of sousBarres(spec.bars ?? barresVides())) {
        for (const segment of sous.barre.segments) {
          const binding = segment.territory
          if (binding.kind === 'generator') { niveaux.add(binding.level); continue }
          for (const t of territoiresDeBinding(binding, lecture)) niveaux.add(t.type)
        }
      }
      return [...(niveaux.size ? niveaux : [niveauCahier])]
    },
  }
  return controleur
}
</script>

<script setup lang="ts">
import { computed } from 'vue'

import BarresCanvas from './BarresCanvas.vue'
import { entreesLegendeBarres } from './modele'
import { renommagesAxe } from '../axesPresentation'
import { resoudreEspacementFigure } from '../espacement'
import { legendeFigurePresente } from '../elementsTexte'
import type { PropsPanneau } from '../panneaux'

const props = defineProps<PropsPanneau>()
const ctl = computed(() => props.controleur as ControleurPanneauBarres)
/** La densité résolue du brouillon, pour la hauteur de dessin de la toile (#1663 revue round 5). */
const espacementFigure = computed(() => resoudreEspacementFigure(props.brouillon))
/** La légende du Brouillon (#1666) : même présence que la page (`figureLegend`), entrées du modèle. */
const legendePresente = computed(() => legendeFigurePresente(props.elementsPresents))
const entreesLegende = computed(() => entreesLegendeBarres(props.modele?.bars?.legend ?? []))
const marquesLegende = computed<Record<string, string>>(() =>
  Object.fromEntries((props.modele?.bars?.legend ?? []).flatMap((entree) => (entree.color ? [[entree.key, entree.color]] : []))))

/** Les renommages partagés de l'axe des catégories du brouillon : la toile les lit en priorité. */
const libellesPartages = computed(() => {
  const axe = axeCategorie(props.brouillon)
  return axe ? renommagesAxe(props.brouillon, axe) : {}
})
</script>

<template>
  <div class="panneau-marque">
    <!-- La portée du filtre se choisit sur la toile unique (#1663 revue round 4) :
         la barre d'outils reste au-dessus, les clics de segments dessinent la
         portée via `segmentsPortee` — plus de miniature dupliquée. -->
    <BarresCanvas
      :conditions-du-cahier="ctl.conditionsDuCahier()"
      class="choix-donnees__barres"
      :spec="ctl.partieBars"
      :modele="props.modele?.bars ?? null"
      :reference="props.reference"
      :cahier="props.territoire"
      :discovery="props.discovery"
      :unite="ctl.uniteBarres"
      :loading="props.loading"
      :label-overrides="libellesPartages"
      :legend-present="legendePresente"
      :legend-entries="entreesLegende"
      :legend-mark-colors="marquesLegende"
      :colour-legend="props.modele?.colourLegend ?? null"
      :cible="ctl.cibleBarre"
      :hauteur-figure="props.hauteurFigure"
      :alignement-figure="props.alignementFigure"
      :espacement="espacementFigure"
      :largeur-figure-px="props.largeurFigurePx"
      :echelle-figure="props.echelleFigure"
      :largeur-figure-reduite-px="props.largeurFigureReduitePx"
      :hauteur-figure-reduite-px="props.hauteurFigureReduitePx"
      :segments-portee="(props.onglet === 'filtre' || props.onglet === 'territoire') ? ctl.segmentsFiltreChoisis : undefined"
      @segment-portee="(barId: string, index: number) => ctl.basculerSegmentModeleFiltre(barId, index, props.modele?.bars ?? null)"
      @update:spec="ctl.surPartieBars($event)"
      @rename-category="(cle: string, libelle: string | null) => ctl.surRenommerCategorie(cle, libelle)"
      @ajouter="ctl.definirCibleBarre({ kind: 'nouvelle' })"
      @empiler="(barId: string) => ctl.definirCibleBarre({ kind: 'segment', barId })"
      @ajouter-dans-groupe="(groupeId: string) => ctl.definirCibleBarre({ kind: 'groupe', groupeId })"
    >
      <!-- La portée du filtre vit dans l'ensemble épinglable (#1663 revue round 12) : slot outils de la toile. -->
      <template #outils>
        <section v-if="props.onglet === 'filtre'" class="choix-donnees__portee" data-figure-outils :aria-label="FIGURE_FILTRE_PORTEE_LABEL">
          <div class="choix-donnees__portee-entete">
            <span class="choix-donnees__label">{{ FIGURE_FILTRE_PORTEE_LABEL }}</span>
            <button
              type="button"
              class="choix-donnees__portee-toggle"
              data-portee-figure
              :aria-pressed="ctl.porteeFiltre === 'figure'"
              @click="ctl.surPorteeFigure"
            >{{ FIGURE_FILTRE_PORTEE_FIGURE_LABEL }}</button>
          </div>
          <p class="choix-donnees__portee-aide">{{ FIGURE_FILTRE_PORTEE_AIDE_TEXT }}</p>
        </section>
      </template>
    </BarresCanvas>
  </div>
</template>

<style scoped>
.panneau-marque { display: contents; }
.choix-donnees__label { display: block; color: var(--text-secondary); font: var(--type-figure-label); letter-spacing: var(--type-figure-label-tracking); margin-bottom: 4px; }
.choix-donnees__barres { grid-column: 1 / -1; }
/* Sans cadre (#1663 revue round 6), comme la zone de toile : l'en-tête de portée
   vit au-dessus du dessin, espacé de sa barre d'outils. */
.choix-donnees__portee { grid-column: 1 / -1; min-width: 0; display: grid; gap: 6px; margin: 0 0 var(--space-3); }
.choix-donnees__portee-entete { display: flex; flex-wrap: wrap; align-items: center; gap: 6px 12px; }
.choix-donnees__portee-toggle { min-height: 2rem; padding: 0.25rem 0.7rem; border: 1px solid color-mix(in srgb, var(--cahier-default) 30%, transparent); background: transparent; color: inherit; font: 500 0.85rem/1.3 var(--font-body); cursor: pointer; }
.choix-donnees__portee-toggle[aria-pressed="true"] { background: var(--ink); color: var(--paper); border-color: var(--ink); }
.choix-donnees__portee-aide { margin: 0; color: var(--text-secondary); font: var(--type-figure-legend); }
</style>
