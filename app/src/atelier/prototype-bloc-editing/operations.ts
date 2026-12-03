/**
 * PROTOTYPE — jetable, branche `prototype/atelier-bloc-editing`. Jamais fusionné.
 *
 * Opérations propres au prototype d'édition des Blocs. Elles s'appuient sur les
 * fonctions pures réelles de `@/cahier/layout` et `@/cahier/deplacement` ; rien
 * ici ne change leur comportement. Seules les opérations que le modèle n'offre
 * pas encore — insérer un Bloc neuf à un endroit précis, encadrer un Bloc sans
 * rejoindre le cadre voisin — sont écrites ici, en mémoire.
 */

import {
  MAX_COLONNES, RATIOS_COLONNES, newCahierId, rangeeInitiale,
  type CahierBloc, type CahierPage, type CahierRangee,
} from '@/cahier/cahier'
import {
  blocsEnLecture, changerRepartition, deplacerBloc, localiserBloc, normaliserEncadres,
  remplacerRangee,
} from '@/cahier/layout'

export type Cote = 'haut' | 'bas' | 'gauche' | 'droite'

/* ------------------------------------------------------------ insertion */

export type CibleInsertion =
  | { type: 'avant-bloc'; blocId: string }
  | { type: 'apres-bloc'; blocId: string }
  | { type: 'gauche-bloc'; blocId: string }
  | { type: 'droite-bloc'; blocId: string }
  | { type: 'avant-rangee'; rangeeIndex: number }
  | { type: 'apres-rangee'; rangeeIndex: number }
  | { type: 'fin-page' }

function cloner(page: CahierPage): CahierPage {
  return {
    ...page,
    rangees: page.rangees.map((rangee) => ({
      ...rangee,
      colonnes: rangee.colonnes.map((colonne) => ({ ...colonne, blocs: [...colonne.blocs] })),
    })),
  }
}

function poidsEgaux(nbColonnes: number): readonly number[] {
  return RATIOS_COLONNES[nbColonnes]?.[0] ?? [1]
}

/** Insère un Bloc neuf avant/après un Bloc, à côté (nouvelle colonne), ou
 * avant/après une ligne entière (nouvelle ligne) ; le modèle reel ne connaît
 * que le déplacement, pas l'insertion d'un Bloc neuf. */
export function insererBloc(page: CahierPage, bloc: CahierBloc, cible: CibleInsertion): CahierPage {
  if (cible.type === 'fin-page') {
    return { ...page, rangees: [...page.rangees, rangeeInitiale([bloc])] }
  }
  if (cible.type === 'avant-rangee' || cible.type === 'apres-rangee') {
    const index = cible.rangeeIndex + (cible.type === 'apres-rangee' ? 1 : 0)
    if (index < 0 || index > page.rangees.length) return page
    const rangees = [...page.rangees]
    rangees.splice(index, 0, rangeeInitiale([bloc]))
    return { ...page, rangees }
  }

  const localisation = localiserBloc(page, cible.blocId)
  if (!localisation) return page
  const copie = cloner(page)
  const rangee = copie.rangees[localisation.rangeeIndex]!

  if (cible.type === 'avant-bloc' || cible.type === 'apres-bloc') {
    const colonne = rangee.colonnes[localisation.colonneIndex]!
    const index = localisation.blocIndex + (cible.type === 'apres-bloc' ? 1 : 0)
    colonne.blocs.splice(index, 0, bloc)
    return copie
  }

  if (rangee.colonnes.length >= MAX_COLONNES) return page
  const position = localisation.colonneIndex + (cible.type === 'droite-bloc' ? 1 : 0)
  const colonnes = [...rangee.colonnes]
  colonnes.splice(position, 0, { poids: 1, blocs: [bloc] })
  const ratio = poidsEgaux(colonnes.length)
  colonnes.forEach((colonne, index) => { colonne.poids = ratio[index]! })
  copie.rangees[localisation.rangeeIndex] = { ...rangee, colonnes }
  return copie
}

/* ------------------------------------------------------------ édition */

/** Remplace le contenu d'un Bloc (même identité, même place). */
export function remplacerBloc(page: CahierPage, bloc: CahierBloc): CahierPage {
  return {
    ...page,
    rangees: page.rangees.map((rangee) => ({
      ...rangee,
      colonnes: rangee.colonnes.map((colonne) => ({
        ...colonne,
        blocs: colonne.blocs.map((courant) => (courant.id === bloc.id ? bloc : courant)),
      })),
    })),
  }
}

/* ------------------------------------------------------------- retrait */

/** Retire un Bloc ; une colonne vidée disparaît, une ligne vidée aussi, et les
 * largeurs restantes repartent sur le ratio égal de leur nouveau nombre. */
export function retirerBloc(page: CahierPage, blocId: string): CahierPage {
  const localisation = localiserBloc(page, blocId)
  if (!localisation) return page
  const copie = cloner(page)
  const rangee = copie.rangees[localisation.rangeeIndex]!
  const colonne = rangee.colonnes[localisation.colonneIndex]!
  colonne.blocs.splice(localisation.blocIndex, 1)
  if (colonne.blocs.length > 0) {
    return { ...copie, rangees: normaliserEncadres(copie.rangees) }
  }
  const colonnes = rangee.colonnes.filter((_, index) => index !== localisation.colonneIndex)
  if (colonnes.length === 0) {
    return {
      ...copie,
      rangees: normaliserEncadres(copie.rangees.filter((_, index) => index !== localisation.rangeeIndex)),
    }
  }
  const ratio = poidsEgaux(colonnes.length)
  colonnes.forEach((courante, index) => { courante.poids = ratio[index]! })
  copie.rangees[localisation.rangeeIndex] = { ...rangee, colonnes }
  return { ...copie, rangees: normaliserEncadres(copie.rangees) }
}

/* ------------------------------------------------------------ placement */

export type CiblePlacement =
  | { type: 'bloc'; blocId: string; cote: Cote }

/** Place un Bloc existant au-dessus/en dessous d'un autre Bloc, ou à côté de
 * lui (ce qui crée une colonne). */
export function placerBloc(page: CahierPage, blocId: string, cible: CiblePlacement): CahierPage {
  if (cible.type !== 'bloc') return page
  const localisation = localiserBloc(page, cible.blocId)
  if (!localisation) return page
  const rangee = page.rangees[localisation.rangeeIndex]!
  if (cible.cote === 'haut' || cible.cote === 'bas') {
    return deplacerBloc(page, blocId, {
      type: 'colonne',
      rangeeId: rangee.id,
      colonneIndex: localisation.colonneIndex,
      index: localisation.blocIndex + (cible.cote === 'bas' ? 1 : 0),
    })
  }
  if (rangee.colonnes.length >= MAX_COLONNES) return page
  return deplacerBloc(page, blocId, {
    type: 'colonne-voisine',
    rangeeId: rangee.id,
    colonneIndex: localisation.colonneIndex,
    cote: cible.cote === 'gauche' ? 'gauche' : 'droite',
  })
}

export interface CiblePlacementDisponible {
  blocId: string
  cote: Cote
}

/** Toutes les destinations réelles d'un Bloc, sans celles qui ne changent rien. */
export function ciblesPlacement(page: CahierPage, blocId: string): CiblePlacementDisponible[] {
  const source = localiserBloc(page, blocId)
  if (!source) return []
  const cibles: CiblePlacementDisponible[] = []
  page.rangees.forEach((rangee, rangeeIndex) => {
    rangee.colonnes.forEach((colonne, colonneIndex) => {
      colonne.blocs.forEach((bloc, blocIndex) => {
        if (bloc.id === blocId) return
        const memeColonne = rangeeIndex === source.rangeeIndex && colonneIndex === source.colonneIndex
        if (!(memeColonne && blocIndex === source.blocIndex + 1)) {
          cibles.push({ blocId: bloc.id, cote: 'haut' })
        }
        if (!(memeColonne && blocIndex === source.blocIndex - 1)) {
          cibles.push({ blocId: bloc.id, cote: 'bas' })
        }
        if (rangee.colonnes.length < MAX_COLONNES) {
          cibles.push({ blocId: bloc.id, cote: 'gauche' })
          cibles.push({ blocId: bloc.id, cote: 'droite' })
        }
      })
    })
  })
  return cibles
}

/** Une cible de placement est-elle offerte ? (l'interface n'affiche que celles-ci) */
export function cibleDisponible(
  cibles: readonly CiblePlacementDisponible[],
  blocId: string,
  cote: Cote,
): boolean {
  return cibles.some((cible) => cible.blocId === blocId && cible.cote === cote)
}

/* ------------------------------------------------------------- largeurs */

export function ratiosRangee(rangee: CahierRangee): readonly (readonly number[])[] {
  return RATIOS_COLONNES[rangee.colonnes.length] ?? []
}

export function definirRepartition(
  page: CahierPage,
  rangeeId: string,
  poids: readonly number[],
): CahierPage {
  const index = page.rangees.findIndex((rangee) => rangee.id === rangeeId)
  if (index < 0) return page
  const rangee = page.rangees[index]!
  const suivante = changerRepartition(rangee, poids)
  if (suivante === rangee) return page
  return remplacerRangee(page, index, suivante)
}

/** Le ratio le plus proche d'une position de gouttière (0..1 sur la largeur
 * cumulée des colonnes avant la gouttière). */
export function ratioLePlusProche(
  rangee: CahierRangee,
  gouttiere: number,
  fraction: number,
): readonly number[] | null {
  let meilleur: readonly number[] | null = null
  let distance = Number.POSITIVE_INFINITY
  for (const ratio of ratiosRangee(rangee)) {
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

/** Passe au ratio précédent/suivant offert par la ligne (clavier). */
export function ratioVoisin(
  rangee: CahierRangee,
  delta: -1 | 1,
): readonly number[] | null {
  const ratios = ratiosRangee(rangee)
  if (ratios.length === 0) return null
  const courant = rangee.colonnes.map((colonne) => colonne.poids).join(',')
  const index = ratios.findIndex((ratio) => ratio.join(',') === courant)
  const prochain = (index + delta + ratios.length) % ratios.length
  return ratios[prochain] ?? null
}

/* --------------------------------------------------------------- cibles */

/** Le côté d'un Bloc que désigne un point, en ignorant les coins : les bandes
 * gauche/droite ne sont proposées que si une colonne peut encore naître. */
export function coteDepuisPosition(
  rect: { left: number; top: number; width: number; height: number },
  x: number,
  y: number,
  lateraux: boolean,
): Cote {
  if (rect.width <= 0 || rect.height <= 0) return 'haut'
  const fractionX = (x - rect.left) / rect.width
  if (lateraux && fractionX < 0.22) return 'gauche'
  if (lateraux && fractionX > 0.78) return 'droite'
  return (y - rect.top) / rect.height < 0.5 ? 'haut' : 'bas'
}

/* ------------------------------------------------------------ Encadrés */

/** Encadrer un Bloc démarre TOUJOURS un nouveau cadre, même quand la ligne est
 * déjà encadrée : deux cadres voisins restent donc distincts. L'Encadré du
 * modèle est porté par la ligne qui contient le Bloc. */
export function encadrerBloc(page: CahierPage, blocId: string): CahierPage {
  const localisation = localiserBloc(page, blocId)
  if (!localisation) return page
  const identite = newCahierId('encadre')
  const rangees = page.rangees.map((rangee, index) =>
    index === localisation.rangeeIndex ? { ...rangee, encadre: identite } : rangee)
  return { ...page, rangees: normaliserEncadres(rangees) }
}

/** Le cadre de la ligne directement au-dessus, quand « Joindre » a un sens. */
export function cadreAuDessus(page: CahierPage, blocId: string): string | null {
  const localisation = localiserBloc(page, blocId)
  if (!localisation || localisation.rangeeIndex === 0) return null
  const dessus = page.rangees[localisation.rangeeIndex - 1]?.encadre
  if (!dessus) return null
  const courante = page.rangees[localisation.rangeeIndex]!
  return courante.encadre === dessus ? null : dessus
}

/** Joindre la ligne du Bloc au cadre de la ligne directement au-dessus. */
export function joindreEncadreDessus(page: CahierPage, blocId: string): CahierPage {
  const dessus = cadreAuDessus(page, blocId)
  const localisation = localiserBloc(page, blocId)
  if (!dessus || !localisation) return page
  const rangees = page.rangees.map((rangee, index) =>
    index === localisation.rangeeIndex ? { ...rangee, encadre: dessus } : rangee)
  return { ...page, rangees: normaliserEncadres(rangees) }
}

/** Retirer le cadre de la ligne du Bloc (les cadres voisins restent séparés). */
export function retirerEncadreBloc(page: CahierPage, blocId: string): CahierPage {
  const localisation = localiserBloc(page, blocId)
  if (!localisation) return page
  const rangee = page.rangees[localisation.rangeeIndex]!
  if (rangee.encadre === undefined) return page
  const copie = { ...rangee }
  delete copie.encadre
  const rangees = page.rangees.map((courante, index) => index === localisation.rangeeIndex ? copie : courante)
  return { ...page, rangees: normaliserEncadres(rangees) }
}

export function estEncadre(page: CahierPage, blocId: string): boolean {
  const localisation = localiserBloc(page, blocId)
  return localisation ? page.rangees[localisation.rangeeIndex]!.encadre !== undefined : false
}

export interface GroupeRangees {
  encadre: string | null
  items: { rangee: CahierRangee; index: number }[]
}

/** Les lignes groupées par Encadré contigu, pour dessiner des cadres séparés. */
export function grouperRangees(page: CahierPage): GroupeRangees[] {
  const groupes: GroupeRangees[] = []
  page.rangees.forEach((rangee, index) => {
    const encadre = rangee.encadre ?? null
    const dernier = groupes[groupes.length - 1]
    if (encadre && dernier && dernier.encadre === encadre) {
      dernier.items.push({ rangee, index })
      return
    }
    groupes.push({ encadre, items: [{ rangee, index }] })
  })
  return groupes
}

/* --------------------------------------------------------------- libellés */

/** Les premiers mots d'un Bloc, pour la maquette de la variante C. */
export function premiersMots(bloc: CahierBloc, max = 46): string {
  if (bloc.kind === 'figure') return 'Figure : nuage de points'
  const texte = bloc.markdown
    .replace(/[#>*_`~-]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
  if (!texte) return 'Texte vide'
  return texte.length > max ? `${texte.slice(0, max - 1)}…` : texte
}

function raccourci(identite: string): string {
  return identite.replace(/^encadre-/, '').slice(0, 6)
}

/** Le modèle sous-jacent, en lignes lisibles pour le panneau du prototype. */
export function modeleTexte(page: CahierPage): string[] {
  const lignes = [
    `Page « ${page.title} » — ${page.rangees.length} rangée(s), ${blocsEnLecture(page).length} bloc(s)`,
  ]
  for (const groupe of grouperRangees(page)) {
    if (groupe.encadre) {
      const debut = groupe.items[0]!.index + 1
      const fin = groupe.items[groupe.items.length - 1]!.index + 1
      lignes.push(`┌ Encadré ${raccourci(groupe.encadre)} — R${debut}${fin > debut ? ` à R${fin}` : ''}`)
    }
    for (const { rangee, index } of groupe.items) {
      const poids = rangee.colonnes.map((colonne) => colonne.poids).join('/')
      lignes.push(`R${index + 1} · ${rangee.colonnes.length} col · poids ${poids}`)
      rangee.colonnes.forEach((colonne, colonneIndex) => {
        for (const bloc of colonne.blocs) {
          lignes.push(`  c${colonneIndex + 1} · ${bloc.kind} · ${premiersMots(bloc, 38)}`)
        }
      })
    }
    if (groupe.encadre) lignes.push('└ fin de l’Encadré')
  }
  if (page.rangees.length === 0) lignes.push('(Page vide)')
  return lignes
}
