import { LISTE_CONDITIONS_VIDE, resoudreSpecFigure } from '@/cahier/conditions/listeCahier'
/**
 * Contrat des panneaux du dialogue de données (#1556) : chaque panneau est
 * monté seul, avec son environnement hôte simulé, et possède son parcours de
 * sélection ( choisir, confirmer, sélection en attente au Valider, éligibilité ).
 * Le dialogue n'est plus qu'un hôte : aucun parcours par marque n'y reste.
 */
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { reactive } from 'vue'
import { describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'

import PanneauNuage, { creerPanneauNuage } from '@/cahier/figure/nuage/PanneauNuage.vue'
import PanneauBarres, { creerPanneauBarres, type ControleurPanneauBarres } from '@/cahier/figure/barres/PanneauBarres.vue'
import PanneauCourbe, { creerPanneauCourbe, type ControleurPanneauCourbe } from '@/cahier/figure/courbe/PanneauCourbe.vue'
import PanneauAnneau, { creerPanneauAnneau, type ControleurPanneauAnneau } from '@/cahier/figure/anneau/PanneauAnneau.vue'
import { FIGURE_ANNEAU_AJOUT_REFUSE_TEXT, FIGURE_ANNEAU_GROUPE_PLEIN_TEXT } from '@/cahier/content'
import { definirEncodage } from '@/cahier/figure/operations'
import { figurePourPrereglage, FIGURE_PREREGLAGES } from '@/cahier/figure/prereglages'
import {
  FIGURE_ENCODINGS, type CahierFigureSpec, type FigureCell, type FigureColourSource, type FigureEncoding,
} from '@/cahier/figure/types'
import type { FigureDiscoveryResource } from '@/cahier/figure/discovery'
import type { FiltreConditionEntree, FiltreSpecData } from '@/cahier/figure/core/filtre'
import { cleCibleSegment, idBarre, sousBarres } from '@/cahier/figure/barres/types'
import type { ControleurPanneau, EnvironnementPanneau, OngletPanneau, PropsPanneau } from '@/cahier/figure/panneaux'

const discovery = [
  {
    resource_id: 'simple', theme_id: 'demographie', label: 'Simple', unit: 'hab/km2', allowed_levels: ['commune'],
    cellule: { coordinates: [], default_point: {} },
  },
  {
    resource_id: 'detail', theme_id: 'demographie', label: 'Avec détail', unit: 'hab/km2', allowed_levels: ['commune'],
    cellule: {
      coordinates: [{ name: 'detail', values: [{ value: 'a', label: 'A' }] }],
      default_point: { detail: 'a' },
    },
  },
  {
    resource_id: 'autre_unite', theme_id: 'demographie', label: 'Autre unité', unit: '%', allowed_levels: ['commune'],
    cellule: { coordinates: [], default_point: {} },
  },
  {
    resource_id: 'acces', theme_id: 'mobilite', label: 'Accès', unit: '%', allowed_levels: ['commune'],
    cellule: {
      coordinates: [{ name: 'horizon', label: 'Durée', values: [{ value: '15', label: '15 min', unit: '%' }] }],
      default_point: { horizon: '15' },
    },
  },
  {
    resource_id: 'acces_velo', theme_id: 'mobilite', label: 'Accès vélo', unit: '%', allowed_levels: ['commune'],
    cellule: {
      coordinates: [{ name: 'horizon', label: 'Durée', values: [{ value: '15', label: '15 min', unit: '%' }] }],
      default_point: { horizon: '15' },
    },
  },
  {
    resource_id: 'acces_mode', theme_id: 'mobilite', label: 'Accès par mode', unit: '%', allowed_levels: ['commune'],
    cellule: {
      coordinates: [
        { name: 'mode', label: 'Mode', values: [{ value: 'voiture', label: 'Voiture', unit: '%' }] },
        { name: 'horizon', label: 'Durée', values: [{ value: '15', label: '15 min', unit: '%' }] },
      ],
      default_point: { mode: 'voiture', horizon: '15' },
    },
  },
  {
    resource_id: 'age_moyen', theme_id: 'demographie', label: 'Âge moyen', unit: 'ans', allowed_levels: ['commune'],
    cellule: {
      coordinates: [{ name: 'horizon', label: 'Durée', values: [{ value: '15', label: '15 ans', unit: 'ans' }] }],
      default_point: { horizon: '15' },
    },
  },
  {
    resource_id: 'sans_axe', theme_id: 'demographie', label: 'Sans axe', unit: '%', allowed_levels: ['commune'],
    cellule: {
      coordinates: [{ name: 'annee', label: 'Année', values: [{ value: '2022', label: '2022', unit: '%' }] }],
      default_point: { annee: '2022' },
    },
  },
] as unknown as FigureDiscoveryResource[]

function ressource(id: string): FigureDiscoveryResource {
  const trouve = discovery.find((r) => r.resource_id === id)
  if (!trouve) throw new Error(`ressource ${id}`)
  return trouve
}

function filtreVide(): FiltreSpecData {
  return { conditions: {}, expression: '', auto: true }
}

interface EtatHoteSimule {
  spec: CahierFigureSpec
  selectedResourceId: string | null
  draftCoords: Record<string, string>
  activeEncoding: FigureEncoding | null
  onglet: OngletPanneau
  draftFiltre: FiltreSpecData
  mobileStep: 'list' | 'details'
}

function celluleValide(cell: FigureColourSource | null | undefined): boolean {
  if (!cell) return false
  if ('kind' in cell) return true
  const ressourceLue = discovery.find((r) => r.resource_id === cell.resource)
  if (!ressourceLue) return false
  return (ressourceLue.cellule?.coordinates ?? []).every((c) => Boolean(cell.coordinates[c.name]))
}

/** Un hôte minimal pour monter un panneau seul : état partagé en mémoire, mêmes règles d'encodage que le dialogue. */
function creerHote(spec: CahierFigureSpec, required: readonly FigureEncoding[] = []) {
  const etat = reactive<EtatHoteSimule>({
    spec,
    selectedResourceId: null,
    draftCoords: {},
    activeEncoding: null,
    onglet: 'donnees',
    draftFiltre: filtreVide(),
    mobileStep: 'list',
  })
  const effectiveCell = (enc: FigureEncoding): FigureColourSource | null | undefined => {
    const cell = etat.spec.encodings[enc]
    if (cell && celluleValide(cell)) return cell
    if (enc === etat.activeEncoding && etat.selectedResourceId) {
      const res = discovery.find((r) => r.resource_id === etat.selectedResourceId)
      if (res && (res.cellule?.coordinates ?? []).every((c) => Boolean(etat.draftCoords[c.name]))) {
        return { resource: res.resource_id, coordinates: { ...etat.draftCoords } }
      }
    }
    return cell
  }
  const ordre = [...required, ...FIGURE_ENCODINGS.filter((enc) => !required.includes(enc))]
  const env: EnvironnementPanneau = {
    conditionsDuCahier: () => LISTE_CONDITIONS_VIDE,
    discovery: () => discovery,
    reference: () => [],
    territoire: () => null,
    targetEncoding: () => null,
    brouillonActif: () => etat.spec,
    selectedResourceId: () => etat.selectedResourceId,
    setSelectedResourceId: (id) => { etat.selectedResourceId = id },
    selectedResource: () => etat.selectedResourceId ? discovery.find((r) => r.resource_id === etat.selectedResourceId) ?? null : null,
    draftCoords: () => etat.draftCoords,
    setDraftCoords: (coords) => { etat.draftCoords = coords },
    detailFiltersReset: () => {},
    activeEncoding: () => etat.activeEncoding,
    setActiveEncoding: (enc) => { etat.activeEncoding = enc },
    onglet: () => etat.onglet,
    setOnglet: (onglet) => { etat.onglet = onglet },
    niveauActif: () => etat.spec.rows.level,
    requiredEncodings: () => required,
    encodagesActifs: () => etat.spec.encodings,
    celluleValide: (cell) => celluleValide(cell),
    etatEncodage: (enc) => etat.spec.encodings[enc] ? 'choisi' : 'Choisir',
    resumeFiltre: () => 'Aucun',
    draftFiltre: () => etat.draftFiltre,
    setDraftFiltre: (filtre) => { etat.draftFiltre = filtre },
    appliquerAuBrouillon: (operation) => { etat.spec = operation(etat.spec) },
    resetDetail: () => { etat.selectedResourceId = null; etat.draftCoords = {} },
    selectEncoding: (enc) => { etat.onglet = 'donnees'; etat.activeEncoding = enc },
    nextEncoding: (after) => {
      const debut = after ? ordre.indexOf(after) + 1 : 0
      for (let i = debut; i < ordre.length; i++) {
        const enc = ordre[i]!
        if (required.includes(enc) && !celluleValide(effectiveCell(enc))) return enc
      }
      for (let i = debut; i < ordre.length; i++) {
        const enc = ordre[i]!
        if (!required.includes(enc)) return enc
      }
      return null
    },
    nextRequiredEmpty: (after) => {
      const debut = after ? required.indexOf(after) + 1 : 0
      for (let i = debut; i < required.length; i++) {
        const enc = required[i]!
        if (!celluleValide(etat.spec.encodings[enc])) return enc
      }
      for (let i = 0; i < Math.min(debut, required.length); i++) {
        const enc = required[i]!
        if (!celluleValide(etat.spec.encodings[enc])) return enc
      }
      return null
    },
    applyCurrentToEncoding: () => {
      const enc = etat.activeEncoding
      if (!enc || !etat.selectedResourceId) return false
      const res = discovery.find((r) => r.resource_id === etat.selectedResourceId)
      if (!res) return false
      if (!(res.cellule?.coordinates ?? []).every((c) => Boolean(etat.draftCoords[c.name]))) return false
      etat.spec = definirEncodage(etat.spec, enc, { resource: res.resource_id, coordinates: { ...etat.draftCoords } })
      return true
    },
    chargerEncodageDansDetail: (enc) => {
      etat.selectedResourceId = null
      etat.draftCoords = {}
      if (!enc) return
      const cell = etat.spec.encodings[enc]
      if (!cell || 'kind' in cell) return
      const res = discovery.find((r) => r.resource_id === cell.resource)
      if (!res) return
      etat.selectedResourceId = res.resource_id
      etat.draftCoords = { ...cell.coordinates }
    },
    isPhone: () => false,
    setMobileStep: (step) => { etat.mobileStep = step },
  }
  return { env, etat }
}

function monterPanneau(composant: unknown, controleur: ControleurPanneau, etat: EtatHoteSimule, overrides: Partial<PropsPanneau> = {}) {
  const props: PropsPanneau = {
    controleur,
    brouillon: etat.spec,
    modele: null,
    discovery,
    reference: [],
    territoire: null,
    loading: false,
    activeEncoding: etat.activeEncoding,
    onglet: etat.onglet,
    cohorts: [],
    ...overrides,
  }
  return mount(composant as typeof PanneauNuage, { props })
}

const cell: FigureCell = { resource: 'simple', coordinates: {} }

describe('liaison des props de figure réduite, par panneau (#1663 revue round 13)', () => {
  it('PanneauCourbe : les quatre props atteignent le dessin rendu', () => {
    const { env, etat } = creerHote(figurePourPrereglage('courbe', 'commune')!, ['x'])
    const controleur = creerPanneauCourbe(env)
    const w = monterPanneau(PanneauCourbe, controleur, etat, {
      largeurFigurePx: 1010, echelleFigure: 0.5, largeurFigureReduitePx: 505, hauteurFigureReduitePx: 170,
    })
    expect(w.find('[data-figure-contenu]').attributes('style')).toContain('width: 1010px')
    expect(w.find('[data-figure-contenu]').attributes('style')).toContain('transform: scale(0.5)')
    expect(w.find('.canvas-figure').attributes('style')).toContain('width: 505px')
    expect(w.find('.canvas-figure').attributes('style')).toContain('height: 170px')
  })

  it('PanneauAnneau : les quatre props atteignent le dessin rendu', () => {
    const { env, etat } = creerHote(figurePourPrereglage('anneau', 'commune')!, [])
    const controleur = creerPanneauAnneau(env)
    const w = monterPanneau(PanneauAnneau, controleur, etat, {
      largeurFigurePx: 1010, echelleFigure: 0.5, largeurFigureReduitePx: 505, hauteurFigureReduitePx: 170,
    })
    expect(w.find('[data-figure-contenu]').attributes('style')).toContain('width: 1010px')
    expect(w.find('[data-figure-contenu]').attributes('style')).toContain('transform: scale(0.5)')
    expect(w.find('.canvas-figure').attributes('style')).toContain('width: 505px')
    expect(w.find('.canvas-figure').attributes('style')).toContain('height: 170px')
  })
})

describe('PanneauNuage monté seul (#1556)', () => {
  it('figure réduite : seul le dessin est disposé à la taille réelle puis réduit (#1663 revue round 11)', () => {
    const { env, etat } = creerHote(figurePourPrereglage('nuage', 'commune')!, ['x', 'y'])
    const controleur = creerPanneauNuage(env)
    const w = monterPanneau(PanneauNuage, controleur, etat, {
      largeurFigurePx: 1010, echelleFigure: 0.5, largeurFigureReduitePx: 505, hauteurFigureReduitePx: 170,
    })
    expect(w.find('[data-figure-contenu]').attributes('style')).toContain('width: 1010px')
    expect(w.find('[data-figure-contenu]').attributes('style')).toContain('transform: scale(0.5)')
    expect(w.find('.canvas-figure').attributes('style')).toContain('width: 505px')
    expect(w.find('.canvas-figure').attributes('style')).toContain('height: 170px')
  })

  it('choisit une ressource : un encodage simple entre dans le brouillon et passe au requis suivant', () => {
    const { env, etat } = creerHote(figurePourPrereglage('nuage', 'commune')!, ['x', 'y'])
    etat.activeEncoding = 'x'
    const controleur = creerPanneauNuage(env)
    const w = monterPanneau(PanneauNuage, controleur, etat)
    expect(w.find('[data-panneau-marque="nuage"]').exists()).toBe(true)

    controleur.choisirRessource({ resource: ressource('simple') })
    expect(etat.spec.encodings.x).toEqual({ resource: 'simple', coordinates: {} })
    expect(etat.activeEncoding).toBe('y')
  })

  it('confirme une sélection avec détails : applique l’encodage puis demande l’encodage suivant', () => {
    const { env, etat } = creerHote(figurePourPrereglage('nuage', 'commune')!, ['x', 'y'])
    etat.activeEncoding = 'x'
    const controleur = creerPanneauNuage(env)
    monterPanneau(PanneauNuage, controleur, etat)

    controleur.choisirRessource({ resource: ressource('detail') })
    expect(etat.spec.encodings.x).toBeUndefined()
    expect(etat.draftCoords).toEqual({ detail: 'a' })
    expect(controleur.confirmer()).toBe('handled')
    expect(etat.spec.encodings.x).toEqual({ resource: 'detail', coordinates: { detail: 'a' } })
    expect(etat.activeEncoding).toBe('y')
  })

  it('au Valider : la sélection en attente complète est commitée, et la complétude suit le Préréglage', () => {
    const spec = figurePourPrereglage('nuage', 'commune')!
    spec.encodings.y = cell
    const { env, etat } = creerHote(spec, ['x', 'y'])
    etat.activeEncoding = 'x'
    const controleur = creerPanneauNuage(env)
    monterPanneau(PanneauNuage, controleur, etat)

    controleur.choisirRessource({ resource: ressource('detail') })
    expect(controleur.estCompletPourValider(etat.spec)).toBe(false)
    controleur.commettreAvantValider()
    expect(etat.spec.encodings.x).toEqual({ resource: 'detail', coordinates: { detail: 'a' } })
    expect(controleur.estCompletPourValider(etat.spec)).toBe(true)
  })

  it('toile du Nuage (#1663 revue round 4) : le brouillon vivant se dessine, un placeholder tient le cadre avant les points', async () => {
    const { env, etat } = creerHote(figurePourPrereglage('nuage', 'commune')!, ['x', 'y'])
    const controleur = creerPanneauNuage(env)
    // Sans modèle (avant X/Y) : la zone de toile existe avec son placeholder.
    const wVide = monterPanneau(PanneauNuage, controleur, etat)
    expect(wVide.find('[data-nuage-canvas]').exists()).toBe(true)
    wVide.unmount()

    const modeleNuage = {
      mark: 'point',
      level: 'commune',
      title: 'Nuage',
      points: [
        { key: '22001', territory: { id: '22001', type: 'commune', nom: 'Commune A' }, x: 1.2, y: 34, isFocal: false },
        { key: '22002', territory: { id: '22002', type: 'commune', nom: 'Commune B' }, x: 2.4, y: 56, isFocal: true },
      ],
      axes: { x: { unit: null }, y: { unit: null } },
      legend: { entries: [] },
      emptyText: null,
    } as unknown as import('@/cahier/figure/grammar').FigureModel
    const w = monterPanneau(PanneauNuage, controleur, etat, { modele: modeleNuage, specResolue: resoudreSpecFigure(etat.spec, LISTE_CONDITIONS_VIDE) })
    expect(w.find('[data-nuage-canvas] svg').exists()).toBe(true)
    expect(w.findAll('[data-nuage-canvas] circle').length).toBeGreaterThan(0)
  })

  it('éligibilité : le Nuage n’a pas de règle d’éligibilité (défaut neutre de l’hôte : aucun grisage)', () => {
    const { env, etat } = creerHote(figurePourPrereglage('nuage', 'commune')!, ['x', 'y'])
    const controleur = creerPanneauNuage(env)
    expect(controleur.raisonIndisponible).toBeUndefined()
    void etat
  })
})

describe('PanneauBarres monté seul (#1556)', () => {
  it('choisit une ressource sans détails : rien n’entre avant « Ajouter » (#1578)', () => {
    const { env, etat } = creerHote(figurePourPrereglage('barres', 'commune')!)
    const controleur = creerPanneauBarres(env) as ControleurPanneauBarres
    const w = monterPanneau(PanneauBarres, controleur, etat)
    expect(w.find('[data-barres-canvas]').exists()).toBe(true)

    controleur.choisirRessource({ resource: ressource('simple') })
    // Le clic ouvre la ressource sans l'ajouter : un seul clic n'ajoute jamais (#1578).
    expect(sousBarres(etat.spec.bars!)).toHaveLength(0)
    expect(etat.selectedResourceId).toBe('simple')
    // La confirmation du détail reste le point d'ajout explicite.
    expect(controleur.confirmer()).toBe('handled')
    const sous = sousBarres(etat.spec.bars!)
    expect(sous).toHaveLength(1)
    expect(sous[0]!.barre.segments[0]!.cell.resource).toBe('simple')
    expect(etat.selectedResourceId).toBeNull()
  })

  it('confirme une sélection avec détails : ajoute le segment et vide le détail', () => {
    const { env, etat } = creerHote(figurePourPrereglage('barres', 'commune')!)
    const controleur = creerPanneauBarres(env)
    monterPanneau(PanneauBarres, controleur, etat)

    controleur.choisirRessource({ resource: ressource('detail') })
    expect(sousBarres(etat.spec.bars!)).toHaveLength(0)
    expect(etat.draftCoords).toEqual({ detail: 'a' })
    expect(controleur.confirmer()).toBe('handled')
    expect(sousBarres(etat.spec.bars!)[0]!.barre.segments[0]!.cell).toEqual({ resource: 'detail', coordinates: { detail: 'a' } })
    expect(etat.selectedResourceId).toBeNull()
  })

  it('au Valider : une sélection complète en attente sur Barres vide vaut contenu et s’ajoute', () => {
    const { env, etat } = creerHote(figurePourPrereglage('barres', 'commune')!)
    const controleur = creerPanneauBarres(env)
    monterPanneau(PanneauBarres, controleur, etat)

    controleur.choisirRessource({ resource: ressource('detail') })
    expect(sousBarres(etat.spec.bars!)).toHaveLength(0)
    expect(controleur.selectionPendanteComplete()).toBe(true)
    expect(controleur.estCompletPourValider(etat.spec)).toBe(true)
    expect(controleur.libelleAction()).toBe('Ajouter')
    controleur.commettreAvantValider()
    expect(sousBarres(etat.spec.bars!)).toHaveLength(1)
    expect(controleur.selectionPendanteComplete()).toBe(false)
  })

  it('éligibilité : une autre unité est grisée avec sa raison, la même unité reste disponible', () => {
    const { env, etat } = creerHote(figurePourPrereglage('barres', 'commune')!)
    const controleur = creerPanneauBarres(env)
    controleur.choisirRessource({ resource: ressource('simple') })
    controleur.confirmer()
    expect(controleur.raisonIndisponible(ressource('autre_unite'))).toContain('Unité différente')
    expect(controleur.raisonIndisponible(ressource('detail'))).toBeNull()
    void etat
  })

  it('possède l’état du filtre de segments : brouillons, portée et validité lui appartiennent', () => {
    const { env, etat } = creerHote(figurePourPrereglage('barres', 'commune')!)
    const controleur = creerPanneauBarres(env)
    controleur.choisirRessource({ resource: ressource('simple') })
    controleur.confirmer()
    const sous = sousBarres(etat.spec.bars!)[0]!
    const cle = cleCibleSegment(idBarre(sous.barre, sous.indexPlat), 0)
    // Sélectionner le segment ouvre sa portée et charge son brouillon.
    controleur.surSelectionTerritoireFiltre([cle])
    expect(controleur.porteeFiltre).toBe('segments')
    expect(controleur.segmentsFiltreChoisis).toEqual([cle])
    // Un filtre invalide tapé dans ce segment est retenu par le panneau Barres.
    const node: FiltreConditionEntree = {
      source: { kind: 'cellule', cellule: cell, niveau: 'commune' },
      condition: { kind: 'au-moins', valeur: 1 },
    }
    const invalide: FiltreSpecData = { conditions: { A: node }, expression: '(A', auto: false }
    etat.draftFiltre = invalide
    controleur.surDraftFiltre(invalide)
    expect(controleur.erreurFiltreSupplementaire()?.message).toBeTruthy()
    // Revenir à la portée figure : le brouillon du segment est rangé, la figure reste valide.
    controleur.surPorteeFigure()
    expect(controleur.porteeFiltre).toBe('figure')
    expect(etat.draftFiltre.expression).toBe('')
    expect(controleur.erreurFiltreSupplementaire()?.message).toBeTruthy()
  })
})

describe('PanneauAnneau monté seul (#1575)', () => {
  it('rend la toile sur tous les onglets : le brouillon vivant reste visible pendant l’édition (#1663 revue round 4, remplace #1592)', () => {
    const { env, etat } = creerHote(figurePourPrereglage('anneau', 'commune')!)
    const controleur = creerPanneauAnneau(env)
    for (const onglet of ['donnees', 'territoire', 'filtre'] as const) {
      const wOnglet = monterPanneau(PanneauAnneau, controleur, etat, { onglet })
      expect(wOnglet.find('[data-panneau-marque="anneau"]').exists()).toBe(true)
      expect(wOnglet.find('[data-anneau-canvas]').exists()).toBe(true)
      wOnglet.unmount()
    }
  })

  it('choisit une ressource : crée un groupe et un anneau, et câble la toile au brouillon', async () => {
    const { env, etat } = creerHote(figurePourPrereglage('anneau', 'commune')!)
    const controleur = creerPanneauAnneau(env) as ControleurPanneauAnneau
    const w = monterPanneau(PanneauAnneau, controleur, etat)
    expect(w.find('[data-panneau-marque="anneau"]').exists()).toBe(true)

    controleur.choisirRessource({ resource: ressource('simple') })
    expect(controleur.confirmer()).toBe('handled')
    await w.vm.$nextTick()
    expect(etat.spec.anneau?.groupes).toHaveLength(1)
    expect(etat.spec.anneau?.groupes[0]?.rings).toHaveLength(1)
    expect(etat.spec.anneau?.groupes[0]?.rings[0]?.parts[0]?.cell).toEqual({ resource: 'simple', coordinates: {} })
    // La disposition figure-level a disparu : aucun bouton de disposition ni « Nouvel anneau ».
    expect(w.find('[data-disposition-anneau]').exists()).toBe(false)
    expect(w.find('[data-nouvel-anneau]').exists()).toBe(false)
    // Un groupe cible expose « Ajouter dans le groupe » dans la toile.
    expect(w.find('[data-ajouter-dans-groupe-anneau]').exists()).toBe(true)
  })

  it('verrouille l’unité par anneau : une autre unité est grisée dans le même anneau (message de l’anneau), acceptée dans un nouvel anneau après un ajout', () => {
    const { env, etat } = creerHote(figurePourPrereglage('anneau', 'commune')!)
    const controleur = creerPanneauAnneau(env)
    // Anneau 1 en pourcentage.
    controleur.choisirRessource({ resource: ressource('autre_unite') })
    controleur.confirmer()
    // Cible l'anneau créé : hab/km² y est refusé avec le message de l'anneau, pas de la figure.
    const anneauId = etat.spec.anneau!.groupes[0]!.rings[0]!.id!
    controleur.definirCibleAnneau({ kind: 'anneau', anneauId })
    const refus = controleur.raisonIndisponible(ressource('simple'))
    expect(refus).toContain('cet anneau affiche « % »')
    expect(refus).not.toContain('cette figure')
    // Après un ajout, la cible revient à « nouvelle » (un nouveau groupe libre) :
    // hab/km² entre dans un nouvel anneau sans avoir à choisir une cible.
    controleur.definirCibleAnneau({ kind: 'nouvelle' })
    expect(controleur.raisonIndisponible(ressource('simple'))).toBeNull()
    controleur.choisirRessource({ resource: ressource('simple') })
    expect(controleur.confirmer()).toBe('handled')
    expect(etat.spec.anneau?.groupes).toHaveLength(2)
    expect(etat.spec.anneau?.groupes[1]?.rings[0]?.parts[0]?.cell.resource).toBe('simple')
    // Et la cible est bien revenue à « nouvelle » (pas bloquée sur l'anneau créé).
    expect(controleur.cibleAnneau).toEqual({ kind: 'nouvelle' })
  })

  it('sous « Commun », la figure garde son verrou d’unité figure-wide (message de la figure)', () => {
    const spec = figurePourPrereglage('anneau', 'commune')!
    spec.anneau = {
      groupes: [{
        id: 'g1',
        rings: [{
          id: 'r1', parts: [{ cell: { resource: 'autre_unite', coordinates: {} }, territory: { kind: 'cahier' } }],
          tourComplet: { kind: 'somme' },
        }],
      }],
      echelle: 'commun',
      tri: 'manuel',
    }
    const { env } = creerHote(spec)
    const controleur = creerPanneauAnneau(env)
    controleur.definirCibleAnneau({ kind: 'nouvelle' })
    const refus = controleur.raisonIndisponible(ressource('simple'))
    expect(refus).toContain('cette figure affiche')
  })

  it('un groupe plein (3 anneaux) refuse l’ajout sans perdre la sélection ni la cible, avec un retour lisible', () => {
    const spec = figurePourPrereglage('anneau', 'commune')!
    spec.anneau = {
      groupes: [{
        id: 'g1',
        rings: [1, 2, 3].map((n) => ({
          id: `r${n}`,
          parts: [{ cell: { resource: 'autre_unite', coordinates: {} }, territory: { kind: 'cahier' as const } }],
          tourComplet: { kind: 'somme' as const },
        })),
      }],
      echelle: 'chacun-le-sien',
      tri: 'manuel',
    }
    const { env, etat } = creerHote(spec)
    const controleur = creerPanneauAnneau(env)
    // Une sélection choisie dans le catalogue, puis la cible d'un groupe déjà plein.
    controleur.selectionMultiple!.basculer({ resource: ressource('autre_unite') })
    expect(controleur.selectionMultiple!.nombre).toBe(1)
    controleur.definirCibleAnneau({ kind: 'groupe', groupeId: 'g1' })
    expect(controleur.cibleAnneau).toEqual({ kind: 'groupe', groupeId: 'g1' })
    // L'ajout est refusé : la sélection et la cible restent, le message dit pourquoi.
    expect(controleur.selectionMultiple!.ajouter()).toBe(false)
    expect(controleur.selectionMultiple!.nombre).toBe(1)
    expect(controleur.cibleAnneau).toEqual({ kind: 'groupe', groupeId: 'g1' })
    expect(controleur.retourAjoutRefuse()).toBe(FIGURE_ANNEAU_GROUPE_PLEIN_TEXT)
    expect(etat.spec.anneau!.groupes[0]!.rings).toHaveLength(3)
    // Changer de cible efface le retour ; l'ajout vers un nouveau groupe réussit et vide la sélection.
    controleur.definirCibleAnneau({ kind: 'nouvelle' })
    expect(controleur.cibleAnneau).toEqual({ kind: 'nouvelle' })
    expect(controleur.retourAjoutRefuse()).toBeNull()
    expect(controleur.selectionMultiple!.ajouter()).toBe(true)
    expect(controleur.selectionMultiple!.nombre).toBe(0)
    expect(etat.spec.anneau!.groupes).toHaveLength(2)
    expect(controleur.cibleAnneau).toEqual({ kind: 'nouvelle' })
  })

  it('une cible de groupe disparue refuse avec le message générique, jamais « déjà trois anneaux »', () => {
    const spec = figurePourPrereglage('anneau', 'commune')!
    spec.anneau = {
      groupes: [{
        id: 'g1',
        rings: [{
          id: 'r1',
          parts: [{ cell: { resource: 'autre_unite', coordinates: {} }, territory: { kind: 'cahier' } }],
          tourComplet: { kind: 'somme' },
        }],
      }],
      echelle: 'chacun-le-sien',
      tri: 'manuel',
    }
    const { env, etat } = creerHote(spec)
    const controleur = creerPanneauAnneau(env)
    controleur.selectionMultiple!.basculer({ resource: ressource('autre_unite') })
    controleur.definirCibleAnneau({ kind: 'groupe', groupeId: 'g-disparu' })
    expect(controleur.selectionMultiple!.ajouter()).toBe(false)
    expect(controleur.retourAjoutRefuse()).toBe(FIGURE_ANNEAU_AJOUT_REFUSE_TEXT)
    expect(controleur.retourAjoutRefuse()).not.toContain('trois anneaux')
    expect(controleur.selectionMultiple!.nombre).toBe(1)
    expect(controleur.cibleAnneau).toEqual({ kind: 'groupe', groupeId: 'g-disparu' })
    expect(etat.spec.anneau!.groupes).toHaveLength(1)
  })
})

describe('PanneauCourbe monté seul (#1556)', () => {
  it('choisit un axe puis une ressource qui ne déclare que l’axe : une série entre à la confirmation (#1578)', () => {
    const { env, etat } = creerHote(figurePourPrereglage('courbe', 'commune')!)
    const controleur = creerPanneauCourbe(env) as ControleurPanneauCourbe
    const w = monterPanneau(PanneauCourbe, controleur, etat)
    expect(w.find('[data-courbe-canvas]').exists()).toBe(true)

    controleur.choisirAxe!('horizon')
    controleur.choisirRessource({ resource: ressource('acces') })
    // Un clic seul n'ajoute jamais au brouillon (#1578) : la confirmation l'ajoute.
    expect(etat.spec.courbe?.series).toHaveLength(0)
    expect(controleur.confirmer()).toBe('handled')
    expect(etat.spec.courbe?.series).toHaveLength(1)
    expect(etat.spec.courbe?.axe).toBe('horizon')
    expect(etat.spec.courbe?.series[0]?.cell.resource).toBe('acces')
  })

  it('confirme une sélection avec détails : ajoute la série et vide le détail', () => {
    const { env, etat } = creerHote(figurePourPrereglage('courbe', 'commune')!)
    const controleur = creerPanneauCourbe(env)
    monterPanneau(PanneauCourbe, controleur, etat)

    controleur.choisirAxe!('horizon')
    controleur.choisirRessource({ resource: ressource('acces_mode') })
    expect(etat.spec.courbe?.series).toHaveLength(0)
    expect(controleur.confirmer()).toBe('handled')
    expect(etat.spec.courbe?.series).toHaveLength(1)
    expect(etat.spec.courbe?.series[0]?.cell).toEqual({ resource: 'acces_mode', coordinates: { mode: 'voiture' } })
    expect(etat.selectedResourceId).toBeNull()
  })

  it('au Valider : une sélection complète en attente sur Courbe vide vaut contenu et s’ajoute', () => {
    const { env, etat } = creerHote(figurePourPrereglage('courbe', 'commune')!)
    const controleur = creerPanneauCourbe(env)
    monterPanneau(PanneauCourbe, controleur, etat)

    controleur.choisirAxe!('horizon')
    controleur.choisirRessource({ resource: ressource('acces_mode') })
    expect(etat.spec.courbe?.series).toHaveLength(0)
    expect(controleur.selectionPendanteComplete()).toBe(true)
    expect(controleur.estCompletPourValider(etat.spec)).toBe(true)
    controleur.commettreAvantValider()
    expect(etat.spec.courbe?.series).toHaveLength(1)
  })

  it('éligibilité : axe verrouillé et unité grisent avec leur raison', () => {
    const { env, etat } = creerHote(figurePourPrereglage('courbe', 'commune')!)
    const controleur = creerPanneauCourbe(env)
    controleur.choisirAxe!('horizon')
    expect(controleur.raisonIndisponible(ressource('sans_axe'))).toContain('Axe différent')
    expect(controleur.raisonIndisponible(ressource('acces_velo'))).toBeNull()
    controleur.choisirRessource({ resource: ressource('acces') })
    controleur.confirmer()
    expect(controleur.raisonIndisponible(ressource('age_moyen'))).toContain('Unité différente')
    expect(controleur.raisonIndisponible(ressource('acces_velo'))).toBeNull()
    void etat
  })
})

/** Le code seul : les commentaires (HTML, bloc, ligne) ne comptent pas dans le contrat grep. */
function codeSansCommentaires(source: string): string {
  return source
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/(^|[^:])\/\/[^\n]*/g, '$1')
}

describe('DataChooser est un hôte, pas un panneau (#1556)', () => {
  const source = readFileSync(resolve(process.cwd(), 'src/cahier/figure/DataChooser.vue'), 'utf8')
  const code = codeSansCommentaires(source)

  it('ne contient aucun parcours de sélection ni logique d’axe / multi-séries / segment d’une marque', () => {
    for (const interdit of [
      'commettreSegment', 'commettreSerie', 'cibleBarre', 'cibleCourbe', 'draftAxe', 'draftMulti',
      'estMulti', 'cellulesSeries', 'coordonneesSerie', 'ajouterBarre', 'ajouterSerie', 'empilerSegment',
      'segmentDe', 'raisonAxeDifferent', 'raisonUniteDifferente',
    ]) {
      expect(code, `DataChooser ne doit plus porter ${interdit}`).not.toContain(interdit)
    }
  })

  it('ne branche sur le nom du panneau que pour monter le panneau actif', () => {
    expect(code).not.toMatch(/panelActif\s*(===|!==)/)
    // Le seul nom de méthode historique restant est un shim qui délègue au panneau actif
    // (appelé par setupState par les tests montés #1538, inchangés).
    const shim = code.slice(code.indexOf('function choisirAxeCourbe'))
    expect(shim, 'shim choisirAxeCourbe').toContain('function choisirAxeCourbe(nom: string): void {')
    expect(shim.slice(0, shim.indexOf('}') + 1), 'shim choisirAxeCourbe délègue au panneau').toContain('controleurActif.value.choisirAxe?.(nom)')
  })

  it('dérive les marques et les panneaux des descripteurs, sans liste en dur', () => {
    const marquesEnDur = /['"](point|bar|line)['"]/
    expect(code, 'DataChooser').not.toMatch(marquesEnDur)
    const registre = codeSansCommentaires(readFileSync(resolve(process.cwd(), 'src/cahier/figure/panneaux/registre.ts'), 'utf8'))
    expect(registre, 'registre des panneaux').not.toMatch(marquesEnDur)
    expect(registre).toMatch(/type IdPanneau = DescripteurMarque\['panel'\]/)
  })

  it('chaque Préréglage de marque a son panneau dans le registre', () => {
    for (const prereglage of FIGURE_PREREGLAGES) {
      const { env } = creerHote(figurePourPrereglage(prereglage.id, 'commune')!)
      const controleur = prereglage.mark === 'point'
        ? creerPanneauNuage(env)
        : prereglage.mark === 'bar'
          ? creerPanneauBarres(env)
          : prereglage.mark === 'arc' ? creerPanneauAnneau(env) : creerPanneauCourbe(env)
      expect(controleur.onglets.length).toBeGreaterThan(0)
    }
  })
})

describe('Panneaux — commit du détail et sélection en attente (#1578 suite)', () => {
  it('Anneau : un ajout du détail refusé (groupe plein) rend false à commettreAvantValider, rien n’est perdu', () => {
    const spec = figurePourPrereglage('anneau', 'commune')!
    spec.anneau = {
      groupes: [{
        id: 'g1',
        rings: [1, 2, 3].map((n) => ({
          id: `r${n}`,
          parts: [{ cell: { resource: 'autre_unite', coordinates: {} }, territory: { kind: 'cahier' as const } }],
          tourComplet: { kind: 'somme' as const },
        })),
      }],
      echelle: 'chacun-le-sien',
      tri: 'manuel',
    }
    const { env } = creerHote(spec)
    const controleur = creerPanneauAnneau(env)
    controleur.choisirRessource({ resource: ressource('autre_unite') })
    controleur.definirCibleAnneau({ kind: 'groupe', groupeId: 'g1' })

    expect(controleur.commettreAvantValider()).toBe(false)
    expect(controleur.retourAjoutRefuse()).toBe(FIGURE_ANNEAU_GROUPE_PLEIN_TEXT)
    expect(env.selectedResource()?.resource_id).toBe('autre_unite')
    expect(spec.anneau!.groupes[0]!.rings).toHaveLength(3)
  })

  it('Anneau : le commit du détail conserve les autres ticks en attente', () => {
    const spec = figurePourPrereglage('anneau', 'commune')!
    const { env, etat } = creerHote(spec)
    const controleur = creerPanneauAnneau(env)
    const selection = controleur.selectionMultiple!
    selection.basculer({ resource: ressource('acces') })
    selection.basculer({ resource: ressource('autre_unite') })
    expect(selection.cellules.map((c) => c.resource)).toEqual(['acces', 'autre_unite'])

    controleur.choisirRessource({ resource: ressource('acces') })
    expect(controleur.commettreAvantValider()).toBe(true)
    expect(etat.spec.anneau!.groupes).toHaveLength(1)
    expect(etat.spec.anneau!.groupes[0]!.rings[0]!.parts.map((p) => p.cell))
      .toEqual([{ resource: 'acces', coordinates: { horizon: '15' } }])

    expect(selection.nombre).toBe(1)
    expect(selection.cellules.map((c) => c.resource)).toEqual(['autre_unite'])
    expect(selection.ajouter()).toBe(true)
    expect(etat.spec.anneau!.groupes).toHaveLength(2)
    expect(etat.spec.anneau!.groupes[1]!.rings[0]!.parts.map((p) => p.cell))
      .toEqual([{ resource: 'autre_unite', coordinates: {} }])
  })

  it('Courbe : le commit du détail conserve les autres ticks en attente', () => {
    const spec = figurePourPrereglage('courbe', 'commune')!
    const { env, etat } = creerHote(spec)
    const controleur = creerPanneauCourbe(env)
    const selection = controleur.selectionMultiple!
    selection.basculer({ resource: ressource('acces') })
    selection.basculer({ resource: ressource('acces_velo') })
    expect(selection.cellules.map((c) => c.resource)).toEqual(['acces', 'acces_velo'])

    controleur.choisirRessource({ resource: ressource('acces') })
    controleur.choisirAxe?.('horizon')
    expect(controleur.commettreAvantValider()).toBe(true)
    expect(etat.spec.courbe!.series.map((s) => s.cell))
      .toEqual([{ resource: 'acces', coordinates: {} }])

    expect(selection.nombre).toBe(1)
    expect(selection.cellules.map((c) => c.resource)).toEqual(['acces_velo'])
    expect(selection.ajouter()).toBe(true)
    expect(etat.spec.courbe!.series.map((s) => s.cell))
      .toEqual([
        { resource: 'acces', coordinates: {} },
        { resource: 'acces_velo', coordinates: {} },
      ])
  })
})
