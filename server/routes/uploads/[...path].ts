/**
 * @file uploaded images
 * @description GET /uploads/<folder>/<file> — serve images stored on the upload volume.
 *
 *   Kept on its own path so it never competes with build-time assets in `public/`
 *   (`/images/...` keeps serving the bundled catalog images).
 *
 * @status None
 * @issues None
 * @todo None
 */
import { readFile, stat } from 'node:fs/promises'
import { resolveStoredImage } from '~~/server/utils/uploads'

export default defineEventHandler(async (event) => {
  if (event.method !== 'GET' && event.method !== 'HEAD') {
    throw createError({ statusCode: 405, statusMessage: 'متد پشتیبانی نمی‌شود' })
  }

  const requested = getRouterParam(event, 'path') ?? ''
  const target = resolveStoredImage(requested)
  if (!target) {
    throw createError({ statusCode: 404, statusMessage: 'تصویر یافت نشد' })
  }

  let body: Buffer
  let size: number
  let modifiedAt: number
  try {
    const info = await stat(target.absolutePath)
    if (!info.isFile()) throw new Error('not a file')
    size = info.size
    modifiedAt = info.mtimeMs
    body = await readFile(target.absolutePath)
  } catch {
    throw createError({ statusCode: 404, statusMessage: 'تصویر یافت نشد' })
  }

  setResponseHeaders(event, {
    'content-type': target.contentType,
    'content-length': size,
    // File names are unique per upload, so the bytes behind a URL never change.
    'cache-control': 'public, max-age=31536000, immutable',
    etag: `"${size.toString(16)}-${Math.floor(modifiedAt).toString(16)}"`,
    'x-content-type-options': 'nosniff'
  })

  return body
})
