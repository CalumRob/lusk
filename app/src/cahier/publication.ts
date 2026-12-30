/**
 * La publication dans le dépôt (#1279, ADR-0051 décision 10, ADR-0052).
 *
 * Un Cahier publié — ou un Modèle, quand son territoire est ouvert — vit en
 * JSON lisible dans la couche contenu de l'app, sous son identité de
 * contenu : le SHA-256 de sa forme canonique. La même loi sert le serveur
 * de développement (qui écrit le fichier), la validation au build et la
 * lecture (« Ouvrir dans l'Atelier »). Ce module est pur : aucun Vue, aucun
 * accès au système de fichiers ; le transport de lecture est injectable.
 *
 * La validation de schéma reste celle du Cahier (`parseCahier`, ADR-0052) :
 * ce module y ajoute les règles du dépôt — pas de Formule dans un Modèle,
 * jamais la forme de référence dans un fichier.
 */

import { isRecord } from '@/payload/semanticRows'
import { randomUuid } from '@/uuid'

import { CAHIER_SCHEMA_VERSION, parseCahier, type Cahier, type CahierTerritoire } from './cahier'
import { PUBLIE_IDENTITE_TEXT, PUBLIE_ILLISIBLE_TEXT, PUBLIE_INTROUVABLE_TEXT } from './content'

/* --------------------------------------------------- identité de contenu */

/**
 * La forme canonique d'une valeur : JSON aux clés d'objet triées, tableaux
 * dans leur ordre. Deux contenus égaux donnent la même chaîne, quel que
 * soit l'ordre dans lequel l'éditeur a écrit leurs clés.
 */
export function chaineCanonique(valeur: unknown): string {
  if (Array.isArray(valeur)) return `[${valeur.map(chaineCanonique).join(',')}]`
  if (isRecord(valeur)) {
    const morceaux: string[] = []
    for (const cle of Object.keys(valeur).sort()) {
      const sousValeur = valeur[cle]
      if (sousValeur !== undefined) morceaux.push(`${JSON.stringify(cle)}:${chaineCanonique(sousValeur)}`)
    }
    return `{${morceaux.join(',')}}`
  }
  return JSON.stringify(valeur) ?? 'null'
}

export function estIdentiteContenu(valeur: unknown): valeur is string {
  return typeof valeur === 'string' && /^[0-9a-f]{64}$/.test(valeur)
}

/** L'identité de contenu d'un Cahier : SHA-256 hexadécimal de sa forme canonique. */
export async function identiteContenu(cahier: Cahier): Promise<string> {
  const octets = new TextEncoder().encode(chaineCanonique(cahier))
  const digest = await globalThis.crypto.subtle.digest('SHA-256', octets)
  return [...new Uint8Array(digest)].map((octet) => octet.toString(16).padStart(2, '0')).join('')
}

/** L'URL servie du fichier publié portant cette identité. */
export function urlCahierPublie(identite: string): string {
  return `/cahiers/${identite}.json`
}

/* ------------------------------------------------------------ validation */

/** Un Modèle est un Cahier dont le territoire est laissé ouvert. */
export function estModele(cahier: Cahier): boolean {
  return !cahier.territoire
}

const CLES_FORMULE = new Set(['formula', 'formule'])

/**
 * Le chemin de la première liaison de Formule dans une valeur, ou null.
 * La grammaire actuelle des Figures ne peut pas en écrire, mais un fichier
 * du dépôt se relit dans la durée : un Modèle qui en porterait une est
 * refusé par son nom, jamais silencieusement.
 */
export function cheminFormule(valeur: unknown, chemin = ''): string | null {
  if (Array.isArray(valeur)) {
    for (const [index, entree] of valeur.entries()) {
      const trouve = cheminFormule(entree, `${chemin}[${index}]`)
      if (trouve) return trouve
    }
    return null
  }
  if (!isRecord(valeur)) return null
  for (const [cle, sousValeur] of Object.entries(valeur)) {
    const ici = chemin ? `${chemin}.${cle}` : cle
    if (CLES_FORMULE.has(cle.toLowerCase())) return ici
    const trouve = cheminFormule(sousValeur, ici)
    if (trouve) return trouve
  }
  return null
}

export type ResultatValidationPublication =
  | { ok: true; cahier: Cahier }
  | { ok: false; raison: 'formule-modele' | 'reference' | 'invalide'; detail: string }

/**
 * Valide un fichier du dépôt : le schéma du Cahier, plus les règles de
 * publication. `detail` nomme le chemin fautif, comme `parseCahier`.
 */
export function validerCahierPublie(valeur: unknown): ResultatValidationPublication {
  if (!isRecord(valeur)) return { ok: false, raison: 'invalide', detail: 'cahier' }
  const territoireOuvert = !('territoire' in valeur) || valeur.territoire === null
  if (territoireOuvert) {
    const formule = cheminFormule(valeur)
    if (formule) return { ok: false, raison: 'formule-modele', detail: formule }
  }
  const resultat = parseCahier(valeur)
  if (!resultat.ok) return { ok: false, raison: 'invalide', detail: resultat.detail }
  if (resultat.cahier.reference) return { ok: false, raison: 'reference', detail: 'reference' }
  return { ok: true, cahier: resultat.cahier }
}

/* ------------------------------------------- référence et matérialisation */

interface OptionsCopie {
  territoire?: CahierTerritoire | null
  nouvelId?: () => string
}

const nouvelIdCahier = (): string => `cahier-${randomUuid()}`

/**
 * La copie de référence d'un fichier publié : l'enveloppe seule — identité,
 * titre et territoire — sans aucune Page. Elle traverse le fragment et le
 * stockage de l'appareil comme n'importe quel Cahier.
 */
export function copieReferencePublie(publie: Cahier, identite: string, options: OptionsCopie = {}): Cahier {
  return {
    schemaVersion: CAHIER_SCHEMA_VERSION,
    id: options.nouvelId ? options.nouvelId() : nouvelIdCahier(),
    title: publie.title,
    pages: [],
    territoire: options.territoire !== undefined ? options.territoire : publie.territoire ?? null,
    reference: { identite },
  }
}

/**
 * La matérialisation d'une copie de référence, à sa première édition : le
 * contenu plein du fichier publié, sous un identité propre au lecteur, le
 * territoire de la référence en priorité.
 */
export function materialiserCopie(reference: Cahier, publie: Cahier, options: { nouvelId?: () => string } = {}): Cahier {
  const materiel: Cahier = {
    schemaVersion: CAHIER_SCHEMA_VERSION,
    id: options.nouvelId ? options.nouvelId() : nouvelIdCahier(),
    title: publie.title,
    pages: publie.pages,
    territoire: reference.territoire !== undefined ? reference.territoire : publie.territoire ?? null,
  }
  const comparaison = reference.comparaison ?? publie.comparaison
  if (comparaison !== undefined) materiel.comparaison = comparaison
  // La liste des Conditions et la Règle de Modèle du fichier publié (#1655) :
  // sans elles, la copie d’un lecteur perdrait ses filtres lettrés et
  // l’évaluation de la Règle du Modèle à sa première édition.
  if (publie.conditions !== undefined) materiel.conditions = publie.conditions
  if (publie.regle !== undefined) materiel.regle = publie.regle
  return materiel
}

/* --------------------------------------------------------------- lecture */

export interface ReponseCahierPublie {
  ok: boolean
  json(): Promise<unknown>
}

export type ChargeurCahierPublie = (url: string) => Promise<ReponseCahierPublie>

export type RaisonChargementPublie = 'introuvable' | 'illisible' | 'identite'

export type ResultatChargementPublie =
  | { ok: true; cahier: Cahier }
  | { ok: false; raison: RaisonChargementPublie }

/** Le texte lecteur d'une raison de chargement, l'unique correspondance. */
export function texteRaisonChargementPublie(raison: RaisonChargementPublie): string {
  return raison === 'introuvable' ? PUBLIE_INTROUVABLE_TEXT
    : raison === 'identite' ? PUBLIE_IDENTITE_TEXT
    : PUBLIE_ILLISIBLE_TEXT
}

/**
 * Relit un fichier publié par son identité et vérifie que son contenu la
 * porte bien : un fichier renommé ou altéré ne se présente jamais sous une
 * identité qui n'est pas la sienne.
 */
export async function chargerCahierPublie(
  identite: string,
  charger: ChargeurCahierPublie = (url) => fetch(url) as Promise<ReponseCahierPublie>,
): Promise<ResultatChargementPublie> {
  let reponse: ReponseCahierPublie
  try {
    reponse = await charger(urlCahierPublie(identite))
  } catch {
    return { ok: false, raison: 'introuvable' }
  }
  if (!reponse.ok) return { ok: false, raison: 'introuvable' }
  let brut: unknown
  try {
    brut = await reponse.json()
  } catch {
    return { ok: false, raison: 'illisible' }
  }
  const validation = validerCahierPublie(brut)
  if (!validation.ok) return { ok: false, raison: 'illisible' }
  if ((await identiteContenu(validation.cahier)) !== identite) return { ok: false, raison: 'identite' }
  return { ok: true, cahier: validation.cahier }
}
