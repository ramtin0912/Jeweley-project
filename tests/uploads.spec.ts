import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import {
  DEFAULT_MAX_TOTAL_BYTES,
  contentTypeFor,
  deleteStoredImage,
  extForFile,
  isUploadFolder,
  publicUrlFor,
  resolveStoredImage,
  storeUpload,
  storedImagePathFromUrl,
  uploadLimitBytes,
  uploadRoot,
  uploadUsageBytes
} from '../server/utils/uploads'

describe('extForFile', () => {
  it('accepts image MIME types', () => {
    expect(extForFile('image/jpeg', 'photo.JPG')).toBe('.jpg')
    expect(extForFile('image/png', undefined)).toBe('.png')
    expect(extForFile('image/webp', 'x')).toBe('.webp')
    expect(extForFile('image/avif', 'x')).toBe('.avif')
  })

  it('falls back to the file extension', () => {
    expect(extForFile('application/octet-stream', 'ring.png')).toBe('.png')
    expect(extForFile(undefined, 'ring.AVIF')).toBe('.avif')
  })

  it('rejects non-image uploads', () => {
    expect(extForFile('text/plain', 'notes.txt')).toBeNull()
    expect(extForFile('image/svg+xml', 'logo.svg')).toBeNull()
    expect(extForFile(undefined, 'script.exe')).toBeNull()
    expect(extForFile(undefined, 'no-extension')).toBeNull()
  })
})

describe('isUploadFolder', () => {
  it('allows only the three media folders', () => {
    expect(isUploadFolder('products')).toBe(true)
    expect(isUploadFolder('packages')).toBe(true)
    expect(isUploadFolder('portfolio')).toBe(true)
    expect(isUploadFolder('..')).toBe(false)
    expect(isUploadFolder('products/../secrets')).toBe(false)
  })
})

describe('contentTypeFor', () => {
  it('maps known image extensions', () => {
    expect(contentTypeFor('1723456789-ab12cd34.jpg')).toBe('image/jpeg')
    expect(contentTypeFor('x.PNG')).toBe('image/png')
  })

  it('rejects unknown extensions', () => {
    expect(contentTypeFor('notes.txt')).toBeNull()
    expect(contentTypeFor('payload')).toBeNull()
  })
})

describe('resolveStoredImage', () => {
  const root = '/srv/evtag/uploads'

  it('resolves a valid image path inside the upload root', () => {
    expect(resolveStoredImage('products/1723456789-ab12cd34.jpg', root)).toEqual({
      absolutePath: '/srv/evtag/uploads/products/1723456789-ab12cd34.jpg',
      contentType: 'image/jpeg'
    })
  })

  it('rejects path traversal and malformed paths', () => {
    expect(resolveStoredImage('../../etc/passwd', root)).toBeNull()
    expect(resolveStoredImage('products/../../etc/passwd.jpg', root)).toBeNull()
    expect(resolveStoredImage('products/..%2f..%2fetc%2fpasswd', root)).toBeNull()
    expect(resolveStoredImage('products\\..\\secret.jpg', root)).toBeNull()
    expect(resolveStoredImage('products/.env', root)).toBeNull()
    expect(resolveStoredImage('products/secret.svg', root)).toBeNull()
    expect(resolveStoredImage('products/secret.php', root)).toBeNull()
    expect(resolveStoredImage('secrets/x.jpg', root)).toBeNull()
    expect(resolveStoredImage('products/x.jpg/extra', root)).toBeNull()
    expect(resolveStoredImage('products', root)).toBeNull()
    expect(resolveStoredImage('', root)).toBeNull()
  })
})

describe('storeUpload / publicUrlFor', () => {
  let dir: string

  beforeEach(async () => {
    dir = await mkdtemp(join(tmpdir(), 'evtag-upload-'))
    process.env.UPLOAD_DIR = dir
  })

  afterEach(async () => {
    delete process.env.UPLOAD_DIR
    await rm(dir, { recursive: true, force: true })
  })

  it('uses UPLOAD_DIR as the storage root', () => {
    expect(uploadRoot()).toBe(dir)
  })

  it('writes bytes into the folder and returns a unique file name', async () => {
    const bytes = Buffer.from([0xff, 0xd8, 0xff, 0xe0])
    const first = await storeUpload(bytes, 'products', '.jpg')
    const second = await storeUpload(bytes, 'products', '.jpg')

    expect(first).toMatch(/^\d+-[a-f0-9]{8}\.jpg$/)
    expect(first).not.toBe(second)
    expect(await readFile(join(dir, 'products', first))).toEqual(bytes)
    expect(publicUrlFor('products', first)).toBe(`/uploads/products/${first}`)
  })

  it('serves back what was stored', async () => {
    const bytes = Buffer.from('fake-png')
    const name = await storeUpload(bytes, 'portfolio', '.png')
    const target = resolveStoredImage(`portfolio/${name}`)
    expect(target).not.toBeNull()
    expect(await readFile(target!.absolutePath)).toEqual(bytes)
    expect(target!.contentType).toBe('image/png')
  })

  it('rejects reading an image that was never stored', async () => {
    await writeFile(join(dir, 'notes.txt'), 'nope')
    const target = resolveStoredImage('products/missing.jpg')
    expect(target).not.toBeNull()
    await expect(readFile(target!.absolutePath)).rejects.toThrow()
  })
})

describe('upload quota', () => {
  let dir: string

  beforeEach(async () => {
    dir = await mkdtemp(join(tmpdir(), 'evtag-quota-'))
    process.env.UPLOAD_DIR = dir
    delete process.env.UPLOAD_MAX_TOTAL_MB
  })

  afterEach(async () => {
    delete process.env.UPLOAD_DIR
    delete process.env.UPLOAD_MAX_TOTAL_MB
    await rm(dir, { recursive: true, force: true })
  })

  it('defaults to 500 MB and honours UPLOAD_MAX_TOTAL_MB', () => {
    expect(uploadLimitBytes()).toBe(DEFAULT_MAX_TOTAL_BYTES)
    expect(DEFAULT_MAX_TOTAL_BYTES).toBe(500 * 1024 * 1024)

    process.env.UPLOAD_MAX_TOTAL_MB = '250'
    expect(uploadLimitBytes()).toBe(250 * 1024 * 1024)

    process.env.UPLOAD_MAX_TOTAL_MB = 'not-a-number'
    expect(uploadLimitBytes()).toBe(DEFAULT_MAX_TOTAL_BYTES)
  })

  it('sums nested uploads and treats a missing directory as empty', async () => {
    expect(await uploadUsageBytes(dir)).toBe(0)

    await storeUpload(Buffer.alloc(1000), 'products', '.jpg')
    await storeUpload(Buffer.alloc(2500), 'portfolio', '.jpg')

    expect(await uploadUsageBytes(dir)).toBe(3500)
    expect(await uploadUsageBytes(join(dir, 'does-not-exist'))).toBe(0)
  })
})

describe('deleteStoredImage', () => {
  let dir: string

  beforeEach(async () => {
    dir = await mkdtemp(join(tmpdir(), 'evtag-delete-'))
    process.env.UPLOAD_DIR = dir
  })

  afterEach(async () => {
    delete process.env.UPLOAD_DIR
    await rm(dir, { recursive: true, force: true })
  })

  it('maps only /uploads URLs to disk paths', async () => {
    const name = await storeUpload(Buffer.from('x'), 'products', '.jpg')
    const url = publicUrlFor('products', name)
    expect(storedImagePathFromUrl(url)).toBe(join(dir, 'products', name))
    expect(storedImagePathFromUrl('/images/products/gardanband-mah.jpg')).toBeNull()
    expect(storedImagePathFromUrl('/uploads/products/../../etc/passwd.jpg')).toBeNull()
    expect(storedImagePathFromUrl(null)).toBeNull()
  })

  it('deletes an uploaded file and frees its quota', async () => {
    const bytes = Buffer.alloc(4096)
    const name = await storeUpload(bytes, 'packages', '.jpg')
    const url = publicUrlFor('packages', name)
    expect(await uploadUsageBytes(dir)).toBe(4096)

    expect(await deleteStoredImage(url)).toBe(true)
    expect(await uploadUsageBytes(dir)).toBe(0)
    expect(await deleteStoredImage(url)).toBe(false)
  })

  it('never deletes bundled /images assets or escapes the upload root', async () => {
    const outside = join(dir, 'keep.jpg')
    await writeFile(outside, 'keep')

    expect(await deleteStoredImage('/images/products/gardanband-mah.jpg')).toBe(false)
    expect(await deleteStoredImage('/uploads/products/../../keep.jpg')).toBe(false)
    expect(await readFile(outside, 'utf-8')).toBe('keep')
  })
})
