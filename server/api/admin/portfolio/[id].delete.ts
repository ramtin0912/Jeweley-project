/**
 * @file portfolio delete
 * @description DELETE /api/admin/portfolio/:id — delete a portfolio work.
 *
 * @status None
 * @issues None
 * @todo None
 */
import { prisma } from '~~/server/utils/prisma'
import { requireAdmin } from '~~/server/utils/auth'
import { deleteStoredImage } from '~~/server/utils/uploads'

export default defineEventHandler(async (event) => {
  await requireAdmin(event)
  const id = Number(getRouterParam(event, 'id'))
  if (!Number.isInteger(id)) {
    throw createError({ statusCode: 400, statusMessage: 'شناسه نامعتبر است' })
  }
  const before = await prisma.portfolioWork.findUnique({ where: { id }, select: { image: true } })
  await prisma.portfolioWork.delete({ where: { id } })
  if (before?.image) await deleteStoredImage(before.image)
  return { ok: true }
})
