<script lang="ts">
/**
 * Panneau Anneau du dialogue de données (#1575, groupes #1581) : il possède le
 * parcours de sélection de la marque (parts, anneaux, groupes, verrou d'unité
 * par anneau ou de la figure en échelle commune, cercle complet, tri) et l'état
 * de session du filtre par parts, comme ses sœurs Barres et Courbe.
 *
 * Le modèle de cible est celui des Barres : aucune cible = un nouveau groupe,
 * un anneau choisi = empiler des parts, un groupe choisi = un nouvel anneau du
 * groupe. Le brouillon n'est changé que par les opérations de figure ; le
 * dialogue ne commette qu'une fois, au « Valider » de l'hôte.
 */
import { ref } from 'vue'

import {
  FIGURE_ANNEAU_AJOUT_REFUSE_TEXT, FIGURE_ANNEAU_GROUPE_PLEIN_TEXT, FIGURE_ANNEAU_MULTI_VALEURS_AIDE_TEXT,
  FIGURE_ENCODING_COURT_LABELS,
  FIGURE_RETIRER_VARIABLE_LABEL, FIGURE_ANNEAU_SECTION_LABEL,
  FIGURE_SECTION_FILTRE_LABEL, FIGURE_SECTION_TERRITOIRE_LABEL,
  FIGURE_SELECTION_DETAIL_INCOMPLET_TEXT, FIGURE_VALIDER_LABEL,
  figureAnneauAjouterDansGroupeLabel, figureAnneauAjouterPartsLabel, figureAnneauEmpilerPartsLabel,
  figureAnneauAnneauxCountLabel, figureAnneauPartsCountLabel,
} from '@/cahier/content'
import { type FiltreSpecData } from '../core/filtre'
import { expressionDepuisFiltreResolu, resoudreFiltreDepuisListe } from '../../conditions/listeCahier'
import { raisonUniteDifferente, uniteIndicateur, type PorteeUnite } from '../core/unite'
import {
  ajouterAnneauParts, anneauVide, anneauxPlats, clePartAnneau, idGroupeAnneau,
  partAnneauDe, parserClePartAnneau, type CibleAnneau, uniteEffectiveAnneau,
  unitesPartageesAnneau,
} from './brouillon'
import { appliquerFiltresPartsAnneau, definirPartieAnneau, changerPrereglage } from '../operations'
import { normaliserPartieAnneau } from './persistance'
import type { FigurePrereglage } from '../prereglages'
import { descripteurAnneau } from './descripteur'
import {
  aDesDetails, appliquerEncodageSansDetails, basculerOngletToile, celluleCouranteDe, cellulesCombinees,
  coordonneesInitiales, copieFiltre, couleurToileEstDefaut, creerCommandesValeursDetail,
  creerSelectionMultiple, creerValeursDetailMulti, effacerEncodageToile,
  erreurExpressionDeFiltre, filtreVide, sourcesCouleurToile, synchroniserDraftCoordonnee,
  territoiresDeBinding, verrouUniteEffectif,
  type ChoixRessource, type ControleurPanneau, type EnvironnementPanneau, type OngletDonnee,
  type SelectionMultiplePanneau,
} from '../panneaux'
import type { CahierFigureSpec, FigureCell, FigureEncoding, FigureLevel } from '../types'
import type { FigureDiscoveryResource } from '../discovery'
import type { Territoire } from '@/payload/types'
import { FIGURE_ANNEAU_MAX_CONCENTRIQUES, type FigureAnneauSpec } from './types'

export interface ControleurPanneauAnneau extends ControleurPanneau {
  /** La liste des Conditions du Cahier en brouillon (#1654), pour la toile. */
  conditionsDuCahier(): import('../../conditions/listeCahier').ListeConditionsCahier
  readonly cibleAnneau: CibleAnneau
  definirCibleAnneau(cible: CibleAnneau): void
  retourAjoutRefuse(): string | null
  readonly partieAnneau: FigureAnneauSpec
  surPartieAnneau(anneau: FigureAnneauSpec): void
  celluleCourante(): FigureCell | null
  surSelectionToile(cles: readonly string[]): void
  surSelectionTerritoireFiltre(cles: readonly string[]): void
  surSelectionTerritoireParts(cles: readonly string[]): void
  raisonIndisponible(resource: FigureDiscoveryResource): string | null
}

export function creerPanneauAnneau(env: EnvironnementPanneau): ControleurPanneauAnneau {
  const cibleAnneau = ref<CibleAnneau>({ kind: 'nouvelle' })
  const refusAjout = ref<string | null>(null)
  const draftFiltreFigure = ref<FiltreSpecData>(filtreVide())
  const brouillonsFiltreParts = ref<Record<string, FiltreSpecData>>({})
  const filtresPartsModifies = ref<Record<string, true>>({})
  const clesSelectionnees = ref<string[]>([])
  const valeursDetail = creerValeursDetailMulti({ commettre: () => commettrePart() })
  const commandesValeurs = creerCommandesValeursDetail(env, valeursDetail)

  function anneauActif(): FigureAnneauSpec {
    return env.brouillonActif().anneau ?? anneauVide()
  }

  function sourceKeyDeCle(cle: string): string {
    return cle.split('#')[0]!
  }

  function sourcesSelectionnees(): string[] {
    return clesSelectionnees.value.map(sourceKeyDeCle)
  }

  /* ------------------------------------------------------- filtre par parts (portée) */
  function clePorteeCourante(): string {
    const premier = sourcesSelectionnees()[0]
    return premier ?? 'figure'
  }
  function rangerBrouillon(cle: string, courant: FiltreSpecData): void {
    const copie = copieFiltre(courant)
    if (cle === 'figure') {
      draftFiltreFigure.value = copie
      return
    }
    brouillonsFiltreParts.value = { ...brouillonsFiltreParts.value, [cle]: copie }
  }
  function chargerBrouillon(cle: string): FiltreSpecData {
    if (cle === 'figure') return copieFiltre(draftFiltreFigure.value)
    const existant = brouillonsFiltreParts.value[cle]
    if (existant) return copieFiltre(existant)
    const cible = parserClePartAnneau(cle)
    const anneau = anneauActif()
    const ring = cible ? anneauxPlats(anneau).find((entree) => entree.anneauId === cible.anneauId)?.anneau : undefined
    const stocke = cible ? ring?.parts[cible.partIndex]?.filtre : undefined
    const initial = stocke ? resoudreFiltreDepuisListe(stocke, env.conditionsDuCahier()).filtre : filtreVide()
    brouillonsFiltreParts.value = { ...brouillonsFiltreParts.value, [cle]: copieFiltre(initial) }
    return copieFiltre(initial)
  }
  function basculerContexteFiltre(cleAvant: string): void {
    const cleApres = clePorteeCourante()
    if (cleApres === cleAvant) return
    rangerBrouillon(cleAvant, env.draftFiltre())
    env.setDraftFiltre(chargerBrouillon(cleApres))
  }
  function surSelectionToile(cles: readonly string[]): void {
    const cleAvant = clePorteeCourante()
    clesSelectionnees.value = [...cles]
    basculerContexteFiltre(cleAvant)
  }
  function surSelectionTerritoireParts(cles: readonly string[]): void {
    surSelectionToile(cles)
  }
  function surSelectionTerritoireFiltre(cles: readonly string[]): void {
    surSelectionToile(cles)
  }
  function filtresPartsEffectifs(): Record<string, FiltreSpecData> {
    const effectifs: Record<string, FiltreSpecData> = {}
    for (const sourceKey of Object.keys(filtresPartsModifies.value)) {
      const filtre = brouillonsFiltreParts.value[sourceKey]
      if (filtre) effectifs[sourceKey] = copieFiltre(filtre)
    }
    return effectifs
  }
  function appliquerFiltresParts(spec: CahierFigureSpec): CahierFigureSpec {
    const expressions: Record<string, string> = {}
    for (const [cle, filtre] of Object.entries(filtresPartsEffectifs())) {
      expressions[cle] = expressionDepuisFiltreResolu(filtre) ?? ''
    }
    return appliquerFiltresPartsAnneau(spec, expressions)
  }
  function erreurFiltreSupplementaire(): { message: string } | null {
    if (sourcesSelectionnees().length) {
      const err = erreurExpressionDeFiltre(draftFiltreFigure.value)
      if (err) return err
    }
    for (const sourceKey of Object.keys(filtresPartsModifies.value)) {
      const err = erreurExpressionDeFiltre(brouillonsFiltreParts.value[sourceKey])
      if (err) return err
    }
    return null
  }
  function filtreFigure(): FiltreSpecData {
    return sourcesSelectionnees().length ? draftFiltreFigure.value : env.draftFiltre()
  }
  function surDraftFiltre(next: FiltreSpecData): void {
    if (!sourcesSelectionnees().length) return
    for (const sourceKey of sourcesSelectionnees()) {
      brouillonsFiltreParts.value = { ...brouillonsFiltreParts.value, [sourceKey]: copieFiltre(next) }
      filtresPartsModifies.value = { ...filtresPartsModifies.value, [sourceKey]: true }
    }
  }
  function territoiresSegments(): Territoire[] {
    const resolus: Territoire[] = []
    const choisies = sourcesSelectionnees()
    const filtre = choisies.length ? new Set(choisies) : null
    const lecture = { reference: env.reference(), territoire: env.territoire() }
    const anneau = anneauActif()
    for (const { anneau: ring, anneauId } of anneauxPlats(anneau)) {
      ring.parts.forEach((part, partIndex) => {
        if (filtre && !filtre.has(clePartAnneau(anneauId, partIndex))) return
        resolus.push(...territoiresDeBinding(part.territory, lecture))
      })
    }
    return resolus
  }

  /* ------------------------------------------------------- détail et ajout de parts */
  function valeursChoisies(coordName: string): string[] {
    if (env.activeEncoding() === 'colour') {
      const valeur = env.draftCoords()[coordName]
      return valeur ? [valeur] : []
    }
    if (valeursDetail.definie(coordName)) return valeursDetail.valeursChoisies(coordName)
    const valeur = env.draftCoords()[coordName]
    return valeur ? [valeur] : []
  }

  function coordonneesCompletes(res: FigureDiscoveryResource | null): boolean {
    if (!res) return false
    return (res.cellule?.coordinates ?? []).every((coord) => valeursChoisies(coord.name).length > 0)
  }

  function cellulesAnneauEnCours(): FigureCell[] {
    const res = env.selectedResource()
    if (!res || (descripteurAnneau.raisonRessourceIneligible(res) ?? null)) return []
    const declarees = res.cellule?.coordinates ?? []
    const choisies: Record<string, string[]> = {}
    const noms: string[] = []
    for (const coord of declarees) {
      noms.push(coord.name)
      choisies[coord.name] = valeursChoisies(coord.name)
    }
    return cellulesCombinees(res.resource_id, noms, declarees, choisies)
  }

  function raisonRefusAjout(cible: CibleAnneau): string {
    if (cible.kind === 'groupe') {
      const anneau = anneauActif()
      const groupe = anneau.groupes.find((candidat, index) => idGroupeAnneau(candidat, index) === cible.groupeId)
      if (groupe && groupe.rings.length >= FIGURE_ANNEAU_MAX_CONCENTRIQUES) return FIGURE_ANNEAU_GROUPE_PLEIN_TEXT
    }
    return FIGURE_ANNEAU_AJOUT_REFUSE_TEXT
  }

  function ajouterCellules(cells: readonly FigureCell[]): boolean {
    if (!cells.length) return false
    const resDetail = env.selectedResource()
    const cible = cibleAnneau.value
    const parts = cells.map((cell) => partAnneauDe(cell))
    let applique = false
    env.appliquerAuBrouillon((spec) => {
      const base = spec.anneau ?? anneauVide()
      const next = ajouterAnneauParts(base, cible, parts, env.discovery())
      if (next === base) return spec
      applique = true
      return definirPartieAnneau(spec, next)
    })
    // Un ajout refusé (groupe plein, cible disparue) ne perd ni la sélection ni
    // la cible : le message de retour dit pourquoi, l'utilisateur peut corriger.
    if (!applique) {
      refusAjout.value = raisonRefusAjout(cible)
      return false
    }
    refusAjout.value = null
    // Comme aux Barres : après un ajout, la cible revient à « nouvelle » (un
    // nouveau groupe libre), jamais bloquée sur l'anneau qui vient de naître.
    cibleAnneau.value = { kind: 'nouvelle' }
    valeursDetail.vider()
    // Même loi qu'aux Barres : seule l'entrée de la ressource du détail quitte
    // la sélection ; les autres ticks restent en attente (#1578 suite).
    if (resDetail) selection.retirerChoix({ resource: resDetail })
    env.resetDetail()
    return true
  }

  function commettrePart(): boolean {
    const res = env.selectedResource()
    if (!res || !coordonneesCompletes(res)) return false
    return ajouterCellules(cellulesAnneauEnCours())
  }

  function cellulePourChoix(hit: ChoixRessource): FigureCell | null {
    const coords = coordonneesInitiales(hit)
    const declarees = hit.resource.cellule?.coordinates ?? []
    if (!declarees.every((coord) => Boolean(coords[coord.name]))) return null
    return { resource: hit.resource.resource_id, coordinates: coords }
  }

  function raisonCellule(hit: ChoixRessource): string | null {
    return cellulePourChoix(hit) ? null : FIGURE_SELECTION_DETAIL_INCOMPLET_TEXT
  }

  function verrouUniteCible(): { verrou: string | null; aDesElements: boolean; portee: PorteeUnite } {
    const anneau = anneauActif()
    const cible = cibleAnneau.value
    const verrou = uniteEffectiveAnneau(anneau, cible, env.discovery())
    const partage = unitesPartageesAnneau(anneau, env.discovery()).partage
    if (cible.kind === 'anneau') {
      const ring = anneauxPlats(anneau).find((entree) => entree.anneauId === cible.anneauId)?.anneau
      return {
        verrou,
        aDesElements: Boolean(ring?.parts.length),
        portee: anneau.echelle === 'commun' ? 'figure' : 'anneau',
      }
    }
    // Un nouvel anneau (nouveau groupe ou dans un groupe) est libre en échelle
    // « chacun le sien » ; en échelle « commun », tous restent sous l'unité
    // partagée de la figure.
    return {
      verrou,
      aDesElements: anneau.echelle === 'commun' && partage,
      portee: 'figure',
    }
  }

  function raisonIndisponibleAvec(resource: FigureDiscoveryResource, ignorerSelection: boolean): string | null {
    const raisonIneligible = descripteurAnneau.raisonRessourceIneligible(resource) ?? null
    if (raisonIneligible) return raisonIneligible
    const { verrou: verrouFigure, aDesElements, portee } = verrouUniteCible()
    const premiereSelection = ignorerSelection ? undefined : selection.cellules[0]
    const ressourcePremiere = premiereSelection
      ? env.discovery().find((r) => r.resource_id === premiereSelection.resource)
      : undefined
    const uniteSelection = premiereSelection
      ? uniteIndicateur(ressourcePremiere, premiereSelection.resource, premiereSelection.coordinates)
      : null
    const { verrou, figureVide } = verrouUniteEffectif({
      aDesElementsFigure: aDesElements,
      uniteFigure: verrouFigure,
      aUneSelection: !ignorerSelection && selection.nombre > 0,
      uniteSelection,
    })
    const unite = uniteIndicateur(resource, resource.resource_id, resource.cellule?.default_point)
    return raisonUniteDifferente(verrou, unite, figureVide, portee)
  }
  function raisonIndisponible(resource: FigureDiscoveryResource): string | null {
    return raisonIndisponibleAvec(resource, false)
  }
  function raisonIndisponibleHorsSelection(resource: FigureDiscoveryResource): string | null {
    return raisonIndisponibleAvec(resource, true)
  }

  function libelleAjout(nombre: number): string {
    if (cibleAnneau.value.kind === 'groupe') return figureAnneauAjouterDansGroupeLabel(nombre)
    if (cibleAnneau.value.kind === 'anneau') return figureAnneauEmpilerPartsLabel(nombre)
    return figureAnneauAjouterPartsLabel(nombre)
  }

  const selection: SelectionMultiplePanneau = creerSelectionMultiple({
    cellule: cellulePourChoix,
    raisonIndisponible: (hit) => raisonIndisponible(hit.resource),
    raisonCellule,
    ajouter: ajouterCellules,
    libelle: libelleAjout,
  })

  function onglets(): readonly OngletDonnee[] {
    const anneau = anneauActif()
    const plats = anneauxPlats(anneau)
    const actif = env.activeEncoding()
    const surFiltre = env.onglet() === 'filtre'
    const colour = env.encodagesActifs().colour
    return [
      {
        id: 'toile',
        label: FIGURE_ANNEAU_SECTION_LABEL,
        choix: figureAnneauAnneauxCountLabel(plats.length),
        actif: env.onglet() === 'donnees' && actif !== 'colour',
      },
      {
        id: 'territoire',
        label: FIGURE_SECTION_TERRITOIRE_LABEL,
        choix: figureAnneauPartsCountLabel(plats.reduce((nombre, entree) => nombre + entree.anneau.parts.length, 0)),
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
          || Object.values(brouillonsFiltreParts.value).some((filtre) =>
            Object.values(filtre.conditions).some((c) => !c.libre))
          || plats.some(({ anneau: ring }) => ring.parts.some((part) =>
            part.filtre && Object.values(resoudreFiltreDepuisListe(part.filtre, env.conditionsDuCahier()).filtre.conditions).some((c) => !c.libre))),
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
      if (!aDetails || env.isPhone()) env.setMobileStep('details')
      return
    }
    if (appliquerEncodageSansDetails(env, hit, coords)) return
    if (env.isPhone()) env.setMobileStep('details')
  }

  function commettreAvantValider(): boolean {
    if (env.activeEncoding() !== 'colour') {
      const res = env.selectedResource()
      if (res && coordonneesCompletes(res)) return commettrePart()
      return true
    }
    env.applyCurrentToEncoding()
    return true
  }

  function selectionPendanteComplete(): boolean {
    if (env.activeEncoding() === 'colour') return false
    return Boolean(env.selectedResource()) && coordonneesCompletes(env.selectedResource())
  }

  function estCompletPourValider(spec: CahierFigureSpec): boolean {
    return descripteurAnneau.estComplet(spec, { requis: [], estValide: (c) => env.celluleValide(c) })
      || selectionPendanteComplete()
  }

  function libelleAction(): string | undefined {
    if (env.activeEncoding() === 'colour') return undefined
    const res = env.selectedResource()
    if (!res || !coordonneesCompletes(res)) return FIGURE_VALIDER_LABEL
    return libelleAjout(cellulesAnneauEnCours().length)
  }

  function reinitialiser(): void {
    cibleAnneau.value = { kind: 'nouvelle' }
    refusAjout.value = null
    draftFiltreFigure.value = filtreVide()
    brouillonsFiltreParts.value = {}
    filtresPartsModifies.value = {}
    clesSelectionnees.value = []
    valeursDetail.vider()
    selection.vider()
  }

  function entrerMarque(): void {
    cibleAnneau.value = { kind: 'nouvelle' }
    refusAjout.value = null
    clesSelectionnees.value = []
    valeursDetail.vider()
    selection.vider()
    env.setActiveEncoding(null)
    env.resetDetail()
  }

  function niveauxCiblesCouleur(spec: CahierFigureSpec): FigureLevel[] {
    const niveauCahier = spec.rows.level
    const niveaux = new Set<FigureLevel>()
    const lecture = { reference: env.reference(), territoire: env.territoire() }
    for (const { anneau: ring } of anneauxPlats(spec.anneau ?? anneauVide())) {
      for (const part of ring.parts) {
        const binding = part.territory
        if (binding.kind === 'generator') { niveaux.add(binding.level); continue }
        for (const territoire of territoiresDeBinding(binding, lecture)) niveaux.add(territoire.type)
      }
      if (ring.tourComplet.kind === 'cellule') {
        const binding = ring.tourComplet.territory
        if (binding.kind === 'generator') niveaux.add(binding.level)
        else for (const territoire of territoiresDeBinding(binding, lecture)) niveaux.add(territoire.type)
      }
    }
    return [...(niveaux.size ? niveaux : [niveauCahier])]
  }

  const controleur: ControleurPanneauAnneau = {
    get onglets() { return onglets() },
    niveauVisible: false,
    ariaLabelOnglets: undefined,
    get sourcesCouleur() { return sourcesCouleurToile(env) },
    get couleurEstDefaut() { return couleurToileEstDefaut(env) },
    get selectionMultiple() { return selection },
    get cibleAnneau() { return cibleAnneau.value },
    definirCibleAnneau(cible: CibleAnneau): void { cibleAnneau.value = cible; refusAjout.value = null },
    retourAjoutRefuse(): string | null { return refusAjout.value },
    conditionsDuCahier: () => env.conditionsDuCahier(),
    get selectionCiblesDepuisToile() { return [...new Set(sourcesSelectionnees())] },
    get partieAnneau() { return anneauActif() },
    surPartieAnneau(anneau: FigureAnneauSpec): void {
      env.appliquerAuBrouillon((spec) => definirPartieAnneau(spec, anneau))
    },
    celluleCourante: () => celluleCouranteDe(env),
    surSelectionToile,
    surSelectionTerritoireFiltre,
    surSelectionTerritoireParts,
    reinitialiser,
    reinitialiserDetail(): void { valeursDetail.vider() },
    normaliserBrouillon(spec: CahierFigureSpec): CahierFigureSpec {
      return normaliserPartieAnneau(spec, env.discovery())
    },
    signatureApercu(): string {
      return JSON.stringify([
        sourcesSelectionnees(), draftFiltreFigure.value, brouillonsFiltreParts.value, filtresPartsModifies.value,
      ])
    },
    niveauInitial(): FigureLevel { return 'commune' },
    entrerMarque,
    changerPrereglageAuSeinMarque(next: FigurePrereglage): void {
      env.appliquerAuBrouillon((spec) => changerPrereglage(spec, next))
    },
    choisirRessource,
    confirmer(): 'valider' | 'handled' {
      if (env.activeEncoding() !== 'colour') commettrePart()
      return 'handled'
    },
    commettreAvantValider,
    selectionPendanteComplete,
    estCompletPourValider,
    raisonIndisponible,
    raisonIndisponibleHorsSelection,
    cellulesDetailEnCours: () => cellulesAnneauEnCours(),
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
        ? FIGURE_ANNEAU_MULTI_VALEURS_AIDE_TEXT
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
      return appliquerFiltresParts(spec)
    },
    appliquerFiltresSegments(spec: CahierFigureSpec): CahierFigureSpec {
      return appliquerFiltresParts(spec)
    },
    filtresSegmentsTerritoire(): Record<string, FiltreSpecData> {
      return filtresPartsEffectifs()
    },
    territoiresSegments,
    effacerEncodage(enc: FigureEncoding): void {
      effacerEncodageToile(env, enc)
    },
    niveauxCiblesCouleur,
  }
  return controleur
}
</script>

<script setup lang="ts">
import { computed } from 'vue'
import AnneauCanvas from './AnneauCanvas.vue'
import { resoudreEspacementFigure } from '../espacement'
import { legendeFigurePresente } from '../elementsTexte'
import type { PropsPanneau } from '../panneaux'

const props = defineProps<PropsPanneau>()
const ctl = computed(() => props.controleur as ControleurPanneauAnneau)
/** La densité résolue du brouillon, pour le diamètre de la toile (#1663 revue round 5). */
const espacementFigure = computed(() => resoudreEspacementFigure(props.brouillon))
/** La légende du Brouillon (#1666) : même présence que la page (`figureLegend`), entrées du modèle. */
const legendePresente = computed(() => legendeFigurePresente(props.elementsPresents))
const entreesLegende = computed(() => props.modele?.legend.entries ?? [])
const marquesLegende = computed<Record<string, string>>(() =>
  Object.fromEntries(entreesLegende.value.flatMap((entree) => (entree.color ? [[entree.key, entree.color]] : []))))
</script>

<template>
  <div class="panneau-marque" data-panneau-marque="anneau">
    <AnneauCanvas
      :conditions-du-cahier="ctl.conditionsDuCahier()"
      class="choix-donnees__anneau"
      :spec="ctl.partieAnneau"
      :modele="props.modele?.anneau ?? null"
      :reference="props.reference"
      :cahier="props.territoire"
      :discovery="props.discovery"
      :cible="ctl.cibleAnneau"
      :hauteur-figure="props.hauteurFigure"
      :alignement-figure="props.alignementFigure"
      :espacement="espacementFigure"
      :largeur-figure-px="props.largeurFigurePx"
      :echelle-figure="props.echelleFigure"
      :largeur-figure-reduite-px="props.largeurFigureReduitePx"
      :hauteur-figure-reduite-px="props.hauteurFigureReduitePx"
      :cellule-courante="ctl.celluleCourante()"
      :legend-present="legendePresente"
      :legend-entries="entreesLegende"
      :legend-mark-colors="marquesLegende"
      :colour-legend="props.modele?.colourLegend ?? null"
      :loading="props.loading"
      @update:spec="ctl.surPartieAnneau($event)"
      @cibler-anneau="(anneauId: string) => ctl.definirCibleAnneau({ kind: 'anneau', anneauId })"
      @cibler-groupe="(groupeId: string) => ctl.definirCibleAnneau({ kind: 'groupe', groupeId })"
      @cibler-nouvelle="ctl.definirCibleAnneau({ kind: 'nouvelle' })"
      @selection="ctl.surSelectionToile($event)"
    />
  </div>
</template>

<style scoped>
.panneau-marque { display: contents; }
.choix-donnees__anneau { grid-column: 1 / -1; }
</style>
