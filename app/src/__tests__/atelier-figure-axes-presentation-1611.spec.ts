import { sansConditionsRef } from '@/atelier/figureAttrs'
import { LISTE_CONDITIONS_VIDE, resoudreSpecFigure } from '@/cahier/conditions/listeCahier'
/**
 * #1611 — dimension « Axes » du dialogue Présentation : modèle résolu par
 * marque, rendu partagé (Modifier, Aperçu, aperçu du dialogue), renommages
 * unifiés et réinitialisation.
 */
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { mount, type VueWrapper } from '@vue/test-utils'
import { computed, defineComponent, nextTick, ref } from 'vue'
import { NodeSelection } from '@tiptap/pm/state'

import DataChooser from '@/cahier/figure/DataChooser.vue'
import DocumentRenderer from '@/atelier/DocumentRenderer.vue'
import DocumentEditor from '@/atelier/DocumentEditor.vue'
import { documentInvalidPath, type CahierDocument, type CahierNode } from '@/cahier/document'
import { composeFigure } from '@/cahier/figure/grammar'
import { courbeVide } from '@/cahier/figure/courbe/brouillon'
import {
  axesApplicables, formaterEtiquetteAxe, resoudrePresentationAxe,
} from '@/cahier/figure/axesPresentation'
import {
  commettreFigure, definirLibelleCategorie, definirPresentationAxe, reinitialiserPresentationFigure,
} from '@/cahier/figure/operations'
import { displayedByDefault, type CahierFigureSpec } from '@/cahier/figure/types'
import { figurePourPrereglage, FIGURE_PREREGLAGES } from '@/cahier/figure/prereglages'
import type { FigureDiscoveryResource } from '@/cahier/figure/discovery'
import type { AdmittedCohort } from '@/atelier/types'
import type { Territoire } from '@/payload/types'
import { cellKey } from '@/atelier/state'
import { atelierReferenceFixture } from './helpers/atelierFixtures'

const reference: Territoire[] = atelierReferenceFixture
const cellX = { resource: 'rx', coordinates: {} }
const cellY = { resource: 'ry', coordinates: {} }
const horizon5 = { resource: 'acces', coordinates: { horizon: '5' } }
const horizon15 = { resource: 'acces', coordinates: { horizon: '15' } }
const horizon30 = { resource: 'acces', coordinates: { horizon: '30' } }

const discovery = [
  { resource_id: 'rx', label: 'Indicateur X', unit: 'u', allowed_levels: ['commune'], cellule: { coordinates: [] } },
  { resource_id: 'ry', label: 'Indicateur Y', unit: '%', allowed_levels: ['commune'], cellule: { coordinates: [] } },
  {
    resource_id: 'acces', label: 'Accès aux équipements', unit: '%', allowed_levels: ['commune'],
    cellule: {
      coordinates: [{
        name: 'horizon',
        values: [
          { value: '5', label: '5 min', unit: 'minutes' },
          { value: '15', label: '15 min', unit: 'minutes' },
          { value: '30', label: '30 min', unit: 'minutes' },
        ],
      }],
      default_point: { horizon: '15' },
    },
  },
] as unknown as FigureDiscoveryResource[]

function cohort(cell: { resource: string; coordinates: Record<string, string> }, values: Array<[string, number]>, level = 'commune'): AdmittedCohort {
  return {
    key: `${cellKey(cell)}|${level}`, cell, level, availability: { status: 'available' },
    values: values.map(([territory, value]) => ({
      territory, type: 'commune', nom: `Commune ${territory}`, value, status: 'measured', sources: [],
    })),
  } as unknown as AdmittedCohort
}

const cohorts: AdmittedCohort[] = [
  cohort(cellX, [['22001', 1000], ['22002', 2500]]),
  cohort(cellY, [['22001', 0.12], ['22002', 0.34]]),
  cohort(horizon5, [['22001', 0.1], ['22002', 0.2]]),
  cohort(horizon15, [['22001', 0.3], ['22002', 0.4]]),
  cohort(horizon30, [['22001', 0.2], ['22002', 0.5]]),
]

function specNuage(overrides: Partial<CahierFigureSpec> = {}): CahierFigureSpec {
  return {
    ...figurePourPrereglage('nuage', 'commune')!,
    mark: 'point',
    encodings: { x: cellX, y: cellY },
    display: displayedByDefault(),
    texts: {},
    ...overrides,
  }
}

function specBarres(overrides: Partial<CahierFigureSpec> = {}): CahierFigureSpec {
  return {
    ...figurePourPrereglage('barres', 'commune')!,
    mark: 'bar',
    display: displayedByDefault(),
    texts: {},
    bars: {
      bars: [{ id: 'g1', barres: [{ id: 'b1', segments: [{ cell: cellX, territory: { kind: 'cahier' } }] }] }],
      orientation: 'colonnes', sort: 'manuel', percentScale: false, nameSource: 'cellule',
    },
    ...overrides,
  }
}

function specBarresGroupe(overrides: Partial<CahierFigureSpec> = {}): CahierFigureSpec {
  return specBarres({
    bars: {
      bars: [{
        id: 'g1',
        barres: [
          { id: 'b1', segments: [{ cell: cellX, territory: { kind: 'cahier' } }] },
          { id: 'b2', segments: [{ cell: cellY, territory: { kind: 'cahier' } }] },
        ],
      }],
      orientation: 'colonnes', sort: 'manuel', percentScale: false, nameSource: 'cellule',
    },
    ...overrides,
  })
}

function specCourbe(overrides: Partial<CahierFigureSpec> = {}): CahierFigureSpec {
  return {
    ...figurePourPrereglage('courbe', 'commune')!,
    mark: 'line',
    display: displayedByDefault(),
    texts: {},
    courbe: {
      ...courbeVide(),
      axe: 'horizon',
      series: [{ id: 's1', cell: { resource: 'acces', coordinates: {} }, territory: { kind: 'cahier' } }],
    },
    ...overrides,
  }
}

function specAnneau(overrides: Partial<CahierFigureSpec> = {}): CahierFigureSpec {
  return {
    ...figurePourPrereglage('anneau', 'commune')!,
    mark: 'arc',
    display: displayedByDefault(),
    texts: {},
    anneau: {
      groupes: [{
        id: 'g1',
        rings: [{
          id: 'r1',
          parts: [{ cell: cellX, territory: { kind: 'cahier' } }],
          tourComplet: { kind: 'somme' },
        }],
      }],
      echelle: 'chacun-le-sien',
      tri: 'manuel',
    },
    ...overrides,
  }
}

const SIX = ['figureTitle', 'figureSubtitle', 'figureAxisX', 'figureAxisY', 'figureLegend', 'figureSource']

function figureNode(spec: CahierFigureSpec, types: readonly string[] = SIX): CahierNode {
  return {
    type: 'figure',
    attrs: { spec, id: 'fig-1', width: 'full', align: 'left', height: 'normal' },
    content: types.map((type) => ({ type, attrs: { auto: true } })),
  }
}

function documentPour(spec: CahierFigureSpec, types: readonly string[] = SIX): CahierDocument {
  return { type: 'doc', content: [figureNode(spec, types)] }
}

const territoire = reference[0]!

function composer(spec: CahierFigureSpec) {
  return composeFigure({ spec: resoudreSpecFigure(spec, LISTE_CONDITIONS_VIDE), reference, cohorts, discovery, cahierTerritory: territoire })
}

function monterApercu(spec: CahierFigureSpec) {
  const wrapper = mount(DocumentRenderer, {
    props: { conditionsDuCahier: LISTE_CONDITIONS_VIDE, document: documentPour(spec), reference, cohorts, discovery, loading: false, erreur: null, territoire },
  })
  montages.push(wrapper)
  return wrapper
}

const montages: Array<{ unmount: () => void }> = []
afterEach(() => {
  montages.splice(0).forEach((w) => w.unmount())
})

beforeEach(() => {
  if (!(window as any).ResizeObserver) {
    ;(window as any).ResizeObserver = class { observe() {} unobserve() {} disconnect() {} }
  }
})

/** L'Éditeur de figure sur la même spec (#1666) : la section Axes y vit. */
async function monterDialog(spec: CahierFigureSpec) {
  const wrapper = mount(DataChooser, {
    attachTo: document.body,
    props: {
      conditionsDuCahier: LISTE_CONDITIONS_VIDE,
      open: true,
      spec,
      level: spec.rows.level,
      prereglages: FIGURE_PREREGLAGES,
      reference,
      discovery,
      loading: false,
      error: null,
      territoire,
      elementsFigure: SIX,
      largeurFigure: 'full',
      hauteurFigure: 'normal',
      alignementFigure: 'left',
    },
  })
  montages.push(wrapper)
  await nextTick()
  return wrapper
}

/** Les titres des blocs d'axes de la section (libellé seul, avant le résumé). */
function libellesListe(wrapper: VueWrapper<any>): string[] {
  return wrapper.findAll('.choix-donnees__presentation-bloc > .choix-donnees__label')
    .map((n) => n.text().split(' — ')[0]!)
}

/** Valide l'Éditeur monté seul et rend la spec commise. */
async function validerEditeur(wrapper: VueWrapper<any>): Promise<CahierFigureSpec> {
  await wrapper.findAll('button').find((b) => b.text().trim() === 'Valider')!.trigger('click')
  await nextTick()
  const saves = wrapper.emitted('save')
  expect(saves?.length).toBeTruthy()
  return saves!.at(-1)![0] as CahierFigureSpec
}

describe('modèle — présentation des axes par marque (#1611)', () => {
  it('Nuage : x et y numériques, défauts inchangés, réglages orphelins ignorés', () => {
    const defaut = composer(specNuage())
    expect(defaut.axes.x?.presentation).toEqual({
      ticksVisible: true, labelsVisible: true, format: 'auto', inclineLabels: false,
    })
    expect(defaut.axes.y?.presentation).toEqual(defaut.axes.x?.presentation)

    const regle = composer(specNuage({
      axes: {
        x: { ticks: false, labels: false, format: 'pourcentage' },
        y: { labels: false, format: 'milliers', inclineLabels: true, labelOverrides: { b1: 'orphelin' } },
      },
    }))
    expect(regle.axes.x?.presentation).toMatchObject({
      ticksVisible: false, labelsVisible: false, format: 'pourcentage', inclineLabels: false,
    })
    expect(regle.axes.y?.presentation).toMatchObject({
      ticksVisible: true, labelsVisible: false, format: 'milliers', inclineLabels: false,
    })
    // Orphelins : un réglage de catégorie sur un axe numérique n'a aucun effet.
    expect(resoudrePresentationAxe(specNuage({ axes: { x: { inclineLabels: true, labelOverrides: { z: 'Z' } } } }), 'x', 'numerique').inclineLabels).toBe(false)
  })

  it('Barres colonnes : y numérique, x catégories ; renommages et inclinaison unifiés', () => {
    const defaut = composer(specBarres())
    expect(defaut.axes.x?.presentation).toEqual({
      ticksVisible: true, labelsVisible: true, format: 'auto', inclineLabels: false,
    })
    expect(defaut.axes.y?.presentation).toEqual({
      ticksVisible: true, labelsVisible: true, format: 'auto', inclineLabels: false,
    })
    expect(defaut.bars?.categoryAxisPresentation?.inclineLabels).toBe(false)

    const regle = composer(specBarres({
      axes: {
        x: { labels: false, inclineLabels: true, labelOverrides: { b1: 'Commune renommée' } },
        y: { ticks: false, labels: false, format: 'decimales1' },
      },
    }))
    expect(regle.bars?.categoryAxisPresentation).toMatchObject({ labelsVisible: false, inclineLabels: true })
    expect(regle.bars?.valueAxisPresentation).toMatchObject({
      ticksVisible: false, labelsVisible: false, format: 'decimales1',
    })
    expect(regle.axes.x?.presentation).toMatchObject({ labelsVisible: false, inclineLabels: true })
    expect(regle.axes.y?.presentation).toMatchObject({ ticksVisible: false, labelsVisible: false, format: 'decimales1' })
    expect(regle.bars?.groupes[0]?.name).toBe('Commune renommée')
    expect(regle.bars?.bars[0]?.name).toBe('Commune renommée')
  })

  it('Barres : renommage d’un créneau groupé, surcharges historiques lues, source partagée prioritaire', () => {
    const groupe = composer(specBarresGroupe({ axes: { x: { labelOverrides: { g1: 'Mon créneau' } } } }))
    expect(groupe.bars?.groupes[0]?.name).toBe('Mon créneau')

    const historique = composer(specBarresGroupe({
      bars: {
        ...specBarresGroupe().bars!,
        labels: { b1: 'Ancien nom' },
        inclineLabels: true,
        bars: [{
          id: 'g1',
          libelle: 'Ancien créneau',
          barres: [
            { id: 'b1', segments: [{ cell: cellX, territory: { kind: 'cahier' } }] },
            { id: 'b2', segments: [{ cell: cellY, territory: { kind: 'cahier' } }] },
          ],
        }],
      },
    }))
    expect(historique.bars?.groupes[0]?.name).toBe('Ancien créneau')
    expect(historique.bars?.categoryAxisPresentation?.inclineLabels).toBe(true)

    const partage = composer(specBarresGroupe({
      axes: { x: { inclineLabels: false, labelOverrides: { g1: 'Nouveau créneau' } } },
      bars: {
        ...specBarresGroupe().bars!,
        inclineLabels: true,
        bars: [{
          id: 'g1',
          libelle: 'Ancien créneau',
          barres: [
            { id: 'b1', segments: [{ cell: cellX, territory: { kind: 'cahier' } }] },
            { id: 'b2', segments: [{ cell: cellY, territory: { kind: 'cahier' } }] },
          ],
        }],
      },
    }))
    expect(partage.bars?.groupes[0]?.name).toBe('Nouveau créneau')
    expect(partage.bars?.categoryAxisPresentation?.inclineLabels).toBe(false)
  })

  it('Barres lignes : x devient l’axe des valeurs, y celui des catégories', () => {
    const modele = composer(specBarres({
      bars: { ...specBarres().bars!, orientation: 'lignes' },
      axes: {
        x: { ticks: false, labels: false, format: 'milliers' },
        y: { labels: false, inclineLabels: true, labelOverrides: { b1: 'Ligne renommée' } },
      },
    }))
    expect(modele.bars?.valueAxisPresentation).toMatchObject({
      ticksVisible: false, labelsVisible: false, format: 'milliers',
    })
    expect(modele.bars?.categoryAxisPresentation).toMatchObject({ labelsVisible: false, inclineLabels: true })
    expect(modele.axes.x?.presentation).toMatchObject({ ticksVisible: false, labelsVisible: false, format: 'milliers' })
    expect(modele.axes.y?.presentation).toMatchObject({ labelsVisible: false, inclineLabels: true })
    expect(modele.bars?.groupes[0]?.name).toBe('Ligne renommée')
  })

  it('Barres : changer d’orientation fait suivre les réglages à leur rôle (catégories ↔ valeurs)', () => {
    const colonnes = specBarres({
      axes: {
        x: { inclineLabels: true, labelOverrides: { b1: 'Créneau' } },
        y: { format: 'decimales1', ticks: false },
      },
    })
    const lignes = commettreFigure(colonnes, {
      ...colonnes,
      bars: { ...colonnes.bars!, orientation: 'lignes' },
    })
    expect(lignes.axes).toEqual({
      x: { format: 'decimales1', ticks: false },
      y: { inclineLabels: true, labelOverrides: { b1: 'Créneau' } },
    })
    const modele = composer(lignes)
    expect(modele.bars?.valueAxisPresentation).toMatchObject({ ticksVisible: false, format: 'decimales1' })
    expect(modele.bars?.categoryAxisPresentation).toMatchObject({ inclineLabels: true })
    expect(modele.bars?.groupes[0]?.name).toBe('Créneau')
  })

  it('Courbe : y numérique, x catégories ; libellés déclarés renommés par la source partagée', () => {
    const defaut = composer(specCourbe())
    expect(defaut.courbe?.axisLabels).toEqual(['5 min', '15 min', '30 min'])
    expect(defaut.courbe?.inclineLabels).toBe(false)
    expect(defaut.axes.x?.presentation).toMatchObject({ labelsVisible: true, inclineLabels: false })
    expect(defaut.axes.y?.presentation).toMatchObject({ ticksVisible: true, labelsVisible: true, format: 'auto' })

    const regle = composer(specCourbe({
      axes: {
        x: { labels: false, inclineLabels: true, labelOverrides: { '15': 'Quart d’heure' } },
        y: { ticks: false, labels: false, format: 'pourcentage' },
      },
    }))
    expect(regle.courbe?.axisLabels).toEqual(['5 min', 'Quart d’heure', '30 min'])
    expect(regle.courbe?.inclineLabels).toBe(true)
    expect(regle.courbe?.categoryAxisPresentation).toMatchObject({ labelsVisible: false, inclineLabels: true })
    expect(regle.courbe?.valueAxisPresentation).toMatchObject({
      ticksVisible: false, labelsVisible: false, format: 'pourcentage',
    })
    expect(regle.axes.x?.presentation).toMatchObject({ labelsVisible: false, inclineLabels: true })
    expect(regle.axes.y?.presentation).toMatchObject({ ticksVisible: false, labelsVisible: false, format: 'pourcentage' })

    // Ancien champ de la marque lu en migration ; la source partagée prime.
    const legacy = composer(specCourbe({
      courbe: { ...specCourbe().courbe!, inclineLabels: true },
    }))
    expect(legacy.courbe?.inclineLabels).toBe(true)
    const partage = composer(specCourbe({
      axes: { x: { inclineLabels: false } },
      courbe: { ...specCourbe().courbe!, inclineLabels: true },
    }))
    expect(partage.courbe?.inclineLabels).toBe(false)

    // Un réglage d'inclinaison sur l'axe numérique est orphelin.
    const orphelin = composer(specCourbe({ axes: { y: { inclineLabels: true } } }))
    expect(orphelin.courbe?.inclineLabels).toBe(false)
    expect(orphelin.axes.y?.presentation?.inclineLabels).toBe(false)
  })

  it('marque sans axe : l’Anneau ignore les réglages d’axes', () => {
    expect(axesApplicables(specAnneau())).toEqual([])
    const modele = composer(specAnneau({ axes: { x: { ticks: false, labels: false, format: 'milliers' } } }))
    expect(modele.anneau).toBeTruthy()
    expect(modele.axes).toEqual({})
  })

  it('après changement de marque, les réglages orphelins ne s’appliquent jamais', () => {
    const barres = specBarres({
      axes: {
        x: { labels: false, inclineLabels: true, labelOverrides: { b1: 'Créneau' } },
        y: { ticks: false, format: 'decimales1' },
      },
    })
    const nuage = composer(specNuage({ axes: barres.axes }))
    // Les champs de catégorie d'un axe devenu numérique sont orphelins ;
    // les champs numériques de l'axe des valeurs restent applicables.
    expect(nuage.axes.x?.presentation).toMatchObject({
      ticksVisible: true, labelsVisible: false, format: 'auto', inclineLabels: false,
    })
    expect(nuage.axes.y?.presentation).toMatchObject({
      ticksVisible: false, labelsVisible: true, format: 'decimales1', inclineLabels: false,
    })
    expect(nuage.legend.entries[0]?.label).not.toContain('Créneau')
  })

  it('format des étiquettes : une seule loi française de formatage', () => {
    expect(formaterEtiquetteAxe(1234.5, 'auto')).toBe('1 234,5')
    expect(formaterEtiquetteAxe(12_345, 'milliers')).toBe('12,3')
    expect(formaterEtiquetteAxe(2_000, 'milliers')).toBe('2')
    expect(formaterEtiquetteAxe(12, 'decimales1')).toBe('12,0')
    expect(formaterEtiquetteAxe(0.125, 'pourcentage')).toBe('12,5 %')
    expect(formaterEtiquetteAxe(0.3, 'pourcentage')).toBe('30 %')
  })
})

describe('opérations et persistance des axes (#1611)', () => {
  it('écrire une présentation d’axe retire l’ancien champ d’inclinaison de la marque', () => {
    const barres = specBarres({ bars: { ...specBarres().bars!, inclineLabels: true } })
    const apresBarres = definirPresentationAxe(barres, 'x', { inclineLabels: false })
    expect(apresBarres.axes?.x?.inclineLabels).toBe(false)
    expect(apresBarres.bars?.inclineLabels).toBeUndefined()

    const courbe = specCourbe({ courbe: { ...specCourbe().courbe!, inclineLabels: true } })
    const apresCourbe = definirPresentationAxe(courbe, 'x', { inclineLabels: true })
    expect(apresCourbe.axes?.x?.inclineLabels).toBe(true)
    expect(apresCourbe.courbe?.inclineLabels).toBeUndefined()
  })

  it('renommer une catégorie écrit la source partagée et retire les surcharges historiques de la même clé', () => {
    const base = specBarresGroupe({
      bars: {
        ...specBarresGroupe().bars!,
        labels: { b1: 'Ancien', b2: 'Autre' },
        bars: [{
          id: 'g1',
          libelle: 'Ancien créneau',
          barres: [
            { id: 'b1', segments: [{ cell: cellX, territory: { kind: 'cahier' } }] },
            { id: 'b2', segments: [{ cell: cellY, territory: { kind: 'cahier' } }] },
          ],
        }],
      },
    })
    const renomme = definirLibelleCategorie(base, 'x', 'g1', 'Nouveau créneau')
    expect(renomme.axes?.x?.labelOverrides).toEqual({ g1: 'Nouveau créneau' })
    expect(renomme.bars?.bars[0]?.libelle).toBeUndefined()
    expect(renomme.bars?.labels).toEqual({ b1: 'Ancien', b2: 'Autre' })

    const renommeBarre = definirLibelleCategorie(renomme, 'x', 'b1', 'Nouvelle barre')
    expect(renommeBarre.axes?.x?.labelOverrides).toEqual({ g1: 'Nouveau créneau', b1: 'Nouvelle barre' })
    expect(renommeBarre.bars?.labels).toEqual({ b2: 'Autre' })

    const efface = definirLibelleCategorie(renommeBarre, 'x', 'b1', null)
    expect(efface.axes?.x?.labelOverrides).toEqual({ g1: 'Nouveau créneau' })
  })

  it('le renommage refuse un libellé au-delà de 120 caractères (borne du schéma)', () => {
    const base = specBarres()
    const tropLong = 'x'.repeat(121)
    const refuse = definirLibelleCategorie(base, 'x', 'b1', tropLong)
    expect(refuse).toBe(base)
    expect(documentInvalidPath(documentPour(refuse))).toBeNull()
    const juste = 'x'.repeat(120)
    const accepte = definirLibelleCategorie(base, 'x', 'b1', juste)
    expect(accepte.axes?.x?.labelOverrides).toEqual({ b1: juste })
    expect(documentInvalidPath(documentPour(accepte))).toBeNull()
  })

  it('réinitialiser depuis Lignes déplace les renommages vers le nouvel axe des catégories (X)', () => {
    const base = specBarres({
      bars: { ...specBarres().bars!, orientation: 'lignes' },
      axes: {
        x: { ticks: false, labels: false, format: 'milliers' },
        y: { labels: false, inclineLabels: true, labelOverrides: { b1: 'Ligne renommée' } },
      },
    })
    const r = reinitialiserPresentationFigure(base)
    expect(r.bars?.orientation).toBe('colonnes')
    expect(r.axes).toEqual({ x: { labelOverrides: { b1: 'Ligne renommée' } } })
    const modele = composer(r)
    expect(modele.bars?.groupes[0]?.name).toBe('Ligne renommée')
    expect(modele.bars?.bars[0]?.name).toBe('Ligne renommée')
  })

  it('réinitialiser la présentation remet les réglages d’axes aux défauts et garde les renommages écrits', () => {
    const base = specBarres({
      display: { points: false, names: false },
      texts: { title: 'Titre écrit' },
      axes: {
        x: { labels: false, inclineLabels: true, labelOverrides: { b1: 'Libellé écrit' } },
        y: { ticks: false, labels: false, format: 'milliers' },
      },
      bars: { ...specBarres().bars!, inclineLabels: true, labels: { b1: 'Libellé écrit' } },
    })
    const r = reinitialiserPresentationFigure(base)
    expect(r.axes).toEqual({ x: { labelOverrides: { b1: 'Libellé écrit' } } })
    expect(r.bars?.inclineLabels).toBeUndefined()
    expect(r.bars?.labels).toEqual({ b1: 'Libellé écrit' })
    expect(r.display).toEqual(displayedByDefault())
    expect(r.texts).toEqual({ title: 'Titre écrit' })

    const sansRenommage = reinitialiserPresentationFigure(specNuage({ axes: { x: { ticks: false, format: 'decimales1' }, y: { labels: false } } }))
    expect(sansRenommage.axes).toBeUndefined()
  })

  it('le schéma valide les axes et refuse les formes invalides par leur chemin', () => {
    expect(documentInvalidPath(documentPour(specNuage({
      axes: { x: { ticks: false, labels: true, format: 'milliers', labelOverrides: { a: 'A' } }, y: { format: 'pourcentage' } },
    })))).toBeNull()
    const avecAxes = (axes: unknown) => documentInvalidPath(documentPour(specNuage({ axes } as never)))
    expect(avecAxes({ z: {} })).toContain('figure.axes')
    expect(avecAxes({ x: { ticks: 'non' } })).toContain('figure.axes.x.ticks')
    expect(avecAxes({ x: { format: 'inconnu' } })).toContain('figure.axes.x.format')
    expect(avecAxes({ x: { labelOverrides: { a: '   ' } } })).toContain('figure.axes.x.labelOverrides')
    expect(avecAxes({ x: { extra: true } })).toContain('figure.axes.x')
  })
})

describe('rendu — graduations, étiquettes, format, inclinaison et renommages (#1611)', () => {
  it('Barres : l’Aperçu partagé retire graduations/étiquettes, formate et renomme', async () => {
    const w = monterApercu(specBarres({
      axes: {
        x: { labels: false },
        y: { ticks: false, format: 'decimales1' },
      },
    }))
    await nextTick()
    expect(w.findAll('.cahier-barres__nom')).toHaveLength(0)
    expect(w.find('.cahier-barres__grille').exists()).toBe(false)
    expect(w.findAll('.cahier-figure-tick')).toHaveLength(1)
    const labels = w.findAll('.cahier-figure-tick-label--y').map((n) => n.text())
    expect(labels.length).toBeGreaterThan(0)
    expect(labels[0]).toBe('0,0')

    const sansLabels = monterApercu(specBarres({ axes: { y: { labels: false } } }))
    await nextTick()
    expect(sansLabels.findAll('.cahier-figure-tick-label--y')).toHaveLength(0)
    expect(sansLabels.find('.cahier-barres__grille').exists()).toBe(true)

    const formate = monterApercu(specBarres({ axes: { y: { format: 'milliers' } } }))
    await nextTick()
    expect(formate.findAll('.cahier-figure-tick-label--y').map((n) => n.text())).toContain('1')
  })

  it('Barres : étiquettes inclinées (Colonnes et Lignes) et catégorie renommée rendues', async () => {
    const w = monterApercu(specBarres({
      axes: { x: { inclineLabels: true, labelOverrides: { b1: 'Ma commune' } } },
    }))
    await nextTick()
    const etiquette = w.find('.cahier-barres__nom')
    expect(etiquette.text()).toContain('Ma commune')
    expect(etiquette.attributes('transform')).toContain('rotate(-45')

    const lignes = monterApercu(specBarres({
      bars: { ...specBarres().bars!, orientation: 'lignes' },
      axes: { y: { inclineLabels: true, labelOverrides: { b1: 'Ma commune' } } },
    }))
    await nextTick()
    expect(lignes.find('.cahier-barres__nom').attributes('transform')).toContain('rotate(-45')
    expect(lignes.find('.cahier-barres__nom').text()).toContain('Ma commune')
  })

  it('Courbe : graduations/étiquettes masquées, format des valeurs, catégories inclinées et renommées', async () => {
    const w = monterApercu(specCourbe({
      axes: {
        x: { inclineLabels: true, labelOverrides: { '15': 'Quart d’heure' } },
        y: { ticks: false, labels: false },
      },
    }))
    await nextTick()
    expect(w.findAll('[data-grille-y]')).toHaveLength(0)
    expect(w.findAll('.cahier-figure-tick-label--y')).toHaveLength(0)
    const categories = w.findAll('.cahier-courbe__valeur')
    expect(categories.map((n) => n.text())).toEqual(['5 min', 'Quart d’heure', '30 min'])
    expect(categories[0]!.attributes('transform')).toContain('rotate(-45')

    const cachees = monterApercu(specCourbe({ axes: { x: { labels: false }, y: { labels: false } } }))
    await nextTick()
    expect(cachees.findAll('.cahier-courbe__valeur')).toHaveLength(0)
    expect(cachees.findAll('.cahier-figure-tick-label--y')).toHaveLength(0)

    const formate = monterApercu(specCourbe({ axes: { y: { format: 'decimales1' } } }))
    await nextTick()
    const labelsFormates = formate.findAll('.cahier-figure-tick-label--y').map((n) => n.text())
    expect(labelsFormates).toContain('0,0')
    expect(labelsFormates[1]).toMatch(/^\d+,\d$/)
  })

  it('Nuage : graduations/étiquettes masquées et formats propres à chaque axe', async () => {
    const w = monterApercu(specNuage({
      axes: {
        x: { ticks: false, labels: false, format: 'milliers' },
        y: { ticks: false, labels: true, format: 'pourcentage' },
      },
    }))
    await nextTick()
    expect(w.findAll('.cahier-figure-axes .cahier-figure-tick')).toHaveLength(0)
    expect(w.findAll('.cahier-figure-tick-label--x')).toHaveLength(0)
    const labelsY = w.findAll('.cahier-figure-tick-label--y').map((n) => n.text())
    expect(labelsY.length).toBeGreaterThan(0)
    expect(labelsY.every((label) => label.endsWith(' %'))).toBe(true)

    const ticks = monterApercu(specNuage({ axes: { x: { ticks: true, labels: true }, y: { ticks: true, labels: true } } }))
    await nextTick()
    expect(ticks.findAll('.cahier-figure-axes .cahier-figure-tick').length).toBeGreaterThan(0)
  })

  it('l’Aperçu partagé rend les réglages portés par la spec commise de l’Éditeur', async () => {
    const spec = specBarres({
      axes: {
        x: { inclineLabels: true, labelOverrides: { b1: 'Libellé dialogue' } },
        y: { ticks: false, labels: true, format: 'decimales1' },
      },
    })
    const w = await monterDialog(spec)
    const specComise = await validerEditeur(w)
    const apercu = monterApercu(specComise)
    await nextTick()
    expect(apercu.find('.cahier-barres').exists()).toBe(true)
    expect(apercu.find('.cahier-barres__nom').text()).toContain('Libellé dialogue')
    expect(apercu.find('.cahier-barres__nom').attributes('transform')).toContain('rotate(-45')
    expect(apercu.find('.cahier-barres__grille').exists()).toBe(false)
    const labels = apercu.findAll('.cahier-figure-tick-label--y').map((n) => n.text())
    expect(labels.length).toBeGreaterThan(0)
    expect(labels[0]).toBe('0,0')
  })
})

describe('Éditeur — section Axes (#1611, #1666)', () => {
  it('le tiroir Axes offre le résumé par marque ; le résumé suit les réglages de la spec', async () => {
    const w = await monterDialog(specBarres())
    const axes = w.find('[data-onglet="axes"]')
    expect(axes.exists()).toBe(true)
    expect(axes.text()).toContain('Axes')
    expect(axes.text()).toContain('X : Étiquettes')
    expect(axes.text()).toContain('Y : Graduations · Étiquettes · Auto')
    expect(axes.attributes('aria-expanded')).toBe('false')

    const regle = await monterDialog(specBarres({
      axes: {
        x: { labels: false, inclineLabels: true },
        y: { ticks: false, format: 'milliers' },
      },
    }))
    const onglet = regle.find('[data-onglet="axes"]')
    await regle.find('[data-onglet="axes"]').trigger('click')
    await nextTick()
    expect(regle.find('[data-onglet="axes"]').attributes('aria-expanded')).toBe('true')
    expect(onglet.text()).toContain('Sans étiquettes')
    expect(onglet.text()).toContain('Sans graduations')
    expect(onglet.text()).toContain('En milliers')
  })

  it('Barres : blocs d’axes par marque, contrôles numériques et catégoriels, écrits au brouillon', async () => {
    const w = await monterDialog(specBarres())
    await w.find('[data-onglet="axes"]').trigger('click')
    await nextTick()
    expect(libellesListe(w)).toEqual(['Axe des catégories (X)', 'Axe des valeurs (Y)'])
    expect(w.find('[data-presentation-axe="x"]').exists()).toBe(true)
    expect(w.find('[data-presentation-axe-inclinees="x"]').exists()).toBe(true)
    expect(w.find('[data-presentation-axe-etiquettes="x"]').exists()).toBe(true)
    const renommer = w.find('[data-presentation-renommer-cle="b1"]')
    expect(renommer.exists()).toBe(true)
    expect((renommer.element as HTMLInputElement).value.length).toBeGreaterThan(0)
    await renommer.setValue('Commune renommée')
    await renommer.trigger('change')
    await nextTick()
    expect((w.find('[data-presentation-renommer-cle="b1"]').element as HTMLInputElement).value).toBe('Commune renommée')
    await w.find('[data-presentation-axe-inclinees="x"]').trigger('click')
    await nextTick()

    expect(w.find('[data-presentation-axe-graduations="y"]').exists()).toBe(true)
    expect(w.find('[data-presentation-axe-etiquettes="y"]').exists()).toBe(true)
    const select = w.find('[data-presentation-axe-format="y"]')
    expect(select.findAll('option').map((n) => n.text())).toEqual([
      'Auto', 'En milliers (÷ 1 000)', 'Une décimale', 'Pourcentage',
    ])
    await w.find('[data-presentation-axe-graduations="y"]').trigger('click')
    await w.find('[data-presentation-axe-etiquettes="y"]').trigger('click')
    await select.setValue('milliers')
    await select.trigger('change')
    await nextTick()

    const specComise = await validerEditeur(w)
    expect(specComise.axes?.x?.labelOverrides).toEqual({ b1: 'Commune renommée' })
    expect(specComise.axes?.x?.inclineLabels).toBe(true)
    expect(specComise.axes?.y).toMatchObject({ ticks: false, labels: false, format: 'milliers' })
  })

  it('le champ de renommage indique le libellé automatique, jamais le libellé renommé', async () => {
    const courbe = await monterDialog(specCourbe({ axes: { x: { labelOverrides: { '15': 'Quart d’heure' } } } }))
    await courbe.find('[data-onglet="axes"]').trigger('click')
    await nextTick()
    const champCourbe = courbe.find('[data-presentation-renommer-cle="15"]')
    expect((champCourbe.element as HTMLInputElement).value).toBe('Quart d’heure')
    expect(champCourbe.attributes('placeholder')).toBe('15 min')

    const barres = await monterDialog(specBarres({ axes: { x: { labelOverrides: { b1: 'Ma commune' } } } }))
    await barres.find('[data-onglet="axes"]').trigger('click')
    await nextTick()
    const champBarres = barres.find('[data-presentation-renommer-cle="b1"]')
    expect((champBarres.element as HTMLInputElement).value).toBe('Ma commune')
    expect(champBarres.attributes('placeholder')).toBe('Indicateur X')
  })

  it('Courbe : x catégories et y valeurs ; Nuage : deux blocs numériques ; Anneau : aucun tiroir Axes', async () => {
    const courbe = await monterDialog(specCourbe())
    await courbe.find('[data-onglet="axes"]').trigger('click')
    await nextTick()
    expect(libellesListe(courbe)).toEqual([
      'Axe des catégories (X)', 'Axe des valeurs (Y)',
    ])
    expect(courbe.find('[data-presentation-renommer-cle="15"]').exists()).toBe(true)

    const nuage = await monterDialog(specNuage())
    await nuage.find('[data-onglet="axes"]').trigger('click')
    await nextTick()
    expect(libellesListe(nuage)).toEqual([
      'Axe des valeurs (X)', 'Axe des valeurs (Y)',
    ])

    const anneau = await monterDialog(specAnneau())
    expect(anneau.find('[data-onglet="axes"]').exists()).toBe(false)
    expect(anneau.find('[data-presentation-axe]').exists()).toBe(false)
  })
})

async function settle(): Promise<void> {
  for (let i = 0; i < 5; i += 1) {
    await nextTick()
    await new Promise((resolve) => setTimeout(resolve, 0))
  }
}

describe('Atelier — les réglages d’axes se commettent au Valider (#1611, #1666)', () => {
  it('l’Éditeur change la spec et le rendu au Valider, annuler/rétablir, réinitialiser', async () => {
    const ctx = {
      reference: ref(reference),
      cohorts: ref(cohorts),
      discovery: ref(discovery),
      loading: ref(false),
      erreur: ref<string | null>(null),
      editable: ref(true),
    }
    const doc = ref<CahierDocument>(documentPour(specBarres()))
    const Harness = defineComponent({
      components: { DocumentEditor, DataChooser },
      setup() {
        const edRef = ref<any>(null)
        const editeurOuvert = ref(true)
        const state = () => edRef.value?.toolbarState
        const figureCourant = computed<CahierNode | null>(() =>
          (edRef.value?.toolbarState as { figureNode?: CahierNode | null } | undefined)?.figureNode ?? null)
        const specCourant = computed(() => state()?.figureSpec ?? null)
        const attrsCourant = computed(() => state()?.figureAttrs ?? {})
        const elementsCourant = computed(() =>
          ((figureCourant.value?.content ?? []) as Array<{ type?: unknown }>).map((c) => String(c.type)))
        function appliquer(spec: CahierFigureSpec, opts: any, liste: any) {
          edRef.value?.toolbarActions.applyFigureSpec(spec, liste, opts?.presentation ?? null)
          editeurOuvert.value = false
        }
        function rouvrirEditeur() { editeurOuvert.value = true }
        return {
          doc, edRef, editeurOuvert, figureCourant, specCourant, attrsCourant, elementsCourant,
          reference, discovery, territoire, prereglages: FIGURE_PREREGLAGES, appliquer, rouvrirEditeur,
        }
      },
      template: `
        <DocumentEditor ref="edRef" :model-value="doc" :editable="true" @update:modelValue="doc = $event" />
        <DataChooser
          v-if="editeurOuvert && specCourant"
          :open="editeurOuvert"
          :discovery="discovery"
          :loading="false"
          :error="null"
          :level="specCourant.rows.level"
          :spec="specCourant"
          :prereglages="prereglages"
          :reference="reference"
          :territoire="territoire"
          :elements-figure="elementsCourant"
          :largeur-figure="attrsCourant.width"
          :hauteur-figure="attrsCourant.height"
          :alignement-figure="attrsCourant.align"
          section-cible="axes"
          @save="appliquer"
          @cancel="editeurOuvert = false"
        />
      `,
    })
    const wrapper = mount(Harness, {
      global: {
        provide: { cahierFigureContext: ctx, cahierTerritoire: ref(territoire) },
        stubs: { teleport: true },
      },
    })
    montages.push(wrapper)
    await settle()
    const vm = wrapper.findComponent(DocumentEditor).vm as any
    const ed = vm.editor
    const selectionner = () => {
      let pos = -1
      ed.state.doc.descendants((node: any, p: number) => {
        if (node.type.name === 'figure') pos = p
        return true
      })
      if (pos >= 0) ed.view.dispatch(ed.state.tr.setSelection(NodeSelection.create(ed.state.doc, pos)))
    }
    selectionner()
    await settle()
    const figureCourant = (): any => {
      let trouve: any = null
      ed.state.doc.descendants((node: any) => {
        if (node.type.name === 'figure') trouve = node
        return true
      })
      return trouve
    }
    expect(wrapper.find('[data-barres-canvas] .cahier-barres').exists()).toBe(true)

    await wrapper.find('[data-presentation-axe-graduations="y"]').trigger('click')
    await settle()
    // Brouillon vivant : le résumé du tiroir suit, le document pas encore.
    expect(wrapper.find('[data-onglet="axes"]').text()).toContain('Sans graduations')
    expect((figureCourant().attrs.spec as CahierFigureSpec).axes?.y?.ticks).toBeUndefined()
    await wrapper.findAll('button').find((b) => b.text().trim() === 'Valider')!.trigger('click')
    await settle()
    expect((figureCourant().attrs.spec as CahierFigureSpec).axes?.y?.ticks).toBe(false)
    // Modifier (DocumentEditor) recompose depuis la spec commise : mêmes réglages que l'Aperçu.
    expect(wrapper.find('.cahier-doc-root .cahier-barres__grille').exists()).toBe(false)

    ;(wrapper.vm as any).rouvrirEditeur()
    await settle()
    const renommer = wrapper.find('[data-presentation-renommer-cle="b1"]')
    await renommer.setValue('Commune renommée')
    await renommer.trigger('change')
    await settle()
    await wrapper.findAll('button').find((b) => b.text().trim() === 'Valider')!.trigger('click')
    await settle()
    const specApres = figureCourant().attrs.spec as CahierFigureSpec
    expect(specApres.axes?.x?.labelOverrides).toEqual({ b1: 'Commune renommée' })
    expect(wrapper.find('.cahier-doc-root .cahier-barres__nom').text()).toContain('Commune renommée')
    expect(documentInvalidPath({ type: 'doc', content: [sansConditionsRef(figureCourant().toJSON())] })).toBeNull()

    ed.commands.undo()
    await settle()
    selectionner()
    await settle()
    expect((figureCourant().attrs.spec as CahierFigureSpec).axes?.x?.labelOverrides).toBeUndefined()

    ;(wrapper.vm as any).rouvrirEditeur()
    await settle()
    await wrapper.find('[data-presentation-axe-inclinees="x"]').trigger('click')
    await settle()
    await wrapper.find('[data-onglet="mise-en-page"]').trigger('click')
    await settle()
    await wrapper.find('[data-presentation-reinitialiser]').trigger('click')
    await settle()
    await wrapper.findAll('button').find((b) => b.text().trim() === 'Valider')!.trigger('click')
    await settle()
    const final = figureCourant().attrs.spec as CahierFigureSpec
    expect(final.axes?.x?.inclineLabels).toBeUndefined()
    expect(final.bars?.bars[0]?.barres[0]?.id).toBe('b1')
  })
})
