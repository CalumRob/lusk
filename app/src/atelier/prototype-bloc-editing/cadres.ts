/**
 * PROTOTYPE — jetable, branche `prototype/atelier-bloc-editing`. Jamais fusionné.
 *
 * Le modèle de la variante D : une Page de lignes et de colonnes, dont chaque
 * colonne empile des Blocs et des Encadrés. Un Encadré est un conteneur posé
 * comme un Bloc ; il contient ses propres lignes et colonnes de Blocs, sur un
 * seul niveau. Il grandit et rétrécit par ligne (prendre ou libérer le Bloc
 * voisin au-dessus/en dessous) et par colonne (s'étendre sur ou libérer la
 * colonne voisine).
 *
 * Module pur, en mémoire. Il ne modifie ni `cahier.ts` ni `layout.ts` : le
 * modèle de production ne connaît pas encore le conteneur.
 */

import { ref, type Ref } from 'vue'

import {
  MAX_COLONNES, RATIOS_COLONNES,
  type CahierBloc, type FigureBloc, type TextBloc,
} from '@/cahier/cahier'
import { displayedByDefault } from '@/cahier/figure/types'

import { premiersMots } from './operations'

/* --------------------------------------------------------------- modèle */

export interface CelluleCadre {
  blocs: CahierBloc[]
}

export interface LigneCadre {
  cellules: CelluleCadre[]
}

export interface CadreElement {
  type: 'cadre'
  id: string
  lignes: LigneCadre[]
}

export interface BlocElement {
  type: 'bloc'
  id: string
  bloc: CahierBloc
}

export type ElementPage = BlocElement | CadreElement

export interface ColonnePage {
  poids: number
  elements: ElementPage[]
}

export interface LignePage {
  colonnes: ColonnePage[]
}

export interface PageCadres {
  title: string
  lignes: LignePage[]
}

export type Cote = 'haut' | 'bas' | 'gauche' | 'droite'
export type BordCadre = Cote

/* -------------------------------------------------------------- fabrique */

export function nouvelIdCadre(): string {
  return `cadre-proto-${crypto.randomUUID()}`
}

export function nouveauBlocTexte(markdown = 'Nouveau texte à compléter.'): TextBloc {
  return { kind: 'text', id: `bloc-proto-${crypto.randomUUID()}`, markdown }
}

export function nouveauBlocFigure(): FigureBloc {
  return {
    kind: 'figure',
    id: `bloc-proto-${crypto.randomUUID()}`,
    figure: {
      prereglage: 'demo-nuage-de-points',
      mark: 'point',
      rows: { kind: 'level', level: 'commune' },
      encodings: {},
      display: displayedByDefault(),
      texts: { title: 'Nuage de points' },
    },
  }
}

function texte(id: string, markdown: string): TextBloc {
  return { kind: 'text', id, markdown }
}

function cellule(bloc: CahierBloc): CelluleCadre {
  return { blocs: [bloc] }
}

/** La démo de la variante D : un cadre pleine largeur à deux Blocs empilés,
 * un cadre dans la colonne gauche d'une ligne à deux colonnes (avec un Bloc
 * au-dessus pour éprouver la croissance par ligne), puis un Bloc non encadré. */
export function creerPageCadres(): PageCadres {
  return {
    title: 'Le climat en France',
    lignes: [
      {
        colonnes: [{
          poids: 1,
          elements: [{
            type: 'cadre',
            id: 'cadre-demo-large',
            lignes: [
              { cellules: [cellule(texte('bloc-demo-large-titre', '## Le climat change, les territoires s’adaptent'))] },
              { cellules: [cellule(texte('bloc-demo-large-texte', 'La température moyenne a augmenté de **1,7 °C** depuis 1950. Les étés sont plus secs et les hivers moins froids.'))] },
            ],
          }],
        }],
      },
      {
        colonnes: [
          {
            poids: 1,
            elements: [
              { type: 'bloc', id: 'bloc-demo-gauche-haut', bloc: texte('bloc-demo-gauche-haut', '### Ce que montrent les données') },
              {
                type: 'cadre',
                id: 'cadre-demo-colonne',
                lignes: [{ cellules: [cellule(texte('bloc-demo-colonne', 'Chaque point représente une commune. La taille du point traduit le nombre d’habitants.'))] }],
              },
            ],
          },
          {
            poids: 1,
            elements: [
              { type: 'bloc', id: 'bloc-demo-droite', bloc: texte('bloc-demo-droite', 'Les précipitations se concentrent sur moins de jours : les épisodes extrêmes deviennent plus fréquents.') },
            ],
          },
        ],
      },
      {
        colonnes: [{
          poids: 1,
          elements: [{
            type: 'bloc',
            id: 'bloc-demo-dessous',
            bloc: texte('bloc-demo-dessous', 'Ce Bloc reste sous les cadres : il peut être pris par le cadre du dessus ou rester libre.'),
          }],
        }],
      },
    ],
  }
}

export const pageCadres: Ref<PageCadres> = ref(creerPageCadres())

export function reinitialiserPageCadres(): void {
  pageCadres.value = creerPageCadres()
}

/* --------------------------------------------------------------- clone */

function clonerCadre(cadre: CadreElement): CadreElement {
  return {
    ...cadre,
    lignes: cadre.lignes.map((ligne) => ({
      cellules: ligne.cellules.map((cellule) => ({ blocs: [...cellule.blocs] })),
    })),
  }
}

function cloner(page: PageCadres): PageCadres {
  return {
    ...page,
    lignes: page.lignes.map((ligne) => ({
      colonnes: ligne.colonnes.map((colonne) => ({
        ...colonne,
        elements: colonne.elements.map((element) =>
          element.type === 'cadre' ? clonerCadre(element) : { ...element }),
      })),
    })),
  }
}

/* ------------------------------------------------------------- lectures */

export function estCadre(element: ElementPage): element is CadreElement {
  return element.type === 'cadre'
}

export function blocsDansCadre(cadre: CadreElement): CahierBloc[] {
  return cadre.lignes.flatMap((ligne) => ligne.cellules.flatMap((cellule) => cellule.blocs))
}

export function nombreColonnesCadre(cadre: CadreElement): number {
  return cadre.lignes.reduce((maximum, ligne) => Math.max(maximum, ligne.cellules.length), 0)
}

export function blocsDansLigneCadre(ligne: LigneCadre): CahierBloc[] {
  return ligne.cellules.flatMap((cellule) => cellule.blocs)
}

export interface EmplacementElement {
  ligneIndex: number
  colonneIndex: number
  elementIndex: number
}

export interface EmplacementBlocInterne {
  cadreId: string
  ligneIndex: number
  celluleIndex: number
  blocIndex: number
}

export function localiserElement(page: PageCadres, elementId: string): EmplacementElement | null {
  for (const [ligneIndex, ligne] of page.lignes.entries()) {
    for (const [colonneIndex, colonne] of ligne.colonnes.entries()) {
      const elementIndex = colonne.elements.findIndex((element) => element.id === elementId)
      if (elementIndex >= 0) return { ligneIndex, colonneIndex, elementIndex }
    }
  }
  return null
}

export function localiserCadre(page: PageCadres, cadreId: string): EmplacementElement | null {
  const emplacement = localiserElement(page, cadreId)
  if (!emplacement) return null
  return page.lignes[emplacement.ligneIndex]?.colonnes[emplacement.colonneIndex]
    ?.elements[emplacement.elementIndex]?.type === 'cadre'
    ? emplacement
    : null
}

export function localiserBlocInterne(page: PageCadres, blocId: string): EmplacementBlocInterne | null {
  for (const ligne of page.lignes) {
    for (const colonne of ligne.colonnes) {
      for (const element of colonne.elements) {
        if (element.type !== 'cadre') continue
        for (const [ligneIndex, ligneCadre] of element.lignes.entries()) {
          for (const [celluleIndex, celluleCadre] of ligneCadre.cellules.entries()) {
            const blocIndex = celluleCadre.blocs.findIndex((bloc) => bloc.id === blocId)
            if (blocIndex >= 0) {
              return { cadreId: element.id, ligneIndex, celluleIndex, blocIndex }
            }
          }
        }
      }
    }
  }
  return null
}

export function compterBlocs(page: PageCadres): number {
  return page.lignes.reduce((total, ligne) => total + ligne.colonnes.reduce((sousTotal, colonne) =>
    sousTotal + colonne.elements.reduce((n, element) =>
      n + (element.type === 'bloc' ? 1 : blocsDansCadre(element).length), 0), 0), 0)
}

export function compterCadres(page: PageCadres): number {
  return page.lignes.reduce((total, ligne) => total + ligne.colonnes.reduce((sousTotal, colonne) =>
    sousTotal + colonne.elements.filter((element) => element.type === 'cadre').length, 0), 0)
}

/* ------------------------------------------------------------ nettoyage */

function poidsEgaux(nbColonnes: number): readonly number[] {
  return RATIOS_COLONNES[nbColonnes]?.[0] ?? [1]
}

function equilibrerColonnes(colonnes: ColonnePage[]): ColonnePage[] {
  const ratio = poidsEgaux(colonnes.length)
  return colonnes.map((colonne, index) => ({ ...colonne, poids: ratio[index]! }))
}

function cellulesVides(nbColonnes: number): LigneCadre {
  return { cellules: Array.from({ length: nbColonnes }, () => ({ blocs: [] })) }
}

/** Retire les cadres vides, les lignes vides et les colonnes vides ; les
 * largeurs d'une ligne dont le nombre de colonnes a changé repartent à égal. */
function nettoyer(page: PageCadres): PageCadres {
  const lignes: LignePage[] = []
  for (const ligne of page.lignes) {
    const colonnes = ligne.colonnes
      .map((colonne) => ({
        ...colonne,
        elements: colonne.elements
          .filter((element) => element.type === 'bloc' || blocsDansCadre(element).length > 0)
          .map((element) => {
            if (element.type !== 'cadre') return element
            return nettoyerCadre(element)
          }),
      }))
      .filter((colonne) => colonne.elements.length > 0)
    if (colonnes.length === 0) continue
    lignes.push({
      colonnes: colonnes.length === ligne.colonnes.length
        ? colonnes
        : equilibrerColonnes(colonnes),
    })
  }
  return { ...page, lignes }
}

function nettoyerCadre(cadre: CadreElement): CadreElement {
  let lignes = cadre.lignes.filter((ligne) => blocsDansLigneCadre(ligne).length > 0)
  let nbColonnes = lignes.reduce((maximum, ligne) => Math.max(maximum, ligne.cellules.length), 0)
  for (let colonneIndex = nbColonnes - 1; colonneIndex >= 0; colonneIndex -= 1) {
    const vide = lignes.every((ligne) => (ligne.cellules[colonneIndex]?.blocs.length ?? 0) === 0)
    if (!vide) continue
    lignes = lignes.map((ligne) => {
      const cellules = [...ligne.cellules]
      cellules.splice(colonneIndex, 1)
      return { cellules }
    })
    nbColonnes -= 1
  }
  return { ...cadre, lignes }
}

/* ----------------------------------------------------------- mutations */

export function remplacerBloc(page: PageCadres, bloc: CahierBloc): PageCadres {
  const copie = cloner(page)
  const pageEmplacement = localiserElement(copie, bloc.id)
  if (pageEmplacement) {
    const element = copie.lignes[pageEmplacement.ligneIndex]!.colonnes[pageEmplacement.colonneIndex]!
      .elements[pageEmplacement.elementIndex]!
    if (element.type !== 'bloc') return page
    element.bloc = bloc
    return copie
  }
  const interne = localiserBlocInterne(copie, bloc.id)
  if (!interne) return page
  const cadre = copie.lignes.flatMap((ligne) => ligne.colonnes)
    .flatMap((colonne) => colonne.elements)
    .find((element): element is CadreElement => element.type === 'cadre' && element.id === interne.cadreId)
  if (!cadre) return page
  cadre.lignes[interne.ligneIndex]!.cellules[interne.celluleIndex]!.blocs[interne.blocIndex] = bloc
  return copie
}

export function retirerBloc(page: PageCadres, blocId: string): PageCadres {
  const copie = cloner(page)
  const pageEmplacement = localiserElement(copie, blocId)
  if (pageEmplacement) {
    const colonne = copie.lignes[pageEmplacement.ligneIndex]!.colonnes[pageEmplacement.colonneIndex]!
    colonne.elements.splice(pageEmplacement.elementIndex, 1)
    return nettoyer(copie)
  }
  const interne = localiserBlocInterne(copie, blocId)
  if (!interne) return page
  const cadre = copie.lignes.flatMap((ligne) => ligne.colonnes)
    .flatMap((colonne) => colonne.elements)
    .find((element): element is CadreElement => element.type === 'cadre' && element.id === interne.cadreId)
  if (!cadre) return page
  cadre.lignes[interne.ligneIndex]!.cellules[interne.celluleIndex]!.blocs.splice(interne.blocIndex, 1)
  return nettoyer(copie)
}

/** « Encadrer » remplace un Bloc de la Page par un cadre qui le contient. Un
 * Bloc déjà dans un cadre ne peut pas en créer un autre (un seul niveau). */
export function encadrerBloc(page: PageCadres, blocId: string): PageCadres {
  const emplacement = localiserElement(page, blocId)
  if (!emplacement) return page
  const copie = cloner(page)
  const colonne = copie.lignes[emplacement.ligneIndex]!.colonnes[emplacement.colonneIndex]!
  const element = colonne.elements[emplacement.elementIndex]!
  if (element.type !== 'bloc') return page
  const cadre: CadreElement = {
    type: 'cadre',
    id: nouvelIdCadre(),
    lignes: [{ cellules: [{ blocs: [element.bloc] }] }],
  }
  colonne.elements[emplacement.elementIndex] = cadre
  return copie
}

/* ------------------------------------------------------------ insertion */

export type CibleInsertion =
  | { type: 'avant-element'; elementId: string }
  | { type: 'apres-element'; elementId: string }
  | { type: 'gauche-element'; elementId: string }
  | { type: 'droite-element'; elementId: string }
  | { type: 'fin-page' }
  | { type: 'cadre-avant'; blocId: string }
  | { type: 'cadre-apres'; blocId: string }
  | { type: 'cadre-cellule-fin'; cadreId: string; ligneIndex: number; celluleIndex: number }

export function insererBloc(page: PageCadres, bloc: CahierBloc, cible: CibleInsertion): PageCadres {
  const copie = cloner(page)
  if (cible.type === 'fin-page') {
    copie.lignes.push({ colonnes: [{ poids: 1, elements: [{ type: 'bloc', id: bloc.id, bloc }] }] })
    return copie
  }

  if (cible.type === 'cadre-avant' || cible.type === 'cadre-apres') {
    const interne = localiserBlocInterne(copie, cible.blocId)
    if (!interne) return page
    const cadre = copie.lignes.flatMap((ligne) => ligne.colonnes)
      .flatMap((colonne) => colonne.elements)
      .find((element): element is CadreElement => element.type === 'cadre' && element.id === interne.cadreId)
    if (!cadre) return page
    const blocs = cadre.lignes[interne.ligneIndex]!.cellules[interne.celluleIndex]!.blocs
    blocs.splice(interne.blocIndex + (cible.type === 'cadre-apres' ? 1 : 0), 0, bloc)
    return copie
  }

  if (cible.type === 'cadre-cellule-fin') {
    const cadre = copie.lignes.flatMap((ligne) => ligne.colonnes)
      .flatMap((colonne) => colonne.elements)
      .find((element): element is CadreElement => element.type === 'cadre' && element.id === cible.cadreId)
    const celluleCadre = cadre?.lignes[cible.ligneIndex]?.cellules[cible.celluleIndex]
    if (!celluleCadre) return page
    celluleCadre.blocs.push(bloc)
    return copie
  }

  const emplacement = localiserElement(copie, cible.elementId)
  if (!emplacement) return page
  const ligne = copie.lignes[emplacement.ligneIndex]!
  const colonne = ligne.colonnes[emplacement.colonneIndex]!

  if (cible.type === 'avant-element' || cible.type === 'apres-element') {
    colonne.elements.splice(emplacement.elementIndex + (cible.type === 'apres-element' ? 1 : 0), 0,
      { type: 'bloc', id: bloc.id, bloc })
    return copie
  }

  if (ligne.colonnes.length >= MAX_COLONNES) return page
  const position = emplacement.colonneIndex + (cible.type === 'droite-element' ? 1 : 0)
  ligne.colonnes.splice(position, 0, { poids: 1, elements: [{ type: 'bloc', id: bloc.id, bloc }] })
  ligne.colonnes = equilibrerColonnes(ligne.colonnes)
  return copie
}

/* ---------------------------------------------------------- déplacement */

export type SourceDeplacement =
  | { type: 'element'; elementId: string }
  | { type: 'bloc-cadre'; blocId: string }

export type CibleDeplacement =
  | { type: 'element'; elementId: string; cote: Cote }
  | { type: 'bloc-cadre'; blocId: string; cote: 'haut' | 'bas' }

export interface CibleDisponible {
  type: 'element' | 'bloc-cadre'
  id: string
  cote: Cote
}

function cibleEstDisponible(cibles: readonly CibleDisponible[], type: 'element' | 'bloc-cadre', id: string, cote: Cote): boolean {
  return cibles.some((cible) => cible.type === type && cible.id === id && cible.cote === cote)
}

export function cibleDisponible(
  cibles: readonly CibleDisponible[],
  type: 'element' | 'bloc-cadre',
  id: string,
  cote: Cote,
): boolean {
  return cibleEstDisponible(cibles, type, id, cote)
}

export function ciblesDeplacement(page: PageCadres, source: SourceDeplacement): CibleDisponible[] {
  const cibles: CibleDisponible[] = []
  const sourcePage = source.type === 'element' ? localiserElement(page, source.elementId) : null
  const sourceInterne = source.type === 'bloc-cadre' ? localiserBlocInterne(page, source.blocId) : null
  const sourceEstBloc = source.type === 'bloc-cadre'
    || (sourcePage !== null && page.lignes[sourcePage.ligneIndex]!.colonnes[sourcePage.colonneIndex]!
      .elements[sourcePage.elementIndex]!.type === 'bloc')

  page.lignes.forEach((ligne, ligneIndex) => {
    ligne.colonnes.forEach((colonne, colonneIndex) => {
      colonne.elements.forEach((element, elementIndex) => {
        if (source.type === 'element' && element.id === source.elementId) return
        const memeColonne = sourcePage !== null
          && sourcePage.ligneIndex === ligneIndex
          && sourcePage.colonneIndex === colonneIndex
        if (!(memeColonne && elementIndex === sourcePage!.elementIndex + 1)) {
          cibles.push({ type: 'element', id: element.id, cote: 'haut' })
        }
        if (!(memeColonne && elementIndex === sourcePage!.elementIndex - 1)) {
          cibles.push({ type: 'element', id: element.id, cote: 'bas' })
        }
        if (ligne.colonnes.length < MAX_COLONNES) {
          cibles.push({ type: 'element', id: element.id, cote: 'gauche' })
          cibles.push({ type: 'element', id: element.id, cote: 'droite' })
        }
        if (element.type !== 'cadre' || !sourceEstBloc) return
        element.lignes.forEach((ligneCadre, ligneCadreIndex) => {
          ligneCadre.cellules.forEach((cellule, celluleIndex) => {
            cellule.blocs.forEach((bloc, blocIndex) => {
              if (sourceInterne && sourceInterne.cadreId === element.id
                && sourceInterne.ligneIndex === ligneCadreIndex
                && sourceInterne.celluleIndex === celluleIndex
                && sourceInterne.blocIndex === blocIndex) return
              const memeCellule = sourceInterne !== null
                && sourceInterne.cadreId === element.id
                && sourceInterne.ligneIndex === ligneCadreIndex
                && sourceInterne.celluleIndex === celluleIndex
              if (!(memeCellule && blocIndex === sourceInterne!.blocIndex + 1)) {
                cibles.push({ type: 'bloc-cadre', id: bloc.id, cote: 'haut' })
              }
              if (!(memeCellule && blocIndex === sourceInterne!.blocIndex - 1)) {
                cibles.push({ type: 'bloc-cadre', id: bloc.id, cote: 'bas' })
              }
            })
          })
        })
      })
    })
  })
  return cibles
}

function trouverCadre(page: PageCadres, cadreId: string): CadreElement | null {
  for (const ligne of page.lignes) {
    for (const colonne of ligne.colonnes) {
      for (const element of colonne.elements) {
        if (element.type === 'cadre' && element.id === cadreId) return element
      }
    }
  }
  return null
}

export function cadreParId(page: PageCadres, cadreId: string): CadreElement | null {
  return trouverCadre(page, cadreId)
}

export function blocVoisinCadre(page: PageCadres, cadreId: string, bord: 'haut' | 'bas'): CahierBloc | null {
  return voisinBloc(page, cadreId, bord)
}

/** Déplace un élément de Page, ou un Bloc d'un cadre. Les Blocs peuvent entrer
 * et sortir d'un cadre par un dépôt au-dessus/en dessous d'un Bloc du cadre ;
 * un cadre ne peut jamais entrer dans un cadre. */
export function deplacer(page: PageCadres, source: SourceDeplacement, cible: CibleDeplacement): PageCadres {
  if (cible.type === 'bloc-cadre' && source.type === 'element') {
    const element = page.lignes.flatMap((ligne) => ligne.colonnes)
      .flatMap((colonne) => colonne.elements)
      .find((courant) => courant.id === source.elementId)
    if (element?.type === 'cadre') return page
  }
  if (cible.type === 'bloc-cadre' && !localiserBlocInterne(page, cible.blocId)) return page
  if (cible.type === 'element' && !localiserElement(page, cible.elementId)) return page

  const copie = cloner(page)
  let deplace: { element?: ElementPage; bloc?: CahierBloc } | null = null

  if (source.type === 'element') {
    const emplacement = localiserElement(copie, source.elementId)
    if (!emplacement) return page
    const colonne = copie.lignes[emplacement.ligneIndex]!.colonnes[emplacement.colonneIndex]!
    const element = colonne.elements[emplacement.elementIndex]!
    deplace = element.type === 'bloc'
      ? { element, bloc: element.bloc }
      : { element }
    colonne.elements.splice(emplacement.elementIndex, 1)
  } else {
    const emplacement = localiserBlocInterne(copie, source.blocId)
    if (!emplacement) return page
    const cadre = trouverCadre(copie, emplacement.cadreId)
    if (!cadre) return page
    const blocs = cadre.lignes[emplacement.ligneIndex]!.cellules[emplacement.celluleIndex]!.blocs
    deplace = { bloc: blocs[emplacement.blocIndex]! }
    blocs.splice(emplacement.blocIndex, 1)
  }
  if (!deplace) return page

  if (cible.type === 'bloc-cadre') {
    if (!deplace.bloc) return page
    const interne = localiserBlocInterne(copie, cible.blocId)
    if (!interne) return page
    const cadre = trouverCadre(copie, interne.cadreId)
    if (!cadre) return page
    const blocs = cadre.lignes[interne.ligneIndex]!.cellules[interne.celluleIndex]!.blocs
    blocs.splice(interne.blocIndex + (cible.cote === 'bas' ? 1 : 0), 0, deplace.bloc)
    return nettoyer(copie)
  }

  const emplacement = localiserElement(copie, cible.elementId)
  if (!emplacement) return page
  const ligne = copie.lignes[emplacement.ligneIndex]!
  const colonne = ligne.colonnes[emplacement.colonneIndex]!
  const element = deplace.element ?? { type: 'bloc' as const, id: deplace.bloc!.id, bloc: deplace.bloc! }

  if (cible.cote === 'haut' || cible.cote === 'bas') {
    colonne.elements.splice(emplacement.elementIndex + (cible.cote === 'bas' ? 1 : 0), 0, element)
    return nettoyer(copie)
  }
  if (ligne.colonnes.length >= MAX_COLONNES) return page
  const position = emplacement.colonneIndex + (cible.cote === 'droite' ? 1 : 0)
  ligne.colonnes.splice(position, 0, { poids: 1, elements: [element] })
  ligne.colonnes = equilibrerColonnes(ligne.colonnes)
  return nettoyer(copie)
}

/* -------------------------------------------------------- croissance */

export interface ActionsBord {
  agrandir: boolean
  reduire: boolean
}

function voisinBloc(page: PageCadres, cadreId: string, bord: 'haut' | 'bas'): CahierBloc | null {
  const emplacement = localiserCadre(page, cadreId)
  if (!emplacement) return null
  const ligne = page.lignes[emplacement.ligneIndex]!
  const colonne = ligne.colonnes[emplacement.colonneIndex]!
  const index = emplacement.elementIndex + (bord === 'haut' ? -1 : 1)
  const voisin = colonne.elements[index]
  if (voisin) return voisin.type === 'bloc' ? voisin.bloc : null
  if (ligne.colonnes.length !== 1) return null
  const ligneVoisine = page.lignes[emplacement.ligneIndex + (bord === 'haut' ? -1 : 1)]
  if (!ligneVoisine || ligneVoisine.colonnes.length !== 1) return null
  const elements = ligneVoisine.colonnes[0]!.elements
  return elements.length === 1 && elements[0]!.type === 'bloc' ? elements[0]!.bloc : null
}

function colonneAbsorbable(page: PageCadres, cadreId: string, bord: 'gauche' | 'droite'): CahierBloc[] | null {
  const emplacement = localiserCadre(page, cadreId)
  const cadre = emplacement ? trouverCadre(page, cadreId) : null
  if (!emplacement || !cadre) return null
  if (nombreColonnesCadre(cadre) >= MAX_COLONNES) return null
  const ligne = page.lignes[emplacement.ligneIndex]!
  const index = emplacement.colonneIndex + (bord === 'gauche' ? -1 : 1)
  const voisine = ligne.colonnes[index]
  if (!voisine || voisine.elements.length === 0) return null
  if (voisine.elements.some((element) => element.type !== 'bloc')) return null
  return voisine.elements.map((element) => (element as BlocElement).bloc)
}

export function actionsBord(page: PageCadres, cadreId: string, bord: BordCadre): ActionsBord {
  const cadre = trouverCadre(page, cadreId)
  const emplacement = localiserCadre(page, cadreId)
  if (!cadre || !emplacement) return { agrandir: false, reduire: false }
  if (bord === 'haut' || bord === 'bas') {
    const ligneIndex = bord === 'haut' ? 0 : cadre.lignes.length - 1
    const ligne = cadre.lignes[ligneIndex]
    return {
      agrandir: voisinBloc(page, cadreId, bord) !== null,
      reduire: cadre.lignes.length > 1 && Boolean(ligne) && blocsDansLigneCadre(ligne!).length === 1,
    }
  }
  const colonnesCadre = nombreColonnesCadre(cadre)
  const colonneIndex = bord === 'gauche' ? 0 : colonnesCadre - 1
  const blocsColonne = cadre.lignes
    .map((ligne) => ligne.cellules[colonneIndex]?.blocs.length ?? 0)
    .reduce((total, n) => total + n, 0)
  const ligne = page.lignes[emplacement.ligneIndex]!
  return {
    agrandir: colonneAbsorbable(page, cadreId, bord) !== null,
    reduire: colonnesCadre > 1 && blocsColonne > 0 && ligne.colonnes.length < MAX_COLONNES,
  }
}

function retirerElementParId(page: PageCadres, elementId: string): void {
  const emplacement = localiserElement(page, elementId)
  if (!emplacement) return
  page.lignes[emplacement.ligneIndex]!.colonnes[emplacement.colonneIndex]!
    .elements.splice(emplacement.elementIndex, 1)
}

/** Prend le Bloc voisin (au-dessus/en dessous) dans le cadre comme nouvelle
 * ligne interne, ou répand le cadre sur la colonne voisine. */
export function agrandirCadre(page: PageCadres, cadreId: string, bord: BordCadre): PageCadres {
  const actions = actionsBord(page, cadreId, bord)
  if (!actions.agrandir) return page
  const copie = cloner(page)
  const emplacement = localiserCadre(copie, cadreId)
  if (!emplacement) return page

  if (bord === 'haut' || bord === 'bas') {
    const bloc = voisinBloc(copie, cadreId, bord)
    if (!bloc) return page
    retirerElementParId(copie, bloc.id)
    const cadre = trouverCadre(copie, cadreId)!
    const nbColonnes = Math.max(1, nombreColonnesCadre(cadre))
    const ligne = cellulesVides(nbColonnes)
    ligne.cellules[0]!.blocs.push(bloc)
    if (bord === 'haut') cadre.lignes.unshift(ligne)
    else cadre.lignes.push(ligne)
    return nettoyer(copie)
  }

  const blocs = colonneAbsorbable(copie, cadreId, bord)
  if (!blocs) return page
  const ligne = copie.lignes[emplacement.ligneIndex]!
  const indexVoisine = emplacement.colonneIndex + (bord === 'gauche' ? -1 : 1)
  ligne.colonnes.splice(indexVoisine, 1)
  ligne.colonnes = equilibrerColonnes(ligne.colonnes)
  const cadre = trouverCadre(copie, cadreId)
  if (!cadre) return page
  const nbColonnes = nombreColonnesCadre(cadre)
  for (const ligneCadre of cadre.lignes) {
    ligneCadre.cellules.splice(bord === 'gauche' ? 0 : ligneCadre.cellules.length, 0, { blocs: [] })
  }
  if (cadre.lignes.length === 0) cadre.lignes.push(cellulesVides(nbColonnes + 1))
  const indexCellule = bord === 'gauche' ? 0 : nbColonnes
  blocs.forEach((bloc, index) => {
    const ligneCadre = cadre.lignes[Math.min(index, cadre.lignes.length - 1)]!
    const celluleCadre = ligneCadre.cellules[indexCellule]
    if (celluleCadre) celluleCadre.blocs.push(bloc)
  })
  return nettoyer(copie)
}

/** Libère la ligne de bord (si elle ne porte qu'un Bloc) ou la colonne de bord
 * du cadre, et la replace comme Bloc ou comme colonne voisine. */
export function reduireCadre(page: PageCadres, cadreId: string, bord: BordCadre): PageCadres {
  const actions = actionsBord(page, cadreId, bord)
  if (!actions.reduire) return page
  const copie = cloner(page)
  const emplacement = localiserCadre(copie, cadreId)
  const cadre = trouverCadre(copie, cadreId)
  if (!emplacement || !cadre) return page

  if (bord === 'haut' || bord === 'bas') {
    const index = bord === 'haut' ? 0 : cadre.lignes.length - 1
    const ligne = cadre.lignes[index]
    if (!ligne) return page
    const bloc = blocsDansLigneCadre(ligne)[0]!
    cadre.lignes.splice(index, 1)
    const colonne = copie.lignes[emplacement.ligneIndex]!.colonnes[emplacement.colonneIndex]!
    colonne.elements.splice(emplacement.elementIndex + (bord === 'bas' ? 1 : 0), 0,
      { type: 'bloc', id: bloc.id, bloc })
    return nettoyer(copie)
  }

  const nbColonnes = nombreColonnesCadre(cadre)
  const indexColonne = bord === 'gauche' ? 0 : nbColonnes - 1
  const blocs: CahierBloc[] = []
  for (const ligne of cadre.lignes) {
    const cellule = ligne.cellules[indexColonne]
    if (cellule) blocs.push(...cellule.blocs)
    ligne.cellules.splice(indexColonne, 1)
  }
  if (blocs.length === 0) return page
  const lignePage = copie.lignes[emplacement.ligneIndex]!
  const position = emplacement.colonneIndex + (bord === 'droite' ? 1 : 0)
  lignePage.colonnes.splice(position, 0, {
    poids: 1,
    elements: blocs.map((bloc) => ({ type: 'bloc' as const, id: bloc.id, bloc })),
  })
  lignePage.colonnes = equilibrerColonnes(lignePage.colonnes)
  return nettoyer(copie)
}

/* ------------------------------------------------------------- jointure */

export function cadreJoignable(page: PageCadres, cadreId: string, bord: 'haut' | 'bas'): boolean {
  const emplacement = localiserCadre(page, cadreId)
  const cadre = trouverCadre(page, cadreId)
  if (!emplacement || !cadre) return false
  const colonne = page.lignes[emplacement.ligneIndex]!.colonnes[emplacement.colonneIndex]!
  const voisin = colonne.elements[emplacement.elementIndex + (bord === 'haut' ? -1 : 1)]
  return Boolean(voisin && voisin.type === 'cadre'
    && nombreColonnesCadre(voisin) === nombreColonnesCadre(cadre))
}

/** Joindre un cadre voisin est une action explicite : ses lignes rejoignent le
 * cadre courant, puis le cadre voisin disparaît. */
export function joindreCadre(page: PageCadres, cadreId: string, bord: 'haut' | 'bas'): PageCadres {
  if (!cadreJoignable(page, cadreId, bord)) return page
  const copie = cloner(page)
  const emplacement = localiserCadre(copie, cadreId)
  const cadre = trouverCadre(copie, cadreId)
  if (!emplacement || !cadre) return page
  const colonne = copie.lignes[emplacement.ligneIndex]!.colonnes[emplacement.colonneIndex]!
  const indexVoisin = emplacement.elementIndex + (bord === 'haut' ? -1 : 1)
  const voisin = colonne.elements[indexVoisin]
  if (!voisin || voisin.type !== 'cadre') return page
  const lignes = [...voisin.lignes]
  cadre.lignes = bord === 'haut' ? [...lignes, ...cadre.lignes] : [...cadre.lignes, ...lignes]
  colonne.elements.splice(indexVoisin, 1)
  return nettoyer(copie)
}

/* -------------------------------------------------------------- gouttière */

export function ratiosLigne(ligne: LignePage): readonly (readonly number[])[] {
  return RATIOS_COLONNES[ligne.colonnes.length] ?? []
}

export function definirPoidsLigne(page: PageCadres, ligneIndex: number, poids: readonly number[]): PageCadres {
  const ligne = page.lignes[ligneIndex]
  if (!ligne || poids.length !== ligne.colonnes.length) return page
  if (!RATIOS_COLONNES[poids.length]?.some((ratio) => ratio.every((part, index) => part === poids[index]))) {
    return page
  }
  if (ligne.colonnes.every((colonne, index) => colonne.poids === poids[index])) return page
  return {
    ...page,
    lignes: page.lignes.map((courante, index) => index === ligneIndex
      ? { ...courante, colonnes: courante.colonnes.map((colonne, i) => ({ ...colonne, poids: poids[i]! })) }
      : courante),
  }
}

export function ratioProcheLigne(ligne: LignePage, gouttiere: number, fraction: number): readonly number[] | null {
  let meilleur: readonly number[] | null = null
  let distance = Number.POSITIVE_INFINITY
  for (const ratio of ratiosLigne(ligne)) {
    const total = ratio.reduce((somme, part) => somme + part, 0)
    const avant = ratio.slice(0, gouttiere + 1).reduce((somme, part) => somme + part, 0)
    const ecart = Math.abs(avant / total - fraction)
    if (ecart < distance) {
      distance = ecart
      meilleur = ratio
    }
  }
  return meilleur
}

export function ratioVoisinLigne(ligne: LignePage, delta: -1 | 1): readonly number[] | null {
  const ratios = ratiosLigne(ligne)
  if (ratios.length === 0) return null
  const courant = ligne.colonnes.map((colonne) => colonne.poids).join(',')
  const index = ratios.findIndex((ratio) => ratio.join(',') === courant)
  return ratios[(index + delta + ratios.length) % ratios.length] ?? null
}

/* --------------------------------------------------------------- modèle */

function raccourci(identite: string): string {
  return identite.slice(-6).replace(/^-/, '')
}

export function modeleCadres(page: PageCadres): string[] {
  const lignes = [
    `Page « ${page.title} » — ${page.lignes.length} ligne(s), ${compterBlocs(page)} bloc(s), ${compterCadres(page)} encadré(s)`,
  ]
  page.lignes.forEach((ligne, ligneIndex) => {
    const poids = ligne.colonnes.map((colonne) => colonne.poids).join('/')
    lignes.push(`L${ligneIndex + 1} · ${ligne.colonnes.length} col · poids ${poids}`)
    ligne.colonnes.forEach((colonne, colonneIndex) => {
      colonne.elements.forEach((element) => {
        if (element.type === 'bloc') {
          lignes.push(`  c${colonneIndex + 1} · ${element.bloc.kind} · ${premiersMots(element.bloc, 32)}`)
          return
        }
        const nbColonnes = nombreColonnesCadre(element)
        lignes.push(`  c${colonneIndex + 1} · Encadré ${raccourci(element.id)} · ${element.lignes.length}×${nbColonnes}`)
        element.lignes.forEach((ligneCadre, indexLigne) => {
          ligneCadre.cellules.forEach((celluleCadre, indexCellule) => {
            const contenu = celluleCadre.blocs.length
              ? celluleCadre.blocs.map((bloc) => `${bloc.kind} « ${premiersMots(bloc, 22)} »`).join(' | ')
              : '(vide)'
            lignes.push(`      r${indexLigne + 1}c${indexCellule + 1} · ${contenu}`)
          })
        })
      })
    })
  })
  return lignes
}
