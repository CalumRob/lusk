/**
 * Règle de Page (#1631, ADR-0059 décisions 6–8) : `CahierPage.regle` au format
 * fermé ADR-0052, une seule évaluation (`evaluerRegle` de #1630) consommée par
 * le sommaire, la pagination, l'Aperçu, le Cahier publié et le plan de lecture
 * PDF ; en « Modifier » la Page reste visible, estompée et marquée. Sans
 * territoire : aucune évaluation, toutes les Pages sont là.
 */
import { existsSync, readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'

import { flushPromises, mount } from '@vue/test-utils'
import { defineComponent, h } from 'vue'
import { createMemoryHistory, createRouter } from 'vue-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { planifierLecturesCritiques, planifierLecturesPage } from '@/atelier/acquisition'
import { cellKey } from '@/atelier/state'
import { CAHIER_SCHEMA_VERSION, parseCahier, type Cahier, type CahierPage } from '../cahier/cahier'
import type { CahierFigureSpec } from '../cahier/figure/types'
import { encodeCahierFragment } from '../cahier/fragment'
import { createDeviceCahierStore } from '../cahier/deviceStore'
import { indexCohorts } from '../cahier/figure/core/cohortes'
import { anneauVide } from '../cahier/figure/anneau/brouillon'
import { documentFigures } from '../cahier/document'
import {
  EVALUATION_CATALOGUE_ECHEC_TEXT, EVALUATION_CHARGEMENT_LABEL, EVALUATION_REGLE_ECHEC_TEXT,
  FIGURE_FILTRE_CONDITION_MANQUANTE_TEXT, FIGURE_FILTRE_CONDITION_NIVEAU_FIGURE_TEXT, FIGURE_FILTRE_EXPRESSION_ILLISIBLE_TEXT,
  FIGURE_RETENTER_LABEL, FIGURE_VALEURS_INDISPONIBLES_TEXT,
  REGLE_AUCUNE_PAGE_TEXT, REGLE_PAGE_MARQUE_SOMMAIRE_LABEL, regleAppliqueSiLabel,
  regleConditionInutiliseeLabel,
} from '../cahier/content'
import { cleIndexCohorte } from '../cahier/figure/core/cohortes'
import { cohortKey } from '../atelier/figureReadPlan'
import PanneauConditionsPage from '../cahier/regles/PanneauConditionsPage.vue'
import { REGISTRE_CONDITIONS, descripteurCondition } from '../cahier/regles/registreConditions'
import type { ApplicationReglePage } from '../cahier/regles/types'
import type { ListeConditionsCahier } from '../cahier/conditions/listeCahier'
import {
  contexteEvaluationRegles, evaluerReglesPages, lettresInutiliseesRegle, pageMasqueeParRegle, pageRegleEnAttente,
  pagesPourFormat, verbaliserRegle,
} from '../cahier/regles/visibilitePage'
import { construireSommaire } from '../cahier/sommaire'
import { identiteContenu } from '../cahier/publication'
import { routes } from '@/router'
import AtelierView from '@/views/AtelierView.vue'
import DocumentEditor from '@/atelier/DocumentEditor.vue'
import CahierPublieView from '@/views/CahierPublieView.vue'
import PresentationPage from '@/cahier/PresentationPage.vue'
import { atelierDiscoveryFixture, atelierReferenceFixture } from './helpers/atelierFixtures'
import { creerApiV2Fixture } from './helpers/v2ApiFixture'

import { LISTE_CONDITIONS_VIDE } from '@/cahier/conditions/listeCahier'
const population = { resource: 'population', coordinates: {} }

const listePopSeuil = (valeur: number): ListeConditionsCahier => ({
  entrees: { A: { condition: { kind: 'valeur', cellule: population, niveauMesure: 'commune', condition: { kind: 'au-moins', valeur } } } },
  allouees: 1,
})
const LISTE_DENSITE_50: ListeConditionsCahier = {
  entrees: { A: { condition: { kind: 'valeur', cellule: { resource: 'densite', coordinates: {} }, niveauMesure: 'commune', condition: { kind: 'au-moins', valeur: 50 } } } },
  allouees: 1,
}
const LISTE_ATTRIBUT_D9: ListeConditionsCahier = {
  entrees: { A: { condition: { kind: 'attribut', attribut: 'classe-densite', niveauMesure: 'commune', valeurs: ['D9'] } } },
  allouees: 1,
}
const LISTE_NIVEAU_REGION: ListeConditionsCahier = {
  entrees: { A: { condition: { kind: 'niveau', niveaux: ['region'] } } },
  allouees: 1,
}


function cahierBrut(pages: unknown[], territoire: unknown = null, conditions?: unknown): unknown {
  return {
    schemaVersion: CAHIER_SCHEMA_VERSION,
    id: 'c-regle',
    title: 'Cahier',
    pages,
    territoire,
    ...(conditions !== undefined ? { conditions } : {}),
  }
}

const pageBrute = (extra: Record<string, unknown> = {}) => ({
  id: 'p1',
  title: 'Page une',
  document: { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Bonjour' }] }] },
  ...extra,
})

describe('règle de Page — format fermé (parseCahier)', () => {
  it('accepte une Page avec une Règle saine (expression sur la liste du Cahier) et la conserve', () => {
    const liste: ListeConditionsCahier = {
      entrees: {
        A: { nom: 'Commune', condition: { kind: 'niveau', niveaux: ['commune', 'epci'] } },
        B: { condition: { kind: 'valeur', cellule: population, niveauMesure: 'commune', condition: { kind: 'au-moins', valeur: 1000 } } },
      },
      allouees: 2,
    }
    const resultat = parseCahier(cahierBrut([pageBrute({ regle: 'A ET B' })], null, liste))
    expect(resultat.ok).toBe(true)
    if (!resultat.ok) return
    expect(resultat.cahier.pages[0]!.regle).toEqual('A ET B')
    expect(resultat.cahier.conditions).toEqual(liste)
  })

  it('les anciens fichiers sans Règle restent valides, sans champ ajouté', () => {
    const resultat = parseCahier(cahierBrut([pageBrute()]))
    expect(resultat.ok).toBe(true)
    if (!resultat.ok) return
    expect('regle' in resultat.cahier.pages[0]!).toBe(false)
  })

  it('refuse un kind inconnu dans la liste, nommé par son chemin', () => {
    const liste = { entrees: { A: { condition: { kind: 'futur-kind', niveaux: ['commune'] } } }, allouees: 1 }
    const resultat = parseCahier(cahierBrut([pageBrute({ regle: 'A' })], null, liste))
    expect(resultat.ok).toBe(false)
    if (resultat.ok) return
    expect(resultat.detail).toContain('conditions.entrees.A.condition.kind')
    expect(resultat.detail).toContain('futur-kind')
  })

  it('refuse une mauvaise lettre (minuscule, hors compteur, chiffre) et une clé fermée en trop', () => {
    const listeAvecCle = (cle: string) => ({ entrees: { [cle]: { condition: { kind: 'niveau', niveaux: ['commune'] } } }, allouees: 1 })
    for (const cle of ['a', 'AB', '1']) {
      const resultat = parseCahier(cahierBrut([pageBrute({ regle: 'A' })], null, listeAvecCle(cle)))
      expect(resultat.ok).toBe(false)
    }
    const listeTrop = { entrees: { A: { condition: { kind: 'niveau', niveaux: ['commune'], surprise: 1 } } }, allouees: 1 }
    const refuse = parseCahier(cahierBrut([pageBrute({ regle: 'A' })], null, listeTrop))
    expect(refuse.ok).toBe(false)
    if (!refuse.ok) expect(refuse.detail).toContain('conditions.entrees.A.condition')
  })

  it('refuse une expression illisible et une lettre inconnue de l’expression', () => {
    const liste = { entrees: { A: { condition: { kind: 'niveau', niveaux: ['commune'] } } }, allouees: 1 }
    const r1 = parseCahier(cahierBrut([pageBrute({ regle: 'A ET' })], null, liste))
    expect(r1.ok).toBe(false)
    if (!r1.ok) expect(r1.detail).toContain('pages[0].regle')

    expect(parseCahier(cahierBrut([pageBrute({ regle: 'A OU Z' })], null, liste)).ok).toBe(false)
    // Sans liste au Cahier, toute lettre nommée est inconnue.
    expect(parseCahier(cahierBrut([pageBrute({ regle: 'A' })])).ok).toBe(false)
  })

  it('refuse l’ancien format objet d’une Règle et une Condition que le registre refuse', () => {
    const ancienFormat = { conditions: { A: { condition: { kind: 'niveau', niveaux: ['commune'] } } }, expression: 'A', auto: false }
    expect(parseCahier(cahierBrut([pageBrute({ regle: ancienFormat })])).ok).toBe(false)
    const listeMauvaise = { entrees: { A: { condition: { kind: 'niveau', niveaux: [] } } }, allouees: 1 }
    const refuse = parseCahier(cahierBrut([pageBrute({ regle: 'A' })], null, listeMauvaise))
    expect(refuse.ok).toBe(false)
    if (!refuse.ok) expect(refuse.detail).toContain('conditions.entrees.A.condition')
  })
})

/* ------------------------------------------------------------ visibilité */

const territoireCommune = atelierReferenceFixture.find((t) => t.territoire === '22001')!
const territoireRegion = atelierReferenceFixture.find((t) => t.type === 'region')!
const ctxVide = { reference: atelierReferenceFixture, cohorts: indexCohorts([]), discovery: atelierDiscoveryFixture }

const pageAvecRegle = (id: string, regle?: string) => ({
  id,
  title: `Page ${id}`,
  document: { type: 'doc', content: [] },
  ...(regle ? { regle } : {}),
}) as unknown as Cahier['pages'][number]

const LISTE_VISIBILITE: ListeConditionsCahier = {
  entrees: {
    A: { condition: { kind: 'niveau', niveaux: ['commune', 'epci'] } },
    B: { condition: { kind: 'niveau', niveaux: ['region'] } },
  },
  allouees: 2,
}

describe('règle de Page — visibilité par Format (une seule évaluation)', () => {
  const pages = [
    pageAvecRegle('sans-regle'),
    pageAvecRegle('communes', 'A'),
    pageAvecRegle('region', 'B'),
  ]

  it('avec un territoire : Oui reste, Non disparaît du Format', () => {
    expect(pagesPourFormat(pages, territoireCommune, ctxVide, LISTE_VISIBILITE).map((p) => p.id)).toEqual(['sans-regle', 'communes'])
    const resultats = evaluerReglesPages(pages, territoireCommune, ctxVide, LISTE_VISIBILITE)
    expect(resultats.get('communes')).toMatchObject({ kind: 'evaluee', correspond: true })
    expect(resultats.get('region')).toMatchObject({ kind: 'evaluee', correspond: false })
    expect(pageMasqueeParRegle(pages[2]!, resultats.get('region'))).toBe(true)
    expect(pageMasqueeParRegle(pages[1]!, resultats.get('communes'))).toBe(false)
    expect(pageMasqueeParRegle(pages[0]!, resultats.get('sans-regle'))).toBe(false)
  })

  it('sans territoire : rien n’est évalué, toutes les Pages restent', () => {
    expect(pagesPourFormat(pages, null, ctxVide, LISTE_VISIBILITE).map((p) => p.id)).toEqual(['sans-regle', 'communes', 'region'])
    expect(evaluerReglesPages(pages, null, ctxVide, LISTE_VISIBILITE).get('region')).toEqual({ kind: 'sans-territoire' })
  })

  it('transitoire de lecture : une Condition Valeur pas encore acquise ne masque pas la Page, puis Non la masque', () => {
    const listeValeur = listePopSeuil(20_000)
    const pageValeur = pageAvecRegle('valeur', 'A')
    // Fait pas encore réglé (ni lu, ni en échec — Évaluation #1653) : Inconnu
    // à l'évaluation, mais la Page est en attente — jamais retirée puis réapparue.
    const enAttente = contexteEvaluationRegles({
      reference: atelierReferenceFixture, cohorts: [], discovery: atelierDiscoveryFixture, territoire: territoireCommune,
    })
    const faitsNonRegles = { referenceReglee: true, celluleReglee: () => false }
    expect(pageRegleEnAttente(pageValeur, faitsNonRegles, listeValeur)).toBe(true)
    expect(pagesPourFormat([pageValeur], territoireCommune, enAttente, listeValeur, (p) => pageRegleEnAttente(p, faitsNonRegles, listeValeur)).map((p) => p.id)).toEqual(['valeur'])

    // Fait réglé SANS donnée (échec ou rien de lu) : la Page est évaluée —
    // Inconnu ne correspond jamais, elle disparaît.
    const faitsReglesSansDonnee = { referenceReglee: true, celluleReglee: () => true }
    expect(pageRegleEnAttente(pageValeur, faitsReglesSansDonnee, listeValeur)).toBe(false)
    expect(pagesPourFormat([pageValeur], territoireCommune, enAttente, listeValeur, (p) => pageRegleEnAttente(p, faitsReglesSansDonnee, listeValeur))).toEqual([])

    // Lecture faite, valeur 5 000 < seuil : Non définitif, la Page disparaît.
    const cohorteLue = [{
      key: cleIndexCohorte(population, 'commune'), cell: population, level: 'commune',
      availability: { status: 'available' },
      values: [{ territory: '22001', type: 'commune', nom: 'Commune A', value: 5_000, status: 'measured', sources: [] }],
    }] as never
    const chargee = contexteEvaluationRegles({
      reference: atelierReferenceFixture, cohorts: cohorteLue, discovery: atelierDiscoveryFixture, territoire: territoireCommune,
    })
    expect(pageRegleEnAttente(pageValeur, faitsReglesSansDonnee, listeValeur)).toBe(false)
    expect(pagesPourFormat([pageValeur], territoireCommune, chargee, listeValeur, (p) => pageRegleEnAttente(p, faitsReglesSansDonnee, listeValeur))).toEqual([])
  })

  it('une région mesurée voit la Page Région et perd la Page Communes', () => {
    expect(pagesPourFormat(pages, territoireRegion, ctxVide, LISTE_VISIBILITE).map((p) => p.id)).toEqual(['sans-regle', 'region'])
  })

  it('verbalisation : la Règle se lit en français sous le titre, sans lettre seule', () => {
    const texte = verbaliserRegle('A', LISTE_VISIBILITE, { discovery: [], reference: atelierReferenceFixture })
    expect(texte).toContain('Commune')
    expect(texte).toContain('EPCI')
    // L’étiquette affichée (#1655) : « S’applique si : … », jamais la lettre seule.
    expect(regleAppliqueSiLabel(texte)).toMatch(/^S’applique si : /)
    expect(regleAppliqueSiLabel(texte)).not.toMatch(/\b[AB]\b/)
  })

  it('lettres inutilisées : signalées par le panneau, jamais une erreur', () => {
    expect(lettresInutiliseesRegle('A', LISTE_VISIBILITE)).toEqual(['B'])
    expect(regleConditionInutiliseeLabel(['B'])).toContain('B')
    expect(lettresInutiliseesRegle('A OU B', LISTE_VISIBILITE)).toEqual([])
  })
})

describe('règle de Page — sommaire : marquee en Modifier, absente en Aperçu', () => {
  it('le drapeau traverse construireSommaire sans changer numéros ni voisines', () => {
    const sommaire = construireSommaire([
      { id: 'p1', label: 'Une', numero: 1, page: true },
      { id: 'p2', label: 'Deux', numero: 2, page: true, regleNonSatisfaite: true },
    ], 'p2')
    expect(sommaire.entrees[1]).toMatchObject({ id: 'p2', numero: '02', regleNonSatisfaite: true })
    expect(REGLE_PAGE_MARQUE_SOMMAIRE_LABEL).toContain('conditions')
  })
})

/* ------------------------------------------------------- registre éditeur */

describe('règle de Page — contrat éditeur du registre', () => {
  it('chaque kind déclare un éditeur : défaut, entrée de sélecteur et valeur lue', () => {
    for (const kind of ['niveau', 'attribut', 'valeur'] as const) {
      const entree = REGISTRE_CONDITIONS[kind]
      expect(entree.editeur).toBeDefined()
      expect(typeof entree.editeur.defaut).toBe('function')
      expect(['kind', 'attribut-reference', 'cellule']).toContain(entree.editeur.entreeSelecteur)
      expect(typeof entree.editeur.valeurLue).toBe('function')
      expect(entree.clesAutorisees).toContain('kind')
      expect(descripteurCondition(kind)?.editeur).toBe(entree.editeur)
    }
    expect(REGISTRE_CONDITIONS.niveau.editeur.defaut()).toEqual({ kind: 'niveau', niveaux: ['commune'] })
    expect(REGISTRE_CONDITIONS.niveau.editeur.valeurLue({ kind: 'niveau', niveaux: ['commune'] }, territoireCommune, ctxVide)).toContain('ommune')
  })
})

/* ------------------------------------------------------------ lectures */

describe('règle de Page — les Cellules des Conditions entrent dans le plan de lecture', () => {
  it('planifierLecturesPage demande la Cellule d’une Condition Valeur, même sans Figure', () => {
    const listeEpci: ListeConditionsCahier = {
      entrees: { A: { condition: { kind: 'valeur', cellule: population, niveauMesure: 'epci', condition: { kind: 'au-moins', valeur: 1 } } } },
      allouees: 1,
    }
    const page = pageAvecRegle('p-valeur', 'A')
    const plan = planifierLecturesPage(page, [], 'commune', [], listeEpci)
    expect(plan.missing).toEqual([{ cell: population, level: 'epci' }])
  })

  it('planifierLecturesCritiques : Figures de la Page critique + Conditions de toutes les Pages, dédupliqué une fois', () => {
    const figureSpecDe = (x: string, y: string): never => ({
      prereglage: 'nuage', mark: 'point', rows: { kind: 'level', level: 'commune' },
      encodings: { x: { resource: x, coordinates: {} }, y: { resource: y, coordinates: {} } },
      display: {}, texts: {},
    }) as never
    const avecFigure = (page: ReturnType<typeof pageAvecRegle>, x: string, y: string) => ({
      ...page,
      document: { type: 'doc', content: [{ type: 'figure', attrs: { spec: figureSpecDe(x, y) } }] },
    }) as unknown as ReturnType<typeof pageAvecRegle>

    const listeCritique: ListeConditionsCahier = {
      entrees: {
        A: { condition: { kind: 'valeur', cellule: population, niveauMesure: 'commune', condition: { kind: 'au-moins', valeur: 1 } } },
        B: { condition: { kind: 'valeur', cellule: { resource: 'densite', coordinates: { annee: '2022' } }, niveauMesure: 'epci', condition: { kind: 'au-moins', valeur: 1 } } },
      },
      allouees: 2,
    }
    const pageCritique = avecFigure(pageAvecRegle('critique', 'A'), 'fig-critique-x', 'fig-critique-y')
    const pageAutre = avecFigure(pageAvecRegle('autre', 'A OU B'), 'fig-autre-x', 'fig-autre-y')

    const cles = (missing: Array<{ cell: { resource: string }; level: string }>) =>
      missing.map((r) => `${r.cell.resource}|${r.level}`).sort()

    // Atelier : Figures de la critique seulement, Conditions de toutes les
    // Pages en critique, population|commune dédupliqué une seule fois.
    const plan = planifierLecturesCritiques([pageCritique, pageAutre], 'critique', [], 'commune', [], [], listeCritique)
    expect(cles(plan.missing)).toEqual([
      'densite|epci', 'fig-critique-x|commune', 'fig-critique-y|commune', 'population|commune',
    ])
    expect(cles(plan.missing)).not.toContain('fig-autre-x|commune')

    // Vue publiée (null) : toutes les Figures sont critiques.
    const planPublie = planifierLecturesCritiques([pageCritique, pageAutre], null, [], 'commune', [], [], listeCritique)
    expect(cles(planPublie.missing)).toEqual([
      'densite|epci', 'fig-autre-x|commune', 'fig-autre-y|commune',
      'fig-critique-x|commune', 'fig-critique-y|commune', 'population|commune',
    ])
  })

  it('planifierLecturesCritiques : lectures supplémentaires du brouillon planifiées pour (Cellule, niveau), dédupliquées, exclues si acquises (round 10)', () => {
    const page = figurePage('p1', 'Page visible')
    const supplementaires = [
      { cell: population, level: 'epci' as const },
      { cell: population, level: 'epci' as const },
      { cell: population, level: 'commune' as const },
    ]
    // La demande de niveau EPCI sort du planificateur une seule fois, même si
    // la couche d'acquisition peut ensuite servir la ressource en cache.
    const plan = planifierLecturesCritiques([page], 'p1', [], 'commune', [], supplementaires)
    expect(plan.missing).toEqual([
      { cell: population, level: 'epci' },
      { cell: population, level: 'commune' },
    ])
    const acquise = [{ cell: population, level: 'epci' }] as never
    const planApres = planifierLecturesCritiques([page], 'p1', acquise, 'commune', [], supplementaires)
    expect(planApres.missing).toEqual([{ cell: population, level: 'commune' }])
  })
})

/* ---------------------------------------------- clé d'index de cohorte */

describe('règle de Page — clé d’index de cohorte (revue r4)', () => {
  it('cleIndexCohorte : le format de l’index des cohortes, distinct de la clé du planificateur', () => {
    expect(cleIndexCohorte(population, 'commune')).toBe(`${cellKey(population)}|commune`)
    expect(cleIndexCohorte(population, 'commune')).not.toBe(cohortKey(population, 'commune'))
  })
})

/* --------------------------------------------------------------- panneau */

describe('règle de Page — panneau des Conditions (composant)', () => {
  const regle = 'A'
  const LISTE_PANNEAU: ListeConditionsCahier = {
    entrees: {
      A: { nom: 'Petite commune', condition: { kind: 'valeur', cellule: { resource: 'densite', coordinates: { annee: '2022' } }, niveauMesure: 'commune', condition: { kind: 'au-moins', valeur: 100 } } },
      B: { condition: { kind: 'niveau', niveaux: ['region'] } },
    },
    allouees: 2,
  }

  it('montre chaque Condition : Oui/Non/Inconnu, valeur lue, nom et lettre inutilisée', async () => {
    const wrapper = mount(PanneauConditionsPage, {
      props: {
        regle,
        conditionsDuCahier: LISTE_PANNEAU,
        territoire: territoireCommune,
        reference: atelierReferenceFixture,
        cohorts: [],
        discovery: atelierDiscoveryFixture,
      },
    })
    await wrapper.get('[data-conditions-page-ouvrir]').trigger('click')
    const texte = wrapper.text()
    // L’étiquette « S’applique si » (#1655) remplace « Conditions de la Page… » :
    // le déclencheur verbalise la Règle courante, le dialogue porte l’étiquette.
    expect(wrapper.get('[data-conditions-page-ouvrir]').text()).toContain('S’applique si : A · Petite commune')
    expect(wrapper.get('.cahier-dialog__title').text()).toBe('S’applique si…')
    // Cartes partagées avec le Filtre : bouton de lettre nommé par la ligne,
    // sélection par défaut sur la première lettre.
    const boutonA = wrapper.get('[data-filtre-condition-lettre="A"]')
    expect(boutonA.attributes('aria-label')).toContain('densité')
    expect(boutonA.attributes('aria-pressed')).toBe('true')
    const carteDe = (lettre: string) => wrapper.findAll('li')
      .find((li) => li.find(`[data-filtre-condition-lettre="${lettre}"]`).exists())!
    // Densité non acquise (aucune cohorte) : Inconnu sur la carte, jamais Non inventé.
    expect(carteDe('A').text()).toContain('Inconnu')
    expect(carteDe('A').text()).not.toContain('Oui ·')
    // B : Niveau Région sur une commune = Non (aucun niveau mesuré à inventer).
    expect(carteDe('B').text()).toContain('Région · Non')
    expect(carteDe('B').text()).not.toContain('sur le territoire')
    // Le nom optionnel de A est éditable dans le détail partagé (slot extra).
    const champNom = wrapper.findAll('input[type="text"]')
      .find((champ) => (champ.element as HTMLInputElement).value === 'Petite commune')
    expect(champNom).toBeDefined()
    // B n’est pas dans l’expression « A » : signalée, pas une erreur.
    expect(texte).toContain(regleConditionInutiliseeLabel(['B']))
  })

  it('bornes du panneau : la conversion partagée émet au-moins, puis entre, puis au-plus', async () => {
    const cohortePopulation = [{
      key: cleIndexCohorte(population, 'commune'), cell: population, level: 'commune',
      availability: { status: 'available' },
      values: [
        { territory: '22001', type: 'commune', nom: 'A', value: 5_000, status: 'measured', sources: [] },
        { territory: '22002', type: 'commune', nom: 'B', value: 30_000, status: 'measured', sources: [] },
        { territory: '29001', type: 'commune', nom: 'C', value: 25_000, status: 'measured', sources: [] },
      ],
    }] as never
    const regleValeur = 'A'
    const wrapper = mount(PanneauConditionsPage, {
      props: {
        regle: regleValeur,
        conditionsDuCahier: listePopSeuil(1_000),
        territoire: territoireCommune,
        reference: atelierReferenceFixture,
        cohorts: cohortePopulation,
        discovery: atelierDiscoveryFixture,
      },
    })
    await wrapper.get('[data-conditions-page-ouvrir]').trigger('click')
    const champ = async (selecteur: string, valeur: string) => {
      const input = wrapper.get(selecteur) as never as { element: HTMLInputElement }
      ;(input.element as HTMLInputElement).value = valeur
      await wrapper.get(selecteur).trigger('change')
    }
    // Minimum tapé, maximum toujours au bout de l'étendue (30 000) : au-moins.
    await champ('[data-filtre-borne-min]', '10000')
    // Maximum ensuite bougé à l'intérieur : entre.
    await champ('[data-filtre-borne-max]', '20000')
    // Minimum ramené au bout bas de l'étendue (5 000) : au-plus.
    await champ('[data-filtre-borne-min]', '5000')
    expect(wrapper.emitted('appliquer')).toBeUndefined()
    await wrapper.get('[data-conditions-page-appliquer]').trigger('click')
    const appliquee = wrapper.emitted('appliquer')![0]![0] as ApplicationReglePage
    expect(appliquee.expression).toBe('A')
    expect(appliquee.liste.entrees.A!.condition).toEqual({ kind: 'valeur', cellule: population, niveauMesure: 'commune', condition: { kind: 'au-plus', valeur: 20_000 } })
  })

  it('les deux poignées aux extrémités : Valeur libre (« Choisissez un seuil »), Appliquer désactivé ; une borne posée réactive', async () => {
    const cohortePopulation = [{
      key: cleIndexCohorte(population, 'commune'), cell: population, level: 'commune',
      availability: { status: 'available' },
      values: [
        { territory: '22001', type: 'commune', nom: 'A', value: 5_000, status: 'measured', sources: [] },
        { territory: '22002', type: 'commune', nom: 'B', value: 30_000, status: 'measured', sources: [] },
        { territory: '29001', type: 'commune', nom: 'C', value: 25_000, status: 'measured', sources: [] },
      ],
    }] as never
    const regleValeur = 'A'
    const wrapper = mount(PanneauConditionsPage, {
      props: {
        regle: regleValeur,
        conditionsDuCahier: listePopSeuil(1_000),
        territoire: territoireCommune,
        reference: atelierReferenceFixture,
        cohorts: cohortePopulation,
        discovery: atelierDiscoveryFixture,
      },
    })
    await wrapper.get('[data-conditions-page-ouvrir]').trigger('click')
    const champ = async (selecteur: string, valeur: string) => {
      const input = wrapper.get(selecteur) as never as { element: HTMLInputElement }
      ;(input.element as HTMLInputElement).value = valeur
      await wrapper.get(selecteur).trigger('change')
    }
    const boutonAppliquer = () => wrapper.get('[data-conditions-page-appliquer]').element as HTMLButtonElement
    // Minimum ramené au bout bas (5 000), maximum toujours au bout haut (30 000) : libre.
    await champ('[data-filtre-borne-min]', '5000')
    expect(wrapper.text()).toContain('Posez une borne pour A, ou retirez-la.')
    expect(boutonAppliquer().disabled).toBe(true)
    // A11y (rounds 9–10) : le bouton désactivé est décrit par le bloc d'erreurs
    // relié, dont l'id est propre à cette instance du panneau (useId).
    const decritPar = wrapper.get('[data-conditions-page-appliquer]').attributes('aria-describedby')
    expect(decritPar).toBeTruthy()
    expect(wrapper.get(`#${decritPar}`).text()).toContain('Posez une borne pour A, ou retirez-la.')
    expect(wrapper.emitted('appliquer')).toBeUndefined()
    // Une borne haute posée : au-plus, Appliquer se réactive.
    await champ('[data-filtre-borne-max]', '20000')
    expect(boutonAppliquer().disabled).toBe(false)
    // Borne basse ensuite posée à l’intérieur : entre, applicable.
    await champ('[data-filtre-borne-min]', '10000')
    await wrapper.get('[data-conditions-page-appliquer]').trigger('click')
    const appliquee = wrapper.emitted('appliquer')![0]![0] as ApplicationReglePage
    expect(appliquee.liste.entrees.A!.condition).toEqual({
      kind: 'valeur', cellule: population, niveauMesure: 'commune',
      condition: { kind: 'entre', minimum: 10_000, maximum: 20_000 },
    })
  })

  it('une Valeur neuve démarre libre : carte « Choisissez un seuil », Appliquer désactivé', async () => {
    const wrapper = mount(PanneauConditionsPage, {
      props: { regle: undefined, territoire: territoireCommune, reference: atelierReferenceFixture, cohorts: [], discovery: atelierDiscoveryFixture },
    })
    await wrapper.get('[data-conditions-page-ouvrir]').trigger('click')
    await wrapper.get('[data-filtre-ajouter-condition]').trigger('click')
    await wrapper.get('[data-filtre-choix-cellule="densite"]').trigger('click')
    expect(wrapper.text()).toContain('Choisissez un seuil')
    expect((wrapper.get('[data-conditions-page-appliquer]').element as HTMLButtonElement).disabled).toBe(true)
    // Round 5 : la raison nomme la lettre, à côté du bouton (même phrase que le dialogue de figure).
    expect(wrapper.get('.regle-panneau__erreurs').text()).toContain('Posez une borne pour A, ou retirez-la.')
    expect(wrapper.emitted('appliquer')).toBeUndefined()
  })

  it('brouillon : la Valeur ajoutée demande sa lecture une fois au plan partagé, « lecture en cours » puis glissières ; autre niveau → nouvelle demande (round 9)', async () => {
    const celluleDensite = { resource: 'densite', coordinates: { annee: '2022' } }
    const cohorte = (level: string, valeurs: number[]) => ({
      key: cleIndexCohorte(celluleDensite, level), cell: celluleDensite, level,
      availability: { status: 'available' },
      values: valeurs.map((value, i) => ({
        territory: `t${i}`, type: level, nom: `T${i}`, value, status: 'measured', sources: [],
      })),
    }) as never
    const demandes: unknown[] = []
    let resoudreLecture: (() => void) | null = null
    const demanderLectures = vi.fn((reads: readonly unknown[]) => {
      demandes.push(...reads)
      return new Promise<void>((resoudre) => { resoudreLecture = resoudre })
    })
    const wrapper = mount(PanneauConditionsPage, {
      props: {
        regle: undefined, territoire: territoireCommune, reference: atelierReferenceFixture,
        cohorts: [], discovery: atelierDiscoveryFixture, demanderLectures,
      },
    })
    await wrapper.get('[data-conditions-page-ouvrir]').trigger('click')
    await wrapper.get('[data-filtre-ajouter-condition]').trigger('click')
    await wrapper.get('[data-filtre-choix-cellule="densite"]').trigger('click')
    await flushPromises()
    // Ouverture = demande vide (prérequis référence/catalogue, round 6) ;
    // puis une seule demande de lecture, à la Cellule et au niveau mesuré ;
    // en vol : lecture en cours.
    expect(demanderLectures).toHaveBeenCalledTimes(2)
    expect(demanderLectures.mock.calls[0]?.[0]).toEqual([])
    expect(demandes).toEqual([{ cell: celluleDensite, level: 'commune' }])
    expect(wrapper.find('[data-filtre-lecture]').exists()).toBe(true)
    expect(wrapper.find('[data-filtre-borne-min]').exists()).toBe(false)

    // Acquisition simulée (le plan partagé fusionne la cohorte au contexte).
    resoudreLecture!()
    await wrapper.setProps({ cohorts: [cohorte('commune', [5_000, 30_000, 25_000])] })
    await flushPromises()
    expect(wrapper.find('[data-filtre-borne-min]').exists()).toBe(true)
    expect(wrapper.find('[data-filtre-etendue]').text()).toMatch(/30\s000/)
    expect(demanderLectures).toHaveBeenCalledTimes(2)

    // « Mesurée sur » passe aux EPCI : nouvelle demande, lecture en cours, puis étendue EPCI.
    await wrapper.get('[data-filtre-niveau]').setValue('epci')
    await flushPromises()
    expect(demanderLectures).toHaveBeenCalledTimes(3)
    expect(demandes.at(-1)).toEqual({ cell: celluleDensite, level: 'epci' })
    expect(wrapper.find('[data-filtre-lecture]').exists()).toBe(true)
    resoudreLecture!()
    await wrapper.setProps({
      cohorts: [cohorte('commune', [5_000, 30_000, 25_000]), cohorte('epci', [90_000, 154_167])],
    })
    await flushPromises()
    expect(wrapper.find('[data-filtre-borne-min]').exists()).toBe(true)
    expect(wrapper.find('[data-filtre-etendue]').text()).toMatch(/154\s167/)
  })

  it('brouillon en échec : le détail montre « valeurs indisponibles » dans le panneau seulement (round 10)', async () => {
    const regleValeur = 'A'
    const wrapper = mount(PanneauConditionsPage, {
      props: {
        regle: regleValeur,
        conditionsDuCahier: listePopSeuil(1_000),
        territoire: territoireCommune,
        reference: atelierReferenceFixture,
        cohorts: [],
        discovery: atelierDiscoveryFixture,
        erreurLecture: FIGURE_VALEURS_INDISPONIBLES_TEXT,
      },
    })
    await wrapper.get('[data-conditions-page-ouvrir]').trigger('click')
    expect(wrapper.find('[data-filtre-erreur]').text()).toBe(FIGURE_VALEURS_INDISPONIBLES_TEXT)
    expect(wrapper.find('[data-filtre-borne-min]').exists()).toBe(false)
  })

  it('sans territoire : le brouillon lit quand même sa Cellule (lire ≠ évaluer), la carte reste « Sans territoire » seuil posé (round 10)', async () => {
    const celluleDensite = { resource: 'densite', coordinates: { annee: '2022' } }
    const cohorteCommune = [{
      key: cleIndexCohorte(celluleDensite, 'commune'), cell: celluleDensite, level: 'commune',
      availability: { status: 'available' },
      values: [
        { territory: '22001', type: 'commune', nom: 'A', value: 5_000, status: 'measured', sources: [] },
        { territory: '22002', type: 'commune', nom: 'B', value: 30_000, status: 'measured', sources: [] },
      ],
    }] as never
    const demanderLectures = vi.fn(async () => undefined)
    const wrapper = mount(PanneauConditionsPage, {
      props: {
        regle: undefined, territoire: null, reference: atelierReferenceFixture,
        cohorts: [], discovery: atelierDiscoveryFixture, demanderLectures,
      },
    })
    await wrapper.get('[data-conditions-page-ouvrir]').trigger('click')
    await wrapper.get('[data-filtre-ajouter-condition]').trigger('click')
    await wrapper.get('[data-filtre-choix-cellule="densite"]').trigger('click')
    await flushPromises()
    // Lire n'est pas évaluer : la lecture part même sans territoire courant
    // (ouverture = demande vide de prérequis, round 6).
    expect(demanderLectures).toHaveBeenCalledTimes(2)
    await wrapper.setProps({ cohorts: cohorteCommune })
    await flushPromises()
    expect(wrapper.find('[data-filtre-borne-min]').exists()).toBe(true)
    // Seuil posé : toujours aucune évaluation sans territoire, rien d'émis.
    const min = wrapper.get('[data-filtre-borne-min]') as never as { element: HTMLInputElement }
    ;(min.element as HTMLInputElement).value = '10000'
    await wrapper.get('[data-filtre-borne-min]').trigger('change')
    await flushPromises()
    expect(wrapper.text()).toContain('Sans territoire')
    expect(wrapper.text()).not.toContain('Oui ·')
    expect(wrapper.text()).not.toContain('Non ·')
    expect(wrapper.emitted('appliquer')).toBeUndefined()
  })

  it('mesure sur un ancêtre : « son EPCI » sur la carte et dans « Mesurée sur », jamais le pluriel du Filtre', async () => {
    const regleAncetre = 'A'
    const listeAncetre: ListeConditionsCahier = {
      entrees: { A: { condition: { kind: 'valeur', cellule: population, niveauMesure: 'epci', condition: { kind: 'au-moins', valeur: 50_000 } } } },
      allouees: 1,
    }
    const wrapper = mount(PanneauConditionsPage, {
      props: {
        regle: regleAncetre,
        conditionsDuCahier: listeAncetre,
        territoire: territoireCommune,
        reference: atelierReferenceFixture,
        cohorts: [],
        discovery: atelierDiscoveryFixture,
      },
    })
    await wrapper.get('[data-conditions-page-ouvrir]').trigger('click')
    expect(wrapper.text()).toContain('mesurée sur son EPCI')
    const options = wrapper.findAll('[data-filtre-niveau] option').map((o) => o.text().trim())
    expect(options).toEqual(['le territoire', 'son EPCI', 'son département', 'sa Région'])
    expect(wrapper.text()).not.toContain('les EPCI')
    expect(wrapper.text()).not.toContain('mesurée sur les communes')
  })

  it('coordonnée manquante permanente : la carte dit l’incomplétude plutôt que « pour l’instant » (#1654 revue)', async () => {
    const discoveryAnnee = [...atelierDiscoveryFixture, {
      resource_id: 'pop_annee', label: 'Population datée', unit: 'hab.',
      cellule: { coordinates: [{ name: 'annee', label: 'Année', values: [{ value: '2023', label: '2023' }] }], default_point: {} },
    }] as never
    const wrapper = mount(PanneauConditionsPage, {
      props: {
        regle: 'A',
        conditionsDuCahier: {
          entrees: { A: { condition: { kind: 'valeur', cellule: { resource: 'pop_annee', coordinates: {} }, niveauMesure: 'commune', condition: { kind: 'au-moins', valeur: 1 } } } },
          allouees: 1,
        },
        territoire: territoireCommune,
        reference: atelierReferenceFixture,
        cohorts: [],
        discovery: discoveryAnnee,
      },
    })
    await wrapper.get('[data-conditions-page-ouvrir]').trigger('click')
    expect(wrapper.find('[data-filtre-incomplet]').text()).toContain('Année')
    expect(wrapper.text()).not.toContain('pour l’instant')
  })

  it('suppression : le brouillon de Règle prime sur son usage committed, les usages des autres portées comptent (#1654 revue)', async () => {
    const wrapper = mount(PanneauConditionsPage, {
      props: {
        regle: 'A',
        conditionsDuCahier: LISTE_PANNEAU,
        clefRegle: 'p1:regle',
        utilisations: {
          A: [{ clef: 'p1:regle', libelle: 'Règle de la page « Page une »' }],
          B: [{ clef: 'p2:fig9', libelle: 'Figure de la page « Autre »' }],
        },
        territoire: territoireCommune,
        reference: atelierReferenceFixture,
        cohorts: [],
        discovery: atelierDiscoveryFixture,
      },
    })
    await wrapper.get('[data-conditions-page-ouvrir]').trigger('click')
    // Le brouillon nomme encore A : refus, même si l'usage committed de cette
    // Règle ne compte pas en double.
    await wrapper.get('[data-filtre-retirer-condition="A"]').trigger('click')
    expect(wrapper.find('[data-filtre-condition-lettre="A"]').exists()).toBe(true)
    expect(wrapper.text()).toContain('La condition A est encore utilisée')
    // Brouillon vidé : A ne sert plus qu'à l'ancienne Règle committed de cette
    // Page, que le brouillon remplace — suppression autorisée.
    const champ = wrapper.find('[data-filtre-expression]')
    ;(champ.element as HTMLInputElement).value = ''
    await champ.trigger('input')
    await wrapper.get('[data-filtre-retirer-condition="A"]').trigger('click')
    expect(wrapper.find('[data-filtre-condition-lettre="A"]').exists()).toBe(false)
    // B sert à une figure d'une autre Page : refus, usage nommé.
    await wrapper.get('[data-filtre-retirer-condition="B"]').trigger('click')
    expect(wrapper.find('[data-filtre-condition-lettre="B"]').exists()).toBe(true)
    expect(wrapper.text()).toContain('La condition B est encore utilisée')
    expect(wrapper.text()).toContain('Autre')
  })

  it('ajouter une Condition émet une Règle valide seulement à l’application', async () => {
    const wrapper = mount(PanneauConditionsPage, {
      props: { regle: undefined, territoire: territoireCommune, reference: atelierReferenceFixture, cohorts: [], discovery: atelierDiscoveryFixture },
    })
    await wrapper.get('[data-conditions-page-ouvrir]').trigger('click')
    // « Ajouter une condition » ouvre le sélecteur PARTAGÉ ; le kind Niveau y
    // est offert en entrée propre (depuis le registre, jamais en dur).
    await wrapper.get('[data-filtre-ajouter-condition]').trigger('click')
    await wrapper.get('[data-condition-kind="niveau"]').trigger('click')
    // Rien n’est émis avant l’application : le brouillon local protège le fichier.
    expect(wrapper.find('[data-filtre-condition-lettre="A"]').exists()).toBe(true)
    expect(wrapper.emitted('appliquer')).toBeUndefined()
    await wrapper.get('[data-conditions-page-appliquer]').trigger('click')
    const emis = wrapper.emitted('appliquer')
    expect(emis).toBeDefined()
    const appliquee = emis![0]![0] as ApplicationReglePage
    expect(Object.keys(appliquee.liste.entrees)).toEqual(['A'])
    expect(parseCahier(cahierBrut(
      [pageBrute(appliquee.expression ? { regle: appliquee.expression } : {})], null, appliquee.liste,
    )).ok).toBe(true)
  })
})

/* --------------------------------------------------------- garde dev-only */

describe('règle de Page — l’édition n’existe que sur le serveur de développement', () => {
  it('le chargeur atteint le panneau seulement derrière import.meta.env.DEV', () => {
    const source = readFileSync(join(process.cwd(), 'src/cahier/chargerComposantConditionsPage.ts'), 'utf8')
    expect(source).toContain('import.meta.env.DEV')
    expect(source).toContain("import('./regles/PanneauConditionsPage.vue')")
    const atelier = readFileSync(join(process.cwd(), 'src/views/AtelierView.vue'), 'utf8')
    // La vue ne connaît que le wrapper ; le wrapper est le seul à nommer le chargeur gardé.
    expect(atelier).toContain("from '@/atelier/ConditionsPage.vue'")
    expect(atelier).not.toContain('chargerComposantConditionsPage')
    expect(atelier).not.toContain("from '@/cahier/regles/PanneauConditionsPage.vue'")
    expect(atelier).not.toContain("from '../cahier/regles/PanneauConditionsPage.vue'")
    const wrapper = readFileSync(join(process.cwd(), 'src/atelier/ConditionsPage.vue'), 'utf8')
    expect(wrapper).toContain('chargerComposantConditionsPage')
    expect(wrapper).not.toContain("PanneauConditionsPage.vue'")
  })
})

/* ------------------------------------------------------- Atelier intégré */

class ResizeObserverMock { observe() {} unobserve() {} disconnect() {} }

const figurePage = (id: string, titre: string, regle?: string): CahierPage => ({
  id,
  title: titre,
  document: { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: titre }] }] },
  ...(regle ? { regle } : {}),
})

const cahierIntegre = (): Cahier => ({
  schemaVersion: CAHIER_SCHEMA_VERSION,
  id: 'cahier-regle-integre',
  title: 'Cahier Règle',
  territoire: { type: 'commune', id: '22001', nom: 'Commune A' },
  conditions: LISTE_NIVEAU_REGION,
  pages: [
    figurePage('p1', 'Page visible'),
    figurePage('p2', 'Page région', 'A'),
  ],
}) as unknown as Cahier

let wrappers: Array<{ unmount: () => void }> = []

async function stabiliser(wrapper: { vm: { $nextTick: () => Promise<void> } }): Promise<void> {
  for (let i = 0; i < 8; i++) { await flushPromises(); await wrapper.vm.$nextTick() }
}

async function monterAtelier(cahier: Cahier, options: { teleport?: boolean } = {}) {
  createDeviceCahierStore(window.localStorage).save(cahier)
  const router = createRouter({ history: createMemoryHistory(), routes })
  await router.push('/atelier#' + await encodeCahierFragment(cahier))
  await router.isReady()
  const Hote = defineComponent({ setup() { return () => h(AtelierView) } })
  const wrapper = mount(Hote, { global: { plugins: [router], ...(options.teleport ? { stubs: { teleport: true } } : {}) } })
  wrappers.push(wrapper)
  await stabiliser(wrapper)
  return wrapper
}

beforeEach(() => { wrappers = []; vi.stubGlobal('ResizeObserver', ResizeObserverMock); window.localStorage.clear() })

afterEach(async () => {
  for (const w of wrappers.splice(0)) { try { w.unmount() } catch { /* déjà démonté */ } }
  await flushPromises()
  vi.unstubAllGlobals()
  window.localStorage.clear()
})

describe('règle de Page — Atelier : Modifier garde, Aperçu retire', () => {
  it('Modifier : la Page Région sur une commune est marquée au sommaire, estompée et verbalisée', async () => {
    const base = creerApiV2Fixture({ reference: atelierReferenceFixture, ressources: [] })
    vi.stubGlobal('fetch', base)
    const wrapper = await monterAtelier(cahierIntegre())

    const versP2 = wrapper.findAll('[data-sommaire-id="p2"] a')
    expect(versP2.length).toBeGreaterThan(0)
    expect(wrapper.find('[data-sommaire-id="p2"]').text()).toContain(REGLE_PAGE_MARQUE_SOMMAIRE_LABEL)
    await versP2[versP2.length - 1]!.trigger('click')
    await stabiliser(wrapper)

    expect(wrapper.find('[data-page="p2"]').exists()).toBe(true)
    expect(wrapper.find('[data-page="p2"]').classes()).toContain('atelier-page--estompee-regle')
    expect(wrapper.find('[data-page="p2"]').text()).toContain('S’applique si')
    expect(wrapper.find('[data-page="p2"]').text()).toContain('Région')
  })

  it('wrapper ConditionsPage : le territoire injecté arrive au panneau, jamais perdu en template (revue #1636)', async () => {
    const { default: ConditionsPage } = await import('../atelier/ConditionsPage.vue')
    const { ref: refVue } = await import('vue')
    const wrapper = mount(ConditionsPage, {
      global: {
        provide: {
          reglePageCourante: refVue(pageAvecRegle('p2', 'A')),
          conditionsCahier: refVue(LISTE_NIVEAU_REGION),
          cahierTerritoire: refVue(territoireCommune),
          cahierFigureContext: {
            reference: refVue(atelierReferenceFixture),
            cohorts: refVue([]),
            discovery: refVue(atelierDiscoveryFixture),
          },
          appliquerReglePage: vi.fn(),
        },
      },
    })
    for (let tour = 0; tour < 10 && !wrapper.find('[data-conditions-page-ouvrir]').exists(); tour += 1) {
      await flushPromises()
    }
    await wrapper.get('[data-conditions-page-ouvrir]').trigger('click')
    await flushPromises()
    const carteA = wrapper.findAll('li')
      .find((li) => li.find('[data-filtre-condition-lettre="A"]').exists())!
    expect(carteA.text()).toContain('Non')
    expect(carteA.text()).not.toContain('Sans territoire')
  })

  it('Aperçu : la Page Région est absente du sommaire, de la pagination et du corps', async () => {
    const base = creerApiV2Fixture({ reference: atelierReferenceFixture, ressources: [] })
    vi.stubGlobal('fetch', base)
    const wrapper = await monterAtelier(cahierIntegre())

    const versP2 = wrapper.findAll('[data-sommaire-id="p2"] a')
    await versP2[versP2.length - 1]!.trigger('click')
    await stabiliser(wrapper)
    const apercu = wrapper.findAll('button').find((b) => b.text().includes('Aperçu'))
    await apercu!.trigger('click')
    await stabiliser(wrapper)

    expect(wrapper.findAll('[data-sommaire-id="p2"]')).toHaveLength(0)
    expect(wrapper.find('[data-page="p2"]').exists()).toBe(false)
    expect(wrapper.find('[data-page="p1"]').exists()).toBe(true)
    // La pagination ne nomme plus la Page disparue comme voisine.
    expect(wrapper.text()).not.toContain('Page région')
  })

  it('Aperçu : Cellules de Condition encore en lecture, la Page n’est retirée qu’après la lecture Non (faux client différé)', async () => {
    const base = creerApiV2Fixture({
      reference: atelierReferenceFixture,
      ressources: [{
        id: 'population', unit: 'hab.', composable: true,
        parNiveau: { commune: [['22001', 5_000], ['22002', 30_000], ['29001', 25_000], ['29002', null]] },
      }],
    })
    const enAttente: Array<{ url: string; resoudre: (reponse: Response) => void }> = []
    const fetchMock = vi.fn((url: string | URL | Request) => {
      const texte = String(url)
      if (texte.startsWith('/api/v2/values/population')) {
        return new Promise<Response>((resoudre) => { enAttente.push({ url: texte, resoudre }) })
      }
      return base(texte)
    }) as never
    vi.stubGlobal('fetch', fetchMock)

    const regleValeur = 'A'
    const cahier = {
      ...cahierIntegre(),
      id: 'cahier-regle-pending',
      conditions: listePopSeuil(20_000),
      pages: [figurePage('p1', 'Page visible'), figurePage('p2', 'Page population', regleValeur)],
    } as unknown as Cahier
    const wrapper = await monterAtelier(cahier)

    const apercu = wrapper.findAll('button').find((b) => b.text().includes('Aperçu'))
    await apercu!.trigger('click')
    await stabiliser(wrapper)

    // Lecture de Condition encore en vol : aucune Page retirée pour Inconnu.
    expect(enAttente.length).toBeGreaterThan(0)
    expect(wrapper.findAll('[data-sommaire-id="p2"]')).not.toHaveLength(0)

    for (const attente of enAttente.splice(0)) attente.resoudre(await base(attente.url))
    await stabiliser(wrapper)

    // 5 000 < 20 000 : Non définitif, la Page disparaît du sommaire et du corps.
    expect(wrapper.findAll('[data-sommaire-id="p2"]')).toHaveLength(0)
    expect(wrapper.find('[data-page="p2"]').exists()).toBe(false)
    expect(wrapper.find('[data-page="p1"]').exists()).toBe(true)
  })

  it('brouillon du panneau : la Valeur ajoutée lit sa Cellule une fois via le plan partagé (faux client différé), glissières après résolution ; autre niveau mesuré → nouvelle lecture (round 9)', { timeout: 30_000 }, async () => {
    const base = creerApiV2Fixture({
      reference: atelierReferenceFixture,
      ressources: [{
        id: 'population', unit: 'hab.', composable: true,
        parNiveau: {
          commune: [['22001', 5_000], ['22002', 30_000], ['29001', 25_000]],
          epci: [['200000001', 154_167], ['200000002', 90_000]],
        },
      }],
    })
    const enAttente: Array<{ url: string; resoudre: (reponse: Response) => void }> = []
    let appelsPopulation = 0
    const fetchMock = vi.fn((url: string | URL | Request) => {
      const texte = String(url)
      if (texte.startsWith('/api/v2/values/population')) {
        appelsPopulation += 1
        return new Promise<Response>((resoudre) => { enAttente.push({ url: texte, resoudre }) })
      }
      return base(texte)
    }) as never
    vi.stubGlobal('fetch', fetchMock)

    const cahier = {
      ...cahierIntegre(),
      id: 'cahier-regle-brouillon-lecture',
      pages: [figurePage('p1', 'Page visible'), figurePage('p2', 'Page à régler')],
    } as unknown as Cahier
    const wrapper = await monterAtelier(cahier)
    const versP2 = wrapper.findAll('[data-sommaire-id="p2"] a')
    await versP2[versP2.length - 1]!.trigger('click')
    await stabiliser(wrapper)

    const resoudreEnAttente = async () => {
      for (let tour = 0; tour < 3; tour += 1) {
        for (const attente of enAttente.splice(0)) attente.resoudre(await base(attente.url))
        await stabiliser(wrapper)
      }
    }

    // Le panneau est un composant asynchrone dev-only dans la boîte à outils,
    // montée avec l'éditeur : attendre le bouton en temps réel.
    await vi.waitFor(() => {
      expect(wrapper.find('[data-conditions-page-ouvrir]').exists()).toBe(true)
    }, { timeout: 15_000, interval: 50 })
    await wrapper.get('[data-conditions-page-ouvrir]').trigger('click')
    await stabiliser(wrapper)
    await wrapper.get('[data-filtre-ajouter-condition]').trigger('click')
    await stabiliser(wrapper)
    await wrapper.get('[data-filtre-choix-cellule="population"]').trigger('click')
    await stabiliser(wrapper)
    expect(wrapper.text()).toContain('Choisissez un seuil')
    expect(typeof wrapper.findComponent(PanneauConditionsPage).props('demanderLectures')).toBe('function')
    await vi.waitFor(() => {
      expect(appelsPopulation).toBeGreaterThan(0)
    }, { timeout: 4_000, interval: 50 })
    await stabiliser(wrapper)

    // La lecture du brouillon part UNE fois par le plan partagé ; en cours, le
    // panneau montre l'état « lecture en cours » du Filtre, sans glissières.
    expect(appelsPopulation).toBe(1)
    expect(wrapper.find('[data-filtre-lecture]').exists()).toBe(true)
    expect(wrapper.find('[data-filtre-borne-min]').exists()).toBe(false)

    await resoudreEnAttente()
    // Cohorte acquise : étendue + glissières + champs, toujours libre (aucun seuil).
    expect(wrapper.find('[data-filtre-borne-min]').exists()).toBe(true)
    expect(wrapper.find('[data-filtre-etendue]').text()).toMatch(/30\s000/)
    expect(wrapper.text()).toContain('Choisissez un seuil')

    // « Mesurée sur » change de niveau : nouvelle lecture au niveau EPCI par le
    // même plan (la couche d'acquisition peut servir sa ressource en cache —
    // l'observable est la cohorte EPCI et son étendue).
    await wrapper.get('[data-filtre-niveau]').setValue('epci')
    await stabiliser(wrapper)
    await resoudreEnAttente()
    expect(wrapper.find('[data-filtre-borne-min]').exists()).toBe(true)
    expect(wrapper.find('[data-filtre-etendue]').text()).toMatch(/154\s167/)
  })

  it('brouillon en échec pendant une lecture critique en vol : l’erreur du brouillon reste dans le panneau, l’état de la Page est intact (round 10)', { timeout: 30_000 }, async () => {
    const base = creerApiV2Fixture({
      reference: atelierReferenceFixture,
      ressources: [
        {
          id: 'population', unit: 'hab.', composable: true,
          parNiveau: { commune: [['22001', 5_000], ['22002', 30_000]] },
        },
        {
          id: 'densite', unit: 'hab/km²', composable: false,
          parNiveau: { commune: [['22001', 100], ['22002', 200]] },
        },
      ],
    })
    const enAttente: Array<{ url: string; resoudre: (reponse: Response) => void }> = []
    const fetchMock = vi.fn((url: string | URL | Request) => {
      const texte = String(url)
      if (texte.startsWith('/api/v2/values/population') || texte.startsWith('/api/v2/values/densite')) {
        return new Promise<Response>((resoudre) => { enAttente.push({ url: texte, resoudre }) })
      }
      return base(texte)
    }) as never
    vi.stubGlobal('fetch', fetchMock)
    const repondre = async (fragment: string, reponse?: Response) => {
      for (let tour = 0; tour < 3; tour += 1) {
        const cibles = enAttente.filter((a) => a.url.includes(fragment))
        for (const attente of cibles.splice(0)) {
          attente.resoudre(reponse ? reponse.clone() : await base(attente.url))
          enAttente.splice(enAttente.indexOf(attente), 1)
        }
        await stabiliser(wrapper)
      }
    }
    const erreur500 = () => new Response(JSON.stringify({ detail: { message: 'boom lecture' } }), { status: 500 })

    const regleCritique = 'A'
    const cahier = {
      ...cahierIntegre(),
      id: 'cahier-regle-brouillon-echec',
      conditions: listePopSeuil(20_000),
      pages: [figurePage('p1', 'Page critique', regleCritique), figurePage('p2', 'Page à régler')],
    } as unknown as Cahier
    const wrapper = await monterAtelier(cahier)
    // Lecture critique (Règle stockée de p1) en vol, différée par le faux client.
    await vi.waitFor(() => {
      expect(enAttente.some((a) => a.url.includes('population'))).toBe(true)
    }, { timeout: 10_000, interval: 50 })
    expect(wrapper.findComponent(PresentationPage).props('erreur')).toBeFalsy()

    const versP2 = wrapper.findAll('[data-sommaire-id="p2"] a')
    await versP2[versP2.length - 1]!.trigger('click')
    await stabiliser(wrapper)
    await vi.waitFor(() => {
      expect(wrapper.find('[data-conditions-page-ouvrir]').exists()).toBe(true)
    }, { timeout: 15_000, interval: 50 })
    await wrapper.get('[data-conditions-page-ouvrir]').trigger('click')
    await stabiliser(wrapper)
    await wrapper.get('[data-filtre-ajouter-condition]').trigger('click')
    await stabiliser(wrapper)
    await wrapper.get('[data-filtre-choix-cellule="densite"]').trigger('click')
    await vi.waitFor(() => {
      expect(enAttente.some((a) => a.url.includes('densite'))).toBe(true)
    }, { timeout: 10_000, interval: 50 })

    // Le brouillon échoue pendant que la critique est toujours en vol : son
    // erreur ne vit que dans le panneau, jamais sur la Page.
    await repondre('densite', erreur500())
    // Le brouillon lit une Cellule de Condition : son échec est nommé comme tel.
    expect(wrapper.find('[data-filtre-erreur]').text()).toBe(EVALUATION_REGLE_ECHEC_TEXT)
    expect(wrapper.findComponent(PresentationPage).props('erreur')).toBeFalsy()

    // La critique échoue à son tour : l'erreur de la Page apparaît alors, et
    // seulement alors (l'échec du brouillon ne l'a ni posée ni effacée).
    await repondre('population', erreur500())
    expect(wrapper.findComponent(PresentationPage).props('erreur')).toBe(EVALUATION_REGLE_ECHEC_TEXT)
  })

  it('Aperçu : lecture de Condition en échec — Page évaluée et absente après règlement, reprise à la tentative suivante (faux client)', async () => {
    let refuser = true
    let appelsPopulation = 0
    const base = creerApiV2Fixture({
      reference: atelierReferenceFixture,
      ressources: [{
        id: 'population', unit: 'hab.', composable: true,
        parNiveau: { commune: [['22001', 30_000], ['22002', 30_000]] },
      }],
    })
    const fetchMock = vi.fn(async (url: string | URL | Request) => {
      const texte = String(url)
      if (texte.startsWith('/api/v2/values/population')) {
        appelsPopulation += 1
        if (refuser) return new Response(JSON.stringify({ detail: { message: 'boom lecture' } }), { status: 500 })
      }
      return base(texte)
    }) as never
    vi.stubGlobal('fetch', fetchMock)

    const regleValeur = 'A'
    const cahier = {
      ...cahierIntegre(),
      id: 'cahier-regle-echec',
      conditions: listePopSeuil(20_000),
      pages: [figurePage('p1', 'Page visible'), figurePage('p2', 'Page population', regleValeur)],
    } as unknown as Cahier
    const wrapper = await monterAtelier(cahier)

    const apercu = wrapper.findAll('button').find((b) => b.text().includes('Aperçu'))
    await apercu!.trigger('click')
    await stabiliser(wrapper)

    // Échec réglé : plus rien en vol, la Page est évaluée Inconnu → absente,
    // jamais laissée visible indéfiniment en « attente ».
    expect(appelsPopulation).toBeGreaterThan(0)
    expect(wrapper.findAll('[data-sommaire-id="p2"]')).toHaveLength(0)
    // Surface d'erreur EXISTANTE de l'Atelier pour les lectures : le message
    // porté à la présentation (nœuds de figure + Sources), nommé par genre de
    // fait — ici la donnée de la Règle de la Page.
    expect(wrapper.findComponent(PresentationPage).props('erreur')).toBe(EVALUATION_REGLE_ECHEC_TEXT)
    const appelsApresEchec = appelsPopulation

    // Aucune relance automatique (#1653) : ni changement de Page ni de mode ne
    // relit — seul « Réessayer » relance, une fois, et dit Oui (30 000 ≥ 20 000).
    refuser = false
    const modifier = wrapper.findAll('button').find((b) => b.text().includes('Modifier'))
    await modifier!.trigger('click')
    await stabiliser(wrapper)
    const versP2 = wrapper.findAll('[data-sommaire-id="p2"] a')
    await versP2[versP2.length - 1]!.trigger('click')
    await stabiliser(wrapper)
    expect(appelsPopulation).toBe(appelsApresEchec)

    const reessayerBouton = wrapper.findAll('button').find((b) => b.text() === FIGURE_RETENTER_LABEL)
    expect(reessayerBouton).toBeTruthy()
    await reessayerBouton!.trigger('click')
    await stabiliser(wrapper)
    expect(appelsPopulation).toBeGreaterThan(appelsApresEchec)

    const apercu2 = wrapper.findAll('button').find((b) => b.text().includes('Aperçu'))
    await apercu2!.trigger('click')
    await stabiliser(wrapper)
    expect(wrapper.findAll('[data-sommaire-id="p2"]')).not.toHaveLength(0)
    // Reprise réussie : l'erreur de lecture est levée sur la même surface.
    expect(wrapper.findComponent(PresentationPage).props('erreur')).toBeFalsy()
  })

  it('sans territoire : la Règle est ignorée, la Page est là et jamais estompée', async () => {
    const base = creerApiV2Fixture({ reference: atelierReferenceFixture, ressources: [] })
    vi.stubGlobal('fetch', base)
    const cahier = { ...cahierIntegre(), territoire: null }
    const wrapper = await monterAtelier(cahier)

    const versP2 = wrapper.findAll('[data-sommaire-id="p2"] a')
    await versP2[versP2.length - 1]!.trigger('click')
    await stabiliser(wrapper)
    expect(wrapper.find('[data-page="p2"]').exists()).toBe(true)
    expect(wrapper.find('[data-page="p2"]').classes()).not.toContain('atelier-page--estompee-regle')
    expect(wrapper.find('[data-sommaire-id="p2"]').text()).not.toContain(REGLE_PAGE_MARQUE_SOMMAIRE_LABEL)
  })
})

/* ------------------------------------- Valider atomique : un seul annuler */

describe('Valider atomique — liste et figure dans le même pas d’annulation (#1654 revue)', () => {
  const seuilStocke = (id: string): number | undefined => {
    const cond = createDeviceCahierStore(window.localStorage).load(id)?.conditions?.entrees.A?.condition
    return cond?.kind === 'valeur' && cond.condition.kind !== 'entre' ? cond.condition.valeur : undefined
  }
  const seuilLettreStocke = (id: string, lettre: string): number | undefined => {
    const cond = createDeviceCahierStore(window.localStorage).load(id)?.conditions?.entrees[lettre]?.condition
    return cond?.kind === 'valeur' && cond.condition.kind !== 'entre' ? cond.condition.valeur : undefined
  }
  /** Les expressions de filtre stockées des figures de la première Page, dans l'ordre du document. */
  const filtresStockes = (id: string): Array<string | undefined> => {
    const cahier = createDeviceCahierStore(window.localStorage).load(id)
    const page = cahier?.pages[0]
    if (!page) return []
    return documentFigures(page.document).map((spec) => {
      if (!spec || typeof spec !== 'object') return undefined
      const filtre = (spec as { filtre?: unknown }).filtre
      return typeof filtre === 'string' ? filtre : undefined
    })
  }
  const figureA = (id: string) => ({
    type: 'figure',
    attrs: {
      id, width: 'full', align: 'left', height: 'normal',
      spec: {
        prereglage: 'nuage', mark: 'point', rows: { kind: 'level', level: 'commune' },
        encodings: { x: { resource: 'population', coordinates: {} }, y: { resource: 'population', coordinates: {} } },
        display: {}, texts: {}, filtre: 'A',
      },
    },
  })
  const cahierDeuxFiguresA = (id: string): Cahier => ({
    schemaVersion: CAHIER_SCHEMA_VERSION,
    id,
    title: 'Deux figures, une Condition',
    territoire: { type: 'commune', id: '22001', nom: 'Commune A' },
    conditions: listePopSeuil(20_000),
    pages: [{
      id: 'p1', title: 'Page figures',
      document: { type: 'doc', content: [figureA('fig-a1'), figureA('fig-a2')] },
    }],
  }) as unknown as Cahier
  async function ouvrirFiltrePremiereFigure(wrapper: Awaited<ReturnType<typeof monterAtelier>>): Promise<void> {
    await wrapper.find('[data-cahier-figure]').trigger('click')
    await stabiliser(wrapper)
    const sectionDonnees = wrapper.findAll('button.ed-btn--section').find((b) => b.text().includes('Données'))!
    await sectionDonnees.trigger('click')
    await stabiliser(wrapper)
    await wrapper.find('[data-filtre-ligne]').trigger('click')
    await stabiliser(wrapper)
    expect(wrapper.find('[data-filtre-expression]').exists()).toBe(true)
  }
  async function fixerBorneMin(
    wrapper: Awaited<ReturnType<typeof monterAtelier>>,
    lettre: string,
    valeur: string,
  ): Promise<void> {
    await wrapper.find(`[data-filtre-condition-lettre="${lettre}"]`).trigger('click')
    const borne = wrapper.find('[data-filtre-borne-min]')
    ;(borne.element as HTMLInputElement).value = valeur
    await borne.trigger('change')
    await stabiliser(wrapper)
  }

  it('dialogue de figure : Valider change la liste ET le document ; un annuler les restaure ensemble, un rétablir les rejoue', { timeout: 30_000 }, async () => {
    const base = creerApiV2Fixture({
      reference: atelierReferenceFixture,
      ressources: [{
        id: 'population', unit: 'hab.', composable: true,
        parNiveau: { commune: [['22001', 25_000], ['22002', 30_000], ['29001', 5_000]] },
      }],
    })
    vi.stubGlobal('fetch', base)
    const pageFigure: CahierPage = {
      id: 'p1', title: 'Page figure',
      document: {
        type: 'doc',
        content: [{
          type: 'figure',
          attrs: {
            spec: {
              prereglage: 'nuage', mark: 'point', rows: { kind: 'level', level: 'commune' },
              encodings: { x: { resource: 'population', coordinates: {} }, y: { resource: 'population', coordinates: {} } },
              display: {}, texts: {}, filtre: 'A',
            },
          },
        }],
      },
    }
    const cahier: Cahier = {
      ...cahierIntegre(),
      id: 'cahier-valider-atomique',
      conditions: listePopSeuil(20_000),
      pages: [pageFigure],
    }
    const wrapper = await monterAtelier(cahier)
    await vi.waitFor(() => {
      expect(wrapper.find('[data-cahier-figure]').text()).toMatch(/20\s000/)
    }, { timeout: 10_000, interval: 50 })

    // Ouvrir le dialogue Filtre par la rangée des Données, changer le seuil A.
    await wrapper.find('[data-cahier-figure]').trigger('click')
    await stabiliser(wrapper)
    const sectionDonnees = wrapper.findAll('button.ed-btn--section').find((b) => b.text().includes('Données'))!
    await sectionDonnees.trigger('click')
    await stabiliser(wrapper)
    await wrapper.find('[data-filtre-ligne]').trigger('click')
    await stabiliser(wrapper)
    expect(wrapper.find('[data-filtre-expression]').exists()).toBe(true)
    await wrapper.find('[data-filtre-condition-lettre="A"]').trigger('click')
    const borne = wrapper.find('[data-filtre-borne-min]')
    ;(borne.element as HTMLInputElement).value = '10000'
    await borne.trigger('change')
    await stabiliser(wrapper)
    await wrapper.findAll('button').find((b) => b.text().trim() === 'Valider')!.trigger('click')
    await stabiliser(wrapper)

    await vi.waitFor(() => { expect(seuilStocke('cahier-valider-atomique')).toBe(10_000) }, { timeout: 10_000, interval: 50 })
    expect(wrapper.find('[data-cahier-figure]').text()).toMatch(/10\s000/)

    const actions = (wrapper.findComponent(DocumentEditor).vm as any).toolbarActions
    actions.undo()
    await stabiliser(wrapper)
    await vi.waitFor(() => { expect(seuilStocke('cahier-valider-atomique')).toBe(20_000) }, { timeout: 10_000, interval: 50 })
    expect(wrapper.find('[data-cahier-figure]').text()).toMatch(/20\s000/)

    actions.redo()
    await stabiliser(wrapper)
    await vi.waitFor(() => { expect(seuilStocke('cahier-valider-atomique')).toBe(10_000) }, { timeout: 10_000, interval: 50 })
  })

  it('Condition partagée : éditer son seuil dans une figure change les deux figures (#1654 revue)', { timeout: 30_000 }, async () => {
    const base = creerApiV2Fixture({
      reference: atelierReferenceFixture,
      ressources: [{
        id: 'population', unit: 'hab.', composable: true,
        parNiveau: { commune: [['22001', 25_000], ['22002', 30_000], ['29001', 5_000]] },
      }],
    })
    vi.stubGlobal('fetch', base)
    const wrapper = await monterAtelier(cahierDeuxFiguresA('cahier-condition-partagee'))
    await vi.waitFor(() => {
      const figures = wrapper.findAll('[data-cahier-figure]')
      expect(figures).toHaveLength(2)
      expect(figures[0]!.text()).toMatch(/20\s000/)
      expect(figures[1]!.text()).toMatch(/20\s000/)
    }, { timeout: 10_000, interval: 50 })

    await ouvrirFiltrePremiereFigure(wrapper)
    await fixerBorneMin(wrapper, 'A', '10000')
    await wrapper.findAll('button').find((b) => b.text().trim() === 'Valider')!.trigger('click')
    await stabiliser(wrapper)

    await vi.waitFor(() => { expect(seuilStocke('cahier-condition-partagee')).toBe(10_000) }, { timeout: 10_000, interval: 50 })
    await vi.waitFor(() => {
      const figures = wrapper.findAll('[data-cahier-figure]')
      expect(figures[0]!.text()).toMatch(/10\s000/)
      expect(figures[1]!.text()).toMatch(/10\s000/)
    }, { timeout: 10_000, interval: 50 })
    expect(filtresStockes('cahier-condition-partagee')).toEqual(['A', 'A'])
  })

  it('« Modifier pour cette figure seulement » : seule la figure éditée change (#1654 revue)', { timeout: 30_000 }, async () => {
    const base = creerApiV2Fixture({
      reference: atelierReferenceFixture,
      ressources: [{
        id: 'population', unit: 'hab.', composable: true,
        parNiveau: { commune: [['22001', 25_000], ['22002', 30_000], ['29001', 5_000]] },
      }],
    })
    vi.stubGlobal('fetch', base)
    const wrapper = await monterAtelier(cahierDeuxFiguresA('cahier-condition-copiee'))
    await vi.waitFor(() => {
      expect(wrapper.findAll('[data-cahier-figure]')).toHaveLength(2)
      expect(wrapper.find('[data-cahier-figure]').text()).toMatch(/20\s000/)
    }, { timeout: 10_000, interval: 50 })

    await ouvrirFiltrePremiereFigure(wrapper)
    await wrapper.find('[data-filtre-condition-lettre="A"]').trigger('click')
    await stabiliser(wrapper)
    await wrapper.find('[data-filtre-copie-figure]').trigger('click')
    await stabiliser(wrapper)
    // La copie prend une lettre neuve, même seuil, et l'expression de CE brouillon la nomme.
    expect((wrapper.find('[data-filtre-expression]').element as HTMLInputElement).value).toBe('B')
    expect((wrapper.find('[data-filtre-borne-min]').element as HTMLInputElement).value).toBe('20000')

    await fixerBorneMin(wrapper, 'B', '10000')
    await wrapper.findAll('button').find((b) => b.text().trim() === 'Valider')!.trigger('click')
    await stabiliser(wrapper)

    await vi.waitFor(() => { expect(seuilLettreStocke('cahier-condition-copiee', 'B')).toBe(10_000) }, { timeout: 10_000, interval: 50 })
    expect(seuilLettreStocke('cahier-condition-copiee', 'A')).toBe(20_000)
    expect(filtresStockes('cahier-condition-copiee')).toEqual(['B', 'A'])
    await vi.waitFor(() => {
      const figures = wrapper.findAll('[data-cahier-figure]')
      expect(figures[0]!.text()).toMatch(/10\s000/)
      expect(figures[1]!.text()).toMatch(/20\s000/)
    }, { timeout: 10_000, interval: 50 })
  })

  it('panneau des Conditions : Appliquer = un seul annuler pour la liste ET la règle (#1654 revue)', { timeout: 30_000 }, async () => {
    const base = creerApiV2Fixture({ reference: atelierReferenceFixture, ressources: [] })
    vi.stubGlobal('fetch', base)
    const cahier: Cahier = {
      ...cahierIntegre(),
      id: 'cahier-panneau-atomique',
      conditions: listePopSeuil(1_000),
      pages: [figurePage('p1', 'Page visible'), figurePage('p2', 'Page à régler')],
    }
    const wrapper = await monterAtelier(cahier)
    const versP2 = wrapper.findAll('[data-sommaire-id="p2"] a')
    await versP2[versP2.length - 1]!.trigger('click')
    await stabiliser(wrapper)
    await vi.waitFor(() => {
      expect(wrapper.find('[data-conditions-page-ouvrir]').exists()).toBe(true)
    }, { timeout: 15_000, interval: 50 })
    await wrapper.get('[data-conditions-page-ouvrir]').trigger('click')
    await stabiliser(wrapper)
    await wrapper.get('[data-filtre-ajouter-condition]').trigger('click')
    await wrapper.get('[data-condition-kind="niveau"]').trigger('click')
    await stabiliser(wrapper)
    const champ = wrapper.find('[data-filtre-expression]')
    ;(champ.element as HTMLInputElement).value = 'B'
    await champ.trigger('input')
    await stabiliser(wrapper)
    await wrapper.get('[data-conditions-page-appliquer]').trigger('click')
    await stabiliser(wrapper)

    const etatStocke = () => {
      const stocke = createDeviceCahierStore(window.localStorage).load('cahier-panneau-atomique')
      return {
        regle: stocke?.pages.find((p) => p.id === 'p2')?.regle,
        lettres: Object.keys(stocke?.conditions?.entrees ?? {}).sort(),
      }
    }
    await vi.waitFor(() => { expect(etatStocke().regle).toBe('B') }, { timeout: 10_000, interval: 50 })
    expect(etatStocke().lettres).toEqual(['A', 'B'])

    const actions = (wrapper.findComponent(DocumentEditor).vm as any).toolbarActions
    actions.undo()
    await stabiliser(wrapper)
    await vi.waitFor(() => { expect(etatStocke().regle).toBeUndefined() }, { timeout: 10_000, interval: 50 })
    expect(etatStocke().lettres).toEqual(['A'])

    actions.redo()
    await stabiliser(wrapper)
    await vi.waitFor(() => { expect(etatStocke().regle).toBe('B') }, { timeout: 10_000, interval: 50 })
    expect(etatStocke().lettres).toEqual(['A', 'B'])
  })
})

/* ------------------------------------------- garde : une seule clé d'index */

describe('clé d’index de cohorte — cleIndexCohorte est LA construction (revue r5)', () => {
  it('aucun source hors tests ne reconstruit `${cellKey(...)}|` à la main', () => {
    const racine = join(process.cwd(), 'src')
    const motif = /\$\{cellKey\([^}]*\)\}\|/
    const coupables: string[] = []
    const visite = (dossier: string): void => {
      for (const entree of readdirSync(dossier, { withFileTypes: true })) {
        const chemin = join(dossier, entree.name)
        if (entree.isDirectory()) {
          if (entree.name !== '__tests__') visite(chemin)
          continue
        }
        if (!/\.(ts|vue)$/.test(entree.name)) continue
        const lignes = readFileSync(chemin, 'utf8').split(/\r?\n/)
        lignes.forEach((ligne, index) => {
          if (!motif.test(ligne)) return
          // Seules exceptions nommées : la définition même de l'helper dans
          // cohortes.ts, et la clé scopée des cibles dans cellules/acquisition.ts.
          if (chemin.endsWith(join('cohortes.ts')) && ligne.trim().startsWith('return `${cellKey(cell)}|${level}`')) return
          if (chemin.endsWith(join('acquisition.ts')) && ligne.includes('clePortee')) return
          coupables.push(`${chemin.slice(racine.length + 1)}:${index + 1} ${ligne.trim()}`)
        })
      }
    }
    visite(racine)
    expect(coupables).toEqual([])
  })
})

/* ------------------------------------------------------- Cahier publié */

describe('règle de Page — Cahier publié : échec de lecture réglé, Page évaluée', () => {
  it('lecture de Condition refusée : Page absente après règlement (erreur conservée), présente au chargement suivant réussi', async () => {
    let refuser = true
    const regleValeur = 'A'
    const cahier = {
      schemaVersion: CAHIER_SCHEMA_VERSION,
      id: 'cahier-publie-echec',
      conditions: listePopSeuil(20_000),
      title: 'Cahier publié',
      territoire: { type: 'commune', id: '22001', nom: 'Commune A' },
      pages: [figurePage('p1', 'Page visible'), figurePage('p2', 'Page population', regleValeur)],
    } as unknown as Cahier
    const identite = await identiteContenu(cahier)
    const baseApi = creerApiV2Fixture({
      reference: atelierReferenceFixture,
      ressources: [{ id: 'population', unit: 'hab.', composable: true, parNiveau: { commune: [['22001', 30_000]] } }],
    })
    vi.stubGlobal('fetch', async (url: unknown) => {
      const texte = String(url)
      if (texte.includes(`/cahiers/${identite}.json`)) {
        return new Response(JSON.stringify(cahier), { status: 200, headers: { 'content-type': 'application/json' } })
      }
      if (texte.startsWith('/api/v2/values/population') && refuser) {
        return new Response(JSON.stringify({ detail: { message: 'boom lecture' } }), { status: 500 })
      }
      return baseApi(texte)
    })

    async function monterPublie() {
      const router = createRouter({ history: createMemoryHistory(), routes })
      await router.push(`/cahiers/${identite}`)
      await router.isReady()
      const wrapper = mount(CahierPublieView, { props: { identite }, global: { plugins: [router] } })
      wrappers.push(wrapper)
      for (let tour = 0; tour < 40; tour += 1) {
        await flushPromises()
        await new Promise((resolve) => setTimeout(resolve, 25))
        if (wrapper.find('[data-page="p1"]').exists() && !wrapper.find('[data-page="p2"]').exists()) break
        if (wrapper.find('[data-page="p2"]').exists()) break
      }
      await stabiliser(wrapper)
      return wrapper
    }

    const premier = await monterPublie()
    // Échec réglé : la Page à Condition est évaluée Inconnu → absente du
    // Format publié (jamais visible par défaut), et le message d'erreur
    // existant est toujours porté à la présentation.
    expect(premier.find('[data-page="p1"]').exists()).toBe(true)
    expect(premier.find('[data-page="p2"]').exists()).toBe(false)
    expect(premier.findComponent(PresentationPage).props('erreur')).toBeTruthy()
    premier.unmount()

    // Chargement suivant (nouvelle tentative) : la lecture réussit, Oui.
    refuser = false
    const second = await monterPublie()
    expect(second.find('[data-page="p2"]').exists()).toBe(true)
    second.unmount()
  })
})

/* ------------------------------------------- Évaluation du Cahier (#1653) */

describe('Évaluation du Cahier — vues : en attente garde la place, l’échec se réessaie', () => {
  const pageNuage = (id: string, titre: string, x: string, y: string): CahierPage => {
    const spec: CahierFigureSpec = {
      prereglage: 'nuage', mark: 'point', rows: { kind: 'level', level: 'commune' },
      encodings: { x: { resource: x, coordinates: {} }, y: { resource: y, coordinates: {} } },
      display: {}, texts: {},
    }
    return {
      id, title: titre,
      document: { type: 'doc', content: [{ type: 'figure', attrs: { spec } }] },
    }
  }

  const apiFigureBloquee = (refuser: { actif: boolean; appels?: number }) => {
    const base = creerApiV2Fixture({
      reference: atelierReferenceFixture,
      ressources: [
        {
          id: 'population', unit: 'hab.', composable: true,
          parNiveau: { commune: [['22001', 5_000], ['22002', 30_000], ['29001', 25_000]] },
        },
        {
          id: 'densite', unit: 'hab/km²', composable: true,
          parNiveau: { commune: [['22001', 100], ['22002', 200], ['29001', 150]] },
        },
      ],
    })
    // Bloqué façon navigateur : la requête rejette, aucune réponse ne revient.
    return vi.fn((url: string | URL | Request) => {
      const texte = String(url)
      if (texte.startsWith('/api/v2/values/densite')) refuser.appels = (refuser.appels ?? 0) + 1
      if (refuser.actif && texte.startsWith('/api/v2/values/densite')) {
        return Promise.reject(new TypeError('Failed to fetch'))
      }
      return base(texte)
    })
  }

  it('figure seule en échec (sans Règle) : la figure montre le texte nommé + « Réessayer » en Modifier et Aperçu, jamais un cadre vide silencieux (#1653 revue figure)', { timeout: 30_000 }, async () => {
    const refuser: { actif: boolean; appels?: number } = { actif: true }
    vi.stubGlobal('fetch', apiFigureBloquee(refuser))
    const cahier: Cahier = {
      ...cahierIntegre(),
      id: 'cahier-figure-echec',
      pages: [pageNuage('p1', 'Page figure', 'population', 'densite')],
    }
    const wrapper = await monterAtelier(cahier)

    // Modifier : l'échec est visible DANS la figure, avec son action.
    await vi.waitFor(() => {
      expect(wrapper.find('[data-cahier-figure]').exists()).toBe(true)
      expect(wrapper.find('[data-cahier-figure]').text()).toContain(FIGURE_VALEURS_INDISPONIBLES_TEXT)
    }, { timeout: 10_000, interval: 50 })
    await stabiliser(wrapper)
    const figureModif = wrapper.findAll('[data-cahier-figure]').find((f) => f.text().includes(FIGURE_VALEURS_INDISPONIBLES_TEXT))!
    expect(figureModif.findAll('button').some((b) => b.text() === FIGURE_RETENTER_LABEL)).toBe(true)
    // Page entière (round 4) : exactement UNE alerte et UN « Réessayer », dans la figure.
    expect(wrapper.findAll('[role="alert"]')).toHaveLength(1)
    expect(wrapper.findAll('button').filter((b) => b.text() === FIGURE_RETENTER_LABEL)).toHaveLength(1)
    // Aucun point dessiné sur un échec (jamais un cadre vide muet).
    expect(wrapper.findAll('.cahier-scatter-points circle')).toHaveLength(0)

    // Aperçu : même visibilité au niveau de la figure.
    const apercu = wrapper.findAll('button').find((b) => b.text().includes('Aperçu'))
    await apercu!.trigger('click')
    await stabiliser(wrapper)
    expect(wrapper.find('[data-cahier-figure]').text()).toContain(FIGURE_VALEURS_INDISPONIBLES_TEXT)
    expect(wrapper.find('[data-cahier-figure]').findAll('button').some((b) => b.text() === FIGURE_RETENTER_LABEL)).toBe(true)
    expect(wrapper.findAll('[role="alert"]')).toHaveLength(1)
    expect(wrapper.findAll('button').filter((b) => b.text() === FIGURE_RETENTER_LABEL)).toHaveLength(1)

    // Débloqué + « Réessayer » : une relecture, les points paraissent, l'erreur se lève.
    refuser.actif = false
    const bouton = wrapper.findAll('button').find((b) => b.text() === FIGURE_RETENTER_LABEL)!
    await bouton.trigger('click')
    await vi.waitFor(() => {
      expect(wrapper.findAll('.cahier-scatter-points circle').length).toBeGreaterThan(0)
    }, { timeout: 10_000, interval: 50 })
    await stabiliser(wrapper)
    expect(refuser.appels).toBe(2)
    expect(wrapper.find('[data-cahier-figure]').text()).not.toContain(FIGURE_VALEURS_INDISPONIBLES_TEXT)
    expect(wrapper.findAll('.cahier-scatter-points circle').length).toBeGreaterThan(0)
  })

  it('filtre irrésoluble : la figure montre l’erreur nommée et ne dessine rien, jamais la population entière (#1654 revue)', { timeout: 30_000 }, async () => {
    const refuser: { actif: boolean; appels?: number } = { actif: false }
    vi.stubGlobal('fetch', apiFigureBloquee(refuser))
    const pageFiltreZ: CahierPage = {
      id: 'p1', title: 'Page filtre',
      document: {
        type: 'doc',
        content: [{
          type: 'figure',
          attrs: {
            spec: {
              prereglage: 'nuage', mark: 'point', rows: { kind: 'level', level: 'commune' },
              encodings: { x: { resource: 'population', coordinates: {} }, y: { resource: 'population', coordinates: {} } },
              display: {}, texts: {}, filtre: 'Z',
            },
          },
        }],
      },
    }
    const cahier: Cahier = {
      ...cahierIntegre(),
      id: 'cahier-filtre-illisible',
      pages: [pageFiltreZ],
    }
    const wrapper = await monterAtelier(cahier)
    await vi.waitFor(() => {
      expect(wrapper.find('[data-cahier-figure]').exists()).toBe(true)
      expect(wrapper.find('[data-cahier-figure]').text()).toContain(FIGURE_FILTRE_CONDITION_MANQUANTE_TEXT)
    }, { timeout: 10_000, interval: 50 })
    await stabiliser(wrapper)
    expect(wrapper.findAll('[role="alert"]')).toHaveLength(1)
    expect(wrapper.findAll('.cahier-scatter-points circle')).toHaveLength(0)
  })

  describe('erreur de définition du filtre : un message qui renvoie au filtre, jamais « Réessayer » (revue 2)', () => {
    const refus = { actif: false }
    const figurePage = (spec: CahierFigureSpec): CahierPage => ({
      id: 'p1', title: 'Page filtre',
      document: { type: 'doc', content: [{ type: 'figure', attrs: { spec } }] },
    })
    const base = {
      encodings: { x: { resource: 'population', coordinates: {} }, y: { resource: 'population', coordinates: {} } },
      display: {}, texts: {},
    }
    const densite = { resource: 'densite', coordinates: {} }
    const specsParMarque: Array<[string, (filtre: string) => CahierFigureSpec]> = [
      ['Nuage', (filtre) => ({ ...base, prereglage: 'nuage', mark: 'point', rows: { kind: 'level', level: 'commune' }, filtre })],
      ['Barres', (filtre) => ({
        prereglage: 'barres', mark: 'bar', rows: { kind: 'level', level: 'commune' },
        encodings: { colour: { kind: 'source', par: 'territoire' } }, display: {}, texts: {},
        bars: {
          bars: [{ barres: [{ segments: [{ cell: densite, territory: { kind: 'cahier' }, filtre }] }] }],
          orientation: 'colonnes', sort: 'manuel', percentScale: false, nameSource: 'cellule',
        },
      })],
      ['Courbe', (filtre) => ({
        prereglage: 'courbe', mark: 'line', rows: { kind: 'level', level: 'commune' },
        encodings: { colour: { kind: 'source', par: 'cellule' } }, display: {}, texts: {}, filtre,
        courbe: { axe: 'horizon', series: [{ cell: densite, territory: { kind: 'cahier' } }], nameSource: 'cellule' },
      })],
      ['Anneau', (filtre) => ({
        prereglage: 'anneau', mark: 'arc', rows: { kind: 'level', level: 'commune' },
        encodings: { colour: { kind: 'source', par: 'cellule' } }, display: {}, texts: {},
        anneau: {
          ...anneauVide(),
          groupes: [{ id: 'g1', rings: [{ id: 'r1', parts: [{ cell: densite, territory: { kind: 'cahier' }, filtre }], tourComplet: { kind: 'somme' } }] }],
        },
      })],
    ]

    async function verifierSansReessayer(wrapper: Awaited<ReturnType<typeof monterAtelier>>, texte: string) {
      await vi.waitFor(() => {
        expect(wrapper.find('[data-cahier-figure]').exists()).toBe(true)
        expect(wrapper.find('[data-cahier-figure]').text()).toContain(texte)
      }, { timeout: 10_000, interval: 50 })
      await stabiliser(wrapper)
      expect(wrapper.findAll('[role="alert"]')).toHaveLength(1)
      expect(wrapper.findAll('button').filter((b) => b.text() === FIGURE_RETENTER_LABEL)).toHaveLength(0)
    }

    it.each(specsParMarque)('%s : lettre absente — Modifier et Aperçu montrent le message sans « Réessayer »', { timeout: 30_000 }, async (_marque, specDe) => {
      vi.stubGlobal('fetch', apiFigureBloquee(refus))
      const cahier: Cahier = { ...cahierIntegre(), id: 'cahier-filtre-definition', pages: [figurePage(specDe('Z'))] }
      const wrapper = await monterAtelier(cahier)
      await verifierSansReessayer(wrapper, FIGURE_FILTRE_CONDITION_MANQUANTE_TEXT)

      const apercu = wrapper.findAll('button').find((b) => b.text().includes('Aperçu'))
      await apercu!.trigger('click')
      await verifierSansReessayer(wrapper, FIGURE_FILTRE_CONDITION_MANQUANTE_TEXT)
    })

    it('condition de niveau dans le filtre : message propre, sans « Réessayer »', { timeout: 30_000 }, async () => {
      vi.stubGlobal('fetch', apiFigureBloquee(refus))
      const cahier: Cahier = {
        ...cahierIntegre(), id: 'cahier-filtre-niveau', conditions: LISTE_NIVEAU_REGION,
        pages: [figurePage(specsParMarque[0]![1]('A'))],
      }
      const wrapper = await monterAtelier(cahier)
      await verifierSansReessayer(wrapper, FIGURE_FILTRE_CONDITION_NIVEAU_FIGURE_TEXT)
      expect(FIGURE_FILTRE_CONDITION_NIVEAU_FIGURE_TEXT).not.toBe(FIGURE_FILTRE_CONDITION_MANQUANTE_TEXT)
    })

    it('expression illisible : message propre, sans « Réessayer »', { timeout: 30_000 }, async () => {
      vi.stubGlobal('fetch', apiFigureBloquee(refus))
      const cahier: Cahier = {
        ...cahierIntegre(), id: 'cahier-filtre-illisible-expression', conditions: listePopSeuil(20_000),
        pages: [figurePage(specsParMarque[0]![1]('A ET'))],
      }
      const wrapper = await monterAtelier(cahier)
      await verifierSansReessayer(wrapper, FIGURE_FILTRE_EXPRESSION_ILLISIBLE_TEXT)
    })

    // Revue 3 : le dialogue Présentation monté DANS l'Atelier (pas seul, avec un
    // résolveur d'erreur simulé) — la liste des Conditions du Cahier doit y arriver.
    async function ouvrirPresentation(wrapper: Awaited<ReturnType<typeof monterAtelier>>) {
      await vi.waitFor(() => { expect(wrapper.findComponent(DocumentEditor).exists()).toBe(true) }, { timeout: 10_000, interval: 50 })
      const editeur = wrapper.findComponent(DocumentEditor).vm.editor
      if (!editeur) throw new Error('éditeur absent')
      let posFigure = -1
      editeur.state.doc.descendants((noeud, pos) => {
        if (noeud.type.name === 'figure') posFigure = pos
        return true
      })
      expect(posFigure).toBeGreaterThanOrEqual(0)
      editeur.chain().focus().setNodeSelection(posFigure).run()
      await stabiliser(wrapper)
      const bouton = wrapper.find('[data-figure-presentation]')
      expect(bouton.exists()).toBe(true)
      await bouton.trigger('click')
      await vi.waitFor(() => { expect(wrapper.find('[data-presentation-apercu]').exists()).toBe(true) }, { timeout: 10_000, interval: 50 })
      await stabiliser(wrapper)
      return wrapper.find('[data-presentation-apercu]')
    }

    it('Présentation (Atelier monté) : une figure filtrée par une Condition valide se dessine dans l’aperçu, sans fausse erreur', { timeout: 30_000 }, async () => {
      vi.stubGlobal('fetch', apiFigureBloquee(refus))
      const cahier: Cahier = {
        ...cahierIntegre(), id: 'cahier-presentation-filtre-valide', conditions: listePopSeuil(20_000),
        pages: [figurePage(specsParMarque[0]![1]('A'))],
      }
      const wrapper = await monterAtelier(cahier, { teleport: true })
      await vi.waitFor(() => { expect(wrapper.findAll('.cahier-scatter-points circle').length).toBeGreaterThan(0) }, { timeout: 10_000, interval: 50 })
      const apercu = await ouvrirPresentation(wrapper)
      await vi.waitFor(() => { expect(apercu.findAll('.cahier-scatter-points circle').length).toBeGreaterThan(0) }, { timeout: 10_000, interval: 50 })
      expect(apercu.text()).not.toContain(FIGURE_FILTRE_CONDITION_MANQUANTE_TEXT)
      expect(apercu.findAll('[role="alert"]')).toHaveLength(0)
      // Le filtre s'applique dans l'aperçu comme dans le document : deux communes ≥ 20 000.
      expect(apercu.findAll('.cahier-scatter-points circle')).toHaveLength(2)
    })

    it.each([
      ['condition de niveau', LISTE_NIVEAU_REGION, 'A', FIGURE_FILTRE_CONDITION_NIVEAU_FIGURE_TEXT],
      ['expression illisible', listePopSeuil(20_000), 'A ET', FIGURE_FILTRE_EXPRESSION_ILLISIBLE_TEXT],
      ['lettre absente', listePopSeuil(20_000), 'Z', FIGURE_FILTRE_CONDITION_MANQUANTE_TEXT],
    ] as const)('Présentation (Atelier monté) : %s — l’aperçu dit son propre message, sans « Réessayer »', { timeout: 30_000 }, async (_nom, liste, filtre, message) => {
      vi.stubGlobal('fetch', apiFigureBloquee(refus))
      const cahier: Cahier = {
        ...cahierIntegre(), id: 'cahier-presentation-filtre-refus', conditions: liste,
        pages: [figurePage(specsParMarque[0]![1](filtre))],
      }
      const wrapper = await monterAtelier(cahier, { teleport: true })
      await vi.waitFor(() => { expect(wrapper.find('[data-cahier-figure]').text()).toContain(message) }, { timeout: 10_000, interval: 50 })
      const apercu = await ouvrirPresentation(wrapper)
      await vi.waitFor(() => { expect(apercu.text()).toContain(message) }, { timeout: 10_000, interval: 50 })
      for (const autre of [FIGURE_FILTRE_CONDITION_MANQUANTE_TEXT, FIGURE_FILTRE_CONDITION_NIVEAU_FIGURE_TEXT, FIGURE_FILTRE_EXPRESSION_ILLISIBLE_TEXT]) {
        if (autre !== message) expect(apercu.text()).not.toContain(autre)
      }
      expect(apercu.findAll('[role="alert"]')).toHaveLength(1)
      expect(apercu.findAll('button').filter((b) => b.text() === FIGURE_RETENTER_LABEL)).toHaveLength(0)
    })

    it('les trois messages se distinguent et renvoient chacun au filtre', () => {
      const messages = [FIGURE_FILTRE_CONDITION_MANQUANTE_TEXT, FIGURE_FILTRE_CONDITION_NIVEAU_FIGURE_TEXT, FIGURE_FILTRE_EXPRESSION_ILLISIBLE_TEXT]
      expect(new Set(messages).size).toBe(3)
      for (const message of messages) expect(message).toMatch(/ouvrez le filtre/i)
    })
  })

  it('figure Barres seule en échec : l’échec s’affiche dans la figure, pas « Données non disponibles pour ce territoire » (#1653 revue figure)', { timeout: 30_000 }, async () => {
    const refuser: { actif: boolean; appels?: number } = { actif: true }
    vi.stubGlobal('fetch', apiFigureBloquee(refuser))
    const specBarres: CahierFigureSpec = {
      prereglage: 'barres', mark: 'bar', rows: { kind: 'level', level: 'commune' },
      encodings: { colour: { kind: 'source', par: 'territoire' } }, display: {}, texts: {},
      bars: {
        bars: [{ barres: [{ segments: [{ cell: { resource: 'densite', coordinates: {} }, territory: { kind: 'cahier' } }] }] }],
        orientation: 'colonnes', sort: 'manuel', percentScale: false, nameSource: 'cellule',
      },
    }
    const pageBarres: CahierPage = {
      id: 'p1', title: 'Page barres',
      document: { type: 'doc', content: [{ type: 'figure', attrs: { spec: specBarres } }] },
    }
    const cahier: Cahier = { ...cahierIntegre(), id: 'cahier-barres-echec', pages: [pageBarres] }
    const wrapper = await monterAtelier(cahier)
    // Modifier d'abord (revue round 5) : la figure Barres y montre AUSSI son
    // échec — une alerte, un bouton — pas seulement en Aperçu.
    await vi.waitFor(() => {
      expect(wrapper.find('[data-cahier-figure]').exists()).toBe(true)
      expect(wrapper.find('[data-cahier-figure]').text()).toContain(FIGURE_VALEURS_INDISPONIBLES_TEXT)
    }, { timeout: 10_000, interval: 50 })
    await stabiliser(wrapper)
    expect(wrapper.find('[data-cahier-figure]').findAll('[role="alert"]')).toHaveLength(1)
    expect(wrapper.findAll('[role="alert"]')).toHaveLength(1)
    expect(wrapper.findAll('button').filter((b) => b.text() === FIGURE_RETENTER_LABEL)).toHaveLength(1)

    const apercu = wrapper.findAll('button').find((b) => b.text().includes('Aperçu'))
    await apercu!.trigger('click')
    await vi.waitFor(() => {
      expect(wrapper.find('[data-cahier-figure]').exists()).toBe(true)
      expect(wrapper.find('[data-cahier-figure]').text()).toContain(FIGURE_VALEURS_INDISPONIBLES_TEXT)
    }, { timeout: 10_000, interval: 50 })
    await stabiliser(wrapper)
    // Page entière : une seule alerte et un seul « Réessayer » (round 4).
    expect(wrapper.findAll('[role="alert"]')).toHaveLength(1)
    expect(wrapper.findAll('button').filter((b) => b.text() === FIGURE_RETENTER_LABEL)).toHaveLength(1)

    refuser.actif = false
    const bouton = wrapper.findAll('button').find((b) => b.text() === FIGURE_RETENTER_LABEL)!
    await bouton.trigger('click')
    await stabiliser(wrapper)
    expect(wrapper.find('[data-cahier-figure]').text()).not.toContain(FIGURE_VALEURS_INDISPONIBLES_TEXT)
  })

  it('Cahier publié : figure seule en échec — texte nommé + « Réessayer » dans la figure, relecture qui dessine (#1653 revue figure)', { timeout: 30_000 }, async () => {
    const refuser: { actif: boolean; appels?: number } = { actif: true }
    const analyse = parseCahier({
      schemaVersion: CAHIER_SCHEMA_VERSION,
      id: 'cahier-publie-figure-echec',
      title: 'Cahier publié',
      territoire: { type: 'commune', id: '22001', nom: 'Commune A' },
      pages: [pageNuage('p1', 'Page figure', 'population', 'densite')],
    })
    if (!analyse.ok) throw new Error(analyse.detail)
    const cahier = analyse.cahier
    const identite = await identiteContenu(cahier)
    const fetchBloque = apiFigureBloquee(refuser)
    vi.stubGlobal('fetch', (url: string | URL | Request) => {
      const texte = String(url)
      if (texte.includes(`/cahiers/${identite}.json`)) {
        return Promise.resolve(new Response(JSON.stringify(cahier), { status: 200, headers: { 'content-type': 'application/json' } }))
      }
      return fetchBloque(texte)
    })

    const router = createRouter({ history: createMemoryHistory(), routes })
    await router.push(`/cahiers/${identite}`)
    await router.isReady()
    const wrapper = mount(CahierPublieView, { props: { identite }, global: { plugins: [router] } })
    wrappers.push(wrapper)
    await vi.waitFor(() => {
      expect(wrapper.find('[data-cahier-figure]').exists()).toBe(true)
      expect(wrapper.find('[data-cahier-figure]').text()).toContain(FIGURE_VALEURS_INDISPONIBLES_TEXT)
    }, { timeout: 10_000, interval: 50 })
    await stabiliser(wrapper)
    expect(wrapper.find('[data-cahier-figure]').findAll('button').some((b) => b.text() === FIGURE_RETENTER_LABEL)).toBe(true)
    // Page entière : une seule alerte et un seul « Réessayer » (round 4).
    expect(wrapper.findAll('[role="alert"]')).toHaveLength(1)
    expect(wrapper.findAll('button').filter((b) => b.text() === FIGURE_RETENTER_LABEL)).toHaveLength(1)

    refuser.actif = false
    const bouton = wrapper.findAll('button').find((b) => b.text() === FIGURE_RETENTER_LABEL)!
    await bouton.trigger('click')
    await stabiliser(wrapper)
    expect(wrapper.find('[data-cahier-figure]').text()).not.toContain(FIGURE_VALEURS_INDISPONIBLES_TEXT)
    expect(wrapper.findAll('.cahier-scatter-points circle').length).toBeGreaterThan(0)
  })

  it('Cahier publié : « Aucune page ne s’applique » n’apparaît jamais avant le règlement des lectures (client différé)', async () => {
    const regleValeur = 'A'
    const cahier: Cahier = {
      schemaVersion: CAHIER_SCHEMA_VERSION,
      id: 'cahier-publie-attente',
      conditions: listePopSeuil(20_000),
      title: 'Cahier publié',
      territoire: { type: 'commune', id: '22001', nom: 'Commune A' },
      pages: [figurePage('p1', 'Page population', regleValeur)],
    }
    const identite = await identiteContenu(cahier)
    const baseApi = creerApiV2Fixture({
      reference: atelierReferenceFixture,
      ressources: [{ id: 'population', unit: 'hab.', composable: true, parNiveau: { commune: [['22001', 5_000], ['22002', 30_000]] } }],
    })
    const enAttente: Array<{ url: string; resoudre: (reponse: Response) => void }> = []
    vi.stubGlobal('fetch', (url: string | URL | Request) => {
      const texte = String(url)
      if (texte.includes(`/cahiers/${identite}.json`)) {
        return Promise.resolve(new Response(JSON.stringify(cahier), { status: 200, headers: { 'content-type': 'application/json' } }))
      }
      if (texte.startsWith('/api/v2/values/population')) {
        return new Promise<Response>((resoudre) => { enAttente.push({ url: texte, resoudre }) })
      }
      return baseApi(texte)
    })

    const router = createRouter({ history: createMemoryHistory(), routes })
    await router.push(`/cahiers/${identite}`)
    await router.isReady()
    const wrapper = mount(CahierPublieView, { props: { identite }, global: { plugins: [router] } })
    wrappers.push(wrapper)
    await vi.waitFor(() => { expect(enAttente.length).toBeGreaterThan(0) }, { timeout: 10_000, interval: 50 })
    await stabiliser(wrapper)

    // Lecture en vol : la Page garde sa place, marquée en chargement ;
    // « Aucune page… » ne clignote jamais.
    expect(wrapper.find('[data-page="p1"]').exists()).toBe(true)
    expect(wrapper.text()).toContain(EVALUATION_CHARGEMENT_LABEL)
    expect(wrapper.text()).not.toContain(REGLE_AUCUNE_PAGE_TEXT)

    for (const attente of enAttente.splice(0)) attente.resoudre(await baseApi(attente.url))
    await stabiliser(wrapper)

    // 5 000 < 20 000 : Non définitif — alors seulement la Page disparaît.
    expect(wrapper.find('[data-page="p1"]').exists()).toBe(false)
    expect(wrapper.text()).toContain(REGLE_AUCUNE_PAGE_TEXT)
  })

  it('Atelier : Condition Attribut avant la référence — la Page reste en Aperçu avec le repère de chargement, puis suit sa Règle', { timeout: 30_000 }, async () => {
    const base = creerApiV2Fixture({ reference: atelierReferenceFixture, ressources: [] })
    const enAttente: Array<{ url: string; resoudre: (reponse: Response) => void }> = []
    const fetchMock = vi.fn((url: string | URL | Request) => {
      const texte = String(url)
      if (texte.startsWith('/api/v2/targets/')) {
        return new Promise<Response>((resoudre) => { enAttente.push({ url: texte, resoudre }) })
      }
      return base(texte)
    })
    vi.stubGlobal('fetch', fetchMock)

    const regleAttribut = 'A'
    const cahier: Cahier = {
      ...cahierIntegre(),
      id: 'cahier-regle-attribut-attente',
      conditions: LISTE_ATTRIBUT_D9,
      pages: [figurePage('p1', 'Page visible'), figurePage('p2', 'Page attribut', regleAttribut)],
    }
    const wrapper = await monterAtelier(cahier)
    const apercu = wrapper.findAll('button').find((b) => b.text().includes('Aperçu'))
    await apercu!.trigger('click')
    await stabiliser(wrapper)

    // Référence pas encore arrivée : la Page à Règle Attribut n'est retirée ni
    // du sommaire ni du corps — elle porte le repère de chargement.
    expect(enAttente.length).toBeGreaterThan(0)
    expect(wrapper.findAll('[data-sommaire-id="p2"]')).not.toHaveLength(0)
    expect(wrapper.find('[data-sommaire-id="p2"]').text()).toContain(EVALUATION_CHARGEMENT_LABEL)
    // Sélectionnée au sommaire, la Page en attente s'affiche aussi au corps.
    const versP2 = wrapper.findAll('[data-sommaire-id="p2"] a')
    await versP2[versP2.length - 1]!.trigger('click')
    await stabiliser(wrapper)
    expect(wrapper.find('[data-page="p2"]').exists()).toBe(true)

    for (const attente of enAttente.splice(0)) attente.resoudre(await base(attente.url))
    await stabiliser(wrapper)

    // Commune A est D1, pas D9 : Non définitif, la Page disparaît en Aperçu.
    expect(wrapper.findAll('[data-sommaire-id="p2"]')).toHaveLength(0)
    expect(wrapper.find('[data-page="p2"]').exists()).toBe(false)
    expect(wrapper.find('[data-page="p1"]').exists()).toBe(true)
  })

  it('Atelier : catalogue en échec — la Page à Règle est réglée (absente en Aperçu, estompée en Modifier), message catalogue + « Réessayer », jamais « Chargement… » bloqué (#1653 revue item 1)', { timeout: 30_000 }, async () => {
    let refuserCatalogue = true
    const base = creerApiV2Fixture({
      reference: atelierReferenceFixture,
      ressources: [{
        id: 'population', unit: 'hab.', composable: true,
        parNiveau: { commune: [['22001', 30_000], ['22002', 30_000]] },
      }],
    })
    const fetchMock = vi.fn(async (url: string | URL | Request) => {
      const texte = String(url)
      if (refuserCatalogue && texte === '/api/v2/catalogue') {
        return new Response(JSON.stringify({ detail: { message: 'boom catalogue' } }), { status: 500 })
      }
      return base(texte)
    })
    vi.stubGlobal('fetch', fetchMock)

    const regleValeur = 'A'
    const cahier: Cahier = {
      ...cahierIntegre(),
      id: 'cahier-regle-catalogue-echec',
      conditions: listePopSeuil(20_000),
      pages: [figurePage('p1', 'Page visible'), figurePage('p2', 'Page population', regleValeur)],
    }
    const wrapper = await monterAtelier(cahier)

    // Échec réglé : en Modifier la Page est listée, estompée (Non/Inconnu),
    // sans repère de chargement bloqué ; le message nomme le catalogue.
    await vi.waitFor(() => {
      expect(wrapper.find('[data-sommaire-id="p2"]').text()).toContain(REGLE_PAGE_MARQUE_SOMMAIRE_LABEL)
    }, { timeout: 10_000, interval: 50 })
    await stabiliser(wrapper)
    expect(wrapper.find('[data-sommaire-id="p2"]').text()).not.toContain(EVALUATION_CHARGEMENT_LABEL)
    expect(wrapper.text()).toContain(EVALUATION_CATALOGUE_ECHEC_TEXT)
    expect(wrapper.text()).not.toContain('ne peut pas être ajoutée')

    // En Aperçu : absente du sommaire et du corps, jamais en attente indéfinie.
    const apercu = wrapper.findAll('button').find((b) => b.text().includes('Aperçu'))
    await apercu!.trigger('click')
    await stabiliser(wrapper)
    expect(wrapper.findAll('[data-sommaire-id="p2"]')).toHaveLength(0)
    expect(wrapper.find('[data-page="p1"]').exists()).toBe(true)
    expect(wrapper.text()).toContain(EVALUATION_CATALOGUE_ECHEC_TEXT)

    // « Réessayer » (catalogue débloqué) : relecture, Oui (30 000 ≥ 20 000),
    // la Page revient en Aperçu et l'erreur se lève.
    refuserCatalogue = false
    const reessayerBouton = wrapper.findAll('button').find((b) => b.text() === FIGURE_RETENTER_LABEL)
    expect(reessayerBouton).toBeTruthy()
    await reessayerBouton!.trigger('click')
    await stabiliser(wrapper)
    expect(wrapper.findAll('[data-sommaire-id="p2"]')).not.toHaveLength(0)
    expect(wrapper.text()).not.toContain(EVALUATION_CATALOGUE_ECHEC_TEXT)
    expect(wrapper.findComponent(PresentationPage).props('erreur')).toBeFalsy()
  })

  it('Cahier publié : catalogue en échec — texte catalogue pour lecteurs (jamais le vocabulaire d’atelier), Réessayer fait suivre la Règle (#1653 revue items 1–2)', { timeout: 30_000 }, async () => {
    let refuserCatalogue = true
    const regleValeur = 'A'
    const cahier: Cahier = {
      schemaVersion: CAHIER_SCHEMA_VERSION,
      id: 'cahier-publie-catalogue-echec',
      conditions: listePopSeuil(20_000),
      title: 'Cahier publié',
      territoire: { type: 'commune', id: '22001', nom: 'Commune A' },
      pages: [figurePage('p1', 'Page population', regleValeur)],
    }
    const identite = await identiteContenu(cahier)
    const baseApi = creerApiV2Fixture({
      reference: atelierReferenceFixture,
      ressources: [{ id: 'population', unit: 'hab.', composable: true, parNiveau: { commune: [['22001', 30_000]] } }],
    })
    vi.stubGlobal('fetch', async (url: unknown) => {
      const texte = String(url)
      if (texte.includes(`/cahiers/${identite}.json`)) {
        return new Response(JSON.stringify(cahier), { status: 200, headers: { 'content-type': 'application/json' } })
      }
      if (refuserCatalogue && texte === '/api/v2/catalogue') {
        return new Response(JSON.stringify({ detail: { message: 'boom catalogue' } }), { status: 500 })
      }
      return baseApi(texte)
    })

    const router = createRouter({ history: createMemoryHistory(), routes })
    await router.push(`/cahiers/${identite}`)
    await router.isReady()
    const wrapper = mount(CahierPublieView, { props: { identite }, global: { plugins: [router] } })
    wrappers.push(wrapper)
    await vi.waitFor(() => {
      expect(wrapper.text()).toContain(EVALUATION_CATALOGUE_ECHEC_TEXT)
    }, { timeout: 10_000, interval: 50 })
    await stabiliser(wrapper)

    // Réglé en échec : la Page est absente (Inconnu), le message pour lecteurs
    // est affiché avec « Réessayer » — ni « Aucune page… », ni attente bloquée.
    expect(wrapper.find('[data-page="p1"]').exists()).toBe(false)
    expect(wrapper.text()).not.toContain(REGLE_AUCUNE_PAGE_TEXT)
    expect(wrapper.text()).not.toContain(EVALUATION_CHARGEMENT_LABEL)
    expect(wrapper.text()).not.toContain('ne peut pas être ajoutée')
    const reessayerBouton = wrapper.findAll('button').find((b) => b.text() === FIGURE_RETENTER_LABEL)
    expect(reessayerBouton).toBeTruthy()

    refuserCatalogue = false
    await reessayerBouton!.trigger('click')
    await stabiliser(wrapper)
    // 30 000 ≥ 20 000 : Oui — la Page paraît, l'erreur se lève.
    expect(wrapper.find('[data-page="p1"]').exists()).toBe(true)
    expect(wrapper.text()).not.toContain(EVALUATION_CATALOGUE_ECHEC_TEXT)
  })

  it('page mixte : figure A saine dessinée sans aucun échec, figure B en échec avec UNE alerte et UN « Réessayer » (#1653 revue round 3)', { timeout: 30_000 }, async () => {
    const refuser = { actif: false }
    vi.stubGlobal('fetch', apiFigureBloquee(refuser))
    // A : population × population (sain) ; B : population × densite (densite bloquée).
    refuser.actif = true
    const pageMixte: CahierPage = {
      id: 'p1', title: 'Page mixte',
      document: {
        type: 'doc',
        content: [
          { type: 'figure', attrs: { spec: { prereglage: 'nuage', mark: 'point', rows: { kind: 'level', level: 'commune' }, encodings: { x: { resource: 'population', coordinates: {} }, y: { resource: 'population', coordinates: {} } }, display: {}, texts: {} } } },
          { type: 'figure', attrs: { spec: { prereglage: 'nuage', mark: 'point', rows: { kind: 'level', level: 'commune' }, encodings: { x: { resource: 'population', coordinates: {} }, y: { resource: 'densite', coordinates: {} } }, display: {}, texts: {} } } },
        ],
      },
    }
    const cahier: Cahier = { ...cahierIntegre(), id: 'cahier-mixtes', pages: [pageMixte] }
    const wrapper = await monterAtelier(cahier)
    const apercu = wrapper.findAll('button').find((b) => b.text().includes('Aperçu'))
    await apercu!.trigger('click')
    await vi.waitFor(() => {
      expect(wrapper.findAll('[data-cahier-figure]')).toHaveLength(2)
      expect(wrapper.findAll('[data-cahier-figure]')[1]!.text()).toContain(FIGURE_VALEURS_INDISPONIBLES_TEXT)
    }, { timeout: 10_000, interval: 50 })
    await stabiliser(wrapper)

    const [figureA, figureB] = wrapper.findAll('[data-cahier-figure]')
    // A : points dessinés, aucun texte d'échec, aucune alerte.
    expect(figureA!.findAll('.cahier-scatter-points circle').length).toBeGreaterThan(0)
    expect(figureA!.text()).not.toContain(FIGURE_VALEURS_INDISPONIBLES_TEXT)
    expect(figureA!.findAll('[role="alert"]')).toHaveLength(0)
    // B : exactement une alerte (le texte nommé) et un seul « Réessayer ».
    const alertesB = figureB!.findAll('[role="alert"]')
    expect(alertesB).toHaveLength(1)
    expect(alertesB[0]!.text()).toContain(FIGURE_VALEURS_INDISPONIBLES_TEXT)
    expect(figureB!.findAll('button').filter((b) => b.text() === FIGURE_RETENTER_LABEL)).toHaveLength(1)
  })

  it('Règle Oui + figure en échec : la Page paraît en Aperçu, la figure seule porte l’échec (#1653 revue round 3)', { timeout: 30_000 }, async () => {
    const refuser: { actif: boolean; appels?: number } = { actif: true }
    vi.stubGlobal('fetch', apiFigureBloquee(refuser))
    const regleValeur = 'A'
    const pageFigure = pageNuage('p1', 'Page figure', 'population', 'densite')
    const cahier: Cahier = {
      ...cahierIntegre(),
      id: 'cahier-regle-ok-figure-echec',
      conditions: listePopSeuil(1_000),
      pages: [{ ...pageFigure, regle: regleValeur }],
    }
    const wrapper = await monterAtelier(cahier)
    const apercu = wrapper.findAll('button').find((b) => b.text().includes('Aperçu'))
    await apercu!.trigger('click')
    await vi.waitFor(() => {
      expect(wrapper.find('[data-cahier-figure]').exists()).toBe(true)
      expect(wrapper.find('[data-cahier-figure]').text()).toContain(FIGURE_VALEURS_INDISPONIBLES_TEXT)
    }, { timeout: 10_000, interval: 50 })
    await stabiliser(wrapper)

    // La Règle (population) est Oui : la Page paraît, sans marque ni estompe.
    expect(wrapper.find('[data-sommaire-id="p1"]').exists()).toBe(true)
    expect(wrapper.find('[data-sommaire-id="p1"]').text()).not.toContain(REGLE_PAGE_MARQUE_SOMMAIRE_LABEL)
    expect(wrapper.find('[data-cahier-figure]').findAll('[role="alert"]')).toHaveLength(1)
  })

  it('Règle en échec + figure saine : la figure dessine sans aucun échec, le message de page nomme la Règle (#1653 revue round 3)', { timeout: 30_000 }, async () => {
    const refuser: { actif: boolean; appels?: number } = { actif: true }
    vi.stubGlobal('fetch', apiFigureBloquee(refuser))
    const regleDensite = 'A'
    const pageFigure: CahierPage = {
      ...pageNuage('p1', 'Page figure', 'population', 'population'),
      regle: regleDensite,
    }
    const cahier: Cahier = { ...cahierIntegre(), id: 'cahier-regle-echec-figure-ok',
      conditions: LISTE_DENSITE_50, pages: [pageFigure] }
    const wrapper = await monterAtelier(cahier)

    // Modifier : le message de page nomme la Règle ; la figure, elle, dessine sans alerte.
    await vi.waitFor(() => {
      expect(wrapper.find('[data-cahier-figure]').exists()).toBe(true)
      expect(wrapper.text()).toContain(EVALUATION_REGLE_ECHEC_TEXT)
    }, { timeout: 10_000, interval: 50 })
    await stabiliser(wrapper)
    const figure = wrapper.find('[data-cahier-figure]')
    expect(figure.findAll('.cahier-scatter-points circle').length).toBeGreaterThan(0)
    expect(figure.text()).not.toContain(EVALUATION_REGLE_ECHEC_TEXT)
    expect(figure.text()).not.toContain(FIGURE_VALEURS_INDISPONIBLES_TEXT)
    expect(figure.findAll('[role="alert"]')).toHaveLength(0)
    expect(figure.findAll('button').some((b) => b.text() === FIGURE_RETENTER_LABEL)).toBe(false)
  })

  it('Règle en échec ET figure en échec : exactement deux alertes et deux « Réessayer » sur toute la page, une par propriétaire (#1653 revue round 4)', { timeout: 30_000 }, async () => {
    const refuser: { actif: boolean; appels?: number } = { actif: true }
    vi.stubGlobal('fetch', apiFigureBloquee(refuser))
    const regleDensite = 'A'
    const pageFigure: CahierPage = {
      ...pageNuage('p1', 'Page figure', 'population', 'densite'),
      regle: regleDensite,
    }
    const cahier: Cahier = { ...cahierIntegre(), id: 'cahier-regle-figure-echecs',
      conditions: LISTE_DENSITE_50, pages: [pageFigure] }
    const wrapper = await monterAtelier(cahier)

    await vi.waitFor(() => {
      expect(wrapper.text()).toContain(EVALUATION_REGLE_ECHEC_TEXT)
      expect(wrapper.find('[data-cahier-figure]').text()).toContain(FIGURE_VALEURS_INDISPONIBLES_TEXT)
    }, { timeout: 10_000, interval: 50 })
    await stabiliser(wrapper)

    // Page entière : l'alerte de page (Règle) + l'alerte de figure — deux chacune.
    expect(wrapper.findAll('[role="alert"]')).toHaveLength(2)
    expect(wrapper.findAll('button').filter((b) => b.text() === FIGURE_RETENTER_LABEL)).toHaveLength(2)
    expect(wrapper.find('[data-cahier-figure]').findAll('[role="alert"]')).toHaveLength(1)

    // Un « Réessayer » (débloqué) relit les faits en échec des deux côtés.
    refuser.actif = false
    const bouton = wrapper.findAll('button').find((b) => b.text() === FIGURE_RETENTER_LABEL)!
    await bouton.trigger('click')
    await vi.waitFor(() => {
      expect(wrapper.findAll('.cahier-scatter-points circle').length).toBeGreaterThan(0)
    }, { timeout: 10_000, interval: 50 })
    await stabiliser(wrapper)
    expect(wrapper.findAll('[role="alert"]')).toHaveLength(0)
  })

  it('Dialogue Présentation : l’aperçu montre l’échec propre de la figure + « Réessayer » (#1653 revue round 4)', { timeout: 30_000 }, async () => {
    const { default: DialoguePresentationFigure } = await import('../cahier/figure/DialoguePresentationFigure.vue')
    const spec: CahierFigureSpec = {
      prereglage: 'nuage', mark: 'point', rows: { kind: 'level', level: 'commune' },
      encodings: { x: { resource: 'population', coordinates: {} }, y: { resource: 'densite', coordinates: {} } },
      display: {}, texts: {},
    }
    const hote = document.createElement('div')
    document.body.appendChild(hote)
    wrappers.push({ unmount: () => hote.remove() })
    const wrapper = mount(DialoguePresentationFigure, {
      attachTo: hote,
      global: { stubs: { teleport: true } },
      props: {
        conditionsDuCahier: LISTE_CONDITIONS_VIDE,
        open: true,
        figureNode: { type: 'figure', attrs: { spec, id: 'fig-dialogue', width: 'full', align: 'left', height: 'normal' }, content: [] },
        reference: atelierReferenceFixture,
        cohorts: [],
        discovery: atelierDiscoveryFixture,
        loading: false,
        erreurFigure: () => ({ message: FIGURE_VALEURS_INDISPONIBLES_TEXT, reessayable: true }),
      },
    })
    wrappers.push(wrapper)
    await vi.waitFor(() => {
      expect(wrapper.find('[data-presentation-apercu]').exists()).toBe(true)
      expect(wrapper.find('[data-presentation-apercu]').text()).toContain(FIGURE_VALEURS_INDISPONIBLES_TEXT)
    }, { timeout: 10_000, interval: 50 })
    await stabiliser(wrapper)
    const apercuEl = wrapper.find('[data-presentation-apercu]')
    expect(apercuEl.findAll('[role="alert"]')).toHaveLength(1)
    const bouton = apercuEl.findAll('button').find((b) => b.text() === FIGURE_RETENTER_LABEL)
    expect(bouton).toBeTruthy()
    await bouton!.trigger('click')
    expect(wrapper.emitted('reessayer')).toHaveLength(1)
  })

  it('Dialogue Présentation : une erreur de définition du filtre se montre dans l’aperçu sans « Réessayer » (revue 2)', { timeout: 30_000 }, async () => {
    const { default: DialoguePresentationFigure } = await import('../cahier/figure/DialoguePresentationFigure.vue')
    const spec: CahierFigureSpec = {
      prereglage: 'nuage', mark: 'point', rows: { kind: 'level', level: 'commune' },
      encodings: { x: { resource: 'population', coordinates: {} }, y: { resource: 'densite', coordinates: {} } },
      display: {}, texts: {},
    }
    const hote = document.createElement('div')
    document.body.appendChild(hote)
    wrappers.push({ unmount: () => hote.remove() })
    const wrapper = mount(DialoguePresentationFigure, {
      attachTo: hote,
      global: { stubs: { teleport: true } },
      props: {
        conditionsDuCahier: LISTE_CONDITIONS_VIDE,
        open: true,
        figureNode: { type: 'figure', attrs: { spec, id: 'fig-dialogue', width: 'full', align: 'left', height: 'normal' }, content: [] },
        reference: atelierReferenceFixture,
        cohorts: [],
        discovery: atelierDiscoveryFixture,
        loading: false,
        erreurFigure: () => ({ message: FIGURE_FILTRE_CONDITION_MANQUANTE_TEXT, reessayable: false }),
      },
    })
    wrappers.push(wrapper)
    await vi.waitFor(() => {
      expect(wrapper.find('[data-presentation-apercu]').text()).toContain(FIGURE_FILTRE_CONDITION_MANQUANTE_TEXT)
    }, { timeout: 10_000, interval: 50 })
    await stabiliser(wrapper)
    const apercuEl = wrapper.find('[data-presentation-apercu]')
    expect(apercuEl.findAll('[role="alert"]')).toHaveLength(1)
    expect(apercuEl.findAll('button').filter((b) => b.text() === FIGURE_RETENTER_LABEL)).toHaveLength(0)
  })

  it('figure Courbe seule en échec : en Modifier comme en Aperçu, une alerte + un « Réessayer » dans la figure (#1653 revue round 5)', { timeout: 30_000 }, async () => {
    const refuser = { actif: true }
    const baseCourbe = creerApiV2Fixture({
      reference: atelierReferenceFixture,
      ressources: [{
        id: 'densite', unit: 'hab/km²', composable: true, axes: { horizon: ['5', '10', '15'] },
        parNiveau: { commune: [['22001', 100], ['22002', 200], ['29001', 150]] },
      }],
    })
    vi.stubGlobal('fetch', vi.fn((url: string | URL | Request) => {
      const texte = String(url)
      if (refuser.actif && texte.startsWith('/api/v2/values/densite')) {
        return Promise.reject(new TypeError('Failed to fetch'))
      }
      return baseCourbe(texte)
    }))
    const specCourbe: CahierFigureSpec = {
      prereglage: 'courbe', mark: 'line', rows: { kind: 'level', level: 'commune' },
      encodings: { colour: { kind: 'source', par: 'cellule' } }, display: {}, texts: {},
      courbe: {
        axe: 'horizon',
        series: [{ cell: { resource: 'densite', coordinates: {} }, territory: { kind: 'cahier' } }],
        nameSource: 'cellule',
      },
    }
    const pageCourbe: CahierPage = {
      id: 'p1', title: 'Page courbe',
      document: { type: 'doc', content: [{ type: 'figure', attrs: { spec: specCourbe } }] },
    }
    const cahier: Cahier = { ...cahierIntegre(), id: 'cahier-courbe-echec', pages: [pageCourbe] }
    const wrapper = await monterAtelier(cahier)

    await vi.waitFor(() => {
      expect(wrapper.find('[data-cahier-figure]').exists()).toBe(true)
      expect(wrapper.find('[data-cahier-figure]').text()).toContain(FIGURE_VALEURS_INDISPONIBLES_TEXT)
    }, { timeout: 10_000, interval: 50 })
    await stabiliser(wrapper)
    expect(wrapper.findAll('[role="alert"]')).toHaveLength(1)
    expect(wrapper.findAll('button').filter((b) => b.text() === FIGURE_RETENTER_LABEL)).toHaveLength(1)

    const apercu = wrapper.findAll('button').find((b) => b.text().includes('Aperçu'))
    await apercu!.trigger('click')
    await stabiliser(wrapper)
    expect(wrapper.find('[data-cahier-figure]').text()).toContain(FIGURE_VALEURS_INDISPONIBLES_TEXT)
    expect(wrapper.findAll('[role="alert"]')).toHaveLength(1)
    expect(wrapper.findAll('button').filter((b) => b.text() === FIGURE_RETENTER_LABEL)).toHaveLength(1)
  })

  it('grep : plus aucun mécanisme d’attente hors l’Évaluation dans les vues ; l’ancienne orchestration est supprimée (#1653)', () => {
    const atelier = readFileSync(join(process.cwd(), 'src/views/AtelierView.vue'), 'utf8')
    const publie = readFileSync(join(process.cwd(), 'src/views/CahierPublieView.vue'), 'utf8')
    for (const source of [atelier, publie]) {
      expect(source).not.toContain('useLecturesEnVol')
      expect(source).not.toContain('lecturesEnVol')
      expect(source).not.toContain('lancerLectures')
      expect(source).not.toContain('assurerDonneesFigures')
      expect(source).not.toContain('signatureFigure')
      expect(source).not.toContain('lecturesEnChargement')
    }
    expect(existsSync(join(process.cwd(), 'src/atelier/useLecturesEnVol.ts'))).toBe(false)
    expect(existsSync(join(process.cwd(), 'src/cahier/evaluation/useEvaluationCahier.ts'))).toBe(true)
  })
})

