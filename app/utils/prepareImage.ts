/**
 * @file prepareImage
 * @description Downscale and re-encode a photo in the browser before uploading, so the
 *   upload volume stays small. A 2-5 MB phone photo becomes roughly 120-350 KB.
 *
 *   The canvas/browser access is injectable so the branching logic is unit-testable
 *   without a real DOM.
 */

export const MAX_IMAGE_DIMENSION = 1600
export const COMPRESS_OVER_BYTES = 200 * 1024
export const WEBP_QUALITY = 0.82

export interface DecodedImage {
  width: number
  height: number
  source: CanvasImageSource
  close?: () => void
}

export interface ImageToolkit {
  decode: (file: File) => Promise<DecodedImage>
  createCanvas: () => HTMLCanvasElement
}

async function decodeInBrowser(file: File): Promise<DecodedImage> {
  if (typeof createImageBitmap === 'function') {
    try {
      const bitmap = await createImageBitmap(file)
      return { width: bitmap.width, height: bitmap.height, source: bitmap, close: () => bitmap.close() }
    } catch {
      // Fall through to the <img> decoder (older Safari).
    }
  }

  const image = await new Promise<HTMLImageElement>((resolve, reject) => {
    const element = new Image()
    const url = URL.createObjectURL(file)
    element.onload = () => {
      URL.revokeObjectURL(url)
      resolve(element)
    }
    element.onerror = () => {
      URL.revokeObjectURL(url)
      reject(new Error('image decode failed'))
    }
    element.src = url
  })

  return {
    width: image.naturalWidth,
    height: image.naturalHeight,
    source: image
  }
}

export const browserImageToolkit: ImageToolkit = {
  decode: decodeInBrowser,
  createCanvas: () => document.createElement('canvas')
}

/** Returns the file to upload: a downscaled WebP when that saves space, else the original. */
export async function prepareImage(
  file: File,
  toolkit: ImageToolkit = browserImageToolkit
): Promise<File> {
  // Animated GIFs keep their animation; already-small files are uploaded untouched.
  if (file.type === 'image/gif' || file.size <= COMPRESS_OVER_BYTES) return file

  try {
    const image = await toolkit.decode(file)
    if (!image.width || !image.height) return file

    const scale = Math.min(1, MAX_IMAGE_DIMENSION / Math.max(image.width, image.height))
    const canvas = toolkit.createCanvas()
    canvas.width = Math.max(1, Math.round(image.width * scale))
    canvas.height = Math.max(1, Math.round(image.height * scale))

    const context = canvas.getContext('2d')
    if (!context) return file
    context.drawImage(image.source, 0, 0, canvas.width, canvas.height)
    image.close?.()

    const blob = await new Promise<Blob | null>((resolve) => {
      canvas.toBlob(resolve, 'image/webp', WEBP_QUALITY)
    })
    if (!blob || blob.size >= file.size) return file

    return new File([blob], `${file.name.replace(/\.[^.]+$/, '')}.webp`, { type: 'image/webp' })
  } catch {
    return file
  }
}
