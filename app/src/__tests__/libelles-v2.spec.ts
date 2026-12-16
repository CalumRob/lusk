import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

import { LIBELLES_V2, libelleAxeV2, libelleCleV2, libelleRessourceV2 } from '@/contenu/libellesV2'

const RESSOURCES_ATTENDUES = [
  'aedar_distribution',
  'aedar_diversite',
  'aedar_moyenne',
  'aedar_part',
  'aedar_volume',
  'age_du_bati',
  'artif_par_habitant',
  'bornes_ev_par_station_service',
  'bornes_recharge',
  'bornes_recharge_1000',
  'chomage',
  'conso_enaf_annuel',
  'convention_valant_ort',
  'couverture_programmes',
  'densite',
  'distribution_dpe',
  'eco_activites',
  'effectifs_salaries',
  'evolution_population',
  'mix_logements',
  'offre_cyclable',
  'offre_cyclable_par_habitant',
  'offre_tc',
  'part_passoires',
  'part_surface_consoenaf',
  'places_stationnement_velo_1000',
  'places_stationnement_voiture_1000',
  'population',
  'prix_m2',
  'raccordement_courbe',
  'reseaux',
  'reseaux_par_habitant',
  'stationnement_velo_par_voiture',
  'stations_service',
  'stations_service_1000',
  'statut',
  'structure_age',
  'structure_etablissements',
  'subventions_annuelles',
  'subventions_par_domaine',
  'surface_reseaux_routiers',
  'taille_menages',
  'taux_solde_migratoire',
  'taux_solde_naturel',
  'type',
  'voitures_menage',
]

const typo = (texte: string): string => texte.replaceAll("'", '’')

function csvTypequ(): Map<string, string> {
  const path = resolve(process.cwd(), '../pipeline/inst/extdata/aedar-typequ-2025.csv')
  const [header, ...lines] = readFileSync(path, 'utf8').trim().split(/\r?\n/)
  expect(header).toBe('"TYPEQU","LIB_TYPEQU"')
  const registry = new Map<string, string>()
  for (const line of lines) {
    const match = line.match(/^"([^"]+)","((?:[^"]|"")*)"$/)
    if (!match) throw new Error('Registre TYPEQU AEDAR invalide')
    registry.set(match[1]!, match[2]!.replaceAll('""', '"'))
  }
  return registry
}

function lireJson<T>(chemin: string): T {
  return JSON.parse(readFileSync(resolve(process.cwd(), chemin), 'utf8')) as T
}

function formaterDuree(cle: string): string {
  const match = /^t(\d{4})$/.exec(cle)
  if (!match) throw new Error(`Clé de durée invalide : ${cle}`)
  const minutes = Number(match[1])
  if (minutes < 60) return String(minutes)
  const heures = Math.floor(minutes / 60)
  const reste = minutes % 60
  const resteTexte = String(reste).padStart(2, '0')
  return reste === 0 ? `${heures} h` : `${heures} h ${resteTexte}`
}

describe('table des libellés v2 (#1502)', () => {
  it('porte les 46 ressources et un libellé non vide pour chaque ressource, axe et clé', () => {
    expect(Object.keys(LIBELLES_V2.ressources).sort()).toEqual(RESSOURCES_ATTENDUES)
    for (const [resourceId, ressource] of Object.entries(LIBELLES_V2.ressources)) {
      expect(ressource.libelle.trim(), resourceId).not.toBe('')
      for (const [axe, valeur] of Object.entries(ressource.axes)) {
        expect(valeur.libelle.trim(), `${resourceId}.${axe}`).not.toBe('')
        for (const [cle, libelle] of Object.entries(valeur.cles)) {
          expect(libelle.trim(), `${resourceId}.${axe}.${cle}`).not.toBe('')
        }
      }
    }
  })

  it('résout le libellé d’une ressource, d’un axe et d’une clé', () => {
    expect(libelleRessourceV2('bornes_recharge')).toBe('Bornes de recharge pour véhicules électriques')
    expect(libelleRessourceV2('prix_m2')).toBe('Prix médian au m²')
    expect(libelleRessourceV2('couverture_programmes')).toBe('Programmes nationaux (ACV, PVD, ORT, CRTE, TI)')
    expect(libelleRessourceV2('raccordement_courbe')).toBe('Population bretonne joignable selon le temps de trajet')
    expect(libelleAxeV2('structure_age', 'tranche')).toBe('Tranche d’âge')
    expect(libelleAxeV2('artif_par_habitant', 'etat')).toBe('Millésime OCS GE')
    expect(libelleCleV2('structure_age', 'tranche', '15_24')).toBe('15 à 24 ans')
    expect(libelleCleV2('structure_age', 'sexe', 'F')).toBe('Femmes')
    expect(libelleCleV2('prix_m2', 'annee', 'pool')).toBe('2021–2025')
    expect(libelleCleV2('raccordement_courbe', 'duree', 't0065')).toBe('1 h 05')
    expect(libelleCleV2('raccordement_courbe', 'duree', 't0090')).toBe('1 h 30')
    expect(libelleCleV2('aedar_part', 'mode', 'transit_gain')).toBe('Gain des transports en commun sur la marche')
    expect(libelleRessourceV2('inconnue_v2')).toBeUndefined()
    expect(libelleAxeV2('distribution_dpe', 'inconnu')).toBeUndefined()
    expect(libelleCleV2('distribution_dpe', 'classe_dpe', 'Z')).toBeUndefined()
  })

  it('reprend le registre TYPEQU BPE 2025 officiel, verbatim, pour les trois ressources AEDAR', () => {
    const officiel = csvTypequ()
    expect(officiel.size).toBe(235)
    for (const resourceId of ['aedar_distribution', 'aedar_moyenne', 'aedar_part']) {
      const cles = LIBELLES_V2.ressources[resourceId]!.axes.typequ!.cles
      for (const [code, label] of officiel) expect(cles[code], `${resourceId}:${code}`).toBe(label)
    }
    for (const resourceId of ['aedar_distribution', 'aedar_moyenne', 'aedar_part']) {
      expect(LIBELLES_V2.ressources[resourceId]!.axes.typequ!.cles.ensemble, resourceId).toBeUndefined()
    }
  })

  it('porte les libellés des synthèses AEDAR séparées (#1522) et leurs axes horizon × mode', () => {
    const volume = LIBELLES_V2.ressources.aedar_volume!
    const diversite = LIBELLES_V2.ressources.aedar_diversite!
    expect(volume.libelle).toBe('Volume d’équipements accessibles')
    expect(diversite.libelle).toBe('Diversité des équipements accessibles')
    for (const ressource of [volume, diversite]) {
      expect(Object.keys(ressource.axes)).toEqual(['horizon', 'mode'])
      expect(Object.keys(ressource.axes.horizon!.cles)).toEqual(['5', '10', '15', '20'])
      expect(ressource.axes.mode!.cles).toEqual({
        walk: 'À pied',
        transit: 'Transports en commun',
        bike_lts2: 'Vélo (LTS2)',
        bike_lts4: 'Vélo (LTS4)',
        car: 'Voiture',
      })
    }
  })

  it('reprend les domaines SCDL et les durées de raccordement de leurs sources', () => {
    const programmes = lireJson<{ detail_labels: { subventions_par_domaine: Record<string, string> } }>(
      'src/payload/theme-metadata/theme_programmes.json',
    )
    const domainesSource = programmes.detail_labels.subventions_par_domaine
    const domaines = LIBELLES_V2.ressources.subventions_par_domaine!.axes.domaine!.cles
    expect(Object.keys(domaines).sort()).toEqual(Object.keys(domainesSource).sort())
    for (const [cle, libelle] of Object.entries(domaines)) {
      expect(libelle, cle).toBe(typo(domainesSource[cle]!))
    }

    const mobilite = lireJson<{ detail_labels: { raccordement_courbe: Record<string, string> } }>(
      'src/payload/theme-metadata/theme_mobilite.json',
    )
    const dureesSource = mobilite.detail_labels.raccordement_courbe
    const durees = LIBELLES_V2.ressources.raccordement_courbe!.axes.duree!.cles
    expect(Object.keys(durees).sort()).toEqual(Object.keys(dureesSource).sort())
    for (const cle of Object.keys(durees)) {
      expect(durees[cle], cle).toBe(formaterDuree(cle))
    }
  })

  it('utilise l’apostrophe typographique partout, sauf les libellés TYPEQU verbatim', () => {
    for (const [resourceId, ressource] of Object.entries(LIBELLES_V2.ressources)) {
      expect(ressource.libelle, resourceId).not.toContain("'")
      for (const [axe, valeur] of Object.entries(ressource.axes)) {
        expect(valeur.libelle, `${resourceId}.${axe}`).not.toContain("'")
        if (axe === 'typequ') continue
        for (const [cle, libelle] of Object.entries(valeur.cles)) {
          expect(libelle, `${resourceId}.${axe}.${cle}`).not.toContain("'")
        }
      }
    }
    const typequ = LIBELLES_V2.ressources.aedar_part!.axes.typequ!.cles
    expect(Object.values(typequ).filter((libelle) => libelle.includes("'")).length).toBe(4)
    expect(LIBELLES_V2.ressources.couverture_programmes!.axes.programme!.cles["Territoires d'industrie"])
      .toBe('Territoires d’industrie')
  })
})
