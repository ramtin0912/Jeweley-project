import { describe, expect, it } from 'vitest'
import {
  COMPRESS_OVER_BYTES,
  MAX_IMAGE_DIMENSION,
  type ImageToolkit,
  prepareImage
} from '../app/utils/prepareImage'

function makeFile(bytes: number, type = 'image/jpeg', name = 'photo.jpg'): File {
  return new File([new Uint8Array(bytes)], name, { type })
}

interface FakeCanvas extends HTMLCanvasElement {
  drawnTo?: { width: number; height: number }
}

function fakeCanvas(options: { blobSize?: number | null } = {}): FakeCanvas {
  const canvas = {
    width: 0,
    height: 0,
    drawnTo: undefined as { width: number; height: number } | undefined,
    getContext: () => ({
      drawImage: () => {
        canvas.drawnTo = { width: canvas.width, height: canvas.height }
      }
    }),
    toBlob: (callback: (blob: Blob | null) => void) => {
      if (options.blobSize === null) return callback(null)
      const size = options.blobSize ?? 40_000
      callback(new Blob([new Uint8Array(size)], { type: 'image/webp' }))
    }
  }
  return canvas as unknown as FakeCanvas
}

function toolkit(
  canvas: FakeCanvas,
  image: { width: number; height: number } = { width: 3200, height: 2400 }
): ImageToolkit {
  return {
    decode: async () => ({ width: image.width, height: image.height, source: canvas as unknown as CanvasImageSource }),
    createCanvas: () => canvas
  }
}

describe('prepareImage', () => {
  it('leaves small files untouched', async () => {
    const file = makeFile(COMPRESS_OVER_BYTES)
    const result = await prepareImage(file, toolkit(fakeCanvas()))
    expect(result).toBe(file)
  })

  it('never re-encodes animated GIFs', async () => {
    const file = makeFile(3 * 1024 * 1024, 'image/gif', 'anim.gif')
    const result = await prepareImage(file, toolkit(fakeCanvas()))
    expect(result).toBe(file)
  })

  it('downscales to 1600 px on the long side and returns a WebP', async () => {
    const canvas = fakeCanvas({ blobSize: 180_000 })
    const file = makeFile(3 * 1024 * 1024)

    const result = await prepareImage(file, toolkit(canvas))

    expect(result).not.toBe(file)
    expect(result.type).toBe('image/webp')
    expect(result.name).toBe('photo.webp')
    expect(result.size).toBe(180_000)
    expect(canvas.drawnTo).toEqual({ width: MAX_IMAGE_DIMENSION, height: 1200 })
  })

  it('keeps the original when the re-encoded file is not smaller', async () => {
    const canvas = fakeCanvas({ blobSize: 4 * 1024 * 1024 })
    const file = makeFile(3 * 1024 * 1024)
    expect(await prepareImage(file, toolkit(canvas))).toBe(file)
  })

  it('keeps the original when encoding or decoding fails', async () => {
    const file = makeFile(3 * 1024 * 1024)
    expect(await prepareImage(file, toolkit(fakeCanvas({ blobSize: null })))).toBe(file)

    const failing: ImageToolkit = {
      decode: async () => {
        throw new Error('decode failed')
      },
      createCanvas: () => fakeCanvas()
    }
    expect(await prepareImage(file, failing)).toBe(file)

    const noContext: ImageToolkit = {
      decode: async () => ({ width: 3200, height: 2400, source: {} as CanvasImageSource }),
      createCanvas: () => ({ width: 0, height: 0, getContext: () => null }) as unknown as HTMLCanvasElement
    }
    expect(await prepareImage(file, noContext)).toBe(file)
  })

  it('ignores images with no intrinsic size', async () => {
    const file = makeFile(3 * 1024 * 1024)
    const result = await prepareImage(file, toolkit(fakeCanvas(), { width: 0, height: 0 }))
    expect(result).toBe(file)
  })
})
