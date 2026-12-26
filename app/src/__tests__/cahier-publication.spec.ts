import { describe, expect, it } from 'vitest'

import { CAHIER_SCHEMA_VERSION, parseCahier, type Cahier } from '../cahier/cahier'
import {
  chaineCanonique,
  chargerCahierPublie,
  copieReferencePublie,
  estIdentiteContenu,
  estModele,
  identiteContenu,
  materialiserCopie,
  texteRaisonChargementPublie,
  urlCahierPublie,
  validerCahierPublie,
} from '../cahier/publication'
import { PUBLIE_IDENTITE_TEXT, PUBLIE_ILLISIBLE_TEXT, PUBLIE_INTROUVABLE_TEXT } from '../cahier/content'

const docTexte = (texte: string) => ({
  type: 'doc',
  content: [{ type: 'paragraph', content: [{ type: 'text', text: texte }] }],
})

const cahierBrut = (surcharge: Record<string, unknown> = {}) => ({
  schemaVersion: CAHIER_SCHEMA_VERSION,
  id: 'c-publie',
  title: 'Habitat',
  pages: [{ id: 'p1', title: 'Page', document: docTexte('Bonjour') }],
  territoire: { type: 'commune', id: '35238', nom: 'Rennes' },
  ...surcharge,
})

const cahierValide = (surcharge: Record<string, unknown> = {}): Cahier => {
  const resultat = parseCahier(cahierBrut(surcharge))
  if (!resultat.ok) throw new Error(`fixture invalide : ${resultat.detail}`)
  return resultat.cahier
}

describe('publication — chaîne canonique et identité de contenu (#1279)', () => {
  it('ordonne les clés d’objet sans toucher à l’ordre des tableaux', () => {
    expect(chaineCanonique({ b: 1, a: { d: 4, c: 3 } })).toBe(chaineCanonique({ a: { c: 3, d: 4 }, b: 1 }))
    expect(chaineCanonique([1, 2])).not.toBe(chaineCanonique([2, 1]))
    expect(chaineCanonique({ a: undefined, b: 1 })).toBe('{"b":1}')
  })

  it('donne une identité hexadécimale de 64 caractères, stable pour le même contenu', async () => {
    const cahier = cahierValide()
    const identite = await identiteContenu(cahier)
    expect(identite).toMatch(/^[0-9a-f]{64}$/)
    expect(estIdentiteContenu(identite)).toBe(true)
    expect(estIdentiteContenu('abc')).toBe(false)
    expect(estIdentiteContenu(42)).toBe(false)
    // Même contenu, ordre de clés différent dans le brut : même identité.
    const reorder = parseCahier({
      title: 'Habitat',
      schemaVersion: CAHIER_SCHEMA_VERSION,
      territoire: { nom: 'Rennes', id: '35238', type: 'commune' },
      pages: [{ document: docTexte('Bonjour'), title: 'Page', id: 'p1' }],
      id: 'c-publie',
    })
    if (!reorder.ok) throw new Error('fixture réordonnée invalide')
    expect(await identiteContenu(reorder.cahier)).toBe(identite)
  })

  it('change d’identité dès qu’un contenu change', async () => {
    const base = await identiteContenu(cahierValide())
    expect(await identiteContenu(cahierValide({ title: 'Autre titre' }))).not.toBe(base)
    expect(await identiteContenu(cahierValide({ id: 'c-autre' }))).not.toBe(base)
  })

  it('compose l’URL servie d’un Cahier publié depuis son identité', async () => {
    const identite = await identiteContenu(cahierValide())
    expect(urlCahierPublie(identite)).toBe(`/cahiers/${identite}.json`)
  })
})

describe('publication — validation d’un fichier du dépôt (#1279)', () => {
  it('accepte un Cahier concret et un Modèle (territoire ouvert)', () => {
    expect(validerCahierPublie(cahierBrut())).toMatchObject({ ok: true })
    const modele = validerCahierPublie(cahierBrut({ territoire: null }))
    expect(modele.ok).toBe(true)
    if (modele.ok) expect(estModele(modele.cahier)).toBe(true)
    expect(estModele(cahierValide())).toBe(false)
  })

  it('refuse une Formule dans un Modèle, en nommant son chemin', () => {
    const avecFormule = cahierBrut({
      territoire: null,
      pages: [{
        id: 'p1',
        title: 'Page',
        document: {
          type: 'doc',
          content: [{
            type: 'figure',
            attrs: {
              spec: {
                prereglage: 'nuage', mark: 'point',
                rows: { kind: 'level', level: 'commune' },
                encodings: { x: { formula: { expression: 'A / B' } } },
                display: {}, texts: {},
              },
            },
          }],
        },
      }],
    })
    const resultat = validerCahierPublie(avecFormule)
    expect(resultat.ok).toBe(false)
    if (!resultat.ok) {
      expect(resultat.raison).toBe('formule-modele')
      expect(resultat.detail).toContain('formula')
      expect(resultat.detail).toContain('pages[0]')
    }
  })

  it('refuse une version de schéma inconnue en la nommant', () => {
    const resultat = validerCahierPublie(cahierBrut({ schemaVersion: 99 }))
    expect(resultat.ok).toBe(false)
    if (!resultat.ok) expect(resultat.detail).toBe('schemaVersion')
  })

  it('refuse un document invalide au sens du schéma ADR-0052', () => {
    const resultat = validerCahierPublie(cahierBrut({
      pages: [{ id: 'p1', title: 'Page', document: { type: 'doc', content: [{ type: 'inconnu' }] } }],
    }))
    expect(resultat.ok).toBe(false)
    if (!resultat.ok) expect(resultat.detail).toContain('pages[0].document')
  })

  it('refuse la forme de référence : un fichier publié est toujours plein', () => {
    const resultat = validerCahierPublie(cahierBrut({
      pages: [],
      reference: { identite: 'a'.repeat(64) },
    }))
    expect(resultat.ok).toBe(false)
    if (!resultat.ok) expect(resultat.raison).toBe('reference')
  })

  it('refuse une liaison mal formée (Cellule sans ressource)', () => {
    const resultat = validerCahierPublie(cahierBrut({
      pages: [{
        id: 'p1', title: 'Page',
        document: {
          type: 'doc',
          content: [{
            type: 'figure',
            attrs: {
              spec: {
                prereglage: 'nuage', mark: 'point',
                rows: { kind: 'level', level: 'commune' },
                encodings: { x: { coordinates: { year: '2022' } } },
                display: {}, texts: {},
              },
            },
          }],
        },
      }],
    }))
    expect(resultat.ok).toBe(false)
  })
})

describe('publication — copie de référence et matérialisation (#1279)', () => {
  it('la copie de référence ne porte ni Pages ni contenu, seulement l’identité et le territoire', async () => {
    const publie = cahierValide()
    const identite = await identiteContenu(publie)
    const copie = copieReferencePublie(publie, identite, { nouvelId: () => 'c-copie' })
    expect(copie.pages).toEqual([])
    expect(copie.reference).toEqual({ identite })
    expect(copie.id).toBe('c-copie')
    expect(copie.title).toBe('Habitat')
    expect(copie.territoire).toEqual({ type: 'commune', id: '35238', nom: 'Rennes' })
    // La forme de référence est un Cahier valide au sens de l’enveloppe.
    expect(parseCahier(copie).ok).toBe(true)
  })

  it('un territoire explicite prime sur celui du fichier publié (Modèle appliqué)', async () => {
    const modele = cahierValide({ territoire: null })
    const identite = await identiteContenu(modele)
    const copie = copieReferencePublie(modele, identite, {
      territoire: { type: 'epci', id: '20007098', nom: 'Rennes Métropole' },
      nouvelId: () => 'c-copie',
    })
    expect(copie.territoire).toEqual({ type: 'epci', id: '20007098', nom: 'Rennes Métropole' })
    const ouverte = copieReferencePublie(modele, identite, { nouvelId: () => 'c-copie' })
    expect(ouverte.territoire).toBeNull()
  })

  it('la première édition matérialise : contenu plein, nouvel id, territoire de la référence', async () => {
    const publie = cahierValide()
    const identite = await identiteContenu(publie)
    const reference = copieReferencePublie(publie, identite, {
      territoire: { type: 'commune', id: '29001', nom: 'Brest' },
      nouvelId: () => 'c-copie',
    })
    const materiel = materialiserCopie(reference, publie, { nouvelId: () => 'c-materiel' })
    expect(materiel.id).toBe('c-materiel')
    expect(materiel.reference).toBeUndefined()
    expect(materiel.pages).toEqual(publie.pages)
    expect(materiel.territoire).toEqual({ type: 'commune', id: '29001', nom: 'Brest' })
    expect(parseCahier(materiel).ok).toBe(true)
  })
})

describe('publication — chargement d’un fichier publié (#1279)', () => {
  const fetchDe = (reponse: { ok: boolean; corps: unknown }) => async (url: string) => {
    expect(url).toMatch(/^\/cahiers\/[0-9a-f]{64}\.json$/)
    return { ok: reponse.ok, json: async () => reponse.corps }
  }

  it('relit le fichier et vérifie que son contenu porte bien l’identité demandée', async () => {
    const publie = cahierValide()
    const identite = await identiteContenu(publie)
    const resultat = await chargerCahierPublie(identite, fetchDe({ ok: true, corps: JSON.parse(JSON.stringify(publie)) }))
    expect(resultat.ok).toBe(true)
    if (resultat.ok) expect(resultat.cahier.title).toBe('Habitat')
  })

  it('distingue l’absence, l’illisibilité et l’identité mensongère', async () => {
    const publie = cahierValide()
    const identite = await identiteContenu(publie)
    expect(await chargerCahierPublie(identite, fetchDe({ ok: false, corps: null }))).toEqual({ ok: false, raison: 'introuvable' })
    expect(await chargerCahierPublie(identite, fetchDe({ ok: true, corps: { pas: 'un cahier' } }))).toEqual({ ok: false, raison: 'illisible' })
    const autre = JSON.parse(JSON.stringify(publie)) as Record<string, unknown>
    autre.title = 'Pas le même contenu'
    expect(await chargerCahierPublie(identite, fetchDe({ ok: true, corps: autre }))).toEqual({ ok: false, raison: 'identite' })
  })

  it('chaque raison de chargement a son texte, porté par la couche contenu', () => {
    expect(texteRaisonChargementPublie('introuvable')).toBe(PUBLIE_INTROUVABLE_TEXT)
    expect(texteRaisonChargementPublie('illisible')).toBe(PUBLIE_ILLISIBLE_TEXT)
    expect(texteRaisonChargementPublie('identite')).toBe(PUBLIE_IDENTITE_TEXT)
  })
})
