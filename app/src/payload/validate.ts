/**
 * The app's half of validate_payload() — the pipeline's guard (compute.R)
 * mirrored in TypeScript. Raw JSON shapes in, typed structures out; contract
 * drift is a loud, typed error (PayloadError), never silent wrong figures.
 *
 * What the app validates (the shape contract, docs/architecture.md):
 * - territoires: unique, one row per territoire, real names, the EPCI ladder
 *   (commune → EPCI → département → région) — a commune carries its EPCI
 *   (SIREN), non-communes carry null
 * - indicateurs: ranks live in [0,1] or null (NA = no comparison group),
 *   value number|null (NA = non calculable), two ISO vintage dates, theme in
 *   the canonical set, no duplicate (territoire × key × detail) rows
 * - histoires: the story row per territoire, soldes numbers
 * - run-report: mode + ISO timestamp + per-source statuts
 * (#894: no apercu document anymore — the apercu.json projection is retired
 * source-only, the committed artifact deleted with #903, and the R-side
 * in-memory `apercu` table + apercu.parquet remain the producer contract)
 * - vintages: the shared source table, one row per dataset — two ISO dates or
 *   null (base roulante / pas encore mise en ligne), like vintage_date_*
 * - referential integrity: facts only cite known territoires, and their
 *   `type` matches the reference
 *
 * What the app does NOT validate (the pipeline's job, compute.R): key
 * multiplicity against the INDICATEURS_<theme> table and stamp equality
 * against the vintages table — the pipeline fails those before publishing.
 */

import type {
  NoeudTexteRiche,
  RaisonSaillance,
  RunReport,
  StatutRun,
  Territoire,
  TerritoireType,
  Theme,
  ThemeMetadata,
  FamilleFigure,
  Vintage,
  TerritoryMetadata,
} from './types'
import {
  CLES_HISTOIRES_PAR_THEME,
  FAMILLES_FIGURE,
  GROUPES_PAR_STORY,
  THEMES_CANONIQUES,
  TYPES_NOEUD_TEXTE_RICHE,
} from './types'

export type PayloadErrorKind = 'fetch' | 'validation'

/** The typed error for the UI's error state — a file that failed to load or to validate. */
export class PayloadError extends Error {
  readonly kind: PayloadErrorKind
  readonly file: string
  readonly status?: number

  constructor(kind: PayloadErrorKind, file: string, message: string, status?: number) {
    super(message)
    this.name = 'PayloadError'
    this.kind = kind
    this.file = file
    this.status = status
  }
}

type LigneBrute = Record<string, unknown>

const TYPES_TERRITOIRE: readonly TerritoireType[] = [
  'commune',
  'epci',
  'departement',
  'region',
]

const STATUTS_SOURCE: readonly StatutRun['status'][] = [
  'frais',
  'échec',
  'à traiter à la main',
]

const MODES_SOURCE: readonly StatutRun['mode'][] = ['cron', 'manuel']

const DATE_ISO = /^\d{4}-\d{2}-\d{2}$/

/** La raison de saillance attendue pour chaque story (le miroir R du registre). */
const RAISON_PAR_STORY: Record<string, RaisonSaillance> = {
  'trajectoire-demographique': 'defaut',
  'etat-energetique-du-parc': 'defaut',
  'ce-que-la-commune-abrite': 'defaut',
  'se-densifier-setaler-ou-sen-aller': 'defaut',
}

function estObjet(x: unknown): x is LigneBrute {
  return typeof x === 'object' && x !== null && !Array.isArray(x)
}

function estChaine(x: unknown): x is string {
  return typeof x === 'string'
}

function estChaineNonVide(x: unknown): x is string { return estChaine(x) && x.length > 0 }

function estNombre(x: unknown): x is number {
  return typeof x === 'number' && Number.isFinite(x)
}

function estUneDe<T extends string>(x: unknown, valeurs: readonly T[]): x is T {
  return typeof x === 'string' && (valeurs as readonly string[]).includes(x)
}

/**
 * Un rang ordinal directionnel (ADR-0015) : 1 = meilleur, un entier ≥ 1 — ou
 * null (NA = pas de groupe de comparaison à ce niveau). Une fraction (le
 * percentile retiré du payload) ou un rang ≤ 0 est une dérive du contrat.
 */
function estDateIso(x: unknown): x is string {
  if (!estChaine(x) || !DATE_ISO.test(x)) return false
  const [annee, mois, jour] = x.split('-').map(Number)
  const date = new Date(Date.UTC(annee, mois - 1, jour))
  return (
    date.getUTCFullYear() === annee &&
    date.getUTCMonth() === mois - 1 &&
    date.getUTCDate() === jour
  )
}

/** Nombre ou null — null = non calculable pour ce territoire. */
function erreur(fichier: string, ligne: number, detail: string): PayloadError {
  return new PayloadError(
    'validation',
    fichier,
    `Payload invalide (${fichier}, ligne ${ligne}) : ${detail}.`,
  )
}

function exiger(x: unknown, fichier: string, ligne: number, detail: string): asserts x {
  if (!x) throw erreur(fichier, ligne, detail)
}

/** The source-owned methodology contract: structured facts, not renderer literals. */
function validerMethodologieSource(brut: unknown, fichier: string): void {
  exiger(estObjet(brut), fichier, 0, '« source_records.methodology » doit être un objet')
  const methodology = brut as LigneBrute
  exiger(estChaineNonVide(methodology['title']), fichier, 0, '« source_records.methodology.title » doit être renseigné')
  exiger(estChaineNonVide(methodology['summary']), fichier, 0, '« source_records.methodology.summary » doit être renseigné')

  const validerFacteurs = (champ: 'factors' | 'fallbackFactors'): void => {
    const brutFacteurs = methodology[champ]
    exiger(Array.isArray(brutFacteurs) && brutFacteurs.length > 0, fichier, 0, `« source_records.methodology.${champ} » doit être un tableau non vide`)
    const cles = new Set<string>()
    for (const [index, facteurBrut] of (brutFacteurs as unknown[]).entries()) {
      exiger(estObjet(facteurBrut), fichier, 0, `« source_records.methodology.${champ}[${index}] » doit être un objet`)
      const facteur = facteurBrut as LigneBrute
      exiger(estChaineNonVide(facteur['key']), fichier, 0, `« source_records.methodology.${champ}[${index}].key » doit être renseignée`)
      exiger(!cles.has(facteur['key'] as string), fichier, 0, `« source_records.methodology.${champ} » ne doit pas répéter une clé`)
      cles.add(facteur['key'] as string)
      exiger(estChaineNonVide(facteur['label']), fichier, 0, `« source_records.methodology.${champ}[${index}].label » doit être renseigné`)
      exiger(estNombre(facteur['value']), fichier, 0, `« source_records.methodology.${champ}[${index}].value » doit être un nombre fini`)
      exiger(estChaineNonVide(facteur['unit']), fichier, 0, `« source_records.methodology.${champ}[${index}].unit » doit être renseignée`)
    }
  }

  validerFacteurs('factors')
  if (methodology['fallbackFactors'] !== undefined) validerFacteurs('fallbackFactors')
  const notes = methodology['notes']
  exiger(Array.isArray(notes) && notes.length > 0 && notes.every(estChaineNonVide), fichier, 0, '« source_records.methodology.notes » doit être un tableau non vide de chaînes')
}

function lireChaine(ligne: LigneBrute, champ: string, fichier: string, i: number): string {
  const valeur = ligne[champ]
  exiger(estChaine(valeur), fichier, i, `« ${champ} » doit être une chaîne`)
  return valeur
}

function lireType(ligne: LigneBrute, fichier: string, i: number): TerritoireType {
  const valeur = ligne['type']
  exiger(
    estUneDe(valeur, TYPES_TERRITOIRE),
    fichier,
    i,
    `« type » doit être commune | epci | departement | region, reçu « ${String(valeur)} »`,
  )
  return valeur
}

export function validerTerritoires(brut: unknown, fichier: string): Territoire[] {
  exiger(Array.isArray(brut), fichier, 0, 'la table de référence doit être un tableau')
  const lignes = brut as unknown[]
  const vus = new Set<string>()
  const porteClasseDensite = lignes.some(
    (ligne) => estObjet(ligne) && (
      ligne['classe_densite_code'] !== undefined ||
      ligne['classe_densite_libelle_insee'] !== undefined ||
      ligne['classe_densite_libelle_public'] !== undefined
    ),
  )
  // #1041 — transition explicite : une référence qui ne porte pas le littoral
  // garde exactement sa forme historique. Dès qu'UNE ligne le porte, toutes
  // les communes doivent être classées C/NC (aucun NC implicite).
  const porteLittoral = lignes.some(
    (ligne) => estObjet(ligne) && (
      ligne['littoral_code'] !== undefined ||
      ligne['littoral_classement_source'] !== undefined
    ),
  )

  const territoires = lignes.map((ligne, i) => {
    const ligneIndexee = i + 1
    exiger(estObjet(ligne), fichier, ligneIndexee, 'chaque ligne doit être un objet')

    const territoire = lireChaine(ligne, 'territoire', fichier, ligneIndexee)
    exiger(!vus.has(territoire), fichier, ligneIndexee, `territoire en double « ${territoire} »`)
    vus.add(territoire)

    const type = lireType(ligne, fichier, ligneIndexee)
    const nom = lireChaine(ligne, 'nom', fichier, ligneIndexee)
    exiger(nom.length > 0, fichier, ligneIndexee, 'un territoire sans nom')

    const departement = ligne['departement']
    exiger(
      departement === null || estChaine(departement),
      fichier,
      ligneIndexee,
      '« departement » doit être une chaîne ou null',
    )

    const epci = ligne['epci']
    exiger(epci === null || estChaine(epci), fichier, ligneIndexee, '« epci » doit être une chaîne ou null')

    // La colonne epci est le miroir de departement : une commune porte son
    // EPCI (SIREN) — sauf les trois îles sans EPCI (22016, 29083, 29155, fix
    // « Sans objet », issue #131) — et les EPCIs / départements / région
    // portent null. L'intégrité référentielle de l'échelle reste verrouillée
    // plus bas : un SIREN porté doit être un territoire EPCI de la référence.
    if (type !== 'commune') {
      exiger(epci === null, fichier, ligneIndexee, `« ${territoire} » (${type}) porte un EPCI`)
    }

    const parse: Territoire = { territoire, type, nom, departement, epci }

    if (porteClasseDensite) {
      const classeCode = ligne['classe_densite_code']
      const classeInsee = ligne['classe_densite_libelle_insee']
      const classePublic = ligne['classe_densite_libelle_public']
      if (type === 'commune') {
        exiger(estChaineNonVide(classeCode), fichier, ligneIndexee, '« classe_densite_code » doit être renseigné pour une commune')
        exiger(estChaineNonVide(classeInsee), fichier, ligneIndexee, '« classe_densite_libelle_insee » doit être renseigné pour une commune')
        exiger(estChaineNonVide(classePublic), fichier, ligneIndexee, '« classe_densite_libelle_public » doit être renseigné pour une commune')
      } else {
        exiger(classeCode === null, fichier, ligneIndexee, `« ${territoire} » (${type}) porte une classe de densité`)
        exiger(classeInsee === null, fichier, ligneIndexee, `« ${territoire} » (${type}) porte un libellé INSEE de densité`)
        exiger(classePublic === null, fichier, ligneIndexee, `« ${territoire} » (${type}) porte un libellé public de densité`)
      }
      parse.classe_densite_code = classeCode as string | null | undefined
      parse.classe_densite_libelle_insee = classeInsee as string | null | undefined
      parse.classe_densite_libelle_public = classePublic as string | null | undefined
    }

    if (porteLittoral) {
      const littoral = ligne['littoral_code']
      const classement = ligne['littoral_classement_source']
      if (type === 'commune') {
        exiger(littoral === 'C' || littoral === 'NC', fichier, ligneIndexee, '« littoral_code » doit être C ou NC pour une commune')
        if (littoral === 'C') {
          // Le domaine source (Mer/Estuaire, ou toute modalité future) est
          // porté par le registre SERVI ; la ligne exige seulement une valeur
          // non vide, l'appartenance est vérifiée contre ce registre.
          exiger(estChaineNonVide(classement), fichier, ligneIndexee, '« littoral_classement_source » doit être renseigné pour une commune littorale')
        } else {
          exiger(classement === null, fichier, ligneIndexee, `« ${territoire} » (commune non littorale) porte un classement source`)
        }
      } else {
        exiger(littoral === null, fichier, ligneIndexee, `« ${territoire} » (${type}) porte une classification littorale`)
        exiger(classement === null, fichier, ligneIndexee, `« ${territoire} » (${type}) porte un classement littoral`)
      }
      parse.littoral_code = littoral as 'C' | 'NC' | null | undefined
      parse.littoral_classement_source = classement as string | null | undefined
    }

    return parse
  })

  // Intégrité référentielle de l'échelle (compute.R 5bis) : chaque EPCI porté
  // par une commune est un territoire EPCI de la référence — sinon le
  // contexte switcher (commune → EPCI → département → région) casse.
  const epcis = new Set(
    territoires.filter((t) => t.type === 'epci').map((t) => t.territoire),
  )
  for (const t of territoires) {
    if (t.type === 'commune' && t.epci !== null && !epcis.has(t.epci)) {
      throw erreur(fichier, 0, `l'EPCI « ${t.epci} » de la commune « ${t.territoire} » est inconnu de la référence`)
    }
  }

  return territoires
}

/** Validate the shared territorial-reference registry and its provenance. */
export function validerTerritoiresMetadata(brut: unknown, fichier: string): TerritoryMetadata {
  exiger(estObjet(brut), fichier, 0, 'les métadonnées territoriales doivent être un objet')
  const meta = brut as LigneBrute
  exiger(meta['schema_version'] === '1', fichier, 0, '« schema_version » inconnue')
  exiger(estChaineNonVide(meta['territory_reference_label']), fichier, 0, '« territory_reference_label » doit être renseigné')
  exiger(estObjet(meta['density_classes']), fichier, 0, '« density_classes » doit être un objet')
  const classes = meta['density_classes'] as LigneBrute
  const entries = Object.entries(classes)
  exiger(entries.length === 7, fichier, 0, '« density_classes » doit publier exactement sept classes')
  exiger(
    entries.every(([key]) => /^[1-7]$/.test(key)) &&
      entries.every(([key, value]) => estObjet(value) && (value as LigneBrute)['code'] === key),
    fichier,
    0,
    '« density_classes » doit contenir exactement les codes 1 à 7',
  )
  const labelsPublics = new Set<string>()
  for (const [key, value] of entries) {
    exiger(estObjet(value), fichier, 0, `« density_classes.${key} » doit être un objet`)
    const classe = value as LigneBrute
    exiger(classe['code'] === key, fichier, 0, `« density_classes.${key}.code » doit égaler sa clé`)
    exiger(estChaineNonVide(classe['libelle_insee']), fichier, 0, `« density_classes.${key}.libelle_insee » doit être renseigné`)
    exiger(estChaineNonVide(classe['libelle_public']), fichier, 0, `« density_classes.${key}.libelle_public » doit être renseigné`)
    exiger(!labelsPublics.has(classe['libelle_public'] as string), fichier, 0, 'les libellés publics de densité ne doivent pas être en double')
    labelsPublics.add(classe['libelle_public'] as string)
  }

  exiger(estObjet(meta['source_records']), fichier, 0, '« source_records » doit être un objet')
  const sourceRecords = meta['source_records'] as LigneBrute
  for (const [id, value] of Object.entries(sourceRecords)) {
    exiger(estObjet(value), fichier, 0, `« source_records.${id} » doit être un objet`)
    const source = value as LigneBrute
    for (const champ of ['dataset', 'publisher', 'url', 'licence', 'vintage', 'freshness']) {
      exiger(estChaineNonVide(source[champ]), fichier, 0, `« source_records.${id}.${champ} » doit être renseigné`)
    }
    if (id === 'classe_densite_communale') {
      exiger(estChaine(source['sha256']) && /^[0-9a-f]{64}$/.test(source['sha256'] as string), fichier, 0, '« source_records.classe_densite_communale.sha256 » doit être une empreinte SHA-256')
    }
    if (id === 'classe_littorale_communale') {
      exiger(estChaine(source['sha256']) && /^[0-9a-f]{64}$/.test(source['sha256'] as string), fichier, 0, '« source_records.classe_littorale_communale.sha256 » doit être une empreinte SHA-256')
      exiger(estChaineNonVide(source['definition']), fichier, 0, '« source_records.classe_littorale_communale.definition » doit être renseigné')
      exiger(estChaineNonVide(source['coverage']), fichier, 0, '« source_records.classe_littorale_communale.coverage » doit être renseigné')
      // Le registre des modalités source est une donnée AMONT : l'app valide
      // sa forme (chaînes non vides, uniques, non vide) et s'y réfère pour
      // l'appartenance. Elle ne duplique jamais Mer/Estuaire.
      const classements = source['classements']
      exiger(
        Array.isArray(classements) &&
          classements.length > 0 &&
          classements.every((valeur) => estChaineNonVide(valeur)) &&
          new Set(classements as string[]).size === classements.length,
        fichier,
        0,
        '« source_records.classe_littorale_communale.classements » doit être une liste non vide de modalités uniques',
      )
    }
  }
  exiger(Object.keys(sourceRecords).includes('classe_densite_communale'), fichier, 0, 'la source classe_densite_communale doit être déclarée')

  return {
    schema_version: '1',
    source_records: sourceRecords as TerritoryMetadata['source_records'],
    territory_reference_label: meta['territory_reference_label'] as string,
    density_classes: classes as TerritoryMetadata['density_classes'],
  }
}

/** Cross-check published commune labels against the pipeline-owned registry. */
export function verifierClassesDensite(
  territoires: Territoire[],
  metadata: TerritoryMetadata | null | undefined,
  fichier = 'territoires.json',
): void {
  const communes = territoires.filter((territoire) => territoire.type === 'commune')
  const publie = communes.some((territoire) => territoire.classe_densite_code !== undefined)
  if (!publie) return
  exiger(metadata !== null && metadata !== undefined, fichier, 0, 'les métadonnées territoriales sont requises lorsque les classes de densité sont publiées')
  for (const territoire of communes) {
    const code = territoire.classe_densite_code
    const classe = code === null || code === undefined ? undefined : metadata.density_classes[code]
    exiger(classe !== undefined, fichier, 0, `classe de densité inconnue « ${String(code)} » pour « ${territoire.territoire} »`)
    exiger(territoire.classe_densite_libelle_insee === classe.libelle_insee, fichier, 0, `libellé INSEE incohérent pour « ${territoire.territoire} »`)
    exiger(territoire.classe_densite_libelle_public === classe.libelle_public, fichier, 0, `libellé public incohérent pour « ${territoire.territoire} »`)
  }
  for (const territoire of territoires.filter((territoire) => territoire.type !== 'commune')) {
    exiger(territoire.classe_densite_code === null, fichier, 0, `un territoire ${territoire.type} porte une classe de densité`)
  }
}

/**
 * #1041 — cross-file guard for the producer-owned littoral classification.
 * It is ALL or NOTHING: once any commune carries `littoral_code`, every
 * commune must be C or NC and every non-commune must be null. A missing
 * classification is never interpreted as NC here, and the provenance record
 * must exist in the shared territorial metadata.
 */
export function verifierClassificationLittorale(
  territoires: Territoire[],
  metadata: TerritoryMetadata | null | undefined,
  fichier = 'territoires.json',
): void {
  const publie = territoires.some(
    (territoire) => territoire.littoral_code !== undefined,
  )
  if (!publie) return
  exiger(
    metadata !== null && metadata !== undefined &&
      metadata.source_records['classe_littorale_communale'] !== undefined,
    fichier,
    0,
    'la source classe_littorale_communale est requise lorsque le littoral est publié',
  )
  const registre = metadata!.source_records['classe_littorale_communale']!.classements
  exiger(
    Array.isArray(registre) &&
      registre.length > 0 &&
      registre.every((valeur) => estChaineNonVide(valeur)) &&
      new Set(registre).size === registre.length,
    fichier,
    0,
    'le registre des classements littoraux servis doit être une liste non vide de modalités uniques',
  )
  const classements = new Set(registre as string[])
  for (const territoire of territoires) {
    if (territoire.type === 'commune') {
      exiger(
        territoire.littoral_code === 'C' || territoire.littoral_code === 'NC',
        fichier,
        0,
        `classification littorale manquante ou inconnue pour « ${territoire.territoire} »`,
      )
      if (territoire.littoral_code === 'C') {
        exiger(
          classements.has(territoire.littoral_classement_source as string),
          fichier,
          0,
          `classement littoral source incohérent pour « ${territoire.territoire} »`,
        )
      } else {
        exiger(
          territoire.littoral_classement_source === null,
          fichier,
          0,
          `la commune non littorale « ${territoire.territoire} » porte un classement source`,
        )
      }
    } else {
      exiger(
        territoire.littoral_code === null,
        fichier,
        0,
        `un territoire ${territoire.type} porte une classification littorale`,
      )
    }
  }
}

/** Un tableau de chaînes non vides, sans doublon — la forme des registres du contrat. */
function lireTableauChaines(ligne: LigneBrute, champ: string, fichier: string, i: number): string[] {
  const brut = ligne[champ]
  exiger(Array.isArray(brut), fichier, i, `« ${champ} » doit être un tableau`)
  const valeurs = brut as unknown[]
  const chaines = valeurs.map((v, j) => {
    exiger(
      estChaine(v) && (v as string).length > 0,
      fichier,
      i,
      `« ${champ} » : l'entrée ${j + 1} doit être une chaîne non vide`,
    )
    return v as string
  })
  exiger(
    new Set(chaines).size === chaines.length,
    fichier,
    i,
    `« ${champ} » : une entrée est en double`,
  )
  return chaines
}

/**
 * Un nœud du texte riche TYPÉ (parent #308) — la liste fermée
 * text | param | territoire | strong | link, jamais de HTML brut. Le
 * paramètre d'un nœud param doit être déclaré dans reading.params (le lien
 * résolu : la lecture ne cite que sa matière). Un lien ne peut pas en
 * contenir un autre.
 */
function validerNoeudTexteRiche(
  brut: unknown,
  fichier: string,
  params: string[],
  cleGroupe: string,
): NoeudTexteRiche {
  exiger(estObjet(brut), fichier, 0, `« ${cleGroupe} » : un nœud de texte riche doit être un objet`)
  const noeud = brut as LigneBrute
  const type = lireChaine(noeud, 'type', fichier, 0)
  exiger(
    estUneDe(type, TYPES_NOEUD_TEXTE_RICHE),
    fichier,
    0,
    `« ${cleGroupe} » : type de nœud « ${type} » hors contrat — attendu l'un de ${TYPES_NOEUD_TEXTE_RICHE.join(' | ')} (le HTML brut n'est pas un type de nœud)`,
  )
  if (type === 'text') {
    const content = lireChaine(noeud, 'content', fichier, 0)
    exiger(content.length > 0, fichier, 0, `« ${cleGroupe} » : un nœud text sans contenu`)
    exiger(
      !/[<>]/.test(content),
      fichier,
      0,
      `« ${cleGroupe} » : HTML brut interdit dans le contenu « ${content} »`,
    )
    return { type, content }
  }
  if (type === 'param') {
    const key = lireChaine(noeud, 'key', fichier, 0)
    exiger(
      params.includes(key),
      fichier,
      0,
      `« ${cleGroupe} » : le paramètre « ${key} » n'est pas déclaré dans reading.params`,
    )
    return { type, key }
  }
  if (type === 'territoire') return { type }
  // strong | link — des conteneurs à enfants non vides
  let href: string | undefined
  if (type === 'link') {
    const hrefBrut = noeud['href']
    exiger(
      estChaine(hrefBrut) && hrefBrut.length > 0,
      fichier,
      0,
      `« ${cleGroupe} » : un lien sans href`,
    )
    href = hrefBrut as string
  }
  exiger(Array.isArray(noeud['children']), fichier, 0, `« ${cleGroupe} » : un nœud ${type} sans enfants`)
  const enfants = noeud['children'] as unknown[]
  exiger(enfants.length > 0, fichier, 0, `« ${cleGroupe} » : un nœud ${type} sans enfants`)
  const children = enfants.map((enfant, j) => {
    if (estObjet(enfant) && (enfant as LigneBrute)['type'] === 'link') {
      throw erreur(fichier, 0, `« ${cleGroupe} » : un lien ne peut pas en contenir un autre (nœud ${type}, enfant ${j + 1})`)
    }
    return validerNoeudTexteRiche(enfant, fichier, params, cleGroupe)
  })
  if (type === 'link') return { type, href: href as string, children }
  return { type, children }
}

function validerTemplate(
  brut: unknown,
  fichier: string,
  params: string[],
  cleGroupe: string,
): NoeudTexteRiche[] {
  exiger(Array.isArray(brut), fichier, 0, `« ${cleGroupe} » : le template doit être un tableau`)
  const tableau = brut as unknown[]
  exiger(tableau.length > 0, fichier, 0, `« ${cleGroupe} » : le template de lecture est vide`)
  return tableau.map((noeud) => validerNoeudTexteRiche(noeud, fichier, params, cleGroupe))
}

/** The run report (CONTEXT.md §Run report) — null when absent. */
export function validerRapportRun(brut: unknown, fichier: string): RunReport | null {
  if (brut === null) return null
  exiger(estObjet(brut), fichier, 0, 'le rapport de run doit être un objet ou null')

  const mode = lireChaine(brut, 'mode', fichier, 0)
  const timestamp = lireChaine(brut, 'timestamp', fichier, 0)

  exiger(Array.isArray(brut['statuts']), fichier, 0, '« statuts » doit être un tableau')
  const statuts = (brut['statuts'] as unknown[]).map((ligne, i) => {
    const ligneIndexee = i + 1
    exiger(estObjet(ligne), fichier, ligneIndexee, 'chaque statut doit être un objet')
    const id = lireChaine(ligne, 'id', fichier, ligneIndexee)
    const modeSource = ligne['mode']
    const status = ligne['status']
    exiger(estUneDe(modeSource, MODES_SOURCE), fichier, ligneIndexee, `« mode » inconnu « ${String(modeSource)} »`)
    exiger(estUneDe(status, STATUTS_SOURCE), fichier, ligneIndexee, `« status » inconnu « ${String(status)} »`)
    return { id, mode: modeSource, status }
  })

  return { mode, timestamp, statuts }
}

/**
 * The shared vintage table (vintages.json) — one row per dataset of the run.
 * Optional (404 → null), like the run report: the story blocks read it to
 * cite THEIR datasets, but a payload without it still renders (no invented
 * sourcing — the source line simply doesn't show).
 */
export function validerVintages(brut: unknown, fichier: string): Vintage[] | null {
  if (brut === null) return null
  exiger(Array.isArray(brut), fichier, 0, 'la table des vintages doit être un tableau')
  return (brut as unknown[]).map((ligne, i) => {
    const ligneIndexee = i + 1
    exiger(estObjet(ligne), fichier, ligneIndexee, 'chaque vintage doit être un objet')
    const id = lireChaine(ligne, 'id', fichier, ligneIndexee)
    const source = lireChaine(ligne, 'source', fichier, ligneIndexee)
    const version = lireChaine(ligne, 'version', fichier, ligneIndexee)
    const licence = lireChaine(ligne, 'licence', fichier, ligneIndexee)
    const dateReference = ligne['date_reference']
    const datePublication = ligne['date_publication']
    // Les deux dates sont ISO ou null (date_publication null = pas encore
    // mise en ligne, date_reference null = base roulante) — le même traitement
    // que vintage_date_* des indicateurs (ADR-0009).
    exiger(
      dateReference === null || estDateIso(dateReference),
      fichier,
      ligneIndexee,
      '« date_reference » doit être une date ISO (AAAA-MM-JJ) ou null',
    )
    exiger(
      datePublication === null || estDateIso(datePublication),
      fichier,
      ligneIndexee,
      '« date_publication » doit être une date ISO (AAAA-MM-JJ) ou null',
    )
    return { id, source, version, licence, date_reference: dateReference, date_publication: datePublication }
  })
}

/**
 * The theme metadata file (theme_<theme>.json, issue #309) - the app's own
 * validator (the only one since #1374): subgroup order,
 * labels/framing, figure families, typed rich text, the resolved-histoire
 * linkage and the source-reference policy. Raw JSON in, typed ThemeMetadata
 * out; drift is a loud, typed PayloadError — never silent wrong figures.
 * Since #408, « programmes » is a canonical theme (the sixth): it publishes
 * its own theme_programmes.json with an EMPTY story registry — a theme may
 * hold categorical and numeric indicators and no lecture, none invented.
 */
export function validerThemeMetadata(
  brut: unknown,
  fichier: string,
  contexte: 'producteur' | 'navigateur' = 'producteur',
): ThemeMetadata {
  // #868 : deux contextes EXPLICITES, jamais d'inférence par champ absent.
  //  - 'producteur' (défaut) : canon producteur / artefact de récupération — STRICT :
  //    story_keys et la figure de sous-groupe sont requis, contrôle d'orphelins complet.
  //  - 'navigateur' : la projection servie (public/data/theme_*.json) — story_keys
  //    absent accepté (repli sur le portefeuille du thème pour l'appartenance) et
  //    figure absente acceptée (présentation app-owned, ficheGrammar.ts).
  //    Le reste (libellés d'indicateur et de sous-groupe, sources,
  //    source_records, pages, cadrages) reste requis ; le libellé du thème
  //    n'est pas requis — l'app ne le lit pas (NOMS_THEMES, #1292).
  const navigateur = contexte === 'navigateur'
  exiger(estObjet(brut), fichier, 0, 'le fichier theme_<theme>.json doit être un objet JSON, jamais un tableau')
  const meta = brut as LigneBrute

  // 1. le thème — présent et canonique (les SIX thèmes, #408 : Programmes et
  //    subventions est le sixième, il publie SON theme_programmes.json)
  const theme = lireChaine(meta, 'theme', fichier, 0)
  exiger(
    estUneDe(theme, THEMES_CANONIQUES),
    fichier,
    0,
    `thème inconnu « ${theme} » — attendu l'un de ${THEMES_CANONIQUES.join(' | ')}`,
  )

  // 2. les clés d'indicateurs — le registre du thème
  const indicator_keys = lireTableauChaines(meta, 'indicator_keys', fichier, 0)
  exiger(indicator_keys.length > 0, fichier, 0, '« indicator_keys » : la liste des clés d\u2019indicateurs est vide')

  // 3. les story_keys — le registre des histoires, avec la règle
  //    d'herméticité (ADR-0020) : un thème ne peut lier que SES histoires.
  //    #408 : la liste peut être VIDE — Programmes et subventions porte des
  //    indicateurs catégoriels et numériques et AUCUNE lecture ; jamais une
  //    lecture inventée pour remplir le registre. Une story DÉCLARÉE, elle,
  //    obéit aux mêmes règles que partout ailleurs.
  //    #868 : contexte producteur — le registre story_keys est OBLIGATOIRE (un canon
  //    sans registre est une dérive, jamais un « mode navigateur » deviné). Contexte
  //    navigateur — la projection servie ne le porte plus : repli sur le portefeuille
  //    du thème pour la règle d'appartenance ; le contrôle d'orphelins ne porte que
  //    sur le registre déclaré.
  const storyPresent = meta['story_keys'] !== undefined
  if (!storyPresent && !navigateur) {
    throw erreur(fichier, 0, '« story_keys » : la liste des histoires est absente')
  }
  const story_declarees = !storyPresent
    ? []
    : lireTableauChaines(meta, 'story_keys', fichier, 0)
  // #868 : distinguer ABSENT (projection navigateur : repli portefeuille pour la règle
  // d'appartenance) et VIDE EXPLICITE [] — un registre vide déclaré ne s'étend JAMAIS au
  // portefeuille : toute lecture encore déclarée est alors orpheline et refusée.
  const story_keys = !storyPresent && navigateur ? [...CLES_HISTOIRES_PAR_THEME[theme]] : story_declarees
  const portees = CLES_HISTOIRES_PAR_THEME[theme]
  const autres = new Set(
    (Object.keys(CLES_HISTOIRES_PAR_THEME) as Theme[])
      .filter((t) => t !== theme)
      .flatMap((t) => CLES_HISTOIRES_PAR_THEME[t]),
  )
  for (const cle of story_keys) {
    if (!portees.includes(cle)) {
      if (autres.has(cle)) {
        throw erreur(fichier, 0, `référence cross-thème : la story « ${cle} » appartient à un AUTRE thème — l'herméticité (ADR-0020) interdit toute référence cross-thème`)
      }
      throw erreur(fichier, 0, `la story « ${cle} » est inconnue du contrat`)
    }
  }

  // 4. les sources de référence — la politique : chaque indicateur déclare la
  //    source de son composant signature ; la carte déclare EXACTEMENT les
  //    indicateurs du registre (le « Reference source » de CONTEXT.md)
  const sourcesBrut = meta['sources']
  exiger(estObjet(sourcesBrut), fichier, 0, '« sources » doit être un objet — la carte des sources de référence')
  const sources = sourcesBrut as LigneBrute
  const clesSources = Object.keys(sources)
  for (const cle of clesSources) {
    exiger(
      estChaine(sources[cle]) && (sources[cle] as string).length > 0,
      fichier,
      0,
      `« sources » : la source de « ${cle} » doit être une chaîne non vide`,
    )
  }
  const manquantes = indicator_keys.filter((cle) => !clesSources.includes(cle))
  const fantomes = clesSources.filter((cle) => !indicator_keys.includes(cle))
  exiger(
    manquantes.length === 0 && fantomes.length === 0,
    fichier,
    0,
    `« sources » : la carte des sources doit déclarer EXACTEMENT les indicateurs du registre — sans source : ${manquantes.join(', ')} ; non déclarés : ${fantomes.join(', ')}`,
  )

  // 4bis. les libellés d'indicateurs (issue #318) — la carte du vocabulaire
  //      payload-owned : EXACTEMENT indicator_keys (la bijection, comme les
  //      sources), chaque valeur un libellé français non vide. C'est le seul
  //      vocabulaire que la fiche et la carte rendent — jamais une clé brute.
  const indicator_labels = lireCarteChaines(meta, 'indicator_labels', fichier)
  const sansLibelle = indicator_keys.filter((cle) => !(cle in indicator_labels))
  const fantomesLibelle = Object.keys(indicator_labels).filter(
    (cle) => !indicator_keys.includes(cle),
  )
  exiger(
    sansLibelle.length === 0 && fantomesLibelle.length === 0,
    fichier,
    0,
    `« indicator_labels » : la carte des libellés doit déclarer EXACTEMENT les indicateurs du registre — sans libellé : ${sansLibelle.join(', ')} ; non déclarés : ${fantomesLibelle.join(', ')}`,
  )

  // 4ter. les libellés de détail (issue #318) — la carte détail → libellé des
  //      clés multi-détails : chaque clé déclarée appartient au registre
  //      indicator_keys, chaque libellé est une chaîne non vide. La COUVERTURE
  //      bidirectionnelle contre les faits publiés est la garde
  //      verifierPariteLibelles (le loader) — le fichier, lui, reste
  //      auto-contenu comme sources.
  const detailLabelsBrut = meta['detail_labels']
  exiger(
    estObjet(detailLabelsBrut),
    fichier,
    0,
    '« detail_labels » doit être un objet — la carte des libellés de détail',
  )
  const detail_labels: Record<string, Record<string, string>> = {}
  for (const [cle, valeur] of Object.entries(detailLabelsBrut as LigneBrute)) {
    exiger(
      indicator_keys.includes(cle),
      fichier,
      0,
      `« detail_labels » : clé « ${cle} » hors du registre indicator_keys`,
    )
    exiger(
      estObjet(valeur),
      fichier,
      0,
      `« detail_labels » : « ${cle} » doit être un objet (détail → libellé)`,
    )
    const details = valeur as LigneBrute
    exiger(
      Object.keys(details).length > 0,
      fichier,
      0,
      `« detail_labels » : « ${cle} » : la carte des détails est vide`,
    )
    for (const [detail, libelle] of Object.entries(details)) {
      exiger(
        estChaine(libelle) && (libelle as string).length > 0,
        fichier,
        0,
        `« detail_labels » : le libellé du détail « ${detail} » de « ${cle} » doit être une chaîne non vide`,
      )
    }
    detail_labels[cle] = details as Record<string, string>
  }

  // 5. les sous-groupes — l'ordre de la fiche (le premier est le premier
  //    rendu) ; chaque sous-groupe porte ses indicateurs et sa figure. La
  //    lecture est optionnelle : un slot indicateur-only reste silencieux,
  //    jamais une histoire inventée (#370).
  const subgroupsBrut = meta['subgroups']
  exiger(Array.isArray(subgroupsBrut) && subgroupsBrut.length > 0, fichier, 0, '« subgroups » doit être un tableau non vide')
  const clesGroupes = new Set<string>()
  const indicateursGroupes = new Map<string, number>()
  const histoiresGroupes = new Map<string, number>()
  // L'union des paramètres de lecture DÉCLARÉS, dans l'ordre de première
  // déclaration — la base de la carte param_labels (#318).
  const paramsUniques: string[] = []

  const subgroups = (subgroupsBrut as unknown[]).map((g, i) => {
    const ligneIndexee = i + 1
    exiger(estObjet(g), fichier, ligneIndexee, 'chaque sous-groupe doit être un objet')
    const groupe = g as LigneBrute

    const cle = lireChaine(groupe, 'key', fichier, ligneIndexee)
    exiger(!clesGroupes.has(cle), fichier, ligneIndexee, `clé de sous-groupe en double « ${cle} »`)
    clesGroupes.add(cle)

    const libelle = lireChaine(groupe, 'label', fichier, ligneIndexee)
    exiger(libelle.length > 0, fichier, ligneIndexee, `« ${cle} » : le label est absent ou vide`)
    const framing = lireChaine(groupe, 'framing', fichier, ligneIndexee)
    exiger(framing.length > 0, fichier, ligneIndexee, `« ${cle} » : le cadrage (framing) est absent ou vide`)

    const indicators = lireTableauChaines(groupe, 'indicators', fichier, ligneIndexee)
    exiger(indicators.length > 0, fichier, ligneIndexee, `« ${cle} » : la liste des indicateurs est vide`)
    for (const ind of indicators) {
      exiger(
        indicator_keys.includes(ind),
        fichier,
        ligneIndexee,
        `« ${cle} » : indicateur « ${ind} » hors du registre indicator_keys`,
      )
      indicateursGroupes.set(ind, (indicateursGroupes.get(ind) ?? 0) + 1)
    }

    // la figure — une famille du contrat, un indicateur que le sous-groupe
    // possède (la figure rend la matière du sous-groupe, jamais une autre).
    // #868 : requise dans le canon producteur ; la projection navigateur ne la
    // porte plus (présentation app-owned, ficheGrammar.ts).
    const figureBrut = groupe['figure']
    let family: string | undefined
    let indicateurFigure: string | undefined
    if (navigateur && figureBrut === undefined) {
      family = undefined
      indicateurFigure = undefined
    } else {
      exiger(estObjet(figureBrut), fichier, ligneIndexee, `« ${cle} » : la figure est absente ou non-objet`)
      const figure = figureBrut as LigneBrute
      family = lireChaine(figure, 'family', fichier, ligneIndexee)
      exiger(
        estUneDe(family, FAMILLES_FIGURE),
        fichier,
        ligneIndexee,
        `« ${cle} » : la famille de figure « ${family} » est hors contrat — attendue l'une de ${FAMILLES_FIGURE.join(' | ')}`,
      )
      indicateurFigure = lireChaine(figure, 'indicator', fichier, ligneIndexee)
      exiger(
        indicators.includes(indicateurFigure),
        fichier,
        ligneIndexee,
        `« ${cle} » : la figure doit rendre un indicateur que le sous-groupe possède`,
      )
    }
    const figureValeur = family !== undefined && indicateurFigure !== undefined
      ? { family, indicator: indicateurFigure }
      : undefined

    // la lecture résolue — le lien explicite vers l'histoire du sous-groupe
    // (parent #308 : l'app n'infère jamais la relation depuis les noms). Un
    // sous-groupe sans lecture est valide : il ne lie aucune story et ne
    // déclare aucun paramètre/template.
    const readingBrut = groupe['reading']
    if (readingBrut === undefined || readingBrut === null) {
      return {
        key: cle,
        label: libelle,
        framing,
        indicators,
        ...(figureValeur ? { figure: figureValeur } : {}),
      }
    }
    exiger(estObjet(readingBrut), fichier, ligneIndexee, `« ${cle} » : la lecture (reading) est absente ou non-objet`)
    const reading = readingBrut as LigneBrute
    const story_key = lireChaine(reading, 'story_key', fichier, ligneIndexee)
    exiger(
      story_keys.includes(story_key),
      fichier,
      ligneIndexee,
      `« ${cle} » : lien d'histoire inconnu « ${story_key} » — la story doit être déclarée dans story_keys`,
    )
    histoiresGroupes.set(story_key, (histoiresGroupes.get(story_key) ?? 0) + 1)

    // les paramètres de lecture — les valeurs d'histoire que le template peut
    // lire (le lien résolu : la matière de la lecture, jamais inventée)
    const params = reading['params'] === undefined
      ? []
      : lireTableauChaines(reading, 'params', fichier, ligneIndexee)
    for (const p of params) {
      if (!paramsUniques.includes(p)) paramsUniques.push(p)
    }

    // le template — le texte riche TYPÉ
    const template = validerTemplate(reading['template'], fichier, params, cle)
    const readingFigureBrut = reading['figure']
    let readingFigure: { family: FamilleFigure; indicator: string } | undefined
    if (readingFigureBrut !== undefined) {
      exiger(estObjet(readingFigureBrut), fichier, ligneIndexee, `« ${cle} » : reading.figure doit être un objet`)
      const rf = readingFigureBrut as LigneBrute
      const rfFamily = lireChaine(rf, 'family', fichier, ligneIndexee)
      exiger(estUneDe(rfFamily, FAMILLES_FIGURE), fichier, ligneIndexee, `« ${cle} » : famille de reading.figure inconnue`)
      const rfIndicator = lireChaine(rf, 'indicator', fichier, ligneIndexee)
      exiger(params.includes(rfIndicator), fichier, ligneIndexee, `« ${cle} » : reading.figure doit rendre un paramètre déclaré`)
      readingFigure = { family: rfFamily as FamilleFigure, indicator: rfIndicator }
    }

    return {
      key: cle,
      label: libelle,
      framing,
      indicators,
      ...(figureValeur ? { figure: figureValeur } : {}),
      reading: { story_key, params, template, ...(readingFigure ? { figure: readingFigure } : {}) },
    }
  })

  // 6. la bijection sous-groupes ↔ registres : chaque indicateur vit dans
  //    EXACTEMENT un sous-groupe, chaque histoire est lue par EXACTEMENT un
  //    sous-groupe — rien d'orphelin, rien de partagé (l'identité (territoire ×
  //    groupe) unique du parent #308). L'exception des candidats de saillance
  //    (ADR-0002) a disparu avec le pool Mobilité (#1048 slice 3) : toute story
  //    déclarée sans sous-groupe qui la lit est désormais orpheline.
  const orphelinsInd = indicator_keys.filter((cle) => !indicateursGroupes.has(cle))
  exiger(
    orphelinsInd.length === 0,
    fichier,
    0,
    `indicateur(s) orphelin(s) — déclaré(s) au registre sans sous-groupe : ${orphelinsInd.join(', ')}`,
  )
  const partagesInd = [...indicateursGroupes.entries()].filter(([, n]) => n > 1).map(([cle]) => cle)
  exiger(partagesInd.length === 0, fichier, 0, `indicateur(s) dans plusieurs sous-groupes : ${partagesInd.join(', ')}`)
  // #868 : le contrôle d'orphelins ne porte que sur le registre explicitement
  // déclaré (story_declarees) — absent de la projection navigateur, il est vide.
  const nonLiees = story_declarees.filter((cle) => !histoiresGroupes.has(cle))
  const illegitimes = nonLiees.filter((cle) => {
    const groupe = GROUPES_PAR_STORY[theme]?.[cle]
    if (groupe === undefined) return true
    if (RAISON_PAR_STORY[cle] === 'defaut') return true
    return !clesGroupes.has(groupe)
  })
  exiger(
    illegitimes.length === 0,
    fichier,
    0,
    `histoire(s) orpheline(s) — déclarée(s) au registre sans sous-groupe qui la lit, sans être candidate de saillance déclarée (ADR-0002) : ${illegitimes.join(', ')}`,
  )
  const partageesHist = [...histoiresGroupes.entries()].filter(([, n]) => n > 1).map(([cle]) => cle)
  exiger(partageesHist.length === 0, fichier, 0, `histoire(s) lue(s) par plusieurs sous-groupes : ${partageesHist.join(', ')}`)

  // 6bis. les libellés des paramètres de lecture (issue #318) — la carte du
  //      vocabulaire des reading.params : EXACTEMENT l'union des paramètres
  //      déclarés (la bijection, comme indicator_labels), chaque valeur un
  //      libellé français non vide. La carte lit ces libellés pour les
  //      couches de scalaires de Story — jamais le nom brut d'un champ.
  const param_labels = lireCarteChaines(meta, 'param_labels', fichier)
  const sansParam = paramsUniques.filter((p) => !(p in param_labels))
  const fantomesParam = Object.keys(param_labels).filter(
    (p) => !paramsUniques.includes(p),
  )
  exiger(
    sansParam.length === 0 && fantomesParam.length === 0,
    fichier,
    0,
    `« param_labels » : la carte des libellés de paramètres doit déclarer EXACTEMENT les reading.params — sans libellé : ${sansParam.join(', ')} ; non déclarés : ${fantomesParam.join(', ')}`,
  )

  // 6ter. les libellés des classifications (issue #362) — la 4e carte, les
  //      VALEURS de lecture (les quadrants/lectures du pipeline), pas les
  //      paramètres : une lecture qui référence `classification` SANS carte
  //      rendrait la clé brute (attire-meurt) dans le texte français — rejetée.
  //      Présente, la carte doit être NON VIDE de chaînes non vides (la
  //      discipline #318). L'ensemble des clés est piloté par les données (les
  //      valeurs publiées) — la parité complète est la garde de chargement
  //      verifierPariteLibelles, jamais une contrainte de bijection ici.
  const referenceClassification = paramsUniques.includes('classification')
  const classificationLabelsBrut = meta['classification_labels']
  if (referenceClassification) {
    exiger(
      estObjet(classificationLabelsBrut),
      fichier,
      0,
      '« classification_labels » : la carte des libellés de classification est REQUISE dès qu\u2019un reading.params référence « classification » — jamais une clé brute dans le texte',
    )
  }
  let classification_labels: Record<string, string> | undefined
  if (classificationLabelsBrut !== undefined) {
    classification_labels = lireCarteChaines(meta, 'classification_labels', fichier)
    exiger(
      Object.keys(classification_labels).length > 0,
      fichier,
      0,
      '« classification_labels » : la carte des libellés de classification est vide',
    )
  }

  let indicator_caveats: ThemeMetadata['indicator_caveats']
  let map_layers: ThemeMetadata['map_layers']
  if (meta['indicator_caveats'] !== undefined) {
    exiger(estObjet(meta['indicator_caveats']), fichier, 0, '« indicator_caveats » doit être un objet')
    const caveats = meta['indicator_caveats'] as LigneBrute
    for (const [key, value] of Object.entries(caveats)) {
      exiger(indicator_keys.includes(key), fichier, 0, `« indicator_caveats » référence un indicateur inconnu « ${key} »`)
      exiger(estChaineNonVide(value), fichier, 0, `« indicator_caveats.${key} » doit être renseigné`)
    }
    indicator_caveats = caveats as Record<string, string>
  }
  if (meta['map_layers'] !== undefined) {
    exiger(estObjet(meta['map_layers']), fichier, 0, '« map_layers » doit être un objet')
    const declarations = meta['map_layers'] as LigneBrute
    for (const [key, eligible] of Object.entries(declarations)) {
      exiger(indicator_keys.includes(key), fichier, 0, `« map_layers » référence un indicateur inconnu « ${key} »`)
      exiger(typeof eligible === 'boolean', fichier, 0, `« map_layers.${key} » doit être booléen`)
    }
    map_layers = declarations as Record<string, boolean>
  }
  if (meta['source_records'] !== undefined) {
    exiger(estObjet(meta['source_records']), fichier, 0, '« source_records » doit être un objet')
    for (const record of Object.values(meta['source_records'] as LigneBrute)) {
      if (estObjet(record) && record['methodology'] !== undefined) {
        validerMethodologieSource(record['methodology'], fichier)
      }
    }
  }

  return {
    theme,
    subgroups,
    indicator_keys,
    story_keys,
    sources: sources as Record<string, string>,
    indicator_labels,
    detail_labels,
    param_labels,
    classification_labels,
    source_records: meta['source_records'] as ThemeMetadata['source_records'],
    indicator_caveats,
    map_layers,
    ...(meta['scalar_contracts'] === undefined ? {} : { scalar_contracts: meta['scalar_contracts'] }),
  }
}

/** Une carte clé → libellé français non vide (le type des trois cartes #318). */
function lireCarteChaines(ligne: LigneBrute, champ: string, fichier: string): Record<string, string> {
  const brut = ligne[champ]
  exiger(estObjet(brut), fichier, 0, `« ${champ} » doit être un objet — la carte des libellés`)
  const carte = brut as LigneBrute
  for (const [cle, valeur] of Object.entries(carte)) {
    exiger(
      estChaine(valeur) && (valeur as string).length > 0,
      fichier,
      0,
      `« ${champ} » : le libellé de « ${cle} » doit être une chaîne non vide`,
    )
  }
  return carte as Record<string, string>
}
