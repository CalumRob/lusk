/**
 * Les atomes de couleur acceptés (#1391, décision #1387, ADR-0055) : l'unique
 * module où vivent les teintes nommées de l'app.
 *
 * Familles de teinte × trois niveaux :
 * - *pâle* — 28 % de l'ancre sur le papier du cahier `#f5f2eb`, en OKLab
 *   (variante plate du round 1 ; elle remplace le lavis historique à 8 %,
 *   invisible sur le papier chaud) ;
 * - *moyenne* — l'ancre telle quelle (le jeton `line` d'aujourd'hui) ;
 * - *forte* — 62 % de l'ancre sur le fondé `#0C1B19`, en OKLab (la recette
 *   `strong` actuelle, inchangée).
 *
 * La famille neutre n'a pas de niveaux : ce sont les neutres éditoriaux
 * existants, plus le gris chaud `#cdccc7` (encre 17 % sur papier), centre par
 * défaut d'une divergente nouvelle, et le zéro clair historique des cartes.
 *
 * Les ancres reflètent `tokens.css` (miroir verrouillé par test, comme
 * `carte/couleurs.ts` l'était) ; le cycle partagé reste possédé par
 * `editorialPageRoles.ts`, lu ici sans dupliquer son hexadécimal.
 * `carte/couleurs.ts` et les échelles de Figure lisent ce module : aucun
 * nouveau hexadécimal dans les composants.
 */

import { NOMS_THEMES } from '@/fiche/onglets'
import type { Theme } from '@/payload/types'
import { COULEUR_CYCLE_PARTAGE } from '@/styles/editorialPageRoles'

/** Le papier du cahier, base du niveau pâle (`--editorial-paper`). */
const PAPIER_CAHIER = '#f5f2eb'
/** Le fondé des rampes, base du niveau forte (DESIGN.md §2). */
const FONCE_ATOMES = '#0C1B19'
/** Le centre par défaut d'une divergente (#1387 round 2) : encre 17 % sur papier. */
export const COULEUR_CENTRE_DEFAUT = '#cdccc7'
/** Le neutre clair à zéro historique des cartes divergentes. */
export const COULEUR_ZERO_CLAIR = '#F2F5F4'

/** Part de l'ancre dans le niveau pâle (variante plate 28 % du round 1). */
const PART_ATOME_PALE = 0.28
/** Part de l'ancre dans le niveau forte (la recette `strong` actuelle). */
const PART_ATOME_FORTE = 0.62

/* ------------------------------------------------------------ mélange OKLab */

interface Rgb { r: number; g: number; b: number }
interface Oklab { L: number; a: number; b: number }

function hexVersRgb(hex: string): Rgb {
  const propre = hex.replace(/^#/, '')
  const valeur = Number.parseInt(propre, 16)
  if (![3, 6].includes(propre.length) || Number.isNaN(valeur)) {
    throw new RangeError(`Couleur hexadécimale invalide : ${hex}`)
  }
  if (propre.length === 3) {
    return {
      r: Number.parseInt(propre[0] + propre[0], 16),
      g: Number.parseInt(propre[1] + propre[1], 16),
      b: Number.parseInt(propre[2] + propre[2], 16),
    }
  }
  return {
    r: (valeur >> 16) & 255,
    g: (valeur >> 8) & 255,
    b: valeur & 255,
  }
}

function versLineaire(c: number): number {
  return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4)
}

function depuisLineaire(c: number): number {
  const borne = Math.max(0, Math.min(1, c))
  return borne <= 0.0031308 ? 12.92 * borne : 1.055 * Math.pow(borne, 1 / 2.4) - 0.055
}

/** sRGB → OKLab (l'espace du `color-mix` des jetons). */
function rgbVersOklab({ r, g, b }: Rgb): Oklab {
  const rl = versLineaire(r / 255)
  const gl = versLineaire(g / 255)
  const bl = versLineaire(b / 255)
  let l = 0.4122214708 * rl + 0.5363325363 * gl + 0.0514459929 * bl
  let m = 0.2119034982 * rl + 0.6806995451 * gl + 0.1073969566 * bl
  let s = 0.0883024619 * rl + 0.2817188376 * gl + 0.6299787005 * bl
  l = Math.cbrt(l)
  m = Math.cbrt(m)
  s = Math.cbrt(s)
  return {
    L: 0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    a: 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
    b: 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
  }
}

/** OKLab → sRGB. */
function oklabVersRgb({ L, a, b }: Oklab): Rgb {
  let l = L + 0.3963377774 * a + 0.2158037573 * b
  let m = L - 0.1055613458 * a - 0.0638541728 * b
  let s = L - 0.0894841775 * a - 1.291485548 * b
  l = l * l * l
  m = m * m * m
  s = s * s * s
  return {
    r: depuisLineaire(4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s) * 255,
    g: depuisLineaire(-1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s) * 255,
    b: depuisLineaire(-0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s) * 255,
  }
}

function rgbVersHex({ r, g, b }: Rgb): string {
  const c = (x: number) => Math.max(0, Math.min(255, Math.round(x)))
  const valeur = (c(r) << 16) | (c(g) << 8) | c(b)
  return `#${valeur.toString(16).padStart(6, '0')}`
}

/** La recette de mélange des jetons : `color-mix(in oklab, ancre P%, base)`. */
export function melangerOklab(ancre: string, base: string, partAncre: number): string {
  const A = rgbVersOklab(hexVersRgb(ancre))
  const B = rgbVersOklab(hexVersRgb(base))
  return rgbVersHex(
    oklabVersRgb({
      L: A.L * partAncre + B.L * (1 - partAncre),
      a: A.a * partAncre + B.a * (1 - partAncre),
      b: A.b * partAncre + B.b * (1 - partAncre),
    }),
  )
}

/** Le niveau pâle d'une ancre : 28 % sur le papier du cahier, en OKLab. */
export function atomePale(ancre: string): string {
  return melangerOklab(ancre, PAPIER_CAHIER, PART_ATOME_PALE)
}

/** Le niveau forte d'une ancre : 62 % sur le fondé, en OKLab (recette inchangée). */
export function atomeForte(ancre: string): string {
  return melangerOklab(ancre, FONCE_ATOMES, PART_ATOME_FORTE)
}

/* --------------------------------------------------------------- les atomes */

/** Les ancres des six thèmes — miroir de `tokens.css` §2 (DESIGN.md §2). */
export const ANCRAGES_THEMES_ATOMES: Record<Theme, string> = {
  mobilite: '#6BA3B5',
  demographie: '#8E85C4',
  habitat: '#C98F6E',
  economie: '#D9A441',
  milieux: '#A99A5E',
  programmes: '#C46A8F',
}

/** L'ancre de la marque (`--brand-500`). */
export const ANCRE_MARQUE = '#57726F'
/** L'ancre corail / voiture (`--mode-car`). */
export const ANCRE_CORAIL_VOITURE = '#A94562'
/** L'ancre transit (`--mode-transit`). */
const ANCRE_TRANSIT = '#448FA6'
/** L'ancre vélo (`--mode-bike`). */
const ANCRE_VELO = '#2E6171'
/** L'ancre de la marge éditoriale (`--editorial-margin`). */
const ANCRE_MARGE = '#a44f51'

type NiveauAtome = 'pale' | 'moyenne' | 'forte' | 'neutre'

interface AtomeCouleur {
  id: string
  familleId: string
  niveau: NiveauAtome
  /** Le libellé technique porté par l'infobulle et `aria-label` (« Mobilité, pâle »). */
  ariaLabel: string
  value: string
}

interface FamilleAtomes {
  id: string
  label: string
  atomes: readonly AtomeCouleur[]
}

const LIBELLES_NIVEAUX: Record<Exclude<NiveauAtome, 'neutre'>, string> = {
  pale: 'pâle',
  moyenne: 'moyenne',
  forte: 'forte',
}

function familleTeintee(id: string, label: string, ancre: string): FamilleAtomes {
  const niveaux: Array<Exclude<NiveauAtome, 'neutre'>> = ['pale', 'moyenne', 'forte']
  const valeurs: Record<Exclude<NiveauAtome, 'neutre'>, string> = {
    pale: atomePale(ancre),
    moyenne: ancre,
    forte: atomeForte(ancre),
  }
  return {
    id,
    label,
    atomes: niveaux.map((niveau) => ({
      id: `${id}-${niveau}`,
      familleId: id,
      niveau,
      // Infobulle et nom accessible portent la valeur résolue (#1391 retour).
      ariaLabel: `${label}, ${LIBELLES_NIVEAUX[niveau]} — ${valeurs[niveau]}`,
      value: valeurs[niveau],
    })),
  }
}

function atomeNeutre(id: string, label: string, value: string): AtomeCouleur {
  return { id, familleId: 'neutres', niveau: 'neutre', ariaLabel: `${label} — ${value}`, value }
}

/**
 * Les familles acceptées, dans l'ordre du sélecteur : les six thèmes, la
 * marque, corail/voiture, transit, vélo, la marge éditoriale, le cycle
 * partagé, puis les neutres (les éditoriaux existants, le zéro clair des
 * cartes et le gris chaud du centre).
 */
export const FAMILLES_ATOMES: readonly FamilleAtomes[] = [
  familleTeintee('mobilite', NOMS_THEMES.mobilite, ANCRAGES_THEMES_ATOMES.mobilite),
  familleTeintee('demographie', NOMS_THEMES.demographie, ANCRAGES_THEMES_ATOMES.demographie),
  familleTeintee('habitat', NOMS_THEMES.habitat, ANCRAGES_THEMES_ATOMES.habitat),
  familleTeintee('economie', NOMS_THEMES.economie, ANCRAGES_THEMES_ATOMES.economie),
  familleTeintee('milieux', NOMS_THEMES.milieux, ANCRAGES_THEMES_ATOMES.milieux),
  familleTeintee('programmes', NOMS_THEMES.programmes, ANCRAGES_THEMES_ATOMES.programmes),
  familleTeintee('marque', 'Marque', ANCRE_MARQUE),
  familleTeintee('corail-voiture', 'Corail / voiture', ANCRE_CORAIL_VOITURE),
  familleTeintee('transit', 'Transit', ANCRE_TRANSIT),
  familleTeintee('velo', 'Vélo', ANCRE_VELO),
  familleTeintee('marge', 'Marge éditoriale', ANCRE_MARGE),
  familleTeintee('cycle-partage', 'Cycle partagé', COULEUR_CYCLE_PARTAGE),
  {
    id: 'neutres',
    label: 'Neutres',
    atomes: [
      atomeNeutre('neutres-papier', 'Papier', PAPIER_CAHIER),
      atomeNeutre('neutres-papier-profond', 'Papier profond', '#e6e1d7'),
      atomeNeutre('neutres-zero-clair', 'Zéro clair', COULEUR_ZERO_CLAIR),
      atomeNeutre('neutres-gris-chaud', 'Gris chaud', COULEUR_CENTRE_DEFAUT),
      atomeNeutre('neutres-attenue', 'Atténué', '#62706c'),
      atomeNeutre('neutres-encre', 'Encre', '#232a2a'),
    ],
  },
]

/**
 * Les familles offertes pour la couleur du repère des variantes rapides
 * (#1614) : la marque d'abord, puis les trois premiers thèmes, résolues
 * depuis `FAMILLES_ATOMES` — valeurs et libellés (`NOMS_THEMES`) compris,
 * jamais recopiés.
 */
export const FAMILLES_VARIANTES_MARQUE: readonly FamilleAtomes[] = (
  ['marque', 'mobilite', 'demographie', 'habitat'] as const
).flatMap((id) => {
  const famille = FAMILLES_ATOMES.find((f) => f.id === id)
  return famille ? [famille] : []
})

/** Tous les atomes acceptés, familles dans l'ordre du sélecteur. */
export const ATOMES: readonly AtomeCouleur[] = FAMILLES_ATOMES.flatMap((f) => f.atomes)

/** L'atome accepté portant cette valeur (insensible à la casse), ou rien. */

/** La valeur d'un atome nommé par famille et niveau, ou rien hors registre. */
export function valeurAtome(familleId: string, niveau: Exclude<NiveauAtome, 'neutre'>): string | undefined {
  return FAMILLES_ATOMES.find((f) => f.id === familleId)?.atomes.find((a) => a.niveau === niveau)?.value
}

/* --------------------------------------------------- ensembles catégoriels */

/** Un ensemble catégoriel accepté (#1387 §3) : hexadécimaux et ordre décidés. */
interface EnsembleCategoriel {
  id: string
  /** Le libellé technique du sélecteur, porté en `aria-label` (« Pâle alterné, 10 couleurs »). */
  ariaLabel: string
  colors: readonly string[]
}

/** Les cinq ensembles catégoriels acceptés, dans l'ordre du sélecteur. */
export const ENSEMBLES_CATEGORIELS: readonly EnsembleCategoriel[] = [
  {
    id: 'actuelle',
    ariaLabel: 'Actuelle, 12 couleurs',
    colors: [
      '#448FA6', '#D9A441', '#8E85C4', '#232A2A', '#C98F6E', '#2E6171',
      '#A94562', '#A99A5E', '#62706C', '#C46A8F', '#856c36', '#8c4c9e',
    ],
  },
  {
    id: 'pale8-alterne',
    ariaLabel: 'Pâle alterné, 8 couleurs',
    colors: ['#96c1c0', '#809db2', '#b4b4d4', '#a98fa6', '#d3acae', '#ae927d', '#bbb999', '#85a18a'],
  },
  {
    id: 'pale10-alterne',
    ariaLabel: 'Pâle alterné, 10 couleurs',
    colors: ['#93bebd', '#7d9eaf', '#a7b4d2', '#9e92b0', '#c8aabe', '#b28d8f', '#cdad9b', '#a49779', '#afb99a', '#81a18e'],
  },
  {
    id: 'pale-app8',
    ariaLabel: 'PaleApp, 8 couleurs',
    colors: ['#85b1be', '#e4c083', '#b0abd3', '#656967', '#dab199', '#73929a', '#c8828f', '#c3b88f'],
  },
  {
    id: 'pale-app12',
    ariaLabel: 'PaleApp, 12 couleurs',
    colors: [
      '#96bbc5', '#e6c894', '#bbb6d7', '#7a7d7a', '#debba6', '#86a0a6',
      '#d0939d', '#cac19d', '#a1a8a3', '#dda7b7', '#b6a686', '#bb96c2',
    ],
  },
]
