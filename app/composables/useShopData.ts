/**
 * @file useShopData
 * @description Client-side, per-browser sandbox data store for the static demo.
 *
 * The static site has no server/database, so every page is built from a baked catalog
 * snapshot. This composable layers a **per-visitor, localStorage-backed** copy of that
 * catalog on top, so a visitor can "play" with the admin (add/edit/delete products,
 * packages, portfolio, posts, change order statuses) and see the storefront react —
 * all inside their own browser only, never affecting anyone else or any server.
 *
 * Data flow:
 *   - SSR/prerender: `loadBaked()` fetches the baked `/api/*` snapshot into `useState`
 *     (so it's carried in the page payload and the default data is always correct).
 *   - Client: `applySandbox()` swaps in a saved localStorage snapshot if the visitor
 *     has one; otherwise the baked defaults are used.
 *   - Mutations call `persist()` so the visitor's edits survive a reload (their browser).
 *
 * Because edits live in `localStorage`, they are isolated per browser/device and never
 * shared. `resetDemo()` clears the sandbox and reloads the baked defaults.
 *
 * @status Client-only sandbox for the static demo.
 * @issues None
 * @todo None
 */
import type { Category, Product, Package, PortfolioWork } from '~/types/catalog'
import type { BlogPost } from '~/types/blog'
import type { Order } from '~/types/admin'

const STORAGE_KEY = 'evtag-demo-data'

export interface DemoData {
  categories: Category[]
  products: Product[]
  packages: Package[]
  portfolio: PortfolioWork[]
  posts: BlogPost[]
  orders: Order[]
}

function emptyData(): DemoData {
  return { categories: [], products: [], packages: [], portfolio: [], posts: [], orders: [] }
}

export function useShopData() {
  const runtime = useRuntimeConfig()
  // Static demo: edits live in this browser's localStorage only.
  // Full-stack (staticMode=false): edits are persisted through the admin API.
  const isStatic = runtime.public.staticMode === true

  const data = useState<DemoData>('demo-shop-data', emptyData)
  const ready = useState<boolean>('demo-shop-ready', () => false)
  const fromSandbox = useState<boolean>('demo-shop-sandbox', () => false)

  async function loadBaked() {
    if (ready.value) return
    // Public endpoints are the source of truth for visitors. The admin endpoints are
    // auth-only, so their 401s must never blank the storefront: an anonymous SSR
    // request (no admin cookie) would otherwise cache an empty posts list and /blog
    // would stay empty for everyone. Fetch both and prefer the admin copy when the
    // caller is authenticated (drafts included).
    const [categories, products, packages, portfolio, publicPosts, adminPosts, ordersRes] = await Promise.all([
      $fetch<Category[]>('/api/categories').catch(() => [] as Category[]),
      $fetch<Product[]>('/api/products').catch(() => [] as Product[]),
      $fetch<Package[]>('/api/packages').catch(() => [] as Package[]),
      $fetch<PortfolioWork[]>('/api/portfolio').catch(() => [] as PortfolioWork[]),
      $fetch<BlogPost[]>('/api/posts').catch(() => [] as BlogPost[]),
      $fetch<BlogPost[]>('/api/admin/posts').catch(() => null),
      $fetch<{ orders: Order[] }>('/api/admin/orders').catch(() => null)
    ])
    data.value = {
      categories,
      products,
      packages,
      portfolio,
      posts: adminPosts ?? publicPosts,
      orders: ordersRes?.orders ?? []
    }
    ready.value = true
  }

  /**
   * Re-fetch admin-only data (drafts + orders). Safe to call on every admin layout
   * mount: it no-ops the response when the session is not valid. Needed because the
   * first load may happen on a public page (via SSR, without the admin cookie), and
   * drafts must appear in /admin once the user logs in.
   */
  async function loadAdminExtras() {
    if (isStatic) return
    const [adminPosts, ordersRes] = await Promise.all([
      $fetch<BlogPost[]>('/api/admin/posts').catch(() => null),
      $fetch<{ orders: Order[] }>('/api/admin/orders').catch(() => null)
    ])
    if (adminPosts) data.value.posts = adminPosts
    if (ordersRes) data.value.orders = ordersRes.orders
  }

  function applySandbox() {
    if (!isStatic || !import.meta.client) return
    const saved = localStorage.getItem(STORAGE_KEY)
    if (!saved) return
    try {
      data.value = JSON.parse(saved) as DemoData
      fromSandbox.value = true
    } catch {
      localStorage.removeItem(STORAGE_KEY)
    }
  }

  function persist() {
    // Never let a sandbox copy shadow live database data.
    if (!isStatic || !import.meta.client) return
    localStorage.setItem(STORAGE_KEY, JSON.stringify(data.value))
    fromSandbox.value = true
  }

  function resetDemo() {
    if (!import.meta.client) return
    localStorage.removeItem(STORAGE_KEY)
    fromSandbox.value = false
    window.location.reload()
  }

  type JsonBody = Record<string, unknown>
  const createRecord = <T>(url: string, body?: JsonBody) => $fetch<T>(url, { method: 'POST', body })
  const updateRecord = <T>(url: string, body?: JsonBody) => $fetch<T>(url, { method: 'PATCH', body })
  const deleteRecord = <T>(url: string) => $fetch<T>(url, { method: 'DELETE' })

  /** API body for a product (the UI model carries a `category` object instead of `categoryId`). */
  function productBody(p: Partial<Product>): Record<string, unknown> {
    const categoryId = p.category === undefined ? undefined : (p.category?.id ?? null)
    return {
      ...(p.nameFa !== undefined && { nameFa: p.nameFa }),
      ...(p.slug !== undefined && { slug: p.slug }),
      ...(p.descriptionFa !== undefined && { descriptionFa: p.descriptionFa }),
      ...(p.priceToman !== undefined && { priceToman: p.priceToman }),
      ...(p.material !== undefined && { material: p.material }),
      ...(p.weightGrams !== undefined && { weightGrams: p.weightGrams }),
      ...(p.image !== undefined && { image: p.image }),
      ...(p.status !== undefined && { status: p.status }),
      ...(p.stockCount !== undefined && { stockCount: p.stockCount }),
      ...(p.isExclusive !== undefined && { isExclusive: p.isExclusive }),
      ...(categoryId !== undefined && { categoryId }),
      ...(p.seoTitle !== undefined && { seoTitle: p.seoTitle }),
      ...(p.seoDescription !== undefined && { seoDescription: p.seoDescription })
    }
  }

  // --- Products ---
  async function addProduct(product: Product) {
    if (isStatic) {
      data.value.products.push(product)
      persist()
      return product
    }
    const saved = await createRecord<Product>('/api/admin/products', productBody(product))
    data.value.products.push({ ...product, ...saved })
    return saved
  }
  async function updateProduct(id: number, patch: Partial<Product>) {
    const i = data.value.products.findIndex((x) => x.id === id)
    if (isStatic) {
      if (i >= 0) data.value.products[i] = { ...data.value.products[i], ...patch } as Product
      persist()
      return
    }
    const saved = await updateRecord<Product>(`/api/admin/products/${id}`, productBody(patch))
    if (i >= 0) data.value.products[i] = { ...data.value.products[i], ...saved } as Product
  }
  async function deleteProduct(id: number) {
    if (!isStatic) await deleteRecord(`/api/admin/products/${id}`)
    data.value.products = data.value.products.filter((x) => x.id !== id)
    persist()
  }

  /** API body for a package (UI items carry nested product objects). */
  function packageBody(p: Partial<Package>): Record<string, unknown> {
    return {
      ...(p.nameFa !== undefined && { nameFa: p.nameFa }),
      ...(p.slug !== undefined && { slug: p.slug }),
      ...(p.descriptionFa !== undefined && { descriptionFa: p.descriptionFa }),
      ...(p.priceToman !== undefined && { priceToman: p.priceToman }),
      ...(p.image !== undefined && { image: p.image }),
      ...(p.status !== undefined && { status: p.status }),
      ...(p.stockCount !== undefined && { stockCount: p.stockCount }),
      ...(p.seoTitle !== undefined && { seoTitle: p.seoTitle }),
      ...(p.seoDescription !== undefined && { seoDescription: p.seoDescription }),
      ...(p.items !== undefined && {
        items: p.items
          .filter((item) => !!item.product?.id)
          .map((item) => ({ productId: item.product.id, quantity: item.quantity }))
      })
    }
  }

  // --- Packages ---
  async function addPackage(pkg: Package) {
    if (isStatic) {
      data.value.packages.push(pkg)
      persist()
      return pkg
    }
    const saved = await createRecord<Package>('/api/admin/packages', packageBody(pkg))
    data.value.packages.push({ ...pkg, ...saved })
    return saved
  }
  async function updatePackage(id: number, patch: Partial<Package>) {
    const i = data.value.packages.findIndex((x) => x.id === id)
    if (isStatic) {
      if (i >= 0) data.value.packages[i] = { ...data.value.packages[i], ...patch } as Package
      persist()
      return
    }
    const saved = await updateRecord<Package>(`/api/admin/packages/${id}`, packageBody(patch))
    if (i >= 0) data.value.packages[i] = { ...data.value.packages[i], ...saved } as Package
  }
  async function deletePackage(id: number) {
    if (!isStatic) await deleteRecord(`/api/admin/packages/${id}`)
    data.value.packages = data.value.packages.filter((x) => x.id !== id)
    persist()
  }

  // --- Portfolio ---
  async function addPortfolioWork(work: PortfolioWork) {
    if (isStatic) {
      data.value.portfolio.push(work)
      persist()
      return work
    }
    const saved = await createRecord<PortfolioWork>('/api/admin/portfolio', {
        titleFa: work.titleFa,
        descriptionFa: work.descriptionFa,
        image: work.image,
        material: work.material,
        year: work.year,
      isFeatured: work.isFeatured
    })
    data.value.portfolio.push({ ...work, ...saved })
    return saved
  }
  async function updatePortfolioWork(id: number, patch: Partial<PortfolioWork>) {
    const i = data.value.portfolio.findIndex((x) => x.id === id)
    if (isStatic) {
      if (i >= 0) data.value.portfolio[i] = { ...data.value.portfolio[i], ...patch } as PortfolioWork
      persist()
      return
    }
    const saved = await updateRecord<PortfolioWork>(`/api/admin/portfolio/${id}`, patch)
    if (i >= 0) data.value.portfolio[i] = { ...data.value.portfolio[i], ...saved } as PortfolioWork
  }
  async function deletePortfolioWork(id: number) {
    if (!isStatic) await deleteRecord(`/api/admin/portfolio/${id}`)
    data.value.portfolio = data.value.portfolio.filter((x) => x.id !== id)
    persist()
  }

  // --- Posts ---
  async function addPost(post: BlogPost) {
    if (isStatic) {
      data.value.posts.push(post)
      persist()
      return post
    }
    const saved = await createRecord<BlogPost>('/api/admin/posts', {
        titleFa: post.titleFa,
        ...(post.slug ? { slug: post.slug } : {}),
        contentMd: post.contentMd,
        seoTitle: post.seoTitle,
        seoDescription: post.seoDescription,
      published: post.published
    })
    data.value.posts.push({ ...post, ...saved })
    return saved
  }
  async function updatePost(id: number, patch: Partial<BlogPost>) {
    const i = data.value.posts.findIndex((x) => x.id === id)
    if (isStatic) {
      if (i >= 0) data.value.posts[i] = { ...data.value.posts[i], ...patch } as BlogPost
      persist()
      return
    }
    const saved = await updateRecord<BlogPost>(`/api/admin/posts/${id}`, {
        ...(patch.titleFa !== undefined && { titleFa: patch.titleFa }),
        ...(patch.titleFa ? {} : patch.slug !== undefined ? { slug: patch.slug } : {}),
        ...(patch.contentMd !== undefined && { contentMd: patch.contentMd }),
        ...(patch.seoTitle !== undefined && { seoTitle: patch.seoTitle }),
        ...(patch.seoDescription !== undefined && { seoDescription: patch.seoDescription }),
      ...(patch.published !== undefined && { published: patch.published })
    })
    if (i >= 0) data.value.posts[i] = { ...data.value.posts[i], ...saved } as BlogPost
  }
  async function deletePost(id: number) {
    if (!isStatic) await deleteRecord(`/api/admin/posts/${id}`)
    data.value.posts = data.value.posts.filter((x) => x.id !== id)
    persist()
  }

  // --- Orders ---
  async function updateOrderStatus(id: number, status: string) {
    const order = data.value.orders.find((x) => x.id === id)
    if (!isStatic) {
      const saved = await updateRecord<{ status: string; paidAt: string | null }>(`/api/admin/orders/${id}`, { status })
      if (order) {
        order.status = saved.status
        order.paidAt = saved.paidAt
      }
      return
    }
    if (!order) return
    order.status = status
    if (status !== 'PENDING' && status !== 'CANCELED' && !order.paidAt) {
      order.paidAt = new Date().toISOString()
    }
    persist()
  }

  return {
    data,
    ready,
    fromSandbox,
    loadBaked,
    loadAdminExtras,
    applySandbox,
    persist,
    resetDemo,
    addProduct,
    updateProduct,
    deleteProduct,
    addPackage,
    updatePackage,
    deletePackage,
    addPortfolioWork,
    updatePortfolioWork,
    deletePortfolioWork,
    addPost,
    updatePost,
    deletePost,
    updateOrderStatus
  }
}
