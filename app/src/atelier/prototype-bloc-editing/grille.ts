/**
 * PROTOTYPE — jetable, branche `prototype/atelier-bloc-editing`. Jamais fusionné.
 *
 * Le modèle de la variante E : une Page est une grille de 6 colonnes. Chaque
 * Bloc et chaque cadre est un rectangle (colonne, portée, ligne, portée de
 * lignes). Les lignes sont implicites et leur hauteur suit le contenu. Les
 * placements sont indépendants : un déplacement ne réorganise que ce qui le
 * chevauche, sur sa propre ligne, puis vers le bas ; sinon il est refusé avec
 * une raison.
 *
 * Module pur, en mémoire. Ni `cahier.ts` ni `layout.ts` ne sont modifiés.
 */

import { ref, type Ref } from 'vue'

import type { CahierBloc, FigureBloc, TextBloc } from '@/cahier/cahier'
import { displayedByDefault } from '@/cahier/figure/types'

import { premiersMots } from './operations'

export const COLONNES_GRILLE = 6

export interface BlocGrille {
  id: string
  bloc: CahierBloc
  col: number
  span: number
  row: number
  rowSpan: number
}

export interface CadreGrille {
  id: string
  col: number
  span: number
  row: number
  rowSpan: number
}

export interface PageGrille {
  title: string
  blocs: BlocGrille[]
  cadres: CadreGrille[]
}

export interface RectGrille {
  col: number
  span: number
  row: number
  rowSpan: number
}

export type ResultatGrille =
  | { ok: true; page: PageGrille }
  | { ok: false; raison: string }

export function rectDe(bloc: BlocGrille): RectGrille {
  return { col: bloc.col, span: bloc.span, row: bloc.row, rowSpan: bloc.rowSpan }
}

export function rectDeCadre(cadre: CadreGrille): RectGrille {
  return { col: cadre.col, span: cadre.span, row: cadre.row, rowSpan: cadre.rowSpan }
}

export function finColonne(rect: RectGrille): number {
  return rect.col + rect.span - 1
}

export function finLigne(rect: RectGrille): number {
  return rect.row + rect.rowSpan - 1
}

export function chevauche(a: RectGrille, b: RectGrille): boolean {
  return a.col <= finColonne(b) && b.col <= finColonne(a)
    && a.row <= finLigne(b) && b.row <= finLigne(a)
}

export function contientEntierement(cadre: RectGrille, rect: RectGrille): boolean {
  return cadre.col <= rect.col && finColonne(rect) <= finColonne(cadre)
    && cadre.row <= rect.row && finLigne(rect) <= finLigne(cadre)
}

export function bornesValides(rect: RectGrille): boolean {
  return Number.isInteger(rect.col) && Number.isInteger(rect.span)
    && Number.isInteger(rect.row) && Number.isInteger(rect.rowSpan)
    && rect.col >= 1 && rect.span >= 1 && rect.col + rect.span - 1 <= COLONNES_GRILLE
    && rect.row >= 1 && rect.rowSpan >= 1
}

export function nouvelIdCadreGrille(): string {
  return `cadre-grille-${crypto.randomUUID()}`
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

function bloc(
  id: string,
  contenu: CahierBloc,
  col: number,
  row: number,
  span: number,
  rowSpan = 1,
): BlocGrille {
  return { id, bloc: contenu, col, span, row, rowSpan }
}

function cadre(
  id: string,
  col: number,
  row: number,
  span: number,
  rowSpan = 1,
): CadreGrille {
  return { id, col, span, row, rowSpan }
}

/** La Page de démonstration de E. */
export function creerPageGrille(): PageGrille {
  return {
    title: 'Le climat en France',
    blocs: [
      bloc('bloc-e-titre', texte('bloc-e-titre', '## Le climat change, les territoires s’adaptent'), 1, 1, 6),
      bloc('bloc-e-4', texte('bloc-e-4', 'La température moyenne a augmenté de **1,7 °C** depuis 1950. Les étés sont plus secs.'), 1, 2, 4),
      bloc('bloc-e-2', texte('bloc-e-2', 'Les hivers sont moins froids et les épisodes extrêmes plus fréquents.'), 5, 2, 2),
      bloc('bloc-e-2a', texte('bloc-e-2a', 'Les étés sont plus secs.'), 1, 3, 2),
      bloc('bloc-e-2b', texte('bloc-e-2b', 'Les pluies se concentrent.'), 3, 3, 2),
      bloc('bloc-e-2c', texte('bloc-e-2c', 'Les communes s’adaptent.'), 5, 3, 2),
      bloc('bloc-e-figure', nouveauBlocFigure(), 1, 4, 6),
      bloc('bloc-e-gauche-1', texte('bloc-e-gauche-1', 'Chaque point représente une commune. La taille du point traduit le nombre d’habitants.'), 1, 5, 3),
      bloc('bloc-e-gauche-2', texte('bloc-e-gauche-2', 'Les données de démonstration restent locales : aucune lecture réelle.'), 1, 6, 3),
      bloc('bloc-e-droite', texte('bloc-e-droite', 'Ce Bloc libre occupe la droite des deux lignes du cadre, sans en faire partie.'), 4, 5, 3, 2),
    ],
    cadres: [
      cadre('cadre-e-rangee', 1, 3, 4, 1),
      cadre('cadre-e-colonne', 1, 5, 3, 2),
    ],
  }
}

export const pageGrille: Ref<PageGrille> = ref(creerPageGrille())

export function reinitialiserPageGrille(): void {
  pageGrille.value = creerPageGrille()
}

/* --------------------------------------------------------------- lectures */

export function nbLignes(page: PageGrille): number {
  const fins = [
    ...page.blocs.map((item) => finLigne(rectDe(item))),
    ...page.cadres.map((item) => finLigne(rectDeCadre(item))),
  ]
  return Math.max(1, ...fins, 0)
}

export function cadreDeBloc(page: PageGrille, bloc: BlocGrille): CadreGrille | null {
  const rect = rectDe(bloc)
  return page.cadres.find((cadre) => contientEntierement(rectDeCadre(cadre), rect)) ?? null
}

export function blocsDansCadre(page: PageGrille, cadre: CadreGrille): BlocGrille[] {
  const rect = rectDeCadre(cadre)
  return page.blocs.filter((bloc) => contientEntierement(rect, rectDe(bloc)))
}

export function blocsDansRect(page: PageGrille, rect: RectGrille): BlocGrille[] {
  return page.blocs.filter((bloc) => contientEntierement(rect, rectDe(bloc)))
}

export function blocsPartiellementDansRect(page: PageGrille, rect: RectGrille): BlocGrille[] {
  return page.blocs.filter((bloc) => {
    const blocRect = rectDe(bloc)
    return chevauche(rect, blocRect) && !contientEntierement(rect, blocRect)
  })
}

export function cadresQuiChevauchent(page: PageGrille, rect: RectGrille, saufId?: string): CadreGrille[] {
  return page.cadres.filter((cadre) => cadre.id !== saufId && chevauche(rectDeCadre(cadre), rect))
}

export function cadreContenantRect(page: PageGrille, rect: RectGrille): CadreGrille | null {
  return page.cadres.find((cadre) => contientEntierement(rectDeCadre(cadre), rect)) ?? null
}

export function cadreCoupeRect(page: PageGrille, rect: RectGrille): CadreGrille | null {
  return page.cadres.find((cadre) => {
    const cadreRect = rectDeCadre(cadre)
    return chevauche(cadreRect, rect) && !contientEntierement(cadreRect, rect)
  }) ?? null
}

/* --------------------------------------------------------------- clones */

function cloner(page: PageGrille): PageGrille {
  return {
    ...page,
    blocs: page.blocs.map((item) => ({ ...item, bloc: item.bloc })),
    cadres: page.cadres.map((item) => ({ ...item })),
  }
}

/** Une copie de Page pour l'historique ; les contenus de Bloc sont immuables
 * dans le prototype (une édition remplace l'objet). */
export function copierPageGrille(page: PageGrille): PageGrille {
  return cloner(page)
}

function refus(raison: string): ResultatGrille {
  return { ok: false, raison }
}

/* -------------------------------------------------------------- placement */

function relationCadreOk(
  page: PageGrille,
  rect: RectGrille,
  cadreActuel: CadreGrille | null,
): string | null {
  const coupe = cadreCoupeRect(page, rect)
  if (coupe) return 'Un Bloc doit être entièrement dans un cadre ou entièrement en dehors.'
  if (cadreActuel) {
    const rectCadre = rectDeCadre(cadreActuel)
    if (!contientEntierement(rectCadre, rect)) {
      return 'Ce Bloc sortirait de son cadre.'
    }
    return null
  }
  if (cadreContenantRect(page, rect)) {
    return 'Ce Bloc entrerait dans un cadre sans y être placé.'
  }
  return null
}

function chevaucheBloc(
  rect: RectGrille,
  blocs: readonly BlocGrille[],
  saufId: string,
): BlocGrille | null {
  return blocs.find((bloc) => bloc.id !== saufId && chevauche(rect, rectDe(bloc))) ?? null
}

function positionPoussee(
  page: PageGrille,
  bloc: BlocGrille,
  obstacle: RectGrille,
  blocsCourants: readonly BlocGrille[],
  cadreActuel: CadreGrille | null,
): BlocGrille | null {
  const essais: RectGrille[] = []
  const row = bloc.row
  const colMin = finColonne(obstacle) + 1
  for (let col = colMin; col <= COLONNES_GRILLE - bloc.span + 1; col += 1) {
    essais.push({ col, span: bloc.span, row, rowSpan: bloc.rowSpan })
  }
  const rowMin = finLigne(obstacle) + 1
  const rowMax = Math.max(nbLignes(page), bloc.row) + 24
  for (let rowEssai = rowMin; rowEssai <= rowMax; rowEssai += 1) {
    essais.push({ col: bloc.col, span: bloc.span, row: rowEssai, rowSpan: bloc.rowSpan })
  }
  for (const essai of essais) {
    if (!bornesValides(essai)) continue
    if (relationCadreOk(page, essai, cadreActuel)) continue
    if (chevaucheBloc(essai, blocsCourants, bloc.id)) continue
    return { ...bloc, ...essai }
  }
  return null
}

function placerRectBloc(page: PageGrille, blocId: string, rect: RectGrille): ResultatGrille {
  if (!bornesValides(rect)) return refus('La place demandée sort de la grille de 6 colonnes.')
  const cible = page.blocs.find((bloc) => bloc.id === blocId)
  if (!cible) return refus('Ce Bloc n’existe plus.')
  if (rect.span < 1 || rect.span > COLONNES_GRILLE) return refus('Un Bloc fait au moins une colonne.')
  const coupe = cadreCoupeRect(page, rect)
  if (coupe) return refus('Un Bloc doit être entièrement dans un cadre ou entièrement en dehors.')

  const copie = cloner(page)
  const deplace = copie.blocs.find((bloc) => bloc.id === blocId)!
  const ancienCadre = cadreDeBloc(page, cible)
  deplace.col = rect.col
  deplace.span = rect.span
  deplace.row = rect.row
  deplace.rowSpan = rect.rowSpan

  const obstacles = copie.blocs.filter((bloc) => bloc.id !== blocId)
  const àPousser = obstacles.filter((bloc) => chevauche(rectDe(bloc), rectDe(deplace)))
  for (const bloc of àPousser) {
    const cadre = cadreDeBloc(page, bloc)
    const position = positionPoussee(copie, bloc, rectDe(deplace), copie.blocs, cadre)
    if (!position) {
      return refus(`Pas de place pour « ${premiersMots(bloc.bloc, 26)} » sur cette ligne.`)
    }
    const enPlace = copie.blocs.find((courant) => courant.id === bloc.id)!
    enPlace.col = position.col
    enPlace.row = position.row
    enPlace.span = position.span
    enPlace.rowSpan = position.rowSpan
  }
  // Un déplacement peut quitter un cadre ; le cadre reste, même vide.
  void ancienCadre
  return { ok: true, page: copie }
}

export function deplacerBlocGrille(
  page: PageGrille,
  blocId: string,
  col: number,
  row: number,
): ResultatGrille {
  const bloc = page.blocs.find((courant) => courant.id === blocId)
  if (!bloc) return refus('Ce Bloc n’existe plus.')
  return placerRectBloc(page, blocId, { col, row, span: bloc.span, rowSpan: bloc.rowSpan })
}

export function redimensionnerBlocGrille(
  page: PageGrille,
  blocId: string,
  rect: RectGrille,
): ResultatGrille {
  return placerRectBloc(page, blocId, rect)
}

/* --------------------------------------------------------------- cadres */

function validerCadre(page: PageGrille, rect: RectGrille, saufId?: string): string | null {
  if (!bornesValides(rect)) return 'Le cadre sort de la grille de 6 colonnes.'
  const autre = cadresQuiChevauchent(page, rect, saufId)[0]
  if (autre) return 'Deux cadres ne peuvent pas se chevaucher.'
  const coupe = blocsPartiellementDansRect(page, rect)[0]
  if (coupe) {
    return `Le cadre couperait « ${premiersMots(coupe.bloc, 26)} ».`
  }
  return null
}

export function dessinerCadre(page: PageGrille, rect: RectGrille): ResultatGrille {
  const raison = validerCadre(page, rect)
  if (raison) return refus(raison)
  const copie = cloner(page)
  copie.cadres.push({ id: nouvelIdCadreGrille(), ...rect })
  return { ok: true, page: copie }
}

export function creerCadrePourSelection(page: PageGrille, blocIds: readonly string[]): ResultatGrille {
  const choisis = page.blocs.filter((bloc) => blocIds.includes(bloc.id))
  if (choisis.length === 0) return refus('Sélectionnez d’abord un ou plusieurs Blocs.')
  const deja = choisis.find((bloc) => cadreDeBloc(page, bloc))
  if (deja) return refus('Un Bloc déjà encadré ne peut pas entrer dans un autre cadre.')
  const col = Math.min(...choisis.map((bloc) => bloc.col))
  const row = Math.min(...choisis.map((bloc) => bloc.row))
  const droite = Math.max(...choisis.map((bloc) => finColonne(rectDe(bloc))))
  const bas = Math.max(...choisis.map((bloc) => finLigne(rectDe(bloc))))
  return dessinerCadre(page, { col, span: droite - col + 1, row, rowSpan: bas - row + 1 })
}

export function deplacerCadreGrille(
  page: PageGrille,
  cadreId: string,
  col: number,
  row: number,
): ResultatGrille {
  const cadre = page.cadres.find((courant) => courant.id === cadreId)
  if (!cadre) return refus('Ce cadre n’existe plus.')
  const rect = { ...rectDeCadre(cadre), col, row }
  const raison = validerCadre(page, rect, cadreId)
  if (raison) return refus(raison)
  const copie = cloner(page)
  const cible = copie.cadres.find((courant) => courant.id === cadreId)!
  cible.col = rect.col
  cible.row = rect.row
  return { ok: true, page: copie }
}

export function redimensionnerCadreGrille(
  page: PageGrille,
  cadreId: string,
  rect: RectGrille,
): ResultatGrille {
  const raison = validerCadre(page, rect, cadreId)
  if (raison) return refus(raison)
  const copie = cloner(page)
  const cible = copie.cadres.find((courant) => courant.id === cadreId)
  if (!cible) return refus('Ce cadre n’existe plus.')
  cible.col = rect.col
  cible.span = rect.span
  cible.row = rect.row
  cible.rowSpan = rect.rowSpan
  return { ok: true, page: copie }
}

export function retirerCadreGrille(page: PageGrille, cadreId: string): PageGrille {
  return { ...page, cadres: page.cadres.filter((cadre) => cadre.id !== cadreId) }
}

/* -------------------------------------------------------------- blocs */

export function remplacerBlocGrille(page: PageGrille, bloc: CahierBloc): PageGrille {
  return {
    ...page,
    blocs: page.blocs.map((courant) =>
      courant.id === bloc.id ? { ...courant, bloc } : courant),
  }
}

export function retirerBlocGrille(page: PageGrille, blocId: string): PageGrille {
  return { ...page, blocs: page.blocs.filter((bloc) => bloc.id !== blocId) }
}

/** Le Bloc qui occupe une cellule, ou null. */
export function blocEnCellule(page: PageGrille, col: number, row: number): BlocGrille | null {
  return page.blocs.find((bloc) => {
    const rect = rectDe(bloc)
    return col >= rect.col && col <= finColonne(rect)
      && row >= rect.row && row <= finLigne(rect)
  }) ?? null
}

/** La portée libre sur une ligne à partir de `col`, arrêtée au prochain Bloc,
 * au bord de la grille, ou au bord du cadre qui contient la cellule. */
export function porteeLibre(page: PageGrille, col: number, row: number): number {
  if (blocEnCellule(page, col, row)) return 0
  const cadre = page.cadres.find((candidat) => {
    const rect = rectDeCadre(candidat)
    return col >= rect.col && col <= finColonne(rect)
      && row >= rect.row && row <= finLigne(rect)
  }) ?? null
  const limite = cadre ? finColonne(rectDeCadre(cadre)) : COLONNES_GRILLE
  let portee = 1
  while (col + portee <= limite) {
    const suivante = col + portee
    if (blocEnCellule(page, suivante, row)) break
    if (!cadre) {
      const cadreSuivant = page.cadres.find((candidat) => {
        const rect = rectDeCadre(candidat)
        return suivante >= rect.col && suivante <= finColonne(rect)
          && row >= rect.row && row <= finLigne(rect)
      })
      if (cadreSuivant) break
    }
    portee += 1
  }
  return portee
}

/** Ajoute un Bloc exactement dans un rectangle libre. Refuse un chevauchement
 * ou un cadre coupé ; ne pousse rien. */
export function ajouterBlocGrille(
  page: PageGrille,
  contenu: CahierBloc,
  rect: RectGrille,
): ResultatGrille {
  if (!bornesValides(rect)) return refus('La place demandée sort de la grille de 6 colonnes.')
  if (page.blocs.some((bloc) => chevauche(rect, rectDe(bloc)))) {
    return refus('Cette zone contient déjà un Bloc : choisissez une place libre.')
  }
  if (cadreCoupeRect(page, rect)) {
    return refus('Un Bloc doit être entièrement dans un cadre ou entièrement en dehors.')
  }
  const copie = cloner(page)
  copie.blocs.push({ id: contenu.id, bloc: contenu, ...rect })
  return { ok: true, page: copie }
}

/** Insère un Bloc de 6 colonnes à une frontière de ligne (1 = avant la
 * première ligne, nbLignes+1 = sous la dernière), en poussant le bas. */
export function insererBlocGrille(
  page: PageGrille,
  contenu: CahierBloc,
  frontiere: number,
): ResultatGrille {
  const limite = nbLignes(page) + 1
  const row = Math.max(1, Math.min(frontiere, limite))
  const traverseUnBloc = page.blocs.some((bloc) =>
    bloc.row < row && row < bloc.row + bloc.rowSpan)
  const traverseUnCadre = page.cadres.some((cadre) =>
    cadre.row < row && row < cadre.row + cadre.rowSpan)
  if (traverseUnBloc || traverseUnCadre) {
    return refus('Cette ligne traverse déjà un Bloc ou un cadre : choisissez une autre frontière.')
  }
  const copie = cloner(page)
  copie.blocs = copie.blocs.map((bloc) =>
    bloc.row >= row ? { ...bloc, row: bloc.row + 1 } : bloc)
  copie.cadres = copie.cadres.map((cadre) =>
    cadre.row >= row ? { ...cadre, row: cadre.row + 1 } : cadre)
  copie.blocs.push({ id: contenu.id, bloc: contenu, col: 1, span: COLONNES_GRILLE, row, rowSpan: 1 })
  return { ok: true, page: copie }
}

/* -------------------------------------------------------------- lecture */

export type UniteLecture =
  | { type: 'cadre'; cadre: CadreGrille; blocs: BlocGrille[] }
  | { type: 'bloc'; bloc: BlocGrille }

/** Les unités de lecture pour le téléphone : chaque cadre garde ses Blocs. */
export function unitesLecture(page: PageGrille): UniteLecture[] {
  const dansUnCadre = new Set<string>()
  const unites: UniteLecture[] = []
  for (const cadre of page.cadres) {
    const blocs = blocsDansCadre(page, cadre)
      .sort((a, b) => a.row - b.row || a.col - b.col)
    blocs.forEach((bloc) => dansUnCadre.add(bloc.id))
    unites.push({ type: 'cadre', cadre, blocs })
  }
  for (const bloc of page.blocs) {
    if (dansUnCadre.has(bloc.id)) continue
    unites.push({ type: 'bloc', bloc })
  }
  return unites.sort((a, b) => {
    const ra = a.type === 'cadre' ? a.cadre.row : a.bloc.row
    const rb = b.type === 'cadre' ? b.cadre.row : b.bloc.row
    if (ra !== rb) return ra - rb
    const ca = a.type === 'cadre' ? a.cadre.col : a.bloc.col
    const cb = b.type === 'cadre' ? b.cadre.col : b.bloc.col
    return ca - cb
  })
}

/* --------------------------------------------------------------- modèle */

export function modeleGrille(page: PageGrille): string[] {
  const lignes = [
    `Page « ${page.title} » — ${nbLignes(page)} ligne(s), ${page.blocs.length} bloc(s), ${page.cadres.length} cadre(s)`,
  ]
  const blocs = [...page.blocs].sort((a, b) => a.row - b.row || a.col - b.col)
  for (const bloc of blocs) {
    const cadre = cadreDeBloc(page, bloc)
    lignes.push(
      `Bloc ${bloc.bloc.kind} · col ${bloc.col}, span ${bloc.span}, ligne ${bloc.row}, lignes ${bloc.rowSpan}`
      + ` · ${premiersMots(bloc.bloc, 30)}${cadre ? ` · cadre ${cadre.id.slice(-4)}` : ''}`,
    )
  }
  const cadres = [...page.cadres].sort((a, b) => a.row - b.row || a.col - b.col)
  for (const cadre of cadres) {
    lignes.push(
      `Cadre ${cadre.id.slice(-4)} · col ${cadre.col}, span ${cadre.span}, ligne ${cadre.row}, lignes ${cadre.rowSpan}`
      + ` · ${blocsDansCadre(page, cadre).length} bloc(s)`,
    )
  }
  return lignes
}
