/**
 * #1455 — the two SVG files under `src/assets/brand/` are the artwork truth.
 *
 * Contract:
 *  - `lusk-ermine.svg` carries the owner's new geometry verbatim, with
 *    `data-role` + literal fill on every path; `luskBrandMark.ts` reads its
 *    viewBox/paths/roles/fills from the file (no duplicated path or fill
 *    literal anywhere in runtime TS/Vue).
 *  - `lusk-wordmark.svg` is the outlined `lusk` from the bundled
 *    synthetic-oblique face with tight ink viewBox and `fill="currentColor"`;
 *    its path also carries the deliberate optical weight calibration
 *    (#1455 round 3: `currentColor` stroke of 5 font units, round joins);
 *    its provenance (source TTF, manifest SHA-256, glyphs, tracking,
 *    calibration) travels on the SVG root and equals the PDF role's
 *    canonical tracking.
 *  - The derivative `public/favicon.svg` carries the same new ermine body path.
 */
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'

import { describe, expect, it } from 'vitest'

import {
  MARQUE_LUSK_ERMINE,
  MARQUE_LUSK_LOCKUP,
  MARQUE_LUSK_MOT,
  REMPLISSAGES_MARQUE_LUSK,
} from '@/components/luskBrandMark'
import { ROLE_PDF } from '@/fiche/prototype/cahierPdfGrammaire'
import { lirePoliceTtf } from './helpers/cahierPdfFontProbe'

type Attributs = Record<string, string>

function attributs(balise: string): Attributs {
  return Object.fromEntries(
    [...balise.matchAll(/([A-Za-z][\w:-]*)="([^"]*)"/g)].map((match) => [match[1]!, match[2]!]),
  )
}

function analyserSvg(source: string): {
  viewBox: string
  racine: Attributs
  chemins: Attributs[]
} {
  const racine = /<svg\b([^>]*)>/.exec(source)
  if (!racine) throw new Error('racine <svg> introuvable')
  const chemins = [...source.matchAll(/<path\b([^>]*)\/>/g)].map((match) => attributs(match[1]!))
  return { viewBox: attributs(racine[1]!)['viewBox'] ?? '', racine: attributs(racine[1]!), chemins }
}

const lireTexte = (chemin: string) => readFileSync(resolve(process.cwd(), chemin), 'utf8')

/** The owner-provided new body path (#1455), verbatim. */
const NOUVEAU_CORPS =
  'm96.3 111.1c-1-1.5-1.6-2.5-2.2-3.8-0.7-1.5-2-2.7-2.7-3.2v-0.1c-0.1-1.5-1.4-2.5-2.6-2.2-0.3 0.1-0.7 0.3-1 0.5-1.2-0.6-2.5-1-3.7-0.1-3.3-0.9-6.4-1.9-10.2-2.3-2.3-0.2-5.2-0.4-7.5-0.2-5.2 0.3-9.2 1.5-12.8 3.5-2.7 1.5-5 3.5-6.4 5.4-2 2.7-2.6 4.9-2.9 7.7l-0.2 1.9c-0.5 4-1.8 5.1-2.3 5.6-1.2 1.2-1.3 1.4-1.4 4.9 0 1.6-0.5 5.5 1.8 5.6 2 0 2.9-5.1 4-6.2 0.5-0.5 1.9-0.2 4-0.9 4.3-1.4 5.5-4.9 5.2-9.5-0.3-3.5 2-5 5.5-5.5 3.5-0.5 6.8-1.2 9.7-1.9-1.1 1.7-2.4 4.7-0.6 6.3 0.9 0.7 4.9 2.6 6.4 3.3 1.1 0.5 2.9 1.4 4 1.1s1.3-1.5 0.5-2.9c-0.5-1-1.7-2.5-2.9-3.7 1.5-1.1 3-1.3 4.9-0.8s3 1.1 5.5 1.5c1.3 0.2 4.2 0.3 5.8-0.2 1.2-0.5 2.9-1.6 2.1-3.8z'

describe('#1455 — les SVG sont la seule source des tracés', () => {
  const sourceErmine = lireTexte('src/assets/brand/lusk-ermine.svg')
  const sourceMot = lireTexte('src/assets/brand/lusk-wordmark.svg')
  const ermine = analyserSvg(sourceErmine)
  const mot = analyserSvg(sourceMot)

  it('l’owner analyse exactement les fichiers SVG committés', () => {
    expect(ermine.viewBox).toBe('15 95.7 86.4 47')
    expect(MARQUE_LUSK_ERMINE.viewBox).toBe(ermine.viewBox)
    expect(MARQUE_LUSK_ERMINE.chemins).toEqual(
      ermine.chemins.map((chemin) => ({ d: chemin.d!, role: chemin['data-role']! })),
    )
    expect(ermine.chemins.map((chemin) => chemin['data-role']))
      .toEqual(['accent', 'ink', 'ink', 'accent', 'accent'])
    for (const chemin of ermine.chemins) {
      expect(chemin.d, 'chaque chemin porte son d').toBeTruthy()
      expect(chemin.fill, 'chaque chemin porte son fill littéral').toMatch(/^#[0-9A-Fa-f]{6}$/)
      expect(chemin['data-role']).toMatch(/^(ink|accent)$/)
    }
    expect(REMPLISSAGES_MARQUE_LUSK).toEqual({ ink: '#1B1B19', accent: '#57726F' })

    expect(mot.chemins).toHaveLength(1)
    expect(MARQUE_LUSK_MOT.viewBox).toBe(mot.viewBox)
    expect(MARQUE_LUSK_MOT.chemin).toBe(mot.chemins[0]!.d)
    expect(MARQUE_LUSK_MOT.remplissage).toBe('currentColor')
    expect(mot.chemins[0]!.fill).toBe('currentColor')
    expect(mot.chemins[0]!.stroke).toBe('currentColor')
    expect(mot.chemins[0]!['stroke-width']).toBe('5')
    expect(mot.chemins[0]!['stroke-linejoin']).toBe('round')
    expect(MARQUE_LUSK_MOT.trait).toEqual({
      couleur: 'currentColor',
      largeurUnites: 5,
      jointure: 'round',
    })
  })

  it('aucun TS/Vue runtime ne duplique un tracé ou un remplissage', () => {
    const sources = [
      'src/components/luskBrandMark.ts',
      'src/components/LuskErmine.vue',
      'src/components/LuskWordmark.vue',
      'src/components/LuskBrand.vue',
      'src/components/fiche/FiligraneFiche.vue',
      'src/views/AccueilView.vue',
      'src/fiche/prototype/cahierPdfComposer.ts',
    ]
    const traces = [
      ...MARQUE_LUSK_ERMINE.chemins.map((chemin) => chemin.d),
      MARQUE_LUSK_MOT.chemin,
    ]
    const remplissages = Object.values(REMPLISSAGES_MARQUE_LUSK)
    for (const chemin of sources) {
      const source = lireTexte(chemin)
      for (const trace of traces) {
        expect(source, `${chemin} ne copie aucun tracé`).not.toContain(trace)
      }
      for (const remplissage of remplissages) {
        expect(source.toLowerCase(), `${chemin} ne copie aucun remplissage`)
          .not.toContain(remplissage.toLowerCase())
      }
    }
    const owner = lireTexte('src/components/luskBrandMark.ts')
    expect(owner).toContain("from '../assets/brand/lusk-ermine.svg?raw'")
    expect(owner).toContain("from '../assets/brand/lusk-wordmark.svg?raw'")
    expect(lireTexte('src/components/LuskErmine.vue')).toContain('MARQUE_LUSK_ERMINE')
    expect(lireTexte('src/components/LuskWordmark.vue')).toContain('MARQUE_LUSK_MOT')
  })

  it('le SVG ermine committé porte la nouvelle géométrie du propriétaire', () => {
    expect(MARQUE_LUSK_ERMINE.chemins.filter((chemin) => chemin.d === NOUVEAU_CORPS))
      .toHaveLength(1)
    const corps = MARQUE_LUSK_ERMINE.chemins.find((chemin) => chemin.d === NOUVEAU_CORPS)!
    expect(corps.role).toBe('ink')
    // The retired S4-refined body path segment is gone.
    expect(sourceErmine).not.toContain('4.3-1.4 6.7-4.9 6.4-9.5-0.1-1.1')
  })

  it('le favicon dérivé porte le même tracé de corps (recadrage tête inchangé)', () => {
    const favicon = analyserSvg(lireTexte('public/favicon.svg'))
    expect(favicon.viewBox).toBe('78 95 23 23')
    expect(lireTexte('public/favicon.svg')).toContain(
      '<rect x="78" y="95" width="23" height="23" rx="5" fill="#FDFDFB"/>',
    )
    expect(favicon.chemins.map((chemin) => chemin.d)).toContain(NOUVEAU_CORPS)
    const traces = new Set(MARQUE_LUSK_ERMINE.chemins.map((chemin) => chemin.d))
    for (const chemin of favicon.chemins) {
      expect(traces.has(chemin.d!), 'le favicon est un sous-ensemble de l’ermine').toBe(true)
    }
  })
})

describe('#1455 — provenance du mot outliné', () => {
  const sourceTtf = 'src/assets/fonts/pdf/newsreader-600-italic.ttf'
  const bytesTtf = readFileSync(resolve(process.cwd(), sourceTtf))
  const manifest = JSON.parse(lireTexte('src/assets/fonts/pdf/manifest.json')) as {
    faces: { id: string; file: string; sha256: string }[]
  }
  const face = manifest.faces.find((candidate) => candidate.id === 'newsreader-600-italic')

  it('enregistre la police source, son sha256 du manifeste, les glyphes et le tracking', () => {
    const provenance = MARQUE_LUSK_MOT.provenance
    expect(face).toBeTruthy()
    expect(provenance.sourcePolice).toBe(sourceTtf)
    expect(provenance.sha256Police).toBe(face!.sha256)
    expect(provenance.sha256Police)
      .toBe(createHash('sha256').update(bytesTtf).digest('hex'))
    expect(provenance.glyphes).toEqual(['l', 'u', 's', 'k'])
    expect(provenance.espacementEm).toBe(-0.01)
    const ttf = lirePoliceTtf(new Uint8Array(bytesTtf))
    expect(provenance.unitesParEm).toBe(ttf.unitsPerEm)
    expect(provenance.unitesParEm).toBe(MARQUE_LUSK_LOCKUP.unitesParEm)
  })

  it('le tracking du mot égale le rôle PDF canonique', () => {
    expect(ROLE_PDF.marqueMot.espacementEm).toBe(-0.01)
    expect(MARQUE_LUSK_MOT.provenance.espacementEm).toBe(ROLE_PDF.marqueMot.espacementEm)
    // The provenance crosses the SVG boundary intact.
    const sourceMot = lireTexte('src/assets/brand/lusk-wordmark.svg')
    expect(sourceMot).toContain(`data-espacement-em="${ROLE_PDF.marqueMot.espacementEm}"`)
    expect(sourceMot).toContain(`data-sha256-police="${face!.sha256}"`)
  })

  it('porte la calibration optique du poids du mot, documentée et liée au tracé', () => {
    const provenance = MARQUE_LUSK_MOT.provenance
    expect(provenance.calibrationOptiqueUnites).toBe(5)
    expect(provenance.calibrationOptiqueJointure).toBe('round')
    // The path attributes and the root provenance agree; the stroke inherits
    // the fill colour so hosts keep colouring through `currentColor`.
    expect(MARQUE_LUSK_MOT.trait.largeurUnites).toBe(provenance.calibrationOptiqueUnites)
    expect(MARQUE_LUSK_MOT.trait.jointure).toBe(provenance.calibrationOptiqueJointure)
    expect(MARQUE_LUSK_MOT.trait.couleur).toBe(MARQUE_LUSK_MOT.remplissage)
    // The calibration is optical weight only, well under a glyph stem: it
    // cannot replace the outline geometry or change the tight ink box.
    expect(MARQUE_LUSK_MOT.trait.largeurUnites).toBeGreaterThan(0)
    expect(MARQUE_LUSK_MOT.trait.largeurUnites).toBeLessThan(20)
    expect(MARQUE_LUSK_MOT.viewBox).toBe('0 0 3774 1458')
    const sourceMot = lireTexte('src/assets/brand/lusk-wordmark.svg')
    expect(sourceMot).toContain('data-calibration-optique-unites="5"')
    expect(sourceMot).toContain('data-calibration-optique-jointure="round"')
    expect(sourceMot).toContain('stroke="currentColor"')
    expect(sourceMot).toContain('stroke-width="5"')
    expect(sourceMot).toContain('stroke-linejoin="round"')
    expect(sourceMot).toContain('Optical calibration (#1455)')
  })

  it('le générateur du mot est committé et documenté', () => {
    const generateur = lireTexte('scripts/derive-wordmark-outline.py')
    expect(generateur).toContain('TRACKING_EM = -0.01')
    expect(generateur).toContain('STROKE_WIDTH_UNITS = 5')
    expect(generateur).toContain('STROKE_LINEJOIN = "round"')
    expect(generateur).toContain('STROKE_COLOUR = "currentColor"')
    expect(generateur).toContain('data-calibration-optique-unites')
    expect(generateur).toContain('stroke-width=')
    expect(generateur).toContain('stroke-linejoin=')
    expect(generateur).toContain('newsreader-600-italic')
    expect(generateur).toContain('manifest.json')
    expect(generateur).toContain(sourceTtf.split('/').slice(-1)[0]!)
  })
})
