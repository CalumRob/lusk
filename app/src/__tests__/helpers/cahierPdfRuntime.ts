/**
 * Test-only runtime for the shared PDF composer.
 *
 * Fonts are the committed assets read from disk (same bytes the browser
 * fetches), and the bounded image loader is exercised with a test-only colour
 * block (a decode/embed proof, not map fidelity). Neither helper is bundled in
 * production.
 */
import { vi } from 'vitest'
import { readFileSync } from 'node:fs'

// Only specs that use this PDF runtime need the longer browser-mount budget.
// #1158: on the 16-core local runner (15 Vitest workers, each able to spawn a
// headless Chromium), the nine-section matrix measured 40 965 ms in one full
// suite run and hit this 60 s budget in two others. Double it for this runtime
// only — the suite-wide default stays untouched and every assertion remains.
vi.setConfig({ testTimeout: 120000, hookTimeout: 180000 })
import { resolve } from 'node:path'
import { inflateSync } from 'node:zlib'

import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs'
import { PDFDocument, PDFName, PDFRawStream } from 'pdf-lib'

import type { ChargeurPolicePdf, PdfFontFace } from '@/fiche/prototype/cahierPdfFonts'
/** Test-only bounded image loader shape (the retired painter's former type). */
import type { MesureTexte } from '@/fiche/prototype/cahierPdfMesure'
import { projeterRequeteExport } from '@/fiche/prototype/cahierExportCapture'
import type { CahierExportRequest } from '@/fiche/prototype/cahierExportCapture'
import { capturePdfFixture } from './cahierPdfFixtures'
import type { PdfFixtureSectionKey } from './cahierPdfFixtures'

const dossierPolices = resolve(process.cwd(), 'src/assets/fonts/pdf')

export const chargeurPoliceTest: ChargeurPolicePdf = async (face: PdfFontFace) => {
  const bytes = readFileSync(resolve(dossierPolices, face.file))
  return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength)
}

// TEST-ONLY 2×2 colour block. It proves the image decode/embed path (and the
// abort/cleanup path) only: it is NOT map fidelity evidence and is never part
// of the approval PDF set. Production converts the real inline WebP/PNG assets.

/** @deprecated Name kept for the bounded loader tests; see the comment above. */


/**
 * The production measurement seam (`MesureJsPdf`) over the committed faces.
 * Tests measure table/figure boxes with the painter's own class, never with a
 * second millimetre helper and never with a fake line height.
 */
export async function mesurePdfTest(): Promise<MesureTexte> {
  const { mesurePdfProduction } = await import('@/fiche/prototype/cahierPdfComposer')
  const { mesure } = await mesurePdfProduction({ chargerPolice: chargeurPoliceTest })
  return mesure
}

export function requetePour(
  key: PdfFixtureSectionKey,
  modes?: readonly string[],
): CahierExportRequest {
  const capture = capturePdfFixture(key)
  const offered = capture.capabilities.selectableSeries.map((serie) => serie.id)
  const choisis = modes ?? (offered.length ? offered.slice(0, 3) : [])
  const projection = projeterRequeteExport(capture, choisis)
  if (projection.status !== 'ready') {
    throw new Error(`Projection invalide pour ${key} : ${projection.reason}`)
  }
  return projection.request
}


interface TextePdf {
  readonly page: number
  readonly x: number
  readonly y: number
  readonly str: string
  readonly taille: number
  readonly largeur: number
  /** Font-box height (`TextItem.height`), for the reader-facing box top. */
  readonly hauteur: number
  readonly rotation: number
}

interface LignePdf {
  readonly page: number
  readonly y: number
  readonly items: readonly TextePdf[]
  readonly texte: string
}

interface AnnotationPdf {
  readonly page: number
  readonly url: string | null
  readonly dest: unknown
  readonly rect: readonly number[]
}

interface LecturePdf {
  readonly pages: number
  readonly textes: readonly TextePdf[]
  readonly lignes: readonly LignePdf[]
  readonly liens: readonly string[]
  readonly annotations: readonly AnnotationPdf[]
  readonly metadonnees: {
    readonly title?: string
    readonly subject?: string
    readonly author?: string
    readonly creator?: string
    readonly keywords?: string
  }
  readonly octets: Uint8Array
  readonly texteComplet: string
  readonly pagesFormat: readonly { readonly width: number; readonly height: number }[]
}

function normaliser(value: string): string {
  return value.replace(/\s+/g, ' ').trim()
}

export async function lirePdf(blob: Blob): Promise<LecturePdf> {
  const octets = new Uint8Array(await blob.arrayBuffer())
  const pdf = await getDocument({ data: Uint8Array.from(octets), useSystemFonts: false }).promise
  const textes: TextePdf[] = []
  const liens: string[] = []
  const annotations: AnnotationPdf[] = []
  const pagesFormat: { width: number; height: number }[] = []
  for (let pageIndex = 1; pageIndex <= pdf.numPages; pageIndex += 1) {
    const page = await pdf.getPage(pageIndex)
    const viewport = page.getViewport({ scale: 1 })
    pagesFormat.push({ width: viewport.width, height: viewport.height })
    const content = await page.getTextContent()
    for (const item of content.items as Array<{ str: string; transform: number[]; width: number; height: number }>) {
      if (!item.str) continue
      textes.push({
        page: pageIndex,
        x: item.transform[4]!,
        y: item.transform[5]!,
        str: item.str,
        taille: Math.hypot(item.transform[0] ?? 0, item.transform[1] ?? 0),
        largeur: item.width,
        hauteur: item.height,
        rotation: Math.atan2(item.transform[1] ?? 0, item.transform[0] ?? 0),
      })
    }
    const pageAnnotations = await page.getAnnotations()
    for (const annotation of pageAnnotations as Array<{
      url?: string
      dest?: unknown
      rect?: number[]
    }>) {
      if (annotation.url) liens.push(annotation.url)
      if (annotation.dest !== undefined) {
        annotations.push({
          page: pageIndex,
          url: annotation.url ?? null,
          dest: annotation.dest,
          rect: annotation.rect ?? [],
        })
      }
    }
  }
  const lignes: LignePdf[] = []
  const parPage = new Map<number, TextePdf[]>()
  for (const item of textes) {
    const liste = parPage.get(item.page) ?? []
    liste.push(item)
    parPage.set(item.page, liste)
  }
  for (const [page, items] of parPage) {
    const parY = new Map<number, TextePdf[]>()
    for (const item of items) {
      const key = Math.round(item.y * 2) / 2
      const liste = parY.get(key) ?? []
      liste.push(item)
      parY.set(key, liste)
    }
    for (const [y, groupe] of parY) {
      const tri = [...groupe].sort((a, b) => a.x - b.x)
      lignes.push({
        page,
        y,
        items: tri,
        texte: normaliser(tri.map((item) => item.str).join(' ')),
      })
    }
  }
  lignes.sort((a, b) => a.page - b.page || b.y - a.y)
  const meta = await pdf.getMetadata()
  const info = (meta.info ?? {}) as Record<string, string>
  return {
    pages: pdf.numPages,
    textes,
    lignes,
    liens,
    annotations,
    metadonnees: {
      title: info.Title,
      subject: info.Subject,
      author: info.Author,
      creator: info.Creator,
      keywords: info.Keywords,
    },
    octets,
    texteComplet: normaliser(textes.map((item) => item.str).join(' ')),
    pagesFormat,
  }
}


interface CheminPdf {
  readonly page: number
  readonly kind: 'fill' | 'stroke'
  readonly colour: string | null
  readonly largeur: number | null
  /** Active dash pattern at paint time (`[] 0 d` is solid). */
  readonly tirets: string | null
  readonly x: number
  readonly y: number
  readonly width: number
  readonly height: number
}

async function fluxPage(octets: Uint8Array, pageIndex: number): Promise<{ raw: string; height: number }> {
  const doc = await PDFDocument.load(Uint8Array.from(octets).buffer)
  const page = doc.getPages()[pageIndex]
  const height = page.getHeight()
  const contents = page.node.lookup(PDFName.of('Contents'))
  const chunks = contents instanceof PDFRawStream
    ? [contents]
    : Array.isArray(contents) ? contents as PDFRawStream[] : []
  let raw = ''
  for (const chunk of chunks) {
    const buffer = Buffer.from(chunk.getContents())
    try {
      raw += inflateSync(buffer).toString('latin1')
    } catch {
      raw += buffer.toString('latin1')
    }
  }
  return { raw, height }
}

function composante(value: string): string {
  return Math.max(0, Math.min(255, Math.round(Number(value) * 255))).toString(16).padStart(2, '0')
}

/**
 * Paths actually emitted by the PDF, read from the page content streams.
 * jsPDF writes coordinates in points (its page `cm` maps its internal unit);
 * a path is collected until its fill/stroke paint operator. Test-only: this is
 * how the suite checks the approved surface/mark geometry, not the composer's
 * own layout objects.
 */
export async function cheminsPdf(octets: Uint8Array, pages = 1): Promise<readonly CheminPdf[]> {
  const chemins: CheminPdf[] = []
  for (let pageIndex = 0; pageIndex < pages; pageIndex += 1) {
    const { raw, height: hauteurPage } = await fluxPage(octets, pageIndex)
    const lignes = raw.split('\n')
    let stroke: string | null = null
    let fill: string | null = null
    let largeur: number | null = null
    let tirets: string | null = null
    let points: [number, number][] = []
    let kind: 'fill' | 'stroke' | null = null
    const ajouter = (values: number[]) => {
      if (values.length >= 2) points.push([values[0]!, values[1]!])
    }
    for (const brut of lignes) {
      const ligne = brut.trim()
      if (!ligne) continue
      const motif = /^\[([^\]]*)\] (-?(?:\d+(?:\.\d*)?|\.\d+)) d$/.exec(ligne)
      if (motif) {
        tirets = motif[1]!.trim() ? motif[1]!.trim().split(/\s+/).map(String).join(' ') : ''
        continue
      }
      const rgbStroke = /^([\d.]+) ([\d.]+) ([\d.]+) RG$/.exec(ligne)
      if (rgbStroke) {
        stroke = `#${composante(rgbStroke[1]!)}${composante(rgbStroke[2]!)}${composante(rgbStroke[3]!)}`
        continue
      }
      const rgbFill = /^([\d.]+) ([\d.]+) ([\d.]+) rg$/.exec(ligne)
      if (rgbFill) {
        fill = `#${composante(rgbFill[1]!)}${composante(rgbFill[2]!)}${composante(rgbFill[3]!)}`
        continue
      }
      const nombres = [...ligne.matchAll(/-?\d+(?:\.\d+)?/g)].map((match) => Number(match[0]))
      const largeurTrait = /^(-?\d+(?:\.\d+)?) w$/.exec(ligne)
      if (largeurTrait) {
        largeur = Number(largeurTrait[1])
        continue
      }
      if (/\bm$/.test(ligne) || /\bl$/.test(ligne)) {
        ajouter(nombres)
        continue
      }
      if (/\bre$/.test(ligne)) {
        const [x, y, w, h] = nombres
        if ([x, y, w, h].every((value) => value !== undefined)) {
          points.push([x!, y!], [x! + w!, y!], [x!, y! + h!], [x! + w!, y! + h!])
        }
        continue
      }
      if (/\b[cy]$/.test(ligne)) {
        for (let index = 0; index + 1 < nombres.length; index += 2) ajouter([nombres[index]!, nombres[index + 1]!])
        continue
      }
      if (ligne === 'S' || ligne === 's') kind = 'stroke'
      else if (ligne === 'f' || ligne === 'f*' || ligne === 'F') kind = 'fill'
      else if (ligne === 'W' || ligne === 'W*' || ligne === 'n') {
        points = []
        kind = null
        continue
      } else {
        continue
      }
      if (points.length) {
        const xs = points.map(([x]) => x)
        const ys = points.map(([, y]) => y)
        const x = Math.min(...xs)
        const y = Math.min(...ys)
        const width = Math.max(...xs) - x
        const height = Math.max(...ys) - y
        chemins.push({
          page: pageIndex + 1,
          kind,
          colour: kind === 'stroke' ? stroke : fill,
          largeur,
          tirets,
          x,
          // The content stream is bottom-origin; expose the reader's top-origin
          // y so a margin/frame assertion reads like the approved page box.
          y: hauteurPage - (y + height),
          width,
          height,
        })
      }
      points = []
      kind = null
    }
  }
  return chemins
}


/** Embedded TrueType programs, traversed through object streams. */
export async function policesEmbarquees(octets: Uint8Array): Promise<number> {
  const document = await PDFDocument.load(Uint8Array.from(octets).buffer)
  let count = 0
  for (const [, object] of document.context.enumerateIndirectObjects()) {
    if (!object || typeof (object as { lookup?: unknown }).lookup !== 'function') continue
    const lookup = (object as unknown as { lookup: (name: PDFName) => unknown }).lookup
    const value = lookup.call(object, PDFName.of('FontFile2'))
    if (value instanceof PDFRawStream) count += 1
  }
  return count
}

/**
 * Paths actually painted, in real page points (bottom-origin converted to the
 * reader's top-origin). Unlike `cheminsPdf`, this applies the live `cm`
 * matrix stack, so paths emitted inside an SVG viewport (the brand lockup, the
 * native figures) can be compared with header/PDF measurements. Test-only.
 */


/** Fill alpha (`ca`) values declared in one page's graphics states. */

/** Line widths (`setLineWidth`) actually painted on one page, in points. */


/** Optional local evidence output; never writes in CI (env var absent). */



/** No text run may cross the physical page edge (a crude clipping guard). */

/** Every text run must be emitted at full opacity; catches PDF state leaks. */

/** Fill RGB operators actually emitted by the PDF renderer. */

/** Real rendered-text overlap guard; catches cells/headers colliding. */
