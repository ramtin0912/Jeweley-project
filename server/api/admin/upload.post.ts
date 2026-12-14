/**
 * @file image upload
 * @description POST /api/admin/upload — accept a multipart image file and store it under
 *   `UPLOAD_DIR/<folder>/` (a persistent volume in production, `.data/images` locally).
 *   Returns the public URL served by `server/routes/uploads/[...path].get.ts`.
 *
 *   Uploads deliberately do NOT go into `public/`: at runtime Nitro only serves
 *   `.output/public`, so files written into `public/` after the build are never served.
 *
 * @status None
 * @issues None
 * @todo None
 */
import { requireAdmin } from '~~/server/utils/auth'
import {
  MAX_UPLOAD_BYTES,
  extForFile,
  isUploadFolder,
  publicUrlFor,
  storeUpload,
  uploadLimitBytes,
  uploadUsageBytes
} from '~~/server/utils/uploads'

export default defineEventHandler(async (event) => {
  await requireAdmin(event)

  const parts = await readMultipartFormData(event)
  if (!parts || parts.length === 0) {
    throw createError({ statusCode: 400, statusMessage: 'فایلی ارسال نشده است' })
  }

  const folder = parts.find((p) => p.name === 'folder')?.data?.toString('utf-8')?.trim() ?? ''
  if (!isUploadFolder(folder)) {
    throw createError({ statusCode: 400, statusMessage: 'پوشه مقصد نامعتبر است' })
  }

  const filePart = parts.find((p) => p.name === 'file')
  if (!filePart || !filePart.data || filePart.data.length === 0) {
    throw createError({ statusCode: 400, statusMessage: 'فایل تصویر نامعتبر است' })
  }
  if (filePart.data.length > MAX_UPLOAD_BYTES) {
    throw createError({ statusCode: 413, statusMessage: 'حجم تصویر حداکثر ۶ مگابایت است' })
  }

  const ext = extForFile(filePart.type, filePart.filename)
  if (!ext) {
    throw createError({ statusCode: 400, statusMessage: 'فرمت تصویر پشتیبانی نمی‌شود' })
  }

  const limit = uploadLimitBytes()
  const usage = await uploadUsageBytes()
  if (usage + filePart.data.length > limit) {
    const freeMb = Math.max(0, Math.floor((limit - usage) / (1024 * 1024)))
    throw createError({
      statusCode: 507,
      statusMessage: `فضای تصاویر پر شده است (سقف ${Math.round(limit / (1024 * 1024))} مگابایت، ${freeMb} مگابایت آزاد)`
    })
  }

  try {
    const fileName = await storeUpload(Buffer.from(filePart.data), folder, ext)
    return { url: publicUrlFor(folder, fileName), usage: usage + filePart.data.length, limit }
  } catch (error) {
    console.error('[upload] failed to store image', error)
    throw createError({ statusCode: 500, statusMessage: 'ذخیرهٔ تصویر انجام نشد' })
  }
})
