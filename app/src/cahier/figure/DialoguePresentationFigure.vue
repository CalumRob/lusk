<script setup lang="ts">
/**
 * Le dialogue « Présentation de la figure » (#1608, #1609, #1610, #1611).
 *
 * Deuxième consommateur du squelette partagé (#1606) : en-tête « Type » fixe
 * (la marque de la Figure, jamais modifiable) et la vraie bande
 * `OngletsDonnees` avec les dimensions (Textes, Axes, Mise en page,
 * Couleurs, Style) et leurs résumés vivants ; aperçu plein largeur en tête du
 * corps, rendu par le même `DocumentRenderer` que le document et
 * l'Aperçu, à partir du nœud de Figure vivant ; liste des lignes de la
 * dimension active (éléments à bascules Check/Plus pour Textes, réglages
 * à déplier pour les autres dimensions) et détail de la ligne
 * sélectionnée ; pied avec « Réinitialiser la présentation », statut et
 * « Fermer ».
 *
 * Toute changement est appliqué en direct par l'hôte (aucun brouillon) : le
 * dialogue émet les opérations, l'Atelier les confie à l'éditeur (une
 * transaction annulable chacune).
 */
import { computed, ref, watch } from 'vue'
import { AlignCenter, AlignLeft, AlignRight, ChartBar, ChartColumn, Check, Plus } from 'lucide-vue-next'

import DocumentRenderer from '@/atelier/DocumentRenderer.vue'
import type { AdmittedCohort } from '@/atelier/types'
import {
  ALIGNEMENTS_FIGURE,
  HAUTEURS_FIGURE,
  LARGEURS_FIGURE,
} from '@/cahier/document'
import type { CahierDocument, CahierNode, NoeudContenuFigure } from '@/cahier/document'
import type { Territoire } from '@/payload/types'
import type { FigureDiscoveryResource } from './discovery'
import {
  APERCU_LABEL,
  FIGURE_BARRES_ECHELLE_POURCENT_LABEL,
  FIGURE_BARRES_LARGEUR_LABEL,
  FIGURE_BARRES_ORIENTATION_LABEL,
  FIGURE_COULEUR_FIGURE_LABEL,
  FIGURE_COULEURS_PAR_CATEGORIE_LABEL,
  FIGURE_DIMENSION_AXES_LABEL,
  FIGURE_DIMENSION_COULEURS_LABEL,
  FIGURE_DIMENSION_MISE_EN_PAGE_LABEL,
  FIGURE_DIMENSION_STYLE_LABEL,
  FIGURE_DIMENSION_TEXTES_LABEL,
  FIGURE_ELEMENT_NOMS_BARRES_LABEL,
  FIGURE_ELEMENT_NOMS_GROUPE_LABEL,
  FIGURE_ELEMENT_SOUS_TITRE_LABEL,
  FIGURE_ELEMENT_TITRE_AXE_X_LABEL,
  FIGURE_ELEMENT_TITRE_AXE_Y_LABEL,
  FIGURE_ELEMENT_TITRE_LABEL,
  FIGURE_LEGENDE_LABEL,
  FIGURE_MISE_EN_PAGE_ALIGNEMENT_ACTIONS,
  FIGURE_MISE_EN_PAGE_ALIGNEMENT_LABEL,
  FIGURE_MISE_EN_PAGE_ALIGNEMENT_LABELS,
  FIGURE_MISE_EN_PAGE_ESPACEMENT_ACTIONS,
  FIGURE_MISE_EN_PAGE_ESPACEMENT_LABEL,
  FIGURE_MISE_EN_PAGE_ESPACEMENT_LABELS,
  FIGURE_MISE_EN_PAGE_HAUTEUR_ACTIONS,
  FIGURE_MISE_EN_PAGE_HAUTEUR_LABEL,
  FIGURE_MISE_EN_PAGE_HAUTEUR_LABELS,
  FIGURE_MISE_EN_PAGE_LARGEUR_LABEL,
  FIGURE_MISE_EN_PAGE_LARGEUR_LABELS,
  FIGURE_MISE_EN_PAGE_LARGEUR_TITRES,
  FIGURE_NUE_LABEL,
  FIGURE_POINTS_LABEL,
  FIGURE_PRESENTATION_APPLIQUE_TEXT,
  FIGURE_PRESENTATION_AFFICHE_LABEL,
  FIGURE_PRESENTATION_AFFICHER_ACTION_LABEL,
  FIGURE_PRESENTATION_DIALOG_LABEL,
  FIGURE_PRESENTATION_DIMENSIONS_LABEL,
  FIGURE_PRESENTATION_FERMER_LABEL,
  FIGURE_PRESENTATION_FIGURE_NUE_LABEL,
  FIGURE_PRESENTATION_INDISPONIBLE_LABEL,
  FIGURE_PRESENTATION_MASQUE_LABEL,
  FIGURE_PRESENTATION_MASQUER_ACTION_LABEL,
  FIGURE_PRESENTATION_REINITIALISER_LABEL,
  FIGURE_PRESENTATION_TEXTES_AFFICHES_LABEL,
  FIGURE_PRESENTATION_TYPE_ABSENT_LABEL,
  FIGURE_PRESENTATION_TYPE_LABEL,
  FIGURE_STYLE_AUCUN_REGLAGE_LABEL,
  FIGURE_STYLE_ECHELLE_ACTIVEE_LABEL,
  FIGURE_STYLE_ECHELLE_DESACTIVEE_LABEL,
  FIGURE_STYLE_ECHELLE_RESUME_LABEL,
  FIGURE_STYLE_LARGEUR_LABELS,
  FIGURE_STYLE_NOM_SOURCE_LABEL,
  FIGURE_STYLE_ORIENTATION_LABELS,
  FIGURE_STYLE_SOURCE_LABELS,
  SOURCES_LABEL,
  figureMarkTypeLabel,
  figurePresentationAxeLabel,
  figurePresentationBasculeLabel,
  figurePresentationNueActionLabel,
  figurePresentationResumeAxeCategorie,
  figurePresentationResumeAxeNumerique,
  figurePresentationResumeAxes,
  figurePresentationResumeMiseEnPage,
  figurePresentationResumeStyle,
  figurePresentationResumeTextes,
} from '@/cahier/content'
import { categoriesFigure, domaineCouleurFigure, typeCouleurFigure } from './couleurFigure'
import type { CategorieFigureCouleur } from './couleurFigure'
import type { ChangementCouleurs } from './operations'
import {
  couleurRepereFigure,
  libelleEchelleCouleursFigure,
  rangeesCouleursDisponibles,
  resumeCouleurRepere,
  resumePaletteCategorielle,
  resumeCouleursFigure,
  resumeTeintesFigure,
  type CleLigneCouleurs,
  type ContexteCouleursFigure,
} from './couleursPresentation'
import CouleursPresentationFigure from './CouleursPresentationFigure.vue'
import {
  axesApplicables, categoriesAxe, resoudrePresentationAxe,
  type ChangementPresentationAxe, type FigureCategorieAxe,
} from './axesPresentation'
import AxePresentationDetail from './dialogue/AxePresentationDetail.vue'
import { composeFigure } from './grammar'
import { figureReadLevel } from './read'
import { FIGURE_PREREGLAGES } from './prereglages'
import SqueletteDialogueFigure from './dialogue/SqueletteDialogueFigure.vue'
import type { OngletDonnee } from './OngletsDonnees.vue'
import {
  canvasActif,
  clesCanvasPourMarque,
  clesTextesPourMarque,
  compterTextesAffiches,
  ELEMENT_PAR_CLE_TEXTE,
  elementsTextePourMarque,
  estFigureNue,
  tousElementsTexteFigure,
  typesEnfantsFigure,
  type CleLigneCanvas,
  type CleLignePresentation,
  type CleLigneTextes,
} from './elementsTexte'
import {
  CLES_MISE_EN_PAGE,
  clesStylePourMarque,
  DIMENSIONS_PRESENTATION,
  estDimensionPresentation,
  etatMiseEnPage,
  etatStyle,
  type CleDimensionPresentation,
  type CleLigneMiseEnPage,
  type CleLigneStyle,
} from './miseEnPageStyle'
import type { ChangementBarres, ChangementCourbe } from './operations'
import {
  FIGURE_BAR_NAME_SOURCES,
  FIGURE_BAR_ORIENTATIONS,
  FIGURE_BAR_WIDTHS,
  type FigureBarNameSource,
} from './barres/types'
import {
  FIGURE_SPACINGS,
  type CahierFigureSpec, type CahierFigureSpecResolu, type ErreurFigure, type FigureAxisKey, type FigureAxisKind, type FigureAxisPresentationResolue,
  type FigureDisplay, type FigureMark, type FigureSpacing,
} from './types'
import { resoudreSpecFigure, type ListeConditionsCahier } from '../conditions/listeCahier'

const props = withDefaults(defineProps<{
  open: boolean
  /** Le nœud de Figure vivant du document (source unique de la présence et de l'aperçu). */
  figureNode: CahierNode
  reference?: readonly Territoire[]
  cohorts?: readonly AdmittedCohort[]
  discovery?: readonly FigureDiscoveryResource[]
  loading?: boolean
  /**
   * L'échec propre à la figure (#1653 revue round 4) : même canal que les
   * vues — l'aperçu montre l'échec de CETTE figure avec « Réessayer ».
   */
  erreurFigure?: (spec: CahierFigureSpecResolu) => ErreurFigure | null
  /** La liste des Conditions du Cahier (#1654) : obligatoire, l'aperçu y résout le filtre. */
  conditionsDuCahier: ListeConditionsCahier
  territoire?: Territoire | null
  /** Couleurs résolues par l'hôte (Atelier) ; sans elles, le dialogue les résout depuis le nœud. */
  figureMarkColor?: string | null
  figureCategories?: readonly CategorieFigureCouleur[]
  figureColourType?: 'numerique' | 'categoriel' | null
  figureColourDomain?: { min: number; max: number } | null
  /** La dimension ouverte à l'arrivée (#1614, raccourci « Plus… » des variantes) ; Textes par défaut. */
  dimensionInitiale?: CleDimensionPresentation | null
}>(), {
  reference: () => [],
  cohorts: () => [],
  discovery: () => [],
  loading: false,
  erreurFigure: undefined,
  territoire: null,
  dimensionInitiale: null,
})

const emit = defineEmits<{
  setTextElement: [elements: readonly NoeudContenuFigure[], present: boolean]
  setDisplay: [key: keyof FigureDisplay, value: boolean]
  setFigureAttr: [name: string, value: unknown]
  setFigureSpacing: [value: FigureSpacing]
  setFigureBars: [change: ChangementBarres]
  setFigureCourbe: [change: ChangementCourbe]
  setFigureMarkColor: [color: string | null]
  setFigureCategoryColor: [key: string, color: string | null]
  setFigureColours: [change: ChangementCouleurs]
  setAxisPresentation: [axe: FigureAxisKey, change: ChangementPresentationAxe]
  setCategoryLabel: [axe: FigureAxisKey, cle: string, libelle: string | null]
  reset: []
  close: []
  reessayer: []
}>()

const spec = computed<CahierFigureSpec | null>(() => {
  const attrs = props.figureNode.attrs as { spec?: CahierFigureSpec | null } | undefined
  return attrs?.spec ?? null
})
const marque = computed<FigureMark | null>(() => spec.value?.mark ?? null)
const display = computed<FigureDisplay>(() => spec.value?.display ?? {})
const typesPresents = computed<ReadonlySet<string>>(() => new Set(typesEnfantsFigure(props.figureNode as { content?: readonly unknown[] })))
const attrsFigure = computed<Record<string, unknown>>(() => (props.figureNode.attrs as Record<string, unknown> | undefined) ?? {})

const libelleParCleTexte: Readonly<Record<CleLigneTextes, string>> = {
  title: FIGURE_ELEMENT_TITRE_LABEL,
  subtitle: FIGURE_ELEMENT_SOUS_TITRE_LABEL,
  axisX: FIGURE_ELEMENT_TITRE_AXE_X_LABEL,
  axisY: FIGURE_ELEMENT_TITRE_AXE_Y_LABEL,
  groupNames: FIGURE_ELEMENT_NOMS_GROUPE_LABEL,
  legend: FIGURE_LEGENDE_LABEL,
  sources: SOURCES_LABEL,
}
const libelleParCleCanvas: Readonly<Record<CleLigneCanvas, string>> = {
  points: FIGURE_POINTS_LABEL,
  names: FIGURE_ELEMENT_NOMS_BARRES_LABEL,
}
const libelleParDimension: Readonly<Record<CleDimensionPresentation, string>> = {
  textes: FIGURE_DIMENSION_TEXTES_LABEL,
  axes: FIGURE_DIMENSION_AXES_LABEL,
  'mise-en-page': FIGURE_DIMENSION_MISE_EN_PAGE_LABEL,
  style: FIGURE_DIMENSION_STYLE_LABEL,
  couleurs: FIGURE_DIMENSION_COULEURS_LABEL,
}
function libelleParCleCouleur(cle: CleLigneCouleurs, contexte: ContexteCouleursFigure): string {
  if (cle === 'mark') return FIGURE_COULEUR_FIGURE_LABEL
  if (cle === 'teintes') return libelleEchelleCouleursFigure(contexte)
  return FIGURE_COULEURS_PAR_CATEGORIE_LABEL
}

type IdLigneCouleurs = 'couleur-marque' | 'couleur-teintes' | 'couleur-categories'
type CleLigneAxe = 'axe-x' | 'axe-y'
type CleLigneDialogue = CleLignePresentation | CleLigneMiseEnPage | CleLigneStyle | IdLigneCouleurs | CleLigneAxe

const ID_LIGNE_COULEURS: Readonly<Record<CleLigneCouleurs, IdLigneCouleurs>> = {
  mark: 'couleur-marque',
  teintes: 'couleur-teintes',
  categories: 'couleur-categories',
}

interface LignePresentation {
  id: CleLigneDialogue
  kind: 'texte' | 'canvas' | 'nue' | 'mise-en-page' | 'style' | 'couleur' | 'axe'
  label: string
  summary: string
  actif?: boolean
  element?: NoeudContenuFigure
  cleCanvas?: CleLigneCanvas
  cleCouleur?: CleLigneCouleurs
  axe?: FigureAxisKey
  axeKind?: FigureAxisKind
  presentation?: FigureAxisPresentationResolue
  categories?: readonly FigureCategorieAxe[]
  /** Le domaine naturel de l'axe numérique et ses valeurs hors étendue (#1612). */
  domaineNaturel?: { minimum: number; maximum: number }
  horsEtendue?: { bas: number; haut: number }
  /** L'Étendue écrite ne s'applique pas aux données actuelles (#1612 retour). */
  etendueIgnoree?: boolean
}

/* --------------------------------------------------------- Dimension Textes */

const lignesTextes = computed<LignePresentation[]>(() => {
  const m = marque.value
  if (!m) return []
  const presents = typesPresents.value
  const disp = display.value
  const rows: LignePresentation[] = clesTextesPourMarque(m).map((cle) => {
    const element = ELEMENT_PAR_CLE_TEXTE[cle]
    const actif = presents.has(element)
    return {
      id: cle,
      kind: 'texte',
      label: libelleParCleTexte[cle],
      summary: actif ? FIGURE_PRESENTATION_AFFICHE_LABEL : FIGURE_PRESENTATION_MASQUE_LABEL,
      actif,
      element,
    }
  })
  for (const cle of clesCanvasPourMarque(m)) {
    const actif = canvasActif(cle, disp)
    rows.push({
      id: cle,
      kind: 'canvas',
      label: libelleParCleCanvas[cle],
      summary: actif ? FIGURE_PRESENTATION_AFFICHE_LABEL : FIGURE_PRESENTATION_MASQUE_LABEL,
      actif,
      cleCanvas: cle,
    })
  }
  const nue = estFigureNue(m, presents)
  rows.push({
    id: 'nue',
    kind: 'nue',
    label: FIGURE_NUE_LABEL,
    summary: nue ? FIGURE_PRESENTATION_FIGURE_NUE_LABEL : FIGURE_PRESENTATION_TEXTES_AFFICHES_LABEL,
    actif: nue,
  })
  return rows
})

/** Le modèle de la Figure, seulement quand l'hôte ne fournit pas les résumés de Couleur. */
const modeleCouleurs = computed(() => {
  const s = spec.value
  if (!s) return null
  const reference = props.reference
  const discovery = props.discovery
  if (!reference || !discovery) return null
  const focusTerritoryId = props.territoire && props.territoire.type === figureReadLevel(s)
    ? props.territoire.territoire
    : null
  return composeFigure({
    spec: resoudreSpecFigure(s, props.conditionsDuCahier),
    reference,
    cohorts: props.cohorts,
    discovery,
    focusTerritoryId,
    cahierTerritory: props.territoire ?? null,
  })
})

const markColorEffectif = computed(() => (
  props.figureMarkColor !== undefined ? props.figureMarkColor : couleurRepereFigure(spec.value)
))
const categoriesEffectives = computed<readonly CategorieFigureCouleur[]>(() => (
  props.figureCategories !== undefined
    ? props.figureCategories
    : categoriesFigure(spec.value, modeleCouleurs.value)
))
const colourTypeEffectif = computed(() => (
  props.figureColourType !== undefined
    ? props.figureColourType
    : typeCouleurFigure(spec.value, modeleCouleurs.value)
))
const colourDomainEffectif = computed(() => (
  props.figureColourDomain !== undefined
    ? props.figureColourDomain
    : domaineCouleurFigure(spec.value, modeleCouleurs.value)
))
const contexteCouleurs = computed(() => ({
  categories: categoriesEffectives.value,
  colourType: colourTypeEffectif.value,
  markColor: markColorEffectif.value,
}))

const lignesCouleurs = computed<LignePresentation[]>(() => {
  const s = spec.value
  if (!s) return []
  const contexte = contexteCouleurs.value
  return rangeesCouleursDisponibles(s, contexte).map((cle) => {
    const summary = cle === 'mark'
      ? resumeCouleurRepere(contexte.markColor)
      : cle === 'teintes'
        ? resumeTeintesFigure(s, contexte)
        : resumePaletteCategorielle(contexte.categories)
    return {
      id: ID_LIGNE_COULEURS[cle],
      kind: 'couleur',
      cleCouleur: cle,
      label: libelleParCleCouleur(cle, contexte),
      summary,
      actif: false,
    }
  })
})

/* ------------------------------------------------------------- Dimension Axes */

const lignesAxes = computed<LignePresentation[]>(() => {
  const s = spec.value
  if (!s) return []
  return axesApplicables(s).map(({ axe, kind }) => {
    const presentation = resoudrePresentationAxe(s, axe, kind)
    const categories = kind === 'categorie' ? categoriesAxe(s, axe, modeleCouleurs.value) : []
    // Étendue (#1612) : domaine naturel et compte hors étendue viennent du
    // modèle composé — la même composition que l'aperçu ci-dessus.
    const axeModele = kind === 'numerique' ? modeleCouleurs.value?.axes[axe] : undefined
    // Le résumé de la bande dit le domaine RÉELLEMENT appliqué : si l'Étendue
    // écrite est ignorée (aucun domaine dessiné possible), elle ne prétend
    // pas la borne — le détail explique pourquoi (#1612 retour).
    const summary = kind === 'numerique'
      ? figurePresentationResumeAxeNumerique(
        axeModele?.etendueIgnoree
          ? { ...presentation, minimum: undefined, maximum: undefined }
          : presentation,
      )
      : figurePresentationResumeAxeCategorie({
        ...presentation,
        renommes: categories.filter((categorie) => categorie.renomme).length,
      })
    const domaineNaturel = axeModele && axeModele.naturelMinimum !== undefined && axeModele.naturelMaximum !== undefined
      ? { minimum: axeModele.naturelMinimum, maximum: axeModele.naturelMaximum }
      : undefined
    return {
      id: `axe-${axe}` as CleLigneAxe,
      kind: 'axe' as const,
      label: figurePresentationAxeLabel(axe, kind),
      summary,
      actif: true,
      axe,
      axeKind: kind,
      presentation,
      categories,
      domaineNaturel,
      horsEtendue: axeModele?.horsEtendue,
      etendueIgnoree: axeModele?.etendueIgnoree,
    }
  })
})

const resumeAxes = computed<string>(() => {
  if (!spec.value) return FIGURE_PRESENTATION_INDISPONIBLE_LABEL
  return figurePresentationResumeAxes(lignesAxes.value.flatMap((ligne) => (
    ligne.axe ? [{ axe: ligne.axe, summary: ligne.summary }] : []
  )))
})

const resumeTextes = computed<string>(() => {
  const m = marque.value
  if (!m) return FIGURE_PRESENTATION_INDISPONIBLE_LABEL
  if (estFigureNue(m, typesPresents.value)) return FIGURE_NUE_LABEL
  const { actifs, total } = compterTextesAffiches(m, typesPresents.value, display.value)
  return figurePresentationResumeTextes(actifs, total)
})

/* ---------------------------------------------------- Dimension Mise en page */

const etatMiseEnPageFigure = computed(() => etatMiseEnPage(attrsFigure.value, spec.value))

const resumeMiseEnPage = computed<string>(() => {
  if (!marque.value) return FIGURE_PRESENTATION_INDISPONIBLE_LABEL
  const { largeur, hauteur, alignement, espacement } = etatMiseEnPageFigure.value
  return figurePresentationResumeMiseEnPage(
    FIGURE_MISE_EN_PAGE_LARGEUR_LABELS[largeur] ?? '',
    FIGURE_MISE_EN_PAGE_HAUTEUR_LABELS[hauteur] ?? '',
    FIGURE_MISE_EN_PAGE_ALIGNEMENT_LABELS[alignement] ?? '',
    FIGURE_MISE_EN_PAGE_ESPACEMENT_LABELS[espacement] ?? '',
  )
})

const lignesMiseEnPage = computed<LignePresentation[]>(() => {
  if (!marque.value) return []
  const etat = etatMiseEnPageFigure.value
  return CLES_MISE_EN_PAGE.map((id) => {
    if (id === 'mise-largeur') {
      return {
        id, kind: 'mise-en-page' as const,
        label: FIGURE_MISE_EN_PAGE_LARGEUR_LABEL,
        summary: FIGURE_MISE_EN_PAGE_LARGEUR_LABELS[etat.largeur] ?? '',
      }
    }
    if (id === 'mise-hauteur') {
      return {
        id, kind: 'mise-en-page' as const,
        label: FIGURE_MISE_EN_PAGE_HAUTEUR_LABEL,
        summary: FIGURE_MISE_EN_PAGE_HAUTEUR_LABELS[etat.hauteur] ?? '',
      }
    }
    if (id === 'mise-espacement') {
      return {
        id, kind: 'mise-en-page' as const,
        label: FIGURE_MISE_EN_PAGE_ESPACEMENT_LABEL,
        summary: FIGURE_MISE_EN_PAGE_ESPACEMENT_LABELS[etat.espacement] ?? '',
      }
    }
    return {
      id, kind: 'mise-en-page' as const,
      label: FIGURE_MISE_EN_PAGE_ALIGNEMENT_LABEL,
      summary: FIGURE_MISE_EN_PAGE_ALIGNEMENT_LABELS[etat.alignement] ?? '',
    }
  })
})

/* --------------------------------------------------------- Dimension Style */

const clesStyle = computed<CleLigneStyle[]>(() => {
  const m = marque.value
  if (!m) return []
  return clesStylePourMarque(m, spec.value, props.discovery)
})

const etatStyleFigure = computed(() => etatStyle(spec.value))

const nomSourceCourant = computed<FigureBarNameSource>(() =>
  marque.value === 'line' ? etatStyleFigure.value.nomSourceCourbe : etatStyleFigure.value.nomSourceBarres)

const resumeStyle = computed<string>(() => {
  const m = marque.value
  if (!m) return FIGURE_PRESENTATION_INDISPONIBLE_LABEL
  if (!clesStyle.value.length) return FIGURE_STYLE_AUCUN_REGLAGE_LABEL
  const etat = etatStyleFigure.value
  if (m === 'bar') {
    return figurePresentationResumeStyle([
      FIGURE_STYLE_ORIENTATION_LABELS[etat.orientation] ?? '',
      FIGURE_STYLE_LARGEUR_LABELS[etat.largeurBarres] ?? '',
      FIGURE_STYLE_SOURCE_LABELS[etat.nomSourceBarres] ?? '',
      etat.percentScale ? FIGURE_STYLE_ECHELLE_RESUME_LABEL : null,
    ])
  }
  if (m === 'line') {
    return figurePresentationResumeStyle([
      FIGURE_STYLE_SOURCE_LABELS[etat.nomSourceCourbe] ?? '',
    ])
  }
  return FIGURE_STYLE_AUCUN_REGLAGE_LABEL
})

const lignesStyle = computed<LignePresentation[]>(() => {
  if (!marque.value) return []
  const etat = etatStyleFigure.value
  return clesStyle.value.map((id) => {
    if (id === 'style-orientation') {
      return {
        id, kind: 'style' as const,
        label: FIGURE_BARRES_ORIENTATION_LABEL,
        summary: FIGURE_STYLE_ORIENTATION_LABELS[etat.orientation] ?? '',
      }
    }
    if (id === 'style-largeur') {
      return {
        id, kind: 'style' as const,
        label: FIGURE_BARRES_LARGEUR_LABEL,
        summary: FIGURE_STYLE_LARGEUR_LABELS[etat.largeurBarres] ?? '',
      }
    }
    if (id === 'style-nom-source') {
      return {
        id, kind: 'style' as const,
        label: FIGURE_STYLE_NOM_SOURCE_LABEL,
        summary: FIGURE_STYLE_SOURCE_LABELS[nomSourceCourant.value] ?? '',
      }
    }
    return {
      id, kind: 'style' as const,
      label: FIGURE_BARRES_ECHELLE_POURCENT_LABEL,
      summary: etat.percentScale ? FIGURE_STYLE_ECHELLE_ACTIVEE_LABEL : FIGURE_STYLE_ECHELLE_DESACTIVEE_LABEL,
    }
  })
})

/* --------------------------------------------------------- Dimension Couleurs */

const resumeCouleurs = computed<string>(() => resumeCouleursFigure(spec.value, contexteCouleurs.value))

/* ------------------------------------------------------------- Dimensions */

const dimensionActive = ref<CleDimensionPresentation>('textes')

const lignes = computed<LignePresentation[]>(() => {
  if (dimensionActive.value === 'axes') return lignesAxes.value
  if (dimensionActive.value === 'mise-en-page') return lignesMiseEnPage.value
  if (dimensionActive.value === 'style') return lignesStyle.value
  if (dimensionActive.value === 'couleurs') return lignesCouleurs.value
  return lignesTextes.value
})

const onglets = computed<readonly OngletDonnee[]>(() => {
  const resumes: Record<CleDimensionPresentation, string> = {
    textes: resumeTextes.value,
    axes: resumeAxes.value,
    'mise-en-page': resumeMiseEnPage.value,
    style: resumeStyle.value,
    couleurs: resumeCouleurs.value,
  }
  return DIMENSIONS_PRESENTATION.map((id) => ({
    id,
    label: libelleParDimension[id],
    choix: resumes[id],
    actif: dimensionActive.value === id,
  }))
})

const libelleType = computed<string>(() => {
  const m = marque.value
  if (m) {
    const label = figureMarkTypeLabel(m)
    if (label) return label
  }
  return FIGURE_PREREGLAGES.find((prereglage) => prereglage.id === spec.value?.prereglage)?.label
    ?? FIGURE_PRESENTATION_TYPE_ABSENT_LABEL
})

const selection = ref<CleLigneDialogue>('title')
const mobileStep = ref<'list' | 'details'>('list')
const categorieFocus = ref<string | null>(null)

const ligneSelectionnee = computed<LignePresentation | null>(() =>
  lignes.value.find((ligne) => ligne.id === selection.value) ?? lignes.value[0] ?? null)
const cleCouleurSelectionnee = computed<CleLigneCouleurs | null>(() => (
  ligneSelectionnee.value?.kind === 'couleur' ? (ligneSelectionnee.value.cleCouleur ?? null) : null
))

function premiereLigneDe(dimension: CleDimensionPresentation): CleLigneDialogue {
  if (dimension === 'axes') return lignesAxes.value[0]?.id ?? 'title'
  if (dimension === 'couleurs') return lignesCouleurs.value[0]?.id ?? 'title'
  if (dimension === 'mise-en-page') return lignesMiseEnPage.value[0]?.id ?? 'title'
  if (dimension === 'style') return lignesStyle.value[0]?.id ?? 'title'
  return lignesTextes.value[0]?.id ?? 'title'
}

watch(lignes, (rows) => {
  if (!rows.some((ligne) => ligne.id === selection.value)) {
    selection.value = rows[0]?.id ?? 'title'
  }
}, { immediate: true })

watch(dimensionActive, () => { mobileStep.value = 'list' })

watch(() => props.open, (open) => {
  if (open) {
    const dimension = props.dimensionInitiale ?? 'textes'
    dimensionActive.value = dimension
    selection.value = premiereLigneDe(dimension)
    mobileStep.value = 'list'
    categorieFocus.value = null
  }
}, { immediate: true })

function choisirDimension(id: string): void {
  if (!estDimensionPresentation(id)) return
  dimensionActive.value = id
  selection.value = premiereLigneDe(id)
  categorieFocus.value = null
  mobileStep.value = 'list'
}

function estLigneBascule(ligne: LignePresentation): boolean {
  return ligne.kind === 'texte' || ligne.kind === 'canvas' || ligne.kind === 'nue'
}

function libelleBascule(ligne: LignePresentation): string {
  if (ligne.kind === 'couleur') return ligne.label
  if (ligne.kind === 'nue') return FIGURE_PRESENTATION_FIGURE_NUE_LABEL
  return figurePresentationBasculeLabel(ligne.label, ligne.actif === true)
}

function libelleActionDetail(ligne: LignePresentation): string {
  if (ligne.kind === 'nue') return figurePresentationNueActionLabel(ligne.actif === true)
  return ligne.actif ? FIGURE_PRESENTATION_MASQUER_ACTION_LABEL : FIGURE_PRESENTATION_AFFICHER_ACTION_LABEL
}

function choisir(ligne: LignePresentation): void {
  selection.value = ligne.id
  categorieFocus.value = null
  mobileStep.value = 'details'
}

function ouvrirCategorieCouleur(cle: string): void {
  if (!lignesCouleurs.value.some((ligne) => ligne.id === 'couleur-categories')) return
  selection.value = 'couleur-categories'
  categorieFocus.value = cle
  mobileStep.value = 'details'
}

function basculer(ligne: LignePresentation): void {
  if (ligne.kind === 'couleur' || ligne.kind === 'axe') return
  if (ligne.kind === 'texte' && ligne.element) {
    emit('setTextElement', [ligne.element], !ligne.actif)
    return
  }
  if (ligne.kind === 'canvas' && ligne.cleCanvas) {
    emit('setDisplay', ligne.cleCanvas, !ligne.actif)
    return
  }
  if (ligne.kind === 'nue') {
    if (ligne.actif) {
      const m = marque.value
      if (m) emit('setTextElement', elementsTextePourMarque(m), true)
    } else {
      emit('setTextElement', [...tousElementsTexteFigure()], false)
    }
  }
}

function changerPresentationAxe(axe: FigureAxisKey, change: ChangementPresentationAxe): void {
  emit('setAxisPresentation', axe, change)
}

function renommerCategorie(axe: FigureAxisKey, cle: string, libelle: string | null): void {
  emit('setCategoryLabel', axe, cle, libelle)
}

function choisirNomSource(source: FigureBarNameSource): void {
  if (marque.value === 'line') emit('setFigureCourbe', { nameSource: source })
  else emit('setFigureBars', { nameSource: source })
}

const ICONES_ALIGNEMENT = { left: AlignLeft, center: AlignCenter, right: AlignRight } as const
const ICONES_ORIENTATION = { colonnes: ChartColumn, lignes: ChartBar } as const

const documentApercu = computed<CahierDocument>(() => ({ type: 'doc', content: [props.figureNode] }))
</script>

<template>
  <SqueletteDialogueFigure
    v-if="props.open"
    role="dialog"
    aria-modal="true"
    :aria-label="FIGURE_PRESENTATION_DIALOG_LABEL"
    :type-label="FIGURE_PRESENTATION_TYPE_LABEL"
    :onglets="onglets"
    :aria-label-onglets="FIGURE_PRESENTATION_DIMENSIONS_LABEL"
    :mobile-step="mobileStep"
    :back-label="libelleParDimension[dimensionActive]"
    @select="choisirDimension"
    @back="mobileStep = 'list'"
  >
    <template #type>
      <span class="choix-donnees__type-btn choix-donnees__type-btn--fixe" data-presentation-type>{{ libelleType }}</span>
    </template>

    <template #toile>
      <section class="presentation-apercu" :aria-label="APERCU_LABEL" data-presentation-apercu>
        <DocumentRenderer
          :document="documentApercu"
          :reference="props.reference"
          :cohorts="props.cohorts"
          :discovery="props.discovery"
          :loading="props.loading"
          :erreur-figure="props.erreurFigure"
          :conditions-du-cahier="props.conditionsDuCahier"
          :sur-reessayer="() => emit('reessayer')"
          :territoire="props.territoire"
        />
      </section>
    </template>

    <template #liste>
      <div class="choix-donnees__liste" data-presentation-liste>
        <ul v-if="lignes.length" class="choix-donnees__items">
          <li v-for="ligne in lignes" :key="ligne.id" class="choix-donnees__ligne">
            <button
              type="button"
              class="choix-donnees__item"
              :data-presentation-ligne="ligne.id"
              :data-couleur-ligne="ligne.kind === 'couleur' ? ligne.cleCouleur : undefined"
              :aria-pressed="selection === ligne.id"
              @click="choisir(ligne)"
            >
              <span class="choix-donnees__item-label">{{ ligne.label }}</span>
              <span class="choix-donnees__item-detail">{{ ligne.summary }}</span>
            </button>
            <button
              v-if="estLigneBascule(ligne)"
              type="button"
              class="choix-donnees__bascule"
              :data-presentation-bascule="ligne.id"
              :aria-pressed="ligne.actif"
              :aria-label="libelleBascule(ligne)"
              :title="libelleBascule(ligne)"
              @click.stop="basculer(ligne)"
            >
              <Check v-if="ligne.actif" :size="14" aria-hidden="true" />
              <Plus v-else :size="14" aria-hidden="true" />
            </button>
          </li>
        </ul>
        <p v-else-if="marque" class="choix-donnees__vide" data-presentation-vide>{{ FIGURE_STYLE_AUCUN_REGLAGE_LABEL }}</p>
      </div>
    </template>

    <template #detail>
      <div v-if="ligneSelectionnee" class="choix-donnees__details" data-presentation-detail>
        <p class="choix-donnees__label">{{ ligneSelectionnee.label }}</p>
        <p class="choix-donnees__vide" data-presentation-etat>{{ ligneSelectionnee.summary }}</p>
        <CouleursPresentationFigure
          v-if="cleCouleurSelectionnee && spec"
          :row="cleCouleurSelectionnee"
          :spec="spec"
          :figure-mark-color="markColorEffectif"
          :figure-categories="categoriesEffectives"
          :figure-colour-type="colourTypeEffectif"
          :figure-colour-domain="colourDomainEffectif"
          :focus-categorie="categorieFocus"
          @set-figure-mark-color="(v: string | null) => emit('setFigureMarkColor', v)"
          @set-figure-category-color="(key: string, v: string | null) => emit('setFigureCategoryColor', key, v)"
          @set-figure-colours="(v: ChangementCouleurs) => emit('setFigureColours', v)"
          @ouvrir-categorie="ouvrirCategorieCouleur"
        />
        <AxePresentationDetail
          v-else-if="ligneSelectionnee.kind === 'axe' && ligneSelectionnee.axe && ligneSelectionnee.axeKind && ligneSelectionnee.presentation"
          :axe="ligneSelectionnee.axe"
          :kind="ligneSelectionnee.axeKind"
          :presentation="ligneSelectionnee.presentation"
          :categories="ligneSelectionnee.categories ?? []"
          :domaine-naturel="ligneSelectionnee.domaineNaturel"
          :hors-etendue="ligneSelectionnee.horsEtendue"
          :etendue-ignoree="ligneSelectionnee.etendueIgnoree"
          @set-presentation="changerPresentationAxe"
          @rename-category="renommerCategorie"
        />
        <div v-else-if="estLigneBascule(ligneSelectionnee)" class="choix-donnees__detail-actions">
          <button
            v-if="ligneSelectionnee.kind !== 'couleur'"
            type="button"
            class="choix-donnees__btn choix-donnees__btn--secondaire"
            data-presentation-detail-bascule
            :aria-pressed="ligneSelectionnee.actif"
            :aria-label="libelleBascule(ligneSelectionnee)"
            @click="basculer(ligneSelectionnee)"
          >{{ libelleActionDetail(ligneSelectionnee) }}</button>
        </div>

        <template v-else-if="ligneSelectionnee.kind === 'mise-en-page'">
          <div
            v-if="ligneSelectionnee.id === 'mise-largeur'"
            class="choix-donnees__detail-actions"
            role="group"
            :aria-label="FIGURE_MISE_EN_PAGE_LARGEUR_LABEL"
            data-presentation-controle="mise-largeur"
          >
            <button
              v-for="largeur in LARGEURS_FIGURE"
              :key="largeur"
              type="button"
              class="choix-donnees__btn choix-donnees__btn--secondaire"
              :data-presentation-option="largeur"
              :title="FIGURE_MISE_EN_PAGE_LARGEUR_TITRES[largeur]"
              :aria-label="FIGURE_MISE_EN_PAGE_LARGEUR_TITRES[largeur]"
              :aria-pressed="etatMiseEnPageFigure.largeur === largeur"
              @click="emit('setFigureAttr', 'width', largeur)"
            >{{ FIGURE_MISE_EN_PAGE_LARGEUR_LABELS[largeur] }}</button>
          </div>
          <div
            v-else-if="ligneSelectionnee.id === 'mise-hauteur'"
            class="choix-donnees__detail-actions"
            role="group"
            :aria-label="FIGURE_MISE_EN_PAGE_HAUTEUR_LABEL"
            data-presentation-controle="mise-hauteur"
          >
            <button
              v-for="hauteur in HAUTEURS_FIGURE"
              :key="hauteur"
              type="button"
              class="choix-donnees__btn choix-donnees__btn--secondaire"
              :data-presentation-option="hauteur"
              :title="FIGURE_MISE_EN_PAGE_HAUTEUR_LABELS[hauteur]"
              :aria-label="FIGURE_MISE_EN_PAGE_HAUTEUR_ACTIONS[hauteur]"
              :aria-pressed="etatMiseEnPageFigure.hauteur === hauteur"
              @click="emit('setFigureAttr', 'height', hauteur)"
            >{{ FIGURE_MISE_EN_PAGE_HAUTEUR_LABELS[hauteur] }}</button>
          </div>
          <div
            v-else-if="ligneSelectionnee.id === 'mise-espacement'"
            class="choix-donnees__detail-actions"
            role="group"
            :aria-label="FIGURE_MISE_EN_PAGE_ESPACEMENT_LABEL"
            data-presentation-controle="mise-espacement"
          >
            <button
              v-for="espacement in FIGURE_SPACINGS"
              :key="espacement"
              type="button"
              class="choix-donnees__btn choix-donnees__btn--secondaire"
              :data-presentation-option="espacement"
              :title="FIGURE_MISE_EN_PAGE_ESPACEMENT_ACTIONS[espacement]"
              :aria-label="FIGURE_MISE_EN_PAGE_ESPACEMENT_ACTIONS[espacement]"
              :aria-pressed="etatMiseEnPageFigure.espacement === espacement"
              @click="emit('setFigureSpacing', espacement)"
            >{{ FIGURE_MISE_EN_PAGE_ESPACEMENT_LABELS[espacement] }}</button>
          </div>
          <div
            v-else
            class="choix-donnees__detail-actions"
            role="group"
            :aria-label="FIGURE_MISE_EN_PAGE_ALIGNEMENT_LABEL"
            data-presentation-controle="mise-alignement"
          >
            <button
              v-for="alignement in ALIGNEMENTS_FIGURE"
              :key="alignement"
              type="button"
              class="choix-donnees__btn choix-donnees__btn--secondaire"
              :data-presentation-option="alignement"
              :title="FIGURE_MISE_EN_PAGE_ALIGNEMENT_ACTIONS[alignement]"
              :aria-label="FIGURE_MISE_EN_PAGE_ALIGNEMENT_ACTIONS[alignement]"
              :aria-pressed="etatMiseEnPageFigure.alignement === alignement"
              @click="emit('setFigureAttr', 'align', alignement)"
            >
              <component :is="ICONES_ALIGNEMENT[alignement]" :size="16" aria-hidden="true" />
            </button>
          </div>
        </template>

        <template v-else-if="ligneSelectionnee.kind === 'style'">
          <div
            v-if="ligneSelectionnee.id === 'style-orientation'"
            class="choix-donnees__detail-actions"
            role="group"
            :aria-label="FIGURE_BARRES_ORIENTATION_LABEL"
            data-presentation-controle="style-orientation"
          >
            <button
              v-for="orientation in FIGURE_BAR_ORIENTATIONS"
              :key="orientation"
              type="button"
              class="choix-donnees__btn choix-donnees__btn--secondaire"
              :data-presentation-option="orientation"
              :title="FIGURE_STYLE_ORIENTATION_LABELS[orientation]"
              :aria-label="FIGURE_STYLE_ORIENTATION_LABELS[orientation]"
              :aria-pressed="etatStyleFigure.orientation === orientation"
              @click="emit('setFigureBars', { orientation })"
            >
              <component :is="ICONES_ORIENTATION[orientation]" :size="16" aria-hidden="true" />
            </button>
          </div>
          <div
            v-else-if="ligneSelectionnee.id === 'style-largeur'"
            class="choix-donnees__detail-actions"
            role="group"
            :aria-label="FIGURE_BARRES_LARGEUR_LABEL"
            data-presentation-controle="style-largeur"
          >
            <button
              v-for="largeur in FIGURE_BAR_WIDTHS"
              :key="largeur"
              type="button"
              class="choix-donnees__btn choix-donnees__btn--secondaire"
              :data-presentation-option="largeur"
              :aria-pressed="etatStyleFigure.largeurBarres === largeur"
              @click="emit('setFigureBars', { barWidth: largeur })"
            >{{ FIGURE_STYLE_LARGEUR_LABELS[largeur] }}</button>
          </div>
          <div
            v-else-if="ligneSelectionnee.id === 'style-nom-source'"
            class="choix-donnees__detail-actions"
            role="group"
            :aria-label="FIGURE_STYLE_NOM_SOURCE_LABEL"
            data-presentation-controle="style-nom-source"
          >
            <button
              v-for="source in FIGURE_BAR_NAME_SOURCES"
              :key="source"
              type="button"
              class="choix-donnees__btn choix-donnees__btn--secondaire"
              :data-presentation-option="source"
              :aria-pressed="nomSourceCourant === source"
              @click="choisirNomSource(source)"
            >{{ FIGURE_STYLE_SOURCE_LABELS[source] }}</button>
          </div>
          <div
            v-else
            class="choix-donnees__detail-actions"
            role="group"
            :aria-label="FIGURE_BARRES_ECHELLE_POURCENT_LABEL"
            data-presentation-controle="style-echelle-pourcent"
          >
            <button
              type="button"
              class="choix-donnees__btn choix-donnees__btn--secondaire"
              data-presentation-option="echelle-pourcent"
              :aria-pressed="etatStyleFigure.percentScale"
              @click="emit('setFigureBars', { percentScale: !etatStyleFigure.percentScale })"
            >{{ FIGURE_BARRES_ECHELLE_POURCENT_LABEL }}</button>
          </div>
        </template>
      </div>
    </template>

    <template #pied>
      <button
        type="button"
        class="choix-donnees__btn choix-donnees__btn--secondaire"
        data-presentation-reinitialiser
        @click="emit('reset')"
      >{{ FIGURE_PRESENTATION_REINITIALISER_LABEL }}</button>
      <div class="choix-donnees__actions">
        <span class="choix-donnees__statut">{{ FIGURE_PRESENTATION_APPLIQUE_TEXT }}</span>
        <button
          type="button"
          class="choix-donnees__btn choix-donnees__btn--secondaire"
          data-presentation-fermer
          @click="emit('close')"
        >{{ FIGURE_PRESENTATION_FERMER_LABEL }}</button>
      </div>
    </template>
  </SqueletteDialogueFigure>
</template>

<style scoped>
.presentation-apercu {
  min-width: 0;
  padding-bottom: var(--space-3);
  border-bottom: 1px solid var(--red-soft);
}
.presentation-apercu :deep(.cahier-figure-node) { max-width: 100%; }
</style>
