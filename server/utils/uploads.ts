/**
 * @file uploads
 * @description Storage location, filename validation and content-type mapping for
 *   admin-uploaded images.
 *
 *   Uploads live OUTSIDE the build output so they survive redeploys: Nitro serves
 *   only `.output/public` at runtime, so writing into `public/` from production
 *   code produces 404s. Instead, files are stored under `UPLOAD_DIR` (a mounted
 *   persistent volume in production) and served by `server/routes/uploads/[...path].get.ts`.
 *
 * @status None
 * @issues None
 * @todo None
 */
import { randomBytes } from 'node:crypto'
import { mkdir, readdir, stat, unlink, writeFile } from 'node:fs/promises'
import { resolve, sep } from 'node:path'

export const UPLOAD_FOLDERS = ['products', 'packages', 'portfolio'] as const
export type UploadFolder = (typeof UPLOAD_FOLDERS)[number]

/** Public URL prefix served by the `/uploads/**` route. */
export const UPLOAD_URL_PREFIX = '/uploads'

/** Hard cap for a single uploaded image (6 MB). */
export const MAX_UPLOAD_BYTES = 6 * 1024 * 1024

/** Default total size of all stored uploads (500 MB). Override with UPLOAD_MAX_TOTAL_MB. */
export const DEFAULT_MAX_TOTAL_BYTES = 500 * 1024 * 1024

const CONTENT_TYPE_BY_EXT: Record<string, string> = {
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.avif': 'image/avif'
}

const EXT_BY_UPLOAD_TYPE: Record<string, string> = {
  'image/jpeg': '.jpg',
  'image/jpg': '.jpg',
  'image/png': '.png',
  'image/webp': '.webp',
  'image/gif': '.gif',
  'image/avif': '.avif'
}

const SAFE_NAME = /^[A-Za-z0-9][A-Za-z0-9._-]*$/

/**
 * Absolute directory that holds uploaded images.
 *
 * `UPLOAD_DIR` must point at a persistent volume in production (for example
 * `/data/images`); locally it defaults to `<cwd>/.data/images`, which is gitignored.
 */
export function uploadRoot(): string {
  const configured = process.env.UPLOAD_DIR?.trim()
  return configured ? resolve(configured) : resolve(process.cwd(), '.data', 'images')
}

export function isUploadFolder(value: string): value is UploadFolder {
  return (UPLOAD_FOLDERS as readonly string[]).includes(value)
}

/** Pick a stored extension from the MIME type, falling back to the original filename. */
export function extForFile(type: string | undefined, filename: string | undefined): string | null {
  if (type && EXT_BY_UPLOAD_TYPE[type.toLowerCase()]) return EXT_BY_UPLOAD_TYPE[type.toLowerCase()]!
  const match = filename?.match(/\.([a-z0-9]+)$/i)
  if (!match || !match[1]) return null
  return CONTENT_TYPE_BY_EXT[`.${match[1].toLowerCase()}`] ? `.${match[1].toLowerCase()}` : null
}

/** Content type for a stored file name, or `null` when the extension is not allowed. */
export function contentTypeFor(fileName: string): string | null {
  const match = fileName.match(/\.[a-z0-9]+$/i)
  if (!match) return null
  return CONTENT_TYPE_BY_EXT[match[0].toLowerCase()] ?? null
}

/**
 * Map an untrusted URL path (without the `/uploads/` prefix) to a file on disk.
 * Returns `null` for anything that is not `<folder>/<safe-name>.<image-ext>`.
 */
export function resolveStoredImage(
  requestedPath: string,
  root: string = uploadRoot()
): { absolutePath: string; contentType: string } | null {
  if (!requestedPath || requestedPath.includes('%') || requestedPath.includes('\\')) return null

  const parts = requestedPath.split('/').filter(Boolean)
  if (parts.length !== 2) return null
  const [folder, fileName] = parts
  if (!folder || !fileName) return null
  if (!isUploadFolder(folder)) return null
  if (fileName.startsWith('.') || !SAFE_NAME.test(fileName)) return null

  const contentType = contentTypeFor(fileName)
  if (!contentType) return null

  const base = resolve(root)
  const absolutePath = resolve(base, folder, fileName)
  if (!absolutePath.startsWith(`${base}${sep}`)) return null

  return { absolutePath, contentType }
}

/** Write bytes to `<root>/<folder>/<unique-name><ext>` and return the stored file name. */
export async function storeUpload(
  data: Buffer,
  folder: UploadFolder,
  ext: string,
  root: string = uploadRoot()
): Promise<string> {
  const fileName = `${Date.now()}-${randomBytes(4).toString('hex')}${ext}`
  const dir = resolve(root, folder)
  await mkdir(dir, { recursive: true })
  await writeFile(resolve(dir, fileName), data, { flag: 'wx' })
  return fileName
}

/** Public URL for a stored image, e.g. `/uploads/products/1723456789-ab12cd34.jpg`. */
export function publicUrlFor(folder: UploadFolder, fileName: string): string {
  return `${UPLOAD_URL_PREFIX}/${folder}/${fileName}`
}

/** Total upload quota in bytes: `UPLOAD_MAX_TOTAL_MB`, defaulting to 500 MB. */
export function uploadLimitBytes(): number {
  const mb = Number(process.env.UPLOAD_MAX_TOTAL_MB?.trim())
  return Number.isFinite(mb) && mb > 0 ? Math.round(mb * 1024 * 1024) : DEFAULT_MAX_TOTAL_BYTES
}

/** Sum of every stored upload under `root` (missing directory counts as 0). */
export async function uploadUsageBytes(root: string = uploadRoot()): Promise<number> {
  let total = 0

  async function walk(dir: string): Promise<void> {
    let entries
    try {
      entries = await readdir(dir, { withFileTypes: true })
    } catch {
      return
    }
    for (const entry of entries) {
      const full = resolve(dir, entry.name)
      if (entry.isDirectory()) {
        await walk(full)
      } else if (entry.isFile()) {
        try {
          total += (await stat(full)).size
        } catch {
          // File vanished between readdir and stat — ignore.
        }
      }
    }
  }

  await walk(resolve(root))
  return total
}

/** On-disk path for a `/uploads/...` URL, or `null` for bundled/foreign URLs. */
export function storedImagePathFromUrl(
  url: string | null | undefined,
  root: string = uploadRoot()
): string | null {
  const prefix = `${UPLOAD_URL_PREFIX}/`
  if (!url || !url.startsWith(prefix)) return null
  return resolveStoredImage(url.slice(prefix.length), root)?.absolutePath ?? null
}

/** Delete an uploaded image. Bundled `/images/...` assets are never touched. */
export async function deleteStoredImage(
  url: string | null | undefined,
  root: string = uploadRoot()
): Promise<boolean> {
  const target = storedImagePathFromUrl(url, root)
  if (!target) return false
  try {
    await unlink(target)
    return true
  } catch {
    return false
  }
}
