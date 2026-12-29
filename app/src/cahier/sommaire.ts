/**
 * Le sommaire d'un Cahier : une seule composition pour l'Atelier et le Cahier
 * de production (#1285/#1286).
 *
 * Les deux surfaces listent les mêmes Pages et la partie Sources, marquent
 * l'entrée ouverte et offrent ses deux voisines ; elles ne différaient que par
 * la provenance des entrées et par le numéro des Sources. Ce module possède les
 * entrées, la sélection, l'index et les voisines, et la numérotation à deux
 * chiffres ; chaque surface garde son libellé et son numéro de Sources.
 */

/** Une entrée du sommaire : une Page du Cahier, ou la partie Sources. */
export interface EntreeSommaire {
  /** L'identité stable de la Page (`page-…`) ou `sources` ; sert aussi d'ancre. */
  id: string
  numero: string
  label: string
  /** Seules les Pages se réordonnent ; les Sources restent en fin de Cahier. */
  page: boolean
  /** La première / la dernière Page (les Sources ne le sont jamais). */
  premiere: boolean
  derniere: boolean
  /**
   * La Règle de Page n'est pas Oui sur le territoire courant (#1631) : en
   * « Modifier » l'entrée reste, marquée ; en Aperçu la surface ne la fournit
   * même pas (`pagesPourFormat`). Jamais vrai sans territoire.
   */
  regleNonSatisfaite: boolean
  /**
   * La Page est encore en attente de l'Évaluation du Cahier (#1653) : elle
   * garde sa place et son numéro, marquée d'un repère léger de chargement.
   */
  enAttente: boolean
}

/** Une entrée brute fournie par la surface : `numero: null` rend `—` (Sources). */
export interface EntreeSommaireBrute {
  id: string
  label: string
  /** Rang 1-based de la Page, ou null pour la partie Sources. */
  numero: number | null
  page: boolean
  /** Voir `EntreeSommaire.regleNonSatisfaite` ; absent = satisfaite ou sans Règle. */
  regleNonSatisfaite?: boolean
  /** Voir `EntreeSommaire.enAttente` ; absent = fait réglé ou sans Règle. */
  enAttente?: boolean
}

/** Le sommaire résolu : entrées, sélection, rang et voisines. */
interface SommaireCahier {
  readonly entrees: readonly EntreeSommaire[]
  readonly selection: EntreeSommaire | null
  readonly index: number
  readonly precedente: EntreeSommaire | null
  readonly suivante: EntreeSommaire | null
}

/** Le rang affiché d'une Page, sur deux chiffres. */
export function numeroPage(numero: number): string {
  return String(numero).padStart(2, '0')
}

/**
 * Compose le sommaire. `selectionId` qui ne désigne plus rien retombe sur la
 * première entrée. `premiere`/`derniere` ne considèrent que les Pages : la
 * partie Sources ne peut jamais être déplacée.
 */
export function construireSommaire(
  entrees: readonly EntreeSommaireBrute[],
  selectionId: string,
): SommaireCahier {
  const pages = entrees.filter((entree) => entree.page)
  const premiere = pages[0]?.id
  const derniere = pages[pages.length - 1]?.id
  const resolues: EntreeSommaire[] = entrees.map((entree) => ({
    id: entree.id,
    label: entree.label,
    numero: entree.numero === null ? '—' : numeroPage(entree.numero),
    page: entree.page,
    premiere: entree.page && entree.id === premiere,
    derniere: entree.page && entree.id === derniere,
    regleNonSatisfaite: entree.page && entree.regleNonSatisfaite === true,
    enAttente: entree.page && entree.enAttente === true,
  }))
  const trouve = resolues.findIndex((entree) => entree.id === selectionId)
  const index = trouve >= 0 ? trouve : 0
  return {
    entrees: resolues,
    selection: resolues[index] ?? null,
    index: resolues.length > 0 ? index : -1,
    precedente: index > 0 ? resolues[index - 1]! : null,
    suivante: index >= 0 && index < resolues.length - 1 ? resolues[index + 1]! : null,
  }
}
