/**
 * @file static-catalog
 * @description Static-data middleware for the fully static GitHub Pages build.
 *
 * When `NUXT_STATIC=true` (see nuxt.config runtimeConfig.public.staticMode) the
 * public storefront GET endpoints are served from the baked `server/data/staticCatalog`
 * snapshot instead of Prisma/Postgres. This lets `nuxt generate` prerender every
 * page with real catalog data and NO database at build time — and since the site is
 * fully static, no database is needed at runtime either.
 *
 * This middleware only short-circuits the *public* catalog GETs. Admin and checkout
 * routes (and any POST) fall through to the real handlers, which are irrelevant to
 * the static build and never invoked by `nuxt generate`.
 *
 * @status Static demo only.
 * @issues None
 * @todo None
 */
import { resolveStaticCatalog } from '../data/staticCatalog'

export default defineEventHandler((event) => {
  const cfg = useRuntimeConfig(event)
  if (cfg.public.staticMode !== true) return

  const method = event.method
  if (method !== 'GET' && method !== 'HEAD') return

  const { pathname } = getRequestURL(event)
  const resolved = resolveStaticCatalog(pathname)
  if (!resolved) return

  if (resolved.status && resolved.status >= 400) {
    throw createError({ statusCode: resolved.status, statusMessage: 'یافت نشد' })
  }

  return resolved.body
})
