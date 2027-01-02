<script setup lang="ts">
/**
 * La vue d'un nœud Choix en « Modifier » (#1657, ADR-0060 décision 6) : un
 * cadre mince, un onglet par Branche. L'onglet par défaut est celui de la
 * Branche qui s'applique au territoire du Cahier (marqué « S'applique à ce
 * territoire ») ; les autres portent « pas la Branche de ce territoire » —
 * changer d'onglet ne change jamais le document ni la vue du lecteur, il
 * choisit seulement la Branche éditée ici. La Règle de la Branche ACTIVE se
 * verbalise en entier sur sa ligne pleine largeur sous la rangée ; les
 * onglets inactifs ne montrent que leurs lettres (« A et non B », r5) —
 * une règle longue n'élargit jamais son onglet. Un clic sur la règle
 * active ouvre le panneau partagé « S'applique si… » (#1655, portée
 * Branche) — une seule façon d'écrire une condition.
 *
 * Une seule Branche est rendue à la fois : les DOM des autres Branches
 * restent dans le document ProseMirror (le contenu est intact) mais sont
 * masqués (`hidden`) ; la pagination en « Modifier » suit donc celle de
 * l'Aperçu, qui ne projette que la Branche appliquée.
 */
import { computed, inject, onBeforeUnmount, onMounted, ref, watch, type Ref } from 'vue'
import { NodeViewWrapper, NodeViewContent, nodeViewProps } from '@tiptap/vue-3'
import { Selection } from '@tiptap/pm/state'
import type { Node as PMNode } from '@tiptap/pm/model'
import { isRecord } from '@/payload/semanticRows'

import type { Territoire } from '@/payload/types'
import type { CahierNode } from '@/cahier/document'
import { documentFigures } from '@/cahier/document'
import { composantConditionsPage } from '@/cahier/chargerComposantConditionsPage'
import {
  CHOIX_BRANCHE_APPLIQUEE_LABEL, CHOIX_BRANCHE_INCOMPLETE_LABEL, CHOIX_BRANCHE_PAS_CELLE_CI_LABEL,
  CHOIX_BRANCHE_SINON_NOM, CHOIX_BRANCHE_VIDE_LABEL, CHOIX_ONGLETS_LABEL,
} from '@/cahier/content'
import { LISTE_CONDITIONS_VIDE, resoudreSpecFigure, type ListeConditionsCahier, type UtilisationCondition } from '@/cahier/conditions/listeCahier'
import { evaluerNoeudChoix, estBrancheSinon } from '@/cahier/regles/projectionChoix'
import { contexteEvaluationRegles, lettreExpression, verbaliserRegle } from '@/cahier/regles/visibilitePage'
import { figureReads } from '@/cahier/figure/read'
import type { CahierFigureSpec } from '@/cahier/figure/types'
import type { ApplicationReglePage } from '@/cahier/regles/types'
import { remplacerAttributsDoc } from './figureAttrs'
import { META_BRANCHE_ACCUEIL_VIDE } from './pmJson'
import type { FigureContext } from './FigureNodeView.vue'

const props = defineProps(nodeViewProps)

const ctx = inject<FigureContext | null>('cahierFigureContext', null)
const territoireInjecte = inject<Ref<Territoire | null> | null>('cahierTerritoire', null)
const pageCourante = inject<Ref<{ id: string } | null> | null>('reglePageCourante', null)
const utilisationsInjectees = inject<Ref<Readonly<Record<string, readonly UtilisationCondition[]>>> | null>('utilisationsConditions', null)

const tick = ref(0)
const onTransaction = () => { tick.value++ }
props.editor.on('transaction', onTransaction)
onBeforeUnmount(() => { props.editor.off('transaction', onTransaction) })

const liste = computed<ListeConditionsCahier>(() => ctx?.conditionsDuCahier?.value ?? LISTE_CONDITIONS_VIDE)
const territoire = computed<Territoire | null>(() => ctx?.territoire?.value ?? territoireInjecte?.value ?? null)

interface BrancheVue {
  index: number
  nom: string
  expression: string
  sinon: boolean
  vide: boolean
}

const branches = computed<BrancheVue[]>(() => {
  void tick.value
  const out: BrancheVue[] = []
  for (let i = 0; i < props.node.childCount; i += 1) {
    const child = props.node.child(i)
    const attrs = child.attrs
    out.push({
      index: i,
      nom: typeof attrs.nom === 'string' ? attrs.nom.trim() : '',
      expression: typeof attrs.expression === 'string' ? attrs.expression : '',
      sinon: estBrancheSinon(i, props.node.childCount),
      vide: child.childCount === 0,
    })
  }
  return out
})

const contexte = computed(() => contexteEvaluationRegles({
  reference: ctx?.reference.value ?? [],
  cohorts: ctx?.cohorts.value ?? [],
  discovery: ctx?.discovery.value ?? [],
  territoire: territoire.value,
}))

const evaluation = computed(() => {
  void tick.value
  const json: CahierNode = props.node.toJSON()
  return evaluerNoeudChoix(json, territoire.value, contexte.value, liste.value, ctx?.faitsRegles?.())
})

/** La Branche qui s'applique au territoire courant ; null tant que ses faits sont en attente. */
const indexAppliquee = computed<number | null>(() => (evaluation.value.enAttente ? null : evaluation.value.indexChoisie))

const ongletActif = ref(0)
/**
 * L'onglet suit le territoire : dès que la Branche appliquée change (nouveau
 * territoire, faits réglés, expression éditée), l'onglet actif la rejoint.
 * Un clic manuel tient jusqu'au prochain changement de Branche appliquée.
 */
/**
 * Réarmage de territoire en attente de ses faits : le watcher de territoire
 * pose le drapeau, celui de la Branche appliquée consomme le règlement en
 * déplaçant la sélection une fois la Branche connue.
 */
let reaarmageTerritoireEnAttente = false
watch(indexAppliquee, (index) => {
  if (index === null) return
  if (reaarmageTerritoireEnAttente) {
    reaarmageTerritoireEnAttente = false
    // Règlement tardif (r4) : même loi que le changement de territoire —
    // l'onglet bascule toujours, la sélection ne suit que si elle est
    // encore dans CE Choix, dans une Branche qui n'est plus montrée.
    allerABranche(index, false, true)
    return
  }
  ongletActif.value = index
}, { immediate: true })

/**
 * Tout changement de territoire ramène l'onglet à la Branche appliquée —
 * même quand c'est la même Branche qu'avant : l'onglet manuel ne survit
 * jamais à un changement de territoire. La sélection, elle, ne suit que
 * conditionnellement (`allerABranche(..., true)`, r4) : un curseur posé
 * ailleurs dans la Page — ou déjà dans la Branche appliquée — n'est jamais
 * volé. En attente des faits, l'onglet montre « Sinon » en repli sans
 * déplacer la sélection (drapeau ci-dessus, consommé au règlement).
 */
const cleTerritoire = computed(() => {
  const t = territoire.value
  return t ? `${t.type}:${t.territoire}` : ''
})
watch(cleTerritoire, () => {
  const appliquee = indexAppliquee.value
  if (appliquee === null) {
    reaarmageTerritoireEnAttente = true
    ongletActif.value = Math.max(0, branches.value.length - 1)
    return
  }
  reaarmageTerritoireEnAttente = false
  allerABranche(appliquee, false, true)
})
watch(branches, (bs) => {
  if (ongletActif.value > bs.length - 1) ongletActif.value = Math.max(0, bs.length - 1)
})

function etiquetteBranche(branche: BrancheVue): string {
  if (branche.nom) return branche.nom
  if (branche.sinon) return CHOIX_BRANCHE_SINON_NOM
  return `Branche ${branche.index + 1}`
}

function regleTexte(branche: BrancheVue): string {
  if (!branche.expression.trim()) return CHOIX_BRANCHE_INCOMPLETE_LABEL
  const texte = verbaliserRegle(branche.expression, liste.value, {
    discovery: ctx?.discovery.value ?? [],
    reference: ctx?.reference.value ?? [],
  })
  return texte || branche.expression
}

/**
 * La forme courte d'une Règle sous un onglet INACTIF (revue r5) : l'expression en lettres
 * (« A et non B »), jamais la verbalisation complète — une règle longue n'élargit plus son
 * onglet. La verbalisation entière vit dans le `title` (infobulle) et le nom accessible de
 * l'onglet. Une expression illisible retombe sur sa verbalisation (même repli que `regleTexte`).
 */
function regleCourte(branche: BrancheVue): string {
  if (!branche.expression.trim()) return CHOIX_BRANCHE_INCOMPLETE_LABEL
  return lettreExpression(branche.expression, liste.value) || regleTexte(branche)
}

/** La Branche montrée : la seule dont la Règle se verbalise en entier (r5). */
const brancheActive = computed(() => branches.value[ongletActif.value] ?? null)

/** La marque visible : seule la Branche appliquée est marquée (revue) ; les autres restent neutres à l'écran. */
function marque(branche: BrancheVue): string | null {
  if (!territoire.value || evaluation.value.enAttente) return null
  return indexAppliquee.value === branche.index ? CHOIX_BRANCHE_APPLIQUEE_LABEL : null
}

/**
 * Le nom accessible de l'onglet garde l'information complète : nom, statut territorial
 * (« appliquée » / « pas la Branche de ce territoire ») et, pour une Branche en règle, la
 * VERBALISATION entière de sa Règle (r6) — un onglet inactif ne montre que ses lettres à
 * l'écran, mais un lecteur d'écran entend les mots. « Sinon » n'a pas de Règle à porter.
 */
function ariaOnglet(branche: BrancheVue): string {
  const statut = !territoire.value || evaluation.value.enAttente
    ? null
    : indexAppliquee.value === branche.index
      ? CHOIX_BRANCHE_APPLIQUEE_LABEL
      : CHOIX_BRANCHE_PAS_CELLE_CI_LABEL
  const parties = [etiquetteBranche(branche)]
  if (statut) parties.push(statut)
  if (!branche.sinon) parties.push(regleTexte(branche))
  return parties.join(' — ')
}

/** Les positions PM des Branches du Choix courant, relues sur le document vivant. */
function positionsBranches(): Array<{ pos: number; node: PMNode }> | null {
  const posChoix = typeof props.getPos === 'function' ? props.getPos() : null
  if (typeof posChoix !== 'number') return null
  const choix = props.editor.state.doc.nodeAt(posChoix)
  if (!choix || choix.type.name !== 'choix') return null
  const out: Array<{ pos: number; node: PMNode }> = []
  let offset = 0
  for (let i = 0; i < choix.childCount; i += 1) {
    const child = choix.child(i)
    out.push({ pos: posChoix + 1 + offset, node: child })
    offset += child.nodeSize
  }
  return out
}

/** Le rang de ce Choix dans sa Page (clef d'usage stable, `expressionsDuCahier`). */
const rangChoix = computed(() => {
  void tick.value
  const posChoix = typeof props.getPos === 'function' ? props.getPos() : null
  if (typeof posChoix !== 'number') return 0
  let rang = 0
  let trouve = -1
  props.editor.state.doc.descendants((node, pos) => {
    if (node.type.name !== 'choix') return true
    if (pos === posChoix) trouve = rang
    rang += 1
    return trouve < 0
  })
  return trouve >= 0 ? trouve : 0
})

function clefRegleBranche(index: number): string {
  return `${pageCourante?.value?.id ?? ''}:choix:${rangChoix.value}:${index}`
}

/**
 * Applique la Règle en mots d'une Branche (panneau partagé) : expression et
 * liste des Conditions voyagent dans UNE transaction — un annuler retire
 * les deux ensemble, comme pour une Figure et sa liste (#1654).
 */
function appliquerRegleBranche(index: number, application: ApplicationReglePage): void {
  const positions = positionsBranches()
  const cible = positions?.[index]
  if (!cible) return
  const ed = props.editor
  let tr = ed.state.tr.setNodeMarkup(cible.pos, undefined, {
    ...cible.node.attrs,
    expression: application.expression ?? null,
  })
  tr = remplacerAttributsDoc(tr, { conditions: application.liste })
  ed.view.dispatch(tr)
}

/** Lectures des Figures de la Branche montrée quand elle n'est pas celle du lecteur. */
function demanderLecturesBranche(index: number): void {
  if (!ctx?.demanderLectures || index === indexAppliquee.value) return
  const branchePm = props.node.childCount > index ? props.node.child(index) : null
  if (!branchePm) return
  const brancheJson: CahierNode = branchePm.toJSON()
  const specs = documentFigures({ type: 'doc', content: [brancheJson] }).filter((spec): spec is CahierFigureSpec => isRecord(spec))
  if (!specs.length) return
  const reads = specs.flatMap((spec) => figureReads(
    resoudreSpecFigure(spec, liste.value),
    territoire.value?.type ?? null,
    ctx.discovery.value ?? undefined,
  ))
  if (reads.length) void ctx.demanderLectures(reads)
}

/** Le rang de la Branche qui tient la sélection, si elle est dans CE Choix. */
function brancheDeSelection(): number | null {
  const posChoix = typeof props.getPos === 'function' ? props.getPos() : null
  if (typeof posChoix !== 'number') return null
  const $from = props.editor.state.selection.$from
  for (let d = $from.depth; d > 1; d -= 1) {
    if ($from.node(d).type.name === 'branche' && $from.before(d - 1) === posChoix) {
      return $from.index(d - 1)
    }
  }
  return null
}

/**
 * Aller à une Branche : onglet montré ET sélection ProseMirror dedans — une
 * seule source de vérité pour « la Branche en cours d'édition », celle que
 * lisent les outils de la boîte (renommer, déplacer, retirer visent la
 * Branche montrée). Choix de schéma (revue r3) : le contenu d'une Branche
 * reste `*` — une Branche vide est licite au validateur, au stockage et au
 * collage — mais une sélection ne se pose pas dans le vide : à la demande,
 * un paragraphe neuf y est créé dans la même transaction. `Selection.near`
 * seul échapperait à la Branche vide vers la suivante.
 *
 * Un clic d'onglet n'édite jamais le document (revue r4) : le paragraphe
 * créé l'est HORS historique (`addToHistory: false`, aucun pas d'annulation)
 * et le point d'émission unique (`projectionEmise`, DocumentEditor) retire
 * un paragraphe seul et vide de sa Branche avant toute émission — un clic
 * sans frappe n'émet donc rien (ni « modifié », ni sauvegarde) et le
 * document stocké reste identique octet pour octet. La première frappe
 * écrit dans ce paragraphe en un pas d'annulation ordinaire, qui couvre le
 * texte seul (le paragraphe, lui, ne voyage jamais jusqu'au parent).
 *
 * `conditionnelle` (territoire, règlement des faits) : l'onglet bascule
 * toujours, mais la sélection ne suit que si elle est encore dans CE Choix,
 * dans une Branche autre que celle montrée — ailleurs dans la Page, elle
 * est laissée exactement où l'auteur l'a posée.
 */
function allerABranche(index: number, focaliser = false, conditionnelle = false): void {
  ongletActif.value = index
  if (conditionnelle) {
    const actuelle = brancheDeSelection()
    if (actuelle === null || actuelle === index) {
      demanderLecturesBranche(index)
      return
    }
  }
  const cible = positionsBranches()?.[index]
  if (cible) {
    const ed = props.editor
    let tr = ed.state.tr
    let paragrapheCree = false
    if (cible.node.childCount === 0) {
      const typeParagraphe = ed.state.schema.nodes.paragraph
      if (typeParagraphe) {
        tr = tr.insert(cible.pos + 1, typeParagraphe.create())
        paragrapheCree = true
      }
    }
    // Hors historique et sans émission : le paragraphe d'accueil n'est pas une édition.
    if (paragrapheCree) tr = tr.setMeta('addToHistory', false).setMeta(META_BRANCHE_ACCUEIL_VIDE, true)
    const pos = Math.min(cible.pos + 1, tr.doc.content.size)
    tr.setSelection(Selection.near(tr.doc.resolve(pos), 1))
    ed.view.dispatch(tr)
    // Un clic d'onglet rend le clavier à l'éditeur (sinon la frappe reste sur
    // le bouton) ; un réarmage de territoire, lui, ne vole pas le focus.
    if (focaliser) ed.view.focus()
  }
  demanderLecturesBranche(index)
}

function selectionner(index: number): void {
  allerABranche(index, true)
}

/** Le curseur entré au clavier dans une autre Branche fait suivre l'onglet. */
watch(tick, () => {
  const index = brancheDeSelection()
  if (index !== null && index !== ongletActif.value) {
    ongletActif.value = index
    demanderLecturesBranche(index)
  }
})

/**
 * Le masquage des Branches non actives vit en CSS, jamais sur le DOM géré
 * par ProseMirror : poser `hidden` sur ses éléments bouclait avec son
 * observateur de mutations. La règle générée ne vise que ce cadre
 * (`data-onglet-actif` porté par le wrapper Vue, hors du contenu PM) et
 * compte les Branches dans le DOM de contenu : toutes les autres Branches
 * sont en `display: none`, la branche active reste rendue et éditable.
 */
const reglesBranchesMasquees = computed(() => {
  const actif = ongletActif.value
  return `.cahier-choix[data-onglet-actif="${actif}"] .cadre-choix__contenu > [data-branche]:not(:nth-child(${actif + 1})) { display: none; }`
})

/** La règle de masquage vit dans un `<style>` du `<head>` propre à cette instance — jamais dans le template (Vue l'ignore) ni sur le DOM PM. */
let styleMasquage: HTMLStyleElement | null = null
function appliquerRegleMasquage(): void {
  if (typeof document === 'undefined') return
  if (!styleMasquage) {
    styleMasquage = document.createElement('style')
    styleMasquage.setAttribute('data-cahier-choix-masquage', '')
    document.head.appendChild(styleMasquage)
  }
  styleMasquage.textContent = reglesBranchesMasquees.value
}
onMounted(appliquerRegleMasquage)
watch(ongletActif, appliquerRegleMasquage)
onBeforeUnmount(() => { styleMasquage?.remove(); styleMasquage = null })

/**
 * Entrée du curseur dans une Branche vide : le placeholder est HORS du
 * contenu PM (jamais sérialisé) ; le clic y pose un paragraphe éditable —
 * retirer ce paragraphe rend la Branche vide, toujours valide.
 */
function placerCurseurDansBranche(event: MouseEvent): void {
  event.preventDefault()
  event.stopPropagation()
  allerABranche(ongletActif.value)
  props.editor.view.focus()
}

const brancheActiveVide = computed(() => {
  const branche = branches.value[ongletActif.value]
  return Boolean(branche?.vide)
})
</script>

<template>
  <NodeViewWrapper
    class="cahier-choix"
    :data-onglet-actif="ongletActif"
    :data-choix-en-attente="evaluation.enAttente ? '' : undefined"
  >
    <div class="cadre-choix">
      <div class="cadre-choix__onglets" role="tablist" :aria-label="CHOIX_ONGLETS_LABEL">
        <div
          v-for="branche in branches"
          :key="branche.index"
          class="cadre-choix__onglet"
          :class="{ 'cadre-choix__onglet--actif': branche.index === ongletActif }"
        >
          <button
            type="button"
            role="tab"
            class="cadre-choix__onglet-bouton"
            data-choix-onglet
            :aria-selected="branche.index === ongletActif"
            :aria-label="ariaOnglet(branche)"
            :data-branche-appliquee="territoire && indexAppliquee === branche.index ? '' : undefined"
            :data-branche-sinon="branche.sinon ? '' : undefined"
            @click="selectionner(branche.index)"
          >
            <span class="cadre-choix__onglet-nom">{{ etiquetteBranche(branche) }}</span>
            <span v-if="marque(branche)" class="cadre-choix__onglet-marque">{{ marque(branche) }}</span>
          </button>
          <!-- Règle d'un onglet INACTIF (r5) : lettres seules, une ligne tronquée si besoin ;
               la verbalisation complète vit dans le titre et le nom accessible de l'onglet. -->
          <span
            v-if="!branche.sinon && branche.index !== ongletActif"
            data-choix-regle-onglet
            class="cadre-choix__regle cadre-choix__regle--courte"
            :title="regleTexte(branche)"
          >{{ regleCourte(branche) }}</span>
          <!-- « Sinon » n'a pas de ligne de règle : son nom d'onglet suffit (revue). -->
        </div>
      </div>
      <!-- Règle de la Branche ACTIVE (r5) : verbalisation complète sur sa ligne pleine
           largeur sous la rangée d'onglets, cliquable pour éditer comme avant. -->
      <div v-if="brancheActive && !brancheActive.sinon" class="cadre-choix__regle-active" data-choix-regle-active>
        <span v-if="composantConditionsPage" data-choix-regle class="cadre-choix__regle">
          <component
            :is="composantConditionsPage"
            portee="branche"
            :regle="brancheActive.expression || null"
            :etiquette-ouvrir="regleTexte(brancheActive)"
            :conditions-du-cahier="liste"
            :clef-regle="clefRegleBranche(brancheActive.index)"
            :utilisations="utilisationsInjectees?.value ?? {}"
            :territoire="territoire"
            :reference="ctx?.reference.value ?? []"
            :cohorts="ctx?.cohorts.value ?? []"
            :discovery="ctx?.discovery.value ?? []"
            :chargement="ctx?.loadingBrouillon?.value ?? ctx?.loading.value ?? false"
            :erreur-lecture="ctx?.erreurBrouillon?.value ?? null"
            :demander-lectures="ctx?.demanderLectures"
            :assurer-metadonnees="ctx?.assurerMetadonnees"
            :reessayer-metadonnees="ctx?.reessayer"
            :metadonnees-en-chargement="(ctx?.referenceEnChargement?.value ?? false) || (ctx?.catalogueEnChargement?.value ?? false)"
            :erreur-reference="ctx?.erreurReference?.value ?? null"
            :erreur-catalogue="ctx?.erreurCatalogue?.value ?? null"
            @appliquer="(application: ApplicationReglePage) => appliquerRegleBranche(brancheActive.index, application)"
          />
        </span>
        <span v-else class="cadre-choix__regle">{{ regleTexte(brancheActive) }}</span>
      </div>
      <p
        v-if="brancheActiveVide"
        class="cadre-choix__vide"
        contenteditable="false"
        data-branche-vide
        @mousedown.stop.prevent="placerCurseurDansBranche"
      >{{ CHOIX_BRANCHE_VIDE_LABEL }}</p>
      <NodeViewContent class="cadre-choix__contenu" />
    </div>
  </NodeViewWrapper>
</template>

<style scoped>
/* Un cadre mince (DESIGN.md §1/§8 : ni carte, ni ombre) ; les onglets sont
   soulignés par le filet rouge du haut de page, jamais par un bord latéral. */
.cahier-choix {
  margin: 0.75rem 0;
  min-width: 0;
}
.cadre-choix {
  border: 1px solid var(--editorial-page-border-color);
  padding: var(--space-2, 8px) var(--space-3, 12px) var(--space-3, 12px);
  min-width: 0;
}
.cadre-choix__onglets {
  display: flex;
  flex-wrap: wrap;
  gap: 2px var(--space-3, 12px);
  border-bottom: 1px solid var(--editorial-page-border-color);
  margin-bottom: var(--space-2, 8px);
  min-width: 0;
}
.cadre-choix__onglet {
  display: grid;
  gap: 1px;
  min-width: 0;
  max-width: 100%;
  padding-bottom: var(--space-1, 4px);
}
/* Un seul traitement de l'onglet actif (revue) : le filet d'encre sous son
   nom. La marque rouge reste réservée à la Branche appliquée, en texte. */
.cadre-choix__onglet--actif {
  box-shadow: inset 0 -2px 0 var(--editorial-ink, var(--ink));
}
.cadre-choix__onglet-bouton {
  display: flex;
  flex-wrap: nowrap;
  align-items: baseline;
  gap: 2px 8px;
  border: 0;
  background: transparent;
  color: var(--editorial-ink, var(--ink));
  font: inherit;
  text-align: left;
  cursor: pointer;
  padding: 2px 0;
  min-width: 0;
}
.cadre-choix__onglet-bouton:hover,
.cadre-choix__onglet-bouton:focus-visible {
  outline: 2px solid var(--accent-primary);
  outline-offset: 2px;
}
.cadre-choix__onglet-nom {
  font: var(--type-figure-label);
  font-weight: 600;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.cadre-choix__onglet-marque {
  font: var(--type-figure-legend);
  color: var(--editorial-muted, var(--muted));
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.cadre-choix__onglet-bouton[data-branche-appliquee] .cadre-choix__onglet-marque {
  color: var(--red);
}
.cadre-choix__regle {
  font: var(--type-figure-legend);
  color: var(--editorial-muted, var(--muted));
  min-width: 0;
  overflow-wrap: anywhere;
}
/* Règles des onglets (r5) : inactive = lettres, UNE ligne tronquée au-delà de la borne du
   cadre — elle n'élargit jamais son onglet ; active = verbalisation complète qui s'enroule
   sur sa ligne pleine largeur, sans pousser la rangée. */
.cadre-choix__onglet { max-width: min(100%, 16rem); flex: 0 1 auto; min-width: 0; }
.cadre-choix__onglet > .cadre-choix__onglet-bouton { min-width: 0; max-width: 100%; }
.cadre-choix__regle--courte {
  display: block;
  max-width: 100%;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.cadre-choix__regle-active {
  padding: var(--space-1, 4px) 0 var(--space-2, 8px);
  min-width: 0;
}
.cadre-choix__regle-active > .cadre-choix__regle { display: block; }
.cadre-choix__regle :deep(.regle-panneau__ouvrir) {
  border: 0;
  background: transparent;
  padding: 0;
  font: inherit;
  color: inherit;
  text-align: left;
  text-decoration: underline;
  text-underline-offset: 2px;
  cursor: pointer;
  max-width: 100%;
  overflow-wrap: anywhere;
}
.cadre-choix__vide {
  margin: 0 0 var(--space-2, 8px);
  font: var(--type-figure-legend);
  font-style: italic;
  color: var(--editorial-muted, var(--muted));
  cursor: text;
}
.cadre-choix__contenu { min-width: 0; }
.cadre-choix__contenu :deep([data-branche]) { min-width: 0; }
@media (max-width: 760px) {
  /* Téléphone (revue) : les onglets restent sur une ligne, défilante au
     besoin — jamais empilés sur toute la hauteur du cadre. */
  .cadre-choix__onglets {
    flex-wrap: nowrap;
    overflow-x: auto;
    scrollbar-width: none;
  }
  .cadre-choix__onglets::-webkit-scrollbar { display: none; }
  .cadre-choix__onglet { flex: 0 0 auto; max-width: 12rem; }
  .cadre-choix__onglet-bouton { min-height: 44px; align-items: center; }
}
</style>
