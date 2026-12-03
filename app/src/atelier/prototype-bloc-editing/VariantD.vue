<script setup lang="ts">
/**
 * PROTOTYPE — jetable, branche `prototype/atelier-bloc-editing`. Jamais fusionné.
 *
 * Variante D — la combinaison : en « Rédiger », les gestes rapides de A sans
 * séparateur de colonne ; en « Mise en page », la maquette de C avec des
 * poignées de cadre qui prennent ou libèrent une ligne ou une colonne.
 *
 * Modèle propre au prototype (`cadres.ts`) : un Encadré est un conteneur posé
 * comme un Bloc, avec ses propres lignes et colonnes de Blocs, sur un niveau.
 */
import { ArrowLeftRight, ArrowUpDown, Frame, GripVertical, Pencil, Plus, Trash2, X } from 'lucide-vue-next'
import { computed, onBeforeUnmount, ref } from 'vue'

import IconButton from '@/atelier/IconButton.vue'
import type { CahierBloc } from '@/cahier/cahier'

import BlocContenu from './BlocContenu.vue'
import PrototypeStatePanel from './PrototypeStatePanel.vue'
import {
  actionsBord, agrandirCadre, blocVoisinCadre, cadreJoignable, cadreParId, cibleDisponible,
  ciblesDeplacement, definirPoidsLigne, deplacer, encadrerBloc, insererBloc, joindreCadre,
  localiserBlocInterne, localiserCadre, modeleCadres, nombreColonnesCadre, nouveauBlocFigure,
  nouveauBlocTexte, pageCadres, ratioProcheLigne, ratioVoisinLigne, reinitialiserPageCadres,
  remplacerBloc, reduireCadre, retirerBloc,
  type BordCadre, type CadreElement, type CelluleCadre, type CibleDeplacement, type CibleInsertion,
  type ColonnePage, type Cote, type ElementPage, type SourceDeplacement,
} from './cadres'
import { coteDepuisPosition, premiersMots } from './operations'

type ModeD = 'rediger' | 'maquette'
type ActionBord = 'agrandir' | 'reduire'

const mode = ref<ModeD>('rediger')
const editionId = ref<string | null>(null)
const glisse = ref<SourceDeplacement | null>(null)
const depot = ref<CibleDeplacement | null>(null)
const ajout = ref<{ cible: CibleInsertion; x: number; y: number } | null>(null)
const poignee = ref<{ cadreId: string; bord: BordCadre; startX: number; startY: number } | null>(null)
const apercu = ref<{ cadreId: string; bord: BordCadre; action: ActionBord } | null>(null)
const gouttiere = ref<{ ligneIndex: number; gouttiere: number; gauche: number; largeur: number } | null>(null)

const cibles = computed(() => glisse.value ? ciblesDeplacement(pageCadres.value, glisse.value) : [])

function mots(bloc: CahierBloc, max = 32): string {
  return premiersMots(bloc, max)
}

function genre(bloc: CahierBloc): string {
  return bloc.kind === 'text' ? 'Texte' : 'Figure'
}

function nomElement(element: ElementPage): string {
  return element.type === 'bloc' ? mots(element.bloc) : 'l’encadré'
}

function nomCadre(cadre: CadreElement): string {
  const premier = cadre.lignes[0]?.cellules[0]?.blocs[0]
  return premier ? `l’encadré « ${mots(premier, 18)} »` : 'l’encadré'
}

function dernierElement(colonne: ColonnePage): ElementPage | undefined {
  return colonne.elements[colonne.elements.length - 1]
}

function dernierElementId(colonne: ColonnePage): string {
  return dernierElement(colonne)?.id ?? ''
}

function nomDernierElement(colonne: ColonnePage): string {
  const element = dernierElement(colonne)
  return element ? nomElement(element) : ''
}

function dernierBlocId(cellule: CelluleCadre): string {
  return cellule.blocs[cellule.blocs.length - 1]?.id ?? ''
}

function dernierBloc(cellule: CelluleCadre): CahierBloc | undefined {
  return cellule.blocs[cellule.blocs.length - 1]
}

function nomDernierBloc(cellule: CelluleCadre): string {
  const bloc = dernierBloc(cellule)
  return bloc ? mots(bloc) : ''
}

function flexColonne(poids: number): Record<string, string | number> {
  return { flexGrow: poids, flexShrink: 1, flexBasis: '0%' }
}

function cleCible(cible: CibleInsertion): string {
  return JSON.stringify(cible)
}

function estDansCadre(blocId: string): boolean {
  return localiserBlocInterne(pageCadres.value, blocId) !== null
}

function changerMode(nouveau: ModeD): void {
  mode.value = nouveau
  editionId.value = null
  glisse.value = null
  depot.value = null
  ajout.value = null
  apercu.value = null
}

/* --------------------------------------------------------------- édition */

function enregistrer(bloc: CahierBloc): void {
  if (bloc.kind === 'text' && !bloc.markdown.trim()) {
    supprimer(bloc)
    return
  }
  pageCadres.value = remplacerBloc(pageCadres.value, bloc)
  editionId.value = null
}

function supprimer(bloc: CahierBloc): void {
  pageCadres.value = retirerBloc(pageCadres.value, bloc.id)
  if (editionId.value === bloc.id) editionId.value = null
}

function encadrer(bloc: CahierBloc): void {
  pageCadres.value = encadrerBloc(pageCadres.value, bloc.id)
}

function joindre(cadreId: string, bord: 'haut' | 'bas'): void {
  pageCadres.value = joindreCadre(pageCadres.value, cadreId, bord)
}

function reinitialiser(): void {
  reinitialiserPageCadres()
  editionId.value = null
  glisse.value = null
  depot.value = null
  ajout.value = null
  apercu.value = null
}

/* ------------------------------------------------------------- insertion */

function ouvrirAjout(cible: CibleInsertion, event: MouseEvent): void {
  if (ajout.value && cleCible(ajout.value.cible) === cleCible(cible)) {
    ajout.value = null
    return
  }
  const rect = (event.currentTarget as HTMLElement).getBoundingClientRect()
  ajout.value = {
    cible,
    x: Math.max(8, Math.min(rect.left, window.innerWidth - 236)),
    y: Math.min(rect.bottom + 4, window.innerHeight - 60),
  }
}

function ajouter(kind: 'text' | 'figure'): void {
  const cible = ajout.value?.cible
  if (!cible) return
  const bloc = kind === 'text' ? nouveauBlocTexte() : nouveauBlocFigure()
  pageCadres.value = insererBloc(pageCadres.value, bloc, cible)
  ajout.value = null
  if (kind === 'text' && mode.value === 'rediger') editionId.value = bloc.id
}

/* -------------------------------------------------------------- glisser */

function commencerGlisser(source: SourceDeplacement, event: DragEvent): void {
  glisse.value = source
  depot.value = null
  if (event.dataTransfer) {
    event.dataTransfer.effectAllowed = 'move'
    event.dataTransfer.setData('text/plain', JSON.stringify(source))
  }
}

function glisserElement(elementId: string, event: DragEvent): void {
  commencerGlisser({ type: 'element', elementId }, event)
}

function glisserBloc(blocId: string, event: DragEvent): void {
  commencerGlisser({ type: 'bloc-cadre', blocId }, event)
}

function finirGlisser(): void {
  glisse.value = null
  depot.value = null
}

function ciblePageDispo(elementId: string, cote: Cote): boolean {
  return cibleDisponible(cibles.value, 'element', elementId, cote)
}

function cibleInterneDispo(blocId: string, cote: Cote): boolean {
  return cibleDisponible(cibles.value, 'bloc-cadre', blocId, cote)
}

function coteDepotPage(elementId: string): Cote | undefined {
  const cible = depot.value
  return cible?.type === 'element' && cible.elementId === elementId ? cible.cote : undefined
}

function coteDepotInterne(blocId: string): Cote | undefined {
  const cible = depot.value
  return cible?.type === 'bloc-cadre' && cible.blocId === blocId ? cible.cote : undefined
}

function estEnGlissePage(elementId: string): boolean {
  return glisse.value?.type === 'element' && glisse.value.elementId === elementId
}

function estEnGlisseInterne(blocId: string): boolean {
  return glisse.value?.type === 'bloc-cadre' && glisse.value.blocId === blocId
}

function survolerPage(event: DragEvent, elementId: string): void {
  if (!glisse.value || event.defaultPrevented) return
  const lateraux = ciblePageDispo(elementId, 'gauche') || ciblePageDispo(elementId, 'droite')
  const cote = coteDepuisPosition(
    (event.currentTarget as HTMLElement).getBoundingClientRect(),
    event.clientX, event.clientY, lateraux,
  )
  if (!ciblePageDispo(elementId, cote)) return
  event.preventDefault()
  if (event.dataTransfer) event.dataTransfer.dropEffect = 'move'
  depot.value = { type: 'element', elementId, cote }
}

function quitterPage(event: DragEvent, elementId: string): void {
  const vers = event.relatedTarget
  if (vers instanceof Node && (event.currentTarget as HTMLElement).contains(vers)) return
  if (depot.value?.type === 'element' && depot.value.elementId === elementId) depot.value = null
}

function deposerPage(event: DragEvent, elementId: string): void {
  if (event.defaultPrevented || !glisse.value) return
  const lateraux = ciblePageDispo(elementId, 'gauche') || ciblePageDispo(elementId, 'droite')
  const cote = coteDepuisPosition(
    (event.currentTarget as HTMLElement).getBoundingClientRect(),
    event.clientX, event.clientY, lateraux,
  )
  if (!ciblePageDispo(elementId, cote)) return
  event.preventDefault()
  event.stopPropagation()
  pageCadres.value = deplacer(pageCadres.value, glisse.value, { type: 'element', elementId, cote })
  finirGlisser()
}

function coteInterne(event: DragEvent, blocId: string): 'haut' | 'bas' | null {
  const rect = (event.currentTarget as HTMLElement).getBoundingClientRect()
  const cote = (event.clientY - rect.top) / rect.height < 0.5 ? 'haut' : 'bas'
  if (cibleInterneDispo(blocId, cote)) return cote
  const autre = cote === 'haut' ? 'bas' : 'haut'
  return cibleInterneDispo(blocId, autre) ? autre : null
}

function survolerInterne(event: DragEvent, blocId: string): void {
  if (!glisse.value) return
  const cote = coteInterne(event, blocId)
  if (!cote) return
  event.preventDefault()
  event.stopPropagation()
  if (event.dataTransfer) event.dataTransfer.dropEffect = 'move'
  depot.value = { type: 'bloc-cadre', blocId, cote }
}

function quitterInterne(event: DragEvent, blocId: string): void {
  const vers = event.relatedTarget
  if (vers instanceof Node && (event.currentTarget as HTMLElement).contains(vers)) return
  if (depot.value?.type === 'bloc-cadre' && depot.value.blocId === blocId) depot.value = null
}

function deposerInterne(event: DragEvent, blocId: string): void {
  if (event.defaultPrevented || !glisse.value) return
  const cote = coteInterne(event, blocId)
  if (!cote) return
  event.preventDefault()
  event.stopPropagation()
  pageCadres.value = deplacer(pageCadres.value, glisse.value, { type: 'bloc-cadre', blocId, cote })
  finirGlisser()
}

/* ----------------------------------------------------------- gouttière */

function valeurGouttiere(ligneIndex: number, gouttiereIndex: number): number {
  const ligne = pageCadres.value.lignes[ligneIndex]
  if (!ligne) return 0
  const total = ligne.colonnes.reduce((somme, colonne) => somme + colonne.poids, 0)
  const avant = ligne.colonnes.slice(0, gouttiereIndex + 1)
    .reduce((somme, colonne) => somme + colonne.poids, 0)
  return Math.round((avant / total) * 100)
}

function debutGouttiere(event: PointerEvent, ligneIndex: number, index: number): void {
  const element = event.currentTarget as HTMLElement
  const parent = element.parentElement
  if (!parent) return
  const rect = parent.getBoundingClientRect()
  gouttiere.value = { ligneIndex, gouttiere: index, gauche: rect.left, largeur: rect.width }
  window.addEventListener('pointermove', surGouttiere)
  window.addEventListener('pointerup', finGouttiere, { once: true })
  window.addEventListener('pointercancel', finGouttiere, { once: true })
}

function surGouttiere(event: PointerEvent): void {
  const active = gouttiere.value
  if (!active || active.largeur <= 0) return
  const ligne = pageCadres.value.lignes[active.ligneIndex]
  if (!ligne) return
  const fraction = Math.min(1, Math.max(0, (event.clientX - active.gauche) / active.largeur))
  const ratio = ratioProcheLigne(ligne, active.gouttiere, fraction)
  if (ratio) pageCadres.value = definirPoidsLigne(pageCadres.value, active.ligneIndex, ratio)
}

function finGouttiere(): void {
  gouttiere.value = null
  window.removeEventListener('pointermove', surGouttiere)
  window.removeEventListener('pointerup', finGouttiere)
  window.removeEventListener('pointercancel', finGouttiere)
}

function toucheGouttiere(event: KeyboardEvent, ligneIndex: number): void {
  if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return
  const ligne = pageCadres.value.lignes[ligneIndex]
  if (!ligne) return
  const ratio = ratioVoisinLigne(ligne, event.key === 'ArrowLeft' ? -1 : 1)
  if (!ratio) return
  event.preventDefault()
  pageCadres.value = definirPoidsLigne(pageCadres.value, ligneIndex, ratio)
}

/* ----------------------------------------------------- poignées de cadre */

function bordActif(cadreId: string, bord: BordCadre): boolean {
  const actions = actionsBord(pageCadres.value, cadreId, bord)
  return actions.agrandir || actions.reduire
}

function libelleBord(cadreId: string, bord: BordCadre): string {
  const actions = actionsBord(pageCadres.value, cadreId, bord)
  const premier = cadreParId(pageCadres.value, cadreId)?.lignes[0]?.cellules[0]?.blocs[0]
  const nom = premier ? `Encadré « ${mots(premier, 18)} »` : 'Encadré'
  const disponibles: string[] = []
  if (actions.agrandir) {
    disponibles.push(bord === 'haut'
      ? 'prendre le Bloc au-dessus'
      : bord === 'bas'
        ? 'prendre le Bloc en dessous'
        : bord === 'gauche'
          ? 'étendre sur la colonne de gauche'
          : 'étendre sur la colonne de droite')
  }
  if (actions.reduire) {
    disponibles.push(bord === 'haut'
      ? 'libérer la ligne du haut'
      : bord === 'bas'
        ? 'libérer la ligne du bas'
        : bord === 'gauche'
          ? 'libérer la colonne de gauche'
          : 'libérer la colonne de droite')
  }
  return `${nom} : ${disponibles.join(' ou ')}`
}

function titreBord(cadreId: string, bord: BordCadre): string {
  return `${libelleBord(cadreId, bord)}. Glissez le bord vers l’extérieur pour agrandir, vers l’intérieur pour réduire ; les flèches font de même.`
}

function appliquerBord(cadreId: string, bord: BordCadre, action: ActionBord): void {
  pageCadres.value = action === 'agrandir'
    ? agrandirCadre(pageCadres.value, cadreId, bord)
    : reduireCadre(pageCadres.value, cadreId, bord)
  apercu.value = null
}

function debutPoignee(event: PointerEvent, cadreId: string, bord: BordCadre): void {
  poignee.value = { cadreId, bord, startX: event.clientX, startY: event.clientY }
  apercu.value = null
  window.addEventListener('pointermove', surPoignee)
  window.addEventListener('pointerup', finPoignee, { once: true })
  window.addEventListener('pointercancel', finPoignee, { once: true })
}

function surPoignee(event: PointerEvent): void {
  const active = poignee.value
  if (!active) return
  const actions = actionsBord(pageCadres.value, active.cadreId, active.bord)
  const dx = event.clientX - active.startX
  const dy = event.clientY - active.startY
  const exterieur = active.bord === 'haut'
    ? -dy
    : active.bord === 'bas'
      ? dy
      : active.bord === 'gauche'
        ? -dx
        : dx
  const interieur = -exterieur
  const seuil = 18
  if (exterieur > seuil && actions.agrandir) {
    apercu.value = { cadreId: active.cadreId, bord: active.bord, action: 'agrandir' }
  } else if (interieur > seuil && actions.reduire) {
    apercu.value = { cadreId: active.cadreId, bord: active.bord, action: 'reduire' }
  } else {
    apercu.value = null
  }
}

function finPoignee(): void {
  const active = poignee.value
  const action = apercu.value
  poignee.value = null
  apercu.value = null
  window.removeEventListener('pointermove', surPoignee)
  window.removeEventListener('pointerup', finPoignee)
  window.removeEventListener('pointercancel', finPoignee)
  if (active && action) appliquerBord(active.cadreId, active.bord, action.action)
}

function touchePoignee(event: KeyboardEvent, cadreId: string, bord: BordCadre): void {
  const actions = actionsBord(pageCadres.value, cadreId, bord)
  let action: ActionBord | null = null
  if (bord === 'haut') {
    if (event.key === 'ArrowUp' && actions.agrandir) action = 'agrandir'
    else if (event.key === 'ArrowDown' && actions.reduire) action = 'reduire'
  } else if (bord === 'bas') {
    if (event.key === 'ArrowDown' && actions.agrandir) action = 'agrandir'
    else if (event.key === 'ArrowUp' && actions.reduire) action = 'reduire'
  } else if (bord === 'gauche') {
    if (event.key === 'ArrowLeft' && actions.agrandir) action = 'agrandir'
    else if (event.key === 'ArrowRight' && actions.reduire) action = 'reduire'
  } else {
    if (event.key === 'ArrowRight' && actions.agrandir) action = 'agrandir'
    else if (event.key === 'ArrowLeft' && actions.reduire) action = 'reduire'
  }
  if (!action) return
  event.preventDefault()
  appliquerBord(cadreId, bord, action)
}

/* ------------------------------------------------------------- aperçu */

const apercuTexte = computed(() => {
  const actif = apercu.value
  if (!actif) return ''
  if (actif.action === 'agrandir') {
    if (actif.bord === 'haut') return 'Prendre le Bloc au-dessus'
    if (actif.bord === 'bas') return 'Prendre le Bloc en dessous'
    return actif.bord === 'gauche' ? 'Étendre sur la colonne de gauche' : 'Étendre sur la colonne de droite'
  }
  if (actif.bord === 'haut') return 'Libérer la ligne du haut'
  if (actif.bord === 'bas') return 'Libérer la ligne du bas'
  return actif.bord === 'gauche' ? 'Libérer la colonne de gauche' : 'Libérer la colonne de droite'
})

function blocApercu(blocId: string): boolean {
  const actif = apercu.value
  if (!actif || actif.action !== 'agrandir' || (actif.bord !== 'haut' && actif.bord !== 'bas')) return false
  return blocVoisinCadre(pageCadres.value, actif.cadreId, actif.bord)?.id === blocId
}

function colonneApercue(ligneIndex: number, colonneIndex: number): boolean {
  const actif = apercu.value
  if (!actif || actif.action !== 'agrandir' || (actif.bord !== 'gauche' && actif.bord !== 'droite')) return false
  const emplacement = localiserCadre(pageCadres.value, actif.cadreId)
  if (!emplacement) return false
  return emplacement.ligneIndex === ligneIndex
    && emplacement.colonneIndex + (actif.bord === 'gauche' ? -1 : 1) === colonneIndex
}

function ligneApercue(cadreId: string, ligneIndex: number): boolean {
  const actif = apercu.value
  if (!actif || actif.cadreId !== cadreId || actif.action !== 'reduire'
    || (actif.bord !== 'haut' && actif.bord !== 'bas')) return false
  const cadre = cadreParId(pageCadres.value, cadreId)
  if (!cadre) return false
  return actif.bord === 'haut' ? ligneIndex === 0 : ligneIndex === cadre.lignes.length - 1
}

function celluleApercue(cadreId: string, celluleIndex: number): boolean {
  const actif = apercu.value
  if (!actif || actif.cadreId !== cadreId || actif.action !== 'reduire'
    || (actif.bord !== 'gauche' && actif.bord !== 'droite')) return false
  const cadre = cadreParId(pageCadres.value, cadreId)
  if (!cadre) return false
  const nbColonnes = nombreColonnesCadre(cadre)
  return celluleIndex === (actif.bord === 'gauche' ? 0 : nbColonnes - 1)
}

function cadreApercu(cadreId: string): boolean {
  return apercu.value?.cadreId === cadreId
}

onBeforeUnmount(() => {
  finGouttiere()
  finPoignee()
})
</script>

<template>
  <div class="proto proto-d">
    <div class="proto-d__mode">
      <span class="proto-d__mode-label">Mode</span>
      <div class="proto-d__pill" role="group" aria-label="Mode d’édition">
        <button
          type="button"
          class="proto-d__pill-bouton"
          :aria-pressed="mode === 'rediger'"
          @click="changerMode('rediger')"
        >
          Rédiger
        </button>
        <button
          type="button"
          class="proto-d__pill-bouton"
          :aria-pressed="mode === 'maquette'"
          @click="changerMode('maquette')"
        >
          Mise en page
        </button>
      </div>
    </div>

    <div v-if="mode === 'maquette'" class="proto-d__band">
      <p>Mise en page — faites glisser les blocs et les cadres.</p>
      <button type="button" class="proto-bouton" @click="changerMode('rediger')">Terminer</button>
    </div>
    <p v-else class="proto-hint">
      Glissez un Bloc par sa poignée. Encadrez-le pour créer un cadre, puis ouvrez
      <strong>Mise en page</strong> pour l’agrandir ou le réduire.
    </p>

    <div class="proto-d__page">
      <div
        v-for="(ligne, ligneIndex) in pageCadres.lignes"
        :key="ligneIndex"
        class="proto-d__ligne"
        :class="{ 'proto-d__ligne--maquette': mode === 'maquette' }"
      >
        <template v-for="(colonne, colonneIndex) in ligne.colonnes" :key="colonneIndex">
          <button
            v-if="mode === 'maquette' && colonneIndex > 0"
            type="button"
            class="proto-gutter proto-gutter--maquette"
            role="separator"
            aria-orientation="vertical"
            data-fleches-locales
            :aria-label="`Ajuster les largeurs de la ligne ${ligneIndex + 1}`"
            :aria-valuenow="valeurGouttiere(ligneIndex, colonneIndex - 1)"
            aria-valuemin="0"
            aria-valuemax="100"
            @pointerdown="debutGouttiere($event, ligneIndex, colonneIndex - 1)"
            @keydown="toucheGouttiere($event, ligneIndex)"
          />

          <div
            class="proto-colonne"
            :class="{ 'proto-colonne--apercue': colonneApercue(ligneIndex, colonneIndex) }"
            :style="flexColonne(colonne.poids)"
          >
            <template v-for="element in colonne.elements" :key="element.id">
              <button
                type="button"
                class="proto-insert"
                :class="{
                  'proto-insert--visible': mode === 'maquette',
                  'proto-insert--actif': ajout && cleCible(ajout.cible) === cleCible({ type: 'avant-element', elementId: element.id }),
                }"
                :aria-label="`Insérer un Bloc avant ${nomElement(element)}`"
                title="Insérer un Bloc ici"
                @click="ouvrirAjout({ type: 'avant-element', elementId: element.id }, $event)"
              >
                <Plus :size="12" aria-hidden="true" />
              </button>

              <div
                class="proto-bloc-wrap proto-page-element"
                :class="{ 'proto-page-element--deplace': estEnGlissePage(element.id) }"
                :data-depot="coteDepotPage(element.id)"
                @dragover="survolerPage($event, element.id)"
                @dragleave="quitterPage($event, element.id)"
                @drop="deposerPage($event, element.id)"
              >
                <!-- Un Bloc posé sur la Page. -->
                <template v-if="element.type === 'bloc'">
                  <template v-if="mode === 'rediger'">
                    <div class="proto-bloc" :class="{ 'proto-bloc--apercu': blocApercu(element.bloc.id) }">
                      <button
                        type="button"
                        class="proto-handle"
                        draggable="true"
                        :aria-label="`Déplacer « ${mots(element.bloc)} »`"
                        :title="`Déplacer « ${mots(element.bloc)} »`"
                        @dragstart="glisserElement(element.id, $event)"
                        @dragend="finirGlisser"
                      >
                        <GripVertical :size="16" aria-hidden="true" />
                      </button>
                      <BlocContenu
                        :bloc="element.bloc"
                        :editing="editionId === element.bloc.id"
                        @enregistrer="enregistrer"
                        @annuler="editionId = null"
                      />
                      <div class="proto-actions">
                        <IconButton
                          v-if="element.bloc.kind === 'text'"
                          :icon="Pencil"
                          :label="`Modifier « ${mots(element.bloc)} »`"
                          @click="editionId = editionId === element.bloc.id ? null : element.bloc.id"
                        />
                        <IconButton
                          v-if="!estDansCadre(element.bloc.id)"
                          :icon="Frame"
                          :label="`Encadrer « ${mots(element.bloc)} »`"
                          @click="encadrer(element.bloc)"
                        />
                        <IconButton
                          :icon="Trash2"
                          :label="`Supprimer « ${mots(element.bloc)} »`"
                          @click="supprimer(element.bloc)"
                        />
                      </div>
                    </div>
                  </template>
                  <div v-else class="proto-tile" :class="{ 'proto-bloc--apercu': blocApercu(element.bloc.id) }">
                    <div class="proto-tile__entete">
                      <button
                        type="button"
                        class="proto-handle proto-handle--tuile"
                        draggable="true"
                        :aria-label="`Déplacer « ${mots(element.bloc)} »`"
                        :title="`Déplacer « ${mots(element.bloc)} »`"
                        @dragstart="glisserElement(element.id, $event)"
                        @dragend="finirGlisser"
                      >
                        <GripVertical :size="14" aria-hidden="true" />
                      </button>
                      <span class="proto-tile__kind">{{ genre(element.bloc) }}</span>
                    </div>
                    <p class="proto-tile__mots">{{ premiersMots(element.bloc, 60) }}</p>
                  </div>
                </template>

                <!-- Un Encadré, conteneur posé comme un Bloc. -->
                <div
                  v-else
                  class="proto-cadre"
                  :data-cadre="element.id"
                  :class="{
                    'proto-cadre--maquette': mode === 'maquette',
                    'proto-cadre--apercu': cadreApercu(element.id),
                  }"
                >
                  <div class="proto-cadre__entete">
                    <p class="proto-cadre__label">Encadré</p>
                    <div class="proto-cadre__outils">
                      <template v-if="mode === 'maquette'">
                        <button
                          v-if="cadreJoignable(pageCadres, element.id, 'haut')"
                          type="button"
                          class="proto-bouton"
                          @click="joindre(element.id, 'haut')"
                        >
                          Joindre au-dessus
                        </button>
                        <button
                          v-if="cadreJoignable(pageCadres, element.id, 'bas')"
                          type="button"
                          class="proto-bouton"
                          @click="joindre(element.id, 'bas')"
                        >
                          Joindre en dessous
                        </button>
                      </template>
                      <button
                        type="button"
                        class="proto-handle proto-handle--cadre"
                        draggable="true"
                        :aria-label="`Déplacer ${nomCadre(element)}`"
                        title="Déplacer l’encadré"
                        @dragstart="glisserElement(element.id, $event)"
                        @dragend="finirGlisser"
                      >
                        <GripVertical :size="14" aria-hidden="true" />
                      </button>
                    </div>
                  </div>

                  <div class="proto-cadre__grille">
                    <div
                      v-for="(ligneCadre, ligneCadreIndex) in element.lignes"
                      :key="ligneCadreIndex"
                      class="proto-cadre__ligne"
                      :class="{ 'proto-cadre__ligne--apercue': ligneApercue(element.id, ligneCadreIndex) }"
                    >
                      <div
                        v-for="(cellule, celluleIndex) in ligneCadre.cellules"
                        :key="celluleIndex"
                        class="proto-cadre__cellule"
                        :class="{ 'proto-cadre__cellule--apercue': celluleApercue(element.id, celluleIndex) }"
                      >
                        <template v-for="bloc in cellule.blocs" :key="bloc.id">
                          <button
                            type="button"
                            class="proto-insert"
                            :class="{
                              'proto-insert--visible': mode === 'maquette',
                              'proto-insert--actif': ajout && cleCible(ajout.cible) === cleCible({ type: 'cadre-avant', blocId: bloc.id }),
                            }"
                            :aria-label="`Insérer un Bloc avant « ${mots(bloc)} »`"
                            title="Insérer un Bloc ici"
                            @click="ouvrirAjout({ type: 'cadre-avant', blocId: bloc.id }, $event)"
                          >
                            <Plus :size="12" aria-hidden="true" />
                          </button>

                          <div
                            class="proto-bloc-wrap proto-bloc-interne"
                            :class="{ 'proto-bloc-interne--deplace': estEnGlisseInterne(bloc.id) }"
                            :data-depot="coteDepotInterne(bloc.id)"
                            @dragover="survolerInterne($event, bloc.id)"
                            @dragleave="quitterInterne($event, bloc.id)"
                            @drop="deposerInterne($event, bloc.id)"
                          >
                            <template v-if="mode === 'rediger'">
                              <div class="proto-bloc" :class="{ 'proto-bloc--apercu': blocApercu(bloc.id) }">
                                <button
                                  type="button"
                                  class="proto-handle"
                                  draggable="true"
                                  :aria-label="`Déplacer « ${mots(bloc)} »`"
                                  :title="`Déplacer « ${mots(bloc)} »`"
                                  @dragstart="glisserBloc(bloc.id, $event)"
                                  @dragend="finirGlisser"
                                >
                                  <GripVertical :size="16" aria-hidden="true" />
                                </button>
                                <BlocContenu
                                  :bloc="bloc"
                                  :editing="editionId === bloc.id"
                                  @enregistrer="enregistrer"
                                  @annuler="editionId = null"
                                />
                                <div class="proto-actions">
                                  <IconButton
                                    v-if="bloc.kind === 'text'"
                                    :icon="Pencil"
                                    :label="`Modifier « ${mots(bloc)} »`"
                                    @click="editionId = editionId === bloc.id ? null : bloc.id"
                                  />
                                  <IconButton
                                    :icon="Trash2"
                                    :label="`Supprimer « ${mots(bloc)} »`"
                                    @click="supprimer(bloc)"
                                  />
                                </div>
                              </div>
                            </template>
                            <div v-else class="proto-tile" :class="{ 'proto-bloc--apercu': blocApercu(bloc.id) }">
                              <div class="proto-tile__entete">
                                <button
                                  type="button"
                                  class="proto-handle proto-handle--tuile"
                                  draggable="true"
                                  :aria-label="`Déplacer « ${mots(bloc)} »`"
                                  :title="`Déplacer « ${mots(bloc)} »`"
                                  @dragstart="glisserBloc(bloc.id, $event)"
                                  @dragend="finirGlisser"
                                >
                                  <GripVertical :size="14" aria-hidden="true" />
                                </button>
                                <span class="proto-tile__kind">{{ genre(bloc) }}</span>
                              </div>
                              <p class="proto-tile__mots">{{ premiersMots(bloc, 60) }}</p>
                            </div>
                          </div>
                        </template>

                        <button
                          v-if="cellule.blocs.length > 0"
                          type="button"
                          class="proto-insert"
                          :class="{
                            'proto-insert--visible': mode === 'maquette',
                            'proto-insert--actif': ajout && cleCible(ajout.cible) === cleCible({ type: 'cadre-apres', blocId: dernierBlocId(cellule) }),
                          }"
                          :aria-label="`Insérer un Bloc après « ${nomDernierBloc(cellule)} »`"
                          title="Insérer un Bloc ici"
                          @click="ouvrirAjout({ type: 'cadre-apres', blocId: dernierBlocId(cellule) }, $event)"
                        >
                          <Plus :size="12" aria-hidden="true" />
                        </button>
                        <button
                          v-else
                          type="button"
                          class="proto-cellule-vide"
                          :class="{ 'proto-cellule-vide--visible': mode === 'maquette' }"
                          aria-label="Ajouter un Bloc ici"
                          title="Ajouter un Bloc ici"
                          @click="ouvrirAjout({ type: 'cadre-cellule-fin', cadreId: element.id, ligneIndex: ligneCadreIndex, celluleIndex }, $event)"
                        >
                          <Plus :size="12" aria-hidden="true" />
                          <span>Vide</span>
                        </button>
                      </div>
                    </div>
                  </div>

                  <template v-if="mode === 'maquette'">
                    <button
                      v-if="bordActif(element.id, 'haut')"
                      type="button"
                      class="proto-cadre-handle proto-cadre-handle--haut"
                      data-fleches-locales
                      :aria-label="libelleBord(element.id, 'haut')"
                      :title="titreBord(element.id, 'haut')"
                      @pointerdown="debutPoignee($event, element.id, 'haut')"
                      @keydown="touchePoignee($event, element.id, 'haut')"
                    >
                      <ArrowUpDown :size="14" aria-hidden="true" />
                    </button>
                    <button
                      v-if="bordActif(element.id, 'bas')"
                      type="button"
                      class="proto-cadre-handle proto-cadre-handle--bas"
                      data-fleches-locales
                      :aria-label="libelleBord(element.id, 'bas')"
                      :title="titreBord(element.id, 'bas')"
                      @pointerdown="debutPoignee($event, element.id, 'bas')"
                      @keydown="touchePoignee($event, element.id, 'bas')"
                    >
                      <ArrowUpDown :size="14" aria-hidden="true" />
                    </button>
                    <button
                      v-if="bordActif(element.id, 'gauche')"
                      type="button"
                      class="proto-cadre-handle proto-cadre-handle--gauche"
                      data-fleches-locales
                      :aria-label="libelleBord(element.id, 'gauche')"
                      :title="titreBord(element.id, 'gauche')"
                      @pointerdown="debutPoignee($event, element.id, 'gauche')"
                      @keydown="touchePoignee($event, element.id, 'gauche')"
                    >
                      <ArrowLeftRight :size="14" aria-hidden="true" />
                    </button>
                    <button
                      v-if="bordActif(element.id, 'droite')"
                      type="button"
                      class="proto-cadre-handle proto-cadre-handle--droite"
                      data-fleches-locales
                      :aria-label="libelleBord(element.id, 'droite')"
                      :title="titreBord(element.id, 'droite')"
                      @pointerdown="debutPoignee($event, element.id, 'droite')"
                      @keydown="touchePoignee($event, element.id, 'droite')"
                    >
                      <ArrowLeftRight :size="14" aria-hidden="true" />
                    </button>
                  </template>

                  <div v-if="cadreApercu(element.id)" class="proto-cadre__apercu" role="status">
                    {{ apercuTexte }}
                  </div>
                </div>

                <button
                  v-if="ligne.colonnes.length < 3"
                  type="button"
                  class="proto-insert-cote proto-insert-cote--gauche"
                  :class="{ 'proto-insert-cote--visible': mode === 'maquette' }"
                  :aria-label="`Insérer un Bloc à gauche de « ${element.type === 'bloc' ? mots(element.bloc) : 'cet encadré'} »`"
                  title="Insérer à gauche"
                  @click="ouvrirAjout({ type: 'gauche-element', elementId: element.id }, $event)"
                >
                  <Plus :size="12" aria-hidden="true" />
                </button>
                <button
                  v-if="ligne.colonnes.length < 3"
                  type="button"
                  class="proto-insert-cote proto-insert-cote--droite"
                  :class="{ 'proto-insert-cote--visible': mode === 'maquette' }"
                  :aria-label="`Insérer un Bloc à droite de « ${element.type === 'bloc' ? mots(element.bloc) : 'cet encadré'} »`"
                  title="Insérer à droite"
                  @click="ouvrirAjout({ type: 'droite-element', elementId: element.id }, $event)"
                >
                  <Plus :size="12" aria-hidden="true" />
                </button>
              </div>
            </template>

            <button
              type="button"
              class="proto-insert"
              :class="{
                'proto-insert--visible': mode === 'maquette',
                'proto-insert--actif': ajout && cleCible(ajout.cible) === cleCible({ type: 'apres-element', elementId: dernierElementId(colonne) }),
              }"
              :aria-label="`Insérer un Bloc après ${nomDernierElement(colonne)}`"
              title="Insérer un Bloc ici"
              @click="ouvrirAjout({ type: 'apres-element', elementId: dernierElementId(colonne) }, $event)"
            >
              <Plus :size="12" aria-hidden="true" />
            </button>
          </div>
        </template>
      </div>

      <p v-if="pageCadres.lignes.length === 0" class="proto-vide">La Page est vide.</p>

      <div class="proto-ajout-page">
        <button type="button" class="proto-bouton" @click="ouvrirAjout({ type: 'fin-page' }, $event)">
          <Plus :size="14" aria-hidden="true" /> Ajouter un Bloc à la fin
        </button>
      </div>
    </div>

    <button
      v-if="ajout"
      type="button"
      class="proto-menu__fond"
      aria-label="Fermer le menu d’ajout"
      @click="ajout = null"
    />
    <div
      v-if="ajout"
      class="proto-menu proto-menu--flottant"
      role="group"
      aria-label="Ajouter un Bloc"
      :style="{ left: `${ajout.x}px`, top: `${ajout.y}px` }"
    >
      <span class="proto-menu__titre">Ajouter</span>
      <button type="button" class="proto-bouton" @click="ajouter('text')">Texte</button>
      <button type="button" class="proto-bouton" @click="ajouter('figure')">Figure</button>
      <button type="button" class="proto-bouton proto-bouton--icone" aria-label="Fermer" title="Fermer" @click="ajout = null">
        <X :size="14" aria-hidden="true" />
      </button>
    </div>

    <PrototypeStatePanel :model="modeleCadres(pageCadres)" @reinitialiser="reinitialiser" />
  </div>
</template>
