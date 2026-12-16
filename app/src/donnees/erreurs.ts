/**
 * Typed failures of the v2 data layer (#1501).
 *
 * Every failure the layer raises is one of these: a 404 on an unknown resource
 * or key, a 413 over the API's size limit, a 409 or a reference-version
 * divergence, a network failure or the shared transport deadline, a contract
 * breach while decoding, and any other HTTP refusal. A failed read is never a
 * silent empty result.
 */

export type CodeErreurDonnees =
  | 'introuvable'
  | 'reponse_trop_grande'
  | 'reference_perimee'
  | 'reseau'
  | 'delai_depasse'
  | 'contrat'
  | 'http'
  | 'filtre_invalide'

export interface DetailsErreurDonnees {
  readonly statut?: number
  readonly chemin?: string
  readonly codeApi?: string
}

export class ErreurDonnees extends Error {
  readonly code: CodeErreurDonnees
  readonly statut?: number
  readonly chemin?: string
  readonly codeApi?: string

  constructor(code: CodeErreurDonnees, message: string, details: DetailsErreurDonnees = {}) {
    super(message)
    this.name = 'ErreurDonnees'
    this.code = code
    if (details.statut !== undefined) this.statut = details.statut
    if (details.chemin !== undefined) this.chemin = details.chemin
    if (details.codeApi !== undefined) this.codeApi = details.codeApi
  }
}

/** HTTP 404: unknown resource, unknown key or invalid combination. */
export class ErreurIntrouvable extends ErreurDonnees {
  constructor(chemin: string, message: string, codeApi?: string) {
    super('introuvable', message, { chemin, statut: 404, ...(codeApi === undefined ? {} : { codeApi }) })
    this.name = 'ErreurIntrouvable'
  }
}

/** HTTP 413: the response exceeds the API's one size limit. */
export class ErreurReponseTropGrande extends ErreurDonnees {
  constructor(chemin: string, message: string, codeApi?: string) {
    super('reponse_trop_grande', message, {
      chemin,
      statut: 413,
      ...(codeApi === undefined ? {} : { codeApi }),
    })
    this.name = 'ErreurReponseTropGrande'
  }
}

export type OrigineReferencePerimee = 'http_409' | 'reference_divergente' | 'session_invalidee'

/**
 * A 409, a response aligned to another reference than the session's, or any
 * later read in a session that has already seen one. The caller reloads.
 */
export class ErreurReferencePerimee extends ErreurDonnees {
  readonly origine: OrigineReferencePerimee

  constructor(
    origine: OrigineReferencePerimee,
    chemin: string,
    message: string,
    details: { statut?: number; codeApi?: string } = {},
  ) {
    super('reference_perimee', message, { chemin, ...details })
    this.name = 'ErreurReferencePerimee'
    this.origine = origine
  }
}

/** The transport could not complete the request (DNS, refused, offline...). */
export class ErreurReseau extends ErreurDonnees {
  constructor(chemin: string, message: string) {
    super('reseau', message, { chemin })
    this.name = 'ErreurReseau'
  }
}

/** The shared transport deadline expired with no complete response. */
export class ErreurDelaiDepasse extends ErreurDonnees {
  constructor(chemin: string, message: string) {
    super('delai_depasse', message, { chemin })
    this.name = 'ErreurDelaiDepasse'
  }
}

/** The API answered something the v2 contract does not allow. */
export class ErreurContrat extends ErreurDonnees {
  constructor(chemin: string, message: string) {
    super('contrat', message, { chemin })
    this.name = 'ErreurContrat'
  }
}

/** Any other non-2xx HTTP answer (422, 503, ...). */
export class ErreurHttp extends ErreurDonnees {
  constructor(chemin: string, statut: number, message: string, codeApi?: string) {
    super('http', message, { chemin, statut, ...(codeApi === undefined ? {} : { codeApi }) })
    this.name = 'ErreurHttp'
  }
}

/** The caller passed a filter this layer does not send. */
export class ErreurFiltre extends ErreurDonnees {
  constructor(chemin: string, message: string) {
    super('filtre_invalide', message, { chemin })
    this.name = 'ErreurFiltre'
  }
}
