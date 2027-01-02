<script lang="ts">
/**
 * Panneau Courbe du dialogue de données (#1556) : il possède le parcours de
 * sélection de la marque line — axe verrouillé ou désigné, séries, sélection
 * multi-valeurs, cibles, éligibilité (axe + unité) et libellés. Le brouillon
 * n'est changé que par les opérations de figure.
 */
import { ref } from 'vue'

import { celluleCoordinateName } from '@/atelier/celluleLabels'
import {
  FIGURE_COURBE_AXE_AIDE_TEXT,
  FIGURE_COURBE_CHOISIR_AXE_LABEL,
  FIGURE_COURBE_MULTI_VALEURS_AIDE_TEXT,
  FIGURE_COURBE_REMPLACEMENT_REFUSE_TEXT,
  FIGURE_COURBE_REMPLACER_LABEL,
  FIGURE_ENCODING_COURT_LABELS,
  FIGURE_RETIRER_VARIABLE_LABEL,
  FIGURE_SECTION_COURBE_LABEL,
  FIGURE_SECTION_FILTRE_LABEL,
  FIGURE_SECTION_TERRITOIRE_LABEL,
  FIGURE_SELECTION_DETAIL_INCOMPLET_TEXT,
  FIGURE_VALIDER_LABEL,
  figureCourbeAjouterSeriesLabel,
  figureCourbeAxeLabel,
  figureCourbeSeriesCountLabel,
} from '@/cahier/content'
import type { Territoire } from '@/payload/types'
import {
  ajouterSerie, assurerIdsCourbe, axeVerrouille, courbeVide, definirCelluleSerie, libelleAxe,
  raisonAxeDifferent, serieDe, uniteCourbeVerrouillee, uniteSerie,
} from './brouillon'
import { raisonUniteDifferente, uniteIndicateur } from '../core/unite'
import { changerPrereglage, definirPartieCourbe } from '../operations'
import type { FigurePrereglage } from '../prereglages'
import type { FigureDiscoveryResource } from '../discovery'
import { descripteurCourbe } from './descripteur'
import {
  appliquerEncodageSansDetails, basculerOngletToile, cellulesCombinees, coordonneesInitiales,
  couleurToileEstDefaut, creerCommandesValeursDetail, creerSelectionMultiple,
  creerValeursDetailMulti, effacerEncodageToile, sourcesCouleurToile, synchroniserDraftCoordonnee,
  territoiresDeBinding, verrouUniteEffectif, type ChoixRessource,
  type ControleurPanneau, type EnvironnementPanneau, type OngletDonnee,
  type SelectionMultiplePanneau,
} from '../panneaux'
import type { CahierFigureSpec, FigureCell, FigureEncoding, FigureLevel } from '../types'
import { idSerie } from './types'
import type { FigureCourbeSpec } from './types'

export type CibleCourbe = { kind: 'nouvelle' } | { kind: 'cellule'; serieId: string }

export interface ControleurPanneauCourbe extends ControleurPanneau {
  readonly cibleCourbe: CibleCourbe
  definirCibleCourbe(cible: CibleCourbe): void
  /** Bascule la série désignée depuis le dessin de la toile (#1488, revue round 5). */
  basculerSerieToile(serieId: string): void
  readonly uniteCourbe: string | null
  readonly axeLibelle: string | null
  readonly partieCourbe: FigureCourbeSpec
  surPartieCourbe(courbe: FigureCourbeSpec): void
  raisonIndisponible(resource: FigureDiscoveryResource): string | null
  selectionPendanteComplete(): boolean
}

export function creerPanneauCourbe(env: EnvironnementPanneau): ControleurPanneauCourbe {
  const cibleCourbe = ref<CibleCourbe>({ kind: 'nouvelle' })
  /** Les séries choisies depuis la toile (#1488 restauré, revue round 5) : synchronisées vers les lignes Territoire(s) via `selectionCiblesDepuisToile`. */
  const seriesChoisiesToile = ref<string[]>([])
  const draftAxeCourbe = ref<string | null>(null)
  const refusAjout = ref<string | null>(null)
  /** Les valeurs retenues par coordonnée du détail (état partagé, #1574/#1578). */
  const valeursDetail = creerValeursDetailMulti({ commettre: () => commettreSerie() })
  const commandesValeurs = creerCommandesValeursDetail(env, valeursDetail)

  function courbeActive(): FigureCourbeSpec { return env.brouillonActif().courbe ?? courbeVide() }
  function axeVerrouilleCourant(): string | null { return axeVerrouille(courbeActive(), env.discovery()) }
  function axeCourant(): string | null { return axeVerrouilleCourant() ?? draftAxeCourbe.value }
  function axeSaisie(): string | null { return axeVerrouilleCourant() ?? draftAxeCourbe.value }
  function uniteCourbe(): string | null { return uniteCourbeVerrouillee(courbeActive(), env.discovery()) }
  function premierResourceSerie(): FigureDiscoveryResource | undefined {
    const premiere = courbeActive().series[0]
    if (premiere) return env.discovery().find((r) => r.resource_id === premiere.cell.resource)
    return env.selectedResource() ?? selection.choix[0]?.resource ?? undefined
  }
  function libelleDeLaxe(axe: string | null): string | null {
    if (!axe) return null
    const res = premierResourceSerie()
    return res ? libelleAxe(res, axe) : axe
  }
  function axeLibelle(): string | null {
    return libelleDeLaxe(axeSaisie())
  }

  function valeursChoisies(coordName: string): string[] {
    if (env.activeEncoding() === 'colour') {
      const valeur = env.draftCoords()[coordName]
      return valeur ? [valeur] : []
    }
    return valeursDetail.valeursChoisies(coordName)
  }
  function coordonneesSerieCompletes(): boolean {
    const res = env.selectedResource()
    const axe = axeSaisie()
    if (!res || !axe || (descripteurCourbe.raisonRessourceIneligible(res) ?? null)) return false
    const coords = res.cellule?.coordinates ?? []
    if (!coords.some((c) => c.name === axe)) return false
    return coords.every((c) => c.name === axe || valeursChoisies(c.name).length > 0)
  }
  function cellulesSeriesEnCours(axeForce?: string | null): FigureCell[] {
    const res = env.selectedResource()
    const axe = axeForce === undefined ? axeSaisie() : axeForce
    if (!res || !axe || (descripteurCourbe.raisonRessourceIneligible(res) ?? null)) return []
    const coords = res.cellule?.coordinates ?? []
    if (!coords.some((c) => c.name === axe)) return []
    const choisies: Record<string, string[]> = {}
    const noms: string[] = []
    for (const coord of coords) {
      if (coord.name === axe) continue
      noms.push(coord.name)
      choisies[coord.name] = valeursChoisies(coord.name)
    }
    return cellulesCombinees(res.resource_id, noms, coords, choisies)
  }
  /**
   * Ajoute au brouillon les Cellules de Courbe en UN changement, quelle que
   * soit leur provenance (détail ou sélection multiple du catalogue) : une
   * nouvelle série par Cellule, dans l'ordre reçu, ou le remplacement de la
   * série ciblée. Une série ne porte qu'une Cellule : plus d'une Cellule pour
   * un remplacement est REFUSÉ avec un message (jamais une erreur levée ni une
   * troncature) — la sélection en attente peut contenir plusieurs Cellules
   * quand l'hôte demande son commit en mode remplacement (#1578 suite).
   * Vide la sélection, le détail et l'axe désigné.
   */
  function ajouterCellules(cells: readonly FigureCell[], axe: string | null): boolean {
    if (!cells.length) return false
    const resDetail = env.selectedResource()
    const cible = cibleCourbe.value
    if (cible.kind === 'cellule' && cells.length > 1) {
      refusAjout.value = FIGURE_COURBE_REMPLACEMENT_REFUSE_TEXT
      return false
    }
    if (!axe) return false
    env.appliquerAuBrouillon((spec) => {
      let nextCourbe = spec.courbe ?? courbeVide()
      if (cible.kind === 'cellule') {
        nextCourbe = definirCelluleSerie(nextCourbe, cible.serieId, cells[0]!)
      } else {
        for (const cell of cells) nextCourbe = ajouterSerie(nextCourbe, serieDe(cell), axe)
      }
      return definirPartieCourbe(spec, nextCourbe)
    })
    refusAjout.value = null
    draftAxeCourbe.value = null
    cibleCourbe.value = { kind: 'nouvelle' }
    valeursDetail.vider()
    // Même loi qu'aux Barres : seule l'entrée de la ressource du détail quitte
    // la sélection ; les autres ticks restent en attente (#1578 suite).
    if (resDetail) selection.retirerChoix({ resource: resDetail })
    env.resetDetail()
    return true
  }

  /** L'ajout du détail : une série par combinaison des valeurs retenues. */
  function commettreSerie(): boolean {
    return ajouterCellules(cellulesSeriesEnCours(), axeCourant())
  }
  function choisirAxe(nom: string): void {
    draftAxeCourbe.value = nom
    const coords = env.draftCoords()
    if (coords[nom] !== undefined) {
      const next = { ...coords }
      delete next[nom]
      env.setDraftCoords(next)
    }
    valeursDetail.retirer(nom)
  }
  function aDesValeursMultiples(): boolean {
    if (env.activeEncoding() === 'colour' || cibleCourbe.value.kind !== 'nouvelle') return false
    const res = env.selectedResource()
    const axe = axeSaisie()
    if (!res || !axe) return false
    return (res.cellule?.coordinates ?? []).some((coord) => coord.name !== axe && coord.values.length > 1)
  }

  function onglets(): readonly OngletDonnee[] {
    const courbe = courbeActive()
    const actif = env.activeEncoding()
    const surFiltre = env.onglet() === 'filtre'
    const colour = env.encodagesActifs().colour
    return [
      {
        id: 'toile',
        label: FIGURE_SECTION_COURBE_LABEL,
        choix: String(courbe.series.length),
        actif: env.onglet() === 'donnees' && actif !== 'colour',
      },
      {
        id: 'territoire',
        label: FIGURE_SECTION_TERRITOIRE_LABEL,
        choix: figureCourbeSeriesCountLabel(courbe.series.length),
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
        rempli: Object.values(env.draftFiltre().conditions).some((c) => !c.libre),
      },
    ]
  }

  function choisirRessource(hit: Parameters<ControleurPanneau['choisirRessource']>[0]): void {
    const r = hit.resource
    if (draftAxeCourbe.value && !(r.cellule?.coordinates ?? []).some((coord) => coord.name === draftAxeCourbe.value)) {
      draftAxeCourbe.value = null
    }
    const coords = coordonneesInitiales(hit)
    env.setSelectedResourceId(r.resource_id)
    env.setDraftCoords(coords)
    if (env.activeEncoding() !== 'colour') {
      const axe = axeVerrouilleCourant() ?? draftAxeCourbe.value
      valeursDetail.initialiser(r, coords, (coordName) => coordName === axe)
      // Un clic ne saute jamais dans le brouillon (#1578) : la sélection reste
      // en attente d'« Ajouter », d'Entrée ou d'un double-clic.
      if (env.isPhone()) env.setMobileStep('details')
      return
    }
    if (appliquerEncodageSansDetails(env, hit, coords)) return
    if (env.isPhone()) env.setMobileStep('details')
  }

  /** L'axe qu'une ressource à coordonnée unique impose : sa seule coordonnée déclarée, sinon null. */
  function axeDeChoix(hit: ChoixRessource | undefined): string | null {
    if (!hit) return null
    const coords = hit.resource.cellule?.coordinates ?? []
    return coords.length === 1 ? coords[0]!.name : null
  }

  /**
   * L'axe effectif, sélection multiple comprise (#1574) : l'axe verrouillé de
   * la figure, sinon celui désigné au détail, sinon celui qu'impose la première
   * Cellule retenue (sa seule coordonnée déclarée) ou le choix candidat.
   */
  function axeEffectif(candidat?: ChoixRessource): string | null {
    return axeVerrouilleCourant()
      ?? draftAxeCourbe.value
      ?? axeDeChoix(selection.choix[0])
      ?? axeDeChoix(candidat)
  }

  /**
   * La Cellule d'un choix catalogue pour la sélection multiple (#1574) : ses
   * coordonnées initiales SAUF celle de l'axe, comme la série qu'une addition
   * simple produirait ; null quand aucune coordonnée d'axe n'est résolue ou
   * qu'une coordonnée déclarée hors axe n'a pas de valeur initiale.
   */
  function cellulePourChoix(hit: ChoixRessource): FigureCell | null {
    const resource = hit.resource
    if (descripteurCourbe.raisonRessourceIneligible(resource) ?? null) return null
    const axe = axeEffectif(hit)
    if (!axe) return null
    const declarees = resource.cellule?.coordinates ?? []
    if (!declarees.some((coord) => coord.name === axe)) return null
    const initiales = coordonneesInitiales(hit)
    const coordinates: Record<string, string> = {}
    for (const coord of declarees) {
      if (coord.name === axe) continue
      const valeur = initiales[coord.name]
      if (!valeur) return null
      coordinates[coord.name] = valeur
    }
    return { resource: resource.resource_id, coordinates }
  }

  /** L'axe contre lequel l'éligibilité d'un choix est jugée : verrou, détail, puis première Cellule retenue. */
  function axeSelectionEnCours(): string | null {
    return axeVerrouilleCourant() ?? draftAxeCourbe.value ?? axeDeChoix(selection.choix[0])
  }

  /**
   * Pourquoi la Cellule de ce choix n'est pas résoluble d'un clic multiple,
   * alors que la ligne reste disponible pour l'addition simple par le détail
   * (#1574) : axe à désigner, ou coordonnées hors axe sans valeur initiale.
   */
  function raisonCellule(hit: ChoixRessource): string | null {
    const resource = hit.resource
    const raisonIneligible = descripteurCourbe.raisonRessourceIneligible(resource) ?? null
    if (raisonIneligible) return raisonIneligible
    const axe = axeEffectif(hit)
    if (!axe) return FIGURE_COURBE_AXE_AIDE_TEXT
    const declarees = resource.cellule?.coordinates ?? []
    if (!declarees.some((coord) => coord.name === axe)) {
      return raisonAxeDifferent(axe, libelleDeLaxe(axe), resource, false) ?? FIGURE_COURBE_AXE_AIDE_TEXT
    }
    return cellulePourChoix(hit) ? null : FIGURE_SELECTION_DETAIL_INCOMPLET_TEXT
  }

  function raisonIndisponibleAvec(resource: FigureDiscoveryResource, ignorerSelection: boolean): string | null {
    const raisonIneligible = descripteurCourbe.raisonRessourceIneligible(resource) ?? null
    if (raisonIneligible) return raisonIneligible
    const courbe = courbeActive()
    const axe = ignorerSelection ? axeCourant() : axeSelectionEnCours()
    const figureVideAxe = courbe.series.length === 0 && !axe
    const raisonAxe = raisonAxeDifferent(axe, libelleDeLaxe(axe), resource, figureVideAxe)
    if (raisonAxe) return raisonAxe
    const premiereSelection = ignorerSelection ? undefined : selection.cellules[0]
    const premierChoix = ignorerSelection ? undefined : selection.choix[0]
    const aDesSeries = courbe.series.length > 0
    let uniteSelection: string | null = null
    if (premiereSelection) {
      uniteSelection = uniteSerie(serieDe(premiereSelection), env.discovery(), axe)
    } else if (premierChoix) {
      const cellule = cellulePourChoix(premierChoix)
      if (cellule) uniteSelection = uniteSerie(serieDe(cellule), env.discovery(), axe)
    }
    const { verrou, figureVide } = verrouUniteEffectif({
      aDesElementsFigure: aDesSeries,
      uniteFigure: aDesSeries ? uniteCourbeVerrouillee(courbe, env.discovery()) : null,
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

  /** Le libellé compté de l'ajout de Courbe, pour le détail comme la sélection multiple (#1574). */
  function libelleAjout(nombre: number): string {
    return cibleCourbe.value.kind === 'nouvelle'
      ? figureCourbeAjouterSeriesLabel(nombre)
      : FIGURE_COURBE_REMPLACER_LABEL
  }

  /**
   * La sélection multiple de Courbe (#1574) : chaque Cellule retenue devient
   * une nouvelle série, dans l'ordre de sélection, en UN changement du
   * brouillon. Les verrous d'axe et d'unité se jugent sur la sélection en
   * cours comme sur une figure déjà commencée.
   */
  const selection: SelectionMultiplePanneau = creerSelectionMultiple({
    cellule: cellulePourChoix,
    raisonIndisponible: (hit) => raisonIndisponible(hit.resource),
    raisonCellule,
    ajouter: (cells) => ajouterCellules(cells, axeSelectionEnCours()),
    libelle: libelleAjout,
  })

  function libelleAction(): string | undefined {
    if (env.activeEncoding() === 'colour') return undefined
    const res = env.selectedResource()
    if (!res || !coordonneesSerieCompletes()) return FIGURE_VALIDER_LABEL
    return libelleAjout(cellulesSeriesEnCours().length)
  }

  function commettreAvantValider(): boolean {
    if (env.activeEncoding() !== 'colour') {
      if (env.selectedResource() && coordonneesSerieCompletes()) return commettreSerie()
      return true
    }
    env.applyCurrentToEncoding()
    return true
  }

  function selectionPendanteComplete(): boolean {
    if (env.activeEncoding() === 'colour') return false
    return Boolean(env.selectedResource()) && coordonneesSerieCompletes()
  }

  function estCompletPourValider(spec: CahierFigureSpec): boolean {
    return descripteurCourbe.estComplet(spec, { requis: [], estValide: (c) => env.celluleValide(c) })
      || selectionPendanteComplete()
  }

  function basculerSerieToile(serieId: string): void {
    const present = seriesChoisiesToile.value.includes(serieId)
    seriesChoisiesToile.value = present
      ? seriesChoisiesToile.value.filter((id) => id !== serieId)
      : [...seriesChoisiesToile.value, serieId]
  }

  function reinitialiser(): void {
    cibleCourbe.value = { kind: 'nouvelle' }
    seriesChoisiesToile.value = []
    refusAjout.value = null
    draftAxeCourbe.value = null
    valeursDetail.vider()
    selection.vider()
  }

  function entrerMarque(): void {
    cibleCourbe.value = { kind: 'nouvelle' }
    seriesChoisiesToile.value = []
    refusAjout.value = null
    draftAxeCourbe.value = null
    valeursDetail.vider()
    env.setActiveEncoding(null)
    env.resetDetail()
  }

  const controleur: ControleurPanneauCourbe = {
    // Les séries encore écrites dans le brouillon, dans l'ordre de la spec.
    get selectionCiblesDepuisToile() {
      const ids = courbeActive().series.map((serie, index) => idSerie(serie, index))
      return ids.filter((id) => seriesChoisiesToile.value.includes(id))
    },
    basculerSerieToile,
    surSelectionTerritoireFiltre(cles: readonly string[]): void {
      seriesChoisiesToile.value = [...cles]
    },
    get onglets() { return onglets() },
    niveauVisible: false,
    ariaLabelOnglets: undefined,
    get partieCourbe() { return courbeActive() },
    get sourcesCouleur() { return sourcesCouleurToile(env) },
    get couleurEstDefaut() { return couleurToileEstDefaut(env) },
    // Une série ne prend qu'une Cellule : le mode remplacement garde son choix
    // simple (pas de bascules, ni compte, ni ajout multiple), mais la sélection
    // en attente reste intacte pour réapparaître en sortant du remplacement.
    get selectionMultiple() {
      return cibleCourbe.value.kind === 'cellule' ? undefined : selection
    },
    // Même masquée en mode remplacement, la sélection se commet au Valider.
    get selectionValidation() { return selection },
    get cibleCourbe() { return cibleCourbe.value },
    definirCibleCourbe(cible: CibleCourbe): void {
      cibleCourbe.value = cible
      refusAjout.value = null
    },
    retourAjoutRefuse(): string | null { return refusAjout.value },
    get uniteCourbe() { return uniteCourbe() },
    get axeLibelle() { return axeLibelle() },
    reinitialiser,
    reinitialiserDetail(): void { valeursDetail.vider() },
    normaliserBrouillon(spec: CahierFigureSpec): CahierFigureSpec {
      return spec.courbe ? { ...spec, courbe: assurerIdsCourbe(spec.courbe) } : spec
    },
    niveauInitial(): FigureLevel { return 'commune' },
    entrerMarque,
    changerPrereglageAuSeinMarque(next: FigurePrereglage): void {
      env.appliquerAuBrouillon((spec) => changerPrereglage(spec, next))
    },
    choisirRessource,
    confirmer(): 'valider' | 'handled' {
      if (env.activeEncoding() !== 'colour') commettreSerie()
      return 'handled'
    },
    commettreAvantValider,
    selectionPendanteComplete,
    estCompletPourValider,
    raisonIndisponible,
    raisonIndisponibleHorsSelection,
    cellulesDetailEnCours(): readonly FigureCell[] {
      const res = env.selectedResource()
      if (!res) return []
      const coordonnees = res.cellule?.coordinates ?? []
      const axe = axeSaisie() ?? (coordonnees.length === 1 ? coordonnees[0]!.name : null)
      return cellulesSeriesEnCours(axe)
    },
    libelleAction,
    surCoord(name: string, value: string): void {
      if (env.activeEncoding() !== 'colour') {
        if (cibleCourbe.value.kind === 'cellule') {
          env.setDraftCoords({ ...env.draftCoords(), [name]: value })
          valeursDetail.definir(name, [value])
          return
        }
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
    aideAxe(): string | null {
      if (env.activeEncoding() === 'colour' || axeVerrouilleCourant()) return null
      return FIGURE_COURBE_AXE_AIDE_TEXT
    },
    aideMulti(): string | null {
      return aDesValeursMultiples() ? FIGURE_COURBE_MULTI_VALEURS_AIDE_TEXT : null
    },
    estCoordAxe(coordName: string): boolean {
      return env.activeEncoding() !== 'colour' && coordName === axeSaisie()
    },
    texteCoordAxe(coordName: string): string | null {
      const res = env.selectedResource()
      if (!res) return null
      return figureCourbeAxeLabel(celluleCoordinateName(res, coordName) || coordName)
    },
    peutChoisirAxe(coordName: string): boolean {
      return env.activeEncoding() !== 'colour' && !axeVerrouilleCourant() && coordName !== draftAxeCourbe.value
    },
    libelleChoisirAxe(): string | null { return FIGURE_COURBE_CHOISIR_AXE_LABEL },
    choisirAxe,
    surOnglet(id: string): void {
      basculerOngletToile(env, id)
    },
    territoiresSegments(): Territoire[] {
      const resolus: Territoire[] = []
      const lecture = { reference: env.reference(), territoire: env.territoire() }
      for (const serie of courbeActive().series) {
        resolus.push(...territoiresDeBinding(serie.territory, lecture))
      }
      return resolus
    },
    surPartieCourbe(courbe: FigureCourbeSpec): void {
      env.appliquerAuBrouillon((spec) => definirPartieCourbe(spec, courbe))
    },
    effacerEncodage(enc: FigureEncoding): void {
      effacerEncodageToile(env, enc)
    },
    niveauxCiblesCouleur(spec): FigureLevel[] {
      const niveauCahier = spec.rows.level
      const niveaux = new Set<FigureLevel>()
      const lecture = { reference: env.reference(), territoire: env.territoire() }
      for (const serie of spec.courbe?.series ?? []) {
        const binding = serie.territory
        if (binding.kind === 'generator') { niveaux.add(binding.level); continue }
        for (const t of territoiresDeBinding(binding, lecture)) niveaux.add(t.type)
      }
      return [...(niveaux.size ? niveaux : [niveauCahier])]
    },
  }
  return controleur
}
</script>

<script setup lang="ts">
import { computed } from 'vue'

import CourbeCanvas from './CourbeCanvas.vue'
import { resoudreEspacementFigure } from '../espacement'
import { legendeFigurePresente } from '../elementsTexte'
import type { PropsPanneau } from '../panneaux'

const props = defineProps<PropsPanneau>()
const ctl = computed(() => props.controleur as ControleurPanneauCourbe)
/** La densité résolue du brouillon, pour la hauteur de dessin de la toile (#1663 revue round 5). */
const espacementFigure = computed(() => resoudreEspacementFigure(props.brouillon))
/** La légende du Brouillon (#1666) : même présence que la page (`figureLegend`), entrées du modèle. */
const legendePresente = computed(() => legendeFigurePresente(props.elementsPresents))
const entreesLegende = computed(() => props.modele?.legend.entries ?? [])
const marquesLegende = computed<Record<string, string>>(() =>
  Object.fromEntries(entreesLegende.value.flatMap((entree) => (entree.color ? [[entree.key, entree.color]] : []))))
</script>

<template>
  <div class="panneau-marque">
    <CourbeCanvas
      class="choix-donnees__barres"
      :spec="ctl.partieCourbe"
      :modele="props.modele?.courbe ?? null"
      :reference="props.reference"
      :cahier="props.territoire"
      :discovery="props.discovery"
      :unite="ctl.uniteCourbe"
      :axe-libelle="ctl.axeLibelle"
      :loading="props.loading"
      :hauteur-figure="props.hauteurFigure"
      :alignement-figure="props.alignementFigure"
      :espacement="espacementFigure"
      :largeur-figure-px="props.largeurFigurePx"
      :echelle-figure="props.echelleFigure"
      :largeur-figure-reduite-px="props.largeurFigureReduitePx"
      :hauteur-figure-reduite-px="props.hauteurFigureReduitePx"
      :cible="ctl.cibleCourbe"
      :legend-present="legendePresente"
      :legend-entries="entreesLegende"
      :legend-mark-colors="marquesLegende"
      :colour-legend="props.modele?.colourLegend ?? null"
      @update:spec="ctl.surPartieCourbe($event)"
      @selection="(serieId: string) => ctl.basculerSerieToile(serieId)"
      @ajouter="ctl.definirCibleCourbe({ kind: 'nouvelle' })"
      @changer-cellule="(serieId: string) => ctl.definirCibleCourbe({ kind: 'cellule', serieId })"
    />
  </div>
</template>

<style scoped>
.panneau-marque { display: contents; }
.choix-donnees__barres { grid-column: 1 / -1; }
</style>
