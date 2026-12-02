/**
 * Le codec d'URL partagé (déflate-raw → base64url).
 *
 * Extrait du lien Atelier (#1074/#1079) pour que le fragment du Cahier et
 * l'ancien `?c=` emploient exactement le même encodage, sans recopie. Le
 * transport de compression est injectable ; le défaut utilise les flux du
 * navigateur (CompressionStream/DecompressionStream).
 */

export interface Codec {
  deflate(bytes: Uint8Array): Promise<Uint8Array>
  inflate(bytes: Uint8Array): Promise<Uint8Array>
}

function pipe(bytes: Uint8Array, stream: CompressionStream | DecompressionStream): Promise<Uint8Array> {
  const source = new Blob([bytes as BlobPart]).stream()
    .pipeThrough(stream as unknown as ReadableWritablePair<Uint8Array, Uint8Array>)
  return new Response(source).arrayBuffer().then((buffer) => new Uint8Array(buffer))
}

export function defaultCodec(): Codec {
  return {
    deflate: (bytes) => pipe(bytes, new CompressionStream('deflate-raw')),
    inflate: (bytes) => pipe(bytes, new DecompressionStream('deflate-raw')),
  }
}

export function toBase64Url(bytes: Uint8Array): string {
  let binary = ''
  for (let offset = 0; offset < bytes.length; offset += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(offset, offset + 0x8000))
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

export function fromBase64Url(text: string): Uint8Array {
  const padded = text.replace(/-/g, '+').replace(/_/g, '/')
  const binary = atob(padded)
  return Uint8Array.from(binary, (character) => character.charCodeAt(0))
}
