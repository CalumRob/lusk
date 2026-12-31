/**
 * La toile de l'Éditeur de figure (#1663, absorbe la partie toile de #1667) :
 * UNE zone à gauche pour toutes les marques, toujours visible, rendant le
 * brouillon vivant à sa taille RÉELLE dans le Format courant (ADR-0062 §5),
 * réduite uniformément pour tenir — jamais reflowée à la colonne. Le sélecteur
 * de Format d'aperçu reste #1667.
 */
import { describe, expect, it } from 'vitest'

import { pourcentageLargeurFigure } from '@/cahier/document'
import { colonneEtEchelleToileFigure, echellePourTenir, formatApercuParDefaut, formatsApercuDisponibles, largeurColonneToileFigure, largeurDispositionFigure, largeurFigurePourFormat, largeurReelleFigure, plafondEpinglePx, stylesFigureReduite } from '@/cahier/figure/dialogue/toile'

describe('largeurReelleFigure (#1667 absorbé dans #1663, revue round 6)', () => {
  it('la fraction de la colonne du Format courant (Web), sans réduction', () => {
    expect(largeurReelleFigure('full')).toBe(1010)
    expect(largeurReelleFigure('two-thirds')).toBe(674)
    expect(largeurReelleFigure('half')).toBe(505)
    expect(largeurReelleFigure('third')).toBe(337)
  })
})

describe('largeurFigurePourFormat (#1667 : Formats en aperçu, seuls les disponibles)', () => {
  it('liste dérivée de FORMATS (Web, Téléphone — jamais A4 tant qu’il est indisponible) et largeur = fraction de la colonne du Format', () => {
    expect(formatsApercuDisponibles().map((f) => f.id)).toEqual(['web', 'telephone'])
    expect(formatsApercuDisponibles().map((f) => f.label)).toEqual(['Web', 'Téléphone'])
    // À l'ouverture, l'aperçu est le Format courant du Cahier (Web), jamais Téléphone.
    expect(formatApercuParDefaut()).toBe('web')
    // Web : la colonne de référence bureau (1010,4 px, `FORMATS`).
    expect(largeurFigurePourFormat('web', 'full')).toBe(1010)
    expect(largeurFigurePourFormat('web', 'two-thirds')).toBe(674)
    expect(largeurFigurePourFormat('web', 'half')).toBe(505)
    expect(largeurFigurePourFormat('web', 'third')).toBe(337)
    // Téléphone : la colonne téléphone du Format (358 px, `FORMATS`) — même fraction.
    expect(largeurFigurePourFormat('telephone', 'full')).toBe(358)
    expect(largeurFigurePourFormat('telephone', 'two-thirds')).toBe(239)
    expect(largeurFigurePourFormat('telephone', 'half')).toBe(179)
    expect(largeurFigurePourFormat('telephone', 'third')).toBe(119)
    // Un Format indisponible ou sans largeur portée par `FORMATS` n’a aucune largeur d’aperçu.
    expect(largeurFigurePourFormat('a4', 'full')).toBe(0)
    expect(largeurFigurePourFormat('diapositives', 'full')).toBe(0)
  })
})

describe('largeurDispositionFigure (#1663 revue round 12, décision propriétaire téléphone)', () => {
  it('bureau : la taille réelle du Format, la colonne disponible n’y change rien', () => {
    expect(largeurDispositionFigure(false, 358, 'full')).toBe(1010)
    expect(largeurDispositionFigure(false, 358, 'half')).toBe(505)
    expect(largeurDispositionFigure(false, 0, 'full')).toBe(1010)
  })

  it('téléphone : la colonne disponible appliquée à la fraction — comme la page sur téléphone, pas de miniature au tiers', () => {
    expect(largeurDispositionFigure(true, 358, 'full')).toBe(358)
    expect(largeurDispositionFigure(true, 358, 'half')).toBe(179)
    expect(largeurDispositionFigure(true, 358, 'third')).toBe(119)
    expect(largeurDispositionFigure(true, 0, 'full')).toBe(0)
  })
})

describe('echellePourTenir (#1663 revue round 6)', () => {
  it('1 quand la taille réelle tient en largeur et en hauteur', () => {
    expect(echellePourTenir(1200, 800, 1010, 500)).toBe(1)
  })

  it('réduit par la largeur quand la colonne est plus étroite que la taille réelle', () => {
    expect(echellePourTenir(505, 800, 1010, 500)).toBe(0.5)
  })

  it('réduit par la hauteur quand le contenu dépasse la zone (téléphone épinglé)', () => {
    expect(echellePourTenir(1200, 250, 1010, 500)).toBe(0.5)
  })

  it('le facteur le plus contraignant des deux dimensions', () => {
    expect(echellePourTenir(800, 400, 1010, 500)).toBeCloseTo(0.7920792079207921, 10)
    expect(echellePourTenir(1200, 200, 1010, 500)).toBe(0.4)
  })

  it('ignore une dimension non mesurée (0, négative, NaN)', () => {
    expect(echellePourTenir(0, 800, 1010, 500)).toBe(1)
    expect(echellePourTenir(1200, 0, 1010, 500)).toBe(1)
    expect(echellePourTenir(Number.NaN, Number.NaN, 1010, 500)).toBe(1)
    expect(echellePourTenir(1200, 800, 0, 500)).toBe(1)
    expect(echellePourTenir(1200, 800, 1010, 0)).toBe(1)
  })
})

describe('largeurColonneToileFigure (#1663 revue round 9)', () => {
  it('la largeur réduite de la figure, plafonnée à la moitié du corps, minimum sensible', () => {
    expect(largeurColonneToileFigure(1400, 1010)).toBe(700)
    expect(largeurColonneToileFigure(1400, 505)).toBe(505)
    expect(largeurColonneToileFigure(1400, 100)).toBe(260)
    expect(largeurColonneToileFigure(400, 1010)).toBe(260)
  })

  it('0 quand le corps ou la figure n’est pas mesuré', () => {
    expect(largeurColonneToileFigure(0, 505)).toBe(0)
    expect(largeurColonneToileFigure(1400, 0)).toBe(0)
    expect(largeurColonneToileFigure(Number.NaN, 505)).toBe(0)
  })
})

describe('colonneEtEchelleToileFigure (#1667 revue : le piège de la colonne rétrécie)', () => {
  it('bureau : l’échelle de largeur se juge au plafond du corps, jamais à la colonne courante — Téléphone (358) revenu en Web retrouve 638, pas 358', () => {
    const base = { telephone: false, largeurCorpsPx: 1276, hauteurCorpsPx: 685, hauteurZonePx: 685, hauteurOutilsPx: 115, hauteurContenuPx: 340 }
    // Barres Web au premier montage (relevé main 48245096) : plafond 638, échelle 638/1010, colonne 638.
    const web = colonneEtEchelleToileFigure({ ...base, largeurDispositionPx: 1010 })
    expect(web.echelle).toBeCloseTo(0.6316831683168317, 10)
    expect(web.largeurColonnePx).toBe(638)
    // Aperçu Téléphone : la colonne est celle du téléphone, échelle 1.
    const telephone = colonneEtEchelleToileFigure({ ...base, largeurDispositionPx: 358 })
    expect(telephone.echelle).toBe(1)
    expect(telephone.largeurColonnePx).toBe(358)
    // Retour Web : même entrée qu'au premier montage — la colonne téléphone traversée ne piège rien.
    const retourWeb = colonneEtEchelleToileFigure({ ...base, largeurDispositionPx: 1010 })
    expect(retourWeb.echelle).toBeCloseTo(0.6316831683168317, 10)
    expect(retourWeb.largeurColonnePx).toBe(638)
    // Hauteur contraignante : seule elle réduit, la colonne suit la figure réduite.
    const hauteur = colonneEtEchelleToileFigure({ ...base, hauteurZonePx: 300, largeurDispositionPx: 1010 })
    expect(hauteur.echelle).toBeCloseTo(185 / 340, 10)
    expect(hauteur.largeurColonnePx).toBe(550)
    // Corps non mesuré : repli CSS (colonne 0), l’échelle ne se réduit que par la hauteur.
    const nonMesure = colonneEtEchelleToileFigure({ ...base, largeurCorpsPx: 0, largeurDispositionPx: 1010 })
    expect(nonMesure.echelle).toBe(1)
    expect(nonMesure.largeurColonnePx).toBe(0)
    // Téléphone réel : budget épinglable du corps moins les outils, largeur déjà épousée.
    const reel = colonneEtEchelleToileFigure({ telephone: true, largeurCorpsPx: 390, hauteurCorpsPx: 1000, hauteurZonePx: 685, hauteurOutilsPx: 77, largeurDispositionPx: 358, hauteurContenuPx: 340 })
    expect(reel.echelle).toBeCloseTo(313 / 340, 10)
  })
})

describe('plafondEpinglePx (#1663 revue round 13)', () => {
  it('le budget épinglable du téléphone : ~39 % du corps, jamais le corps entier', () => {
    expect(plafondEpinglePx(1000)).toBe(390)
    expect(plafondEpinglePx(660)).toBe(257)
    expect(plafondEpinglePx(0)).toBe(0)
    expect(plafondEpinglePx(Number.NaN)).toBe(0)
  })
})

describe('stylesFigureReduite (#1663 revue round 10)', () => {
  it('à l’échelle 1 : le contenu à la largeur réelle, la boîte à la taille réduite', () => {
    const styles = stylesFigureReduite({ largeurReellePx: 1010, largeurReduitePx: 1010, hauteurReduitePx: 340, echelle: 1 })
    expect(styles.contenu).toEqual({ width: '1010px' })
    expect(styles.boite).toEqual({ width: '1010px', height: '340px' })
  })

  it('réduite : transform uniforme sur le contenu, boîte à la place exacte', () => {
    const styles = stylesFigureReduite({ largeurReellePx: 1010, largeurReduitePx: 505, hauteurReduitePx: 170, echelle: 0.5 })
    expect(styles.contenu).toEqual({ width: '1010px', transform: 'scale(0.5)', transformOrigin: 'top left' })
    expect(styles.boite).toEqual({ width: '505px', height: '170px' })
  })

  it('rien quand la taille réelle n’est pas mesurée (tests, montage)', () => {
    const styles = stylesFigureReduite({ largeurReellePx: 0, largeurReduitePx: 0, hauteurReduitePx: 0, echelle: 1 })
    expect(styles.boite).toBeUndefined()
    expect(styles.contenu).toBeUndefined()
  })
})

describe('pourcentageLargeurFigure (#1663 revue round 6)', () => {
  it('les valeurs exactes d’avant le partage de la loi (la page ne dérive pas)', () => {
    expect(pourcentageLargeurFigure('full')).toBe('100%')
    expect(pourcentageLargeurFigure('two-thirds')).toBe('66.666%')
    expect(pourcentageLargeurFigure('half')).toBe('50%')
    expect(pourcentageLargeurFigure('third')).toBe('33%')
  })
})
