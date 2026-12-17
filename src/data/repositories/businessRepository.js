// ══════════════════════════════════════════════════════════════
// PASIHAI — MOCK BUSINESS REPOSITORY (explicit mock mode only)
//
// Persists to localStorage so preview sessions survive refresh.
// Never executed when VITE_SUPABASE_MODE='live'.
// Mirrors the exact contract and stock/price invariants of
// supabaseBusinessRepository + migration 082_business_module.sql.
// ══════════════════════════════════════════════════════════════

import { ValidationError } from '../../utils/errors.js'

const STORAGE_KEY = 'pasihai.mock.business.v1'
const MOCK_ME = 'me'

function uid(prefix) {
  const rand = (typeof crypto !== 'undefined' && crypto.randomUUID)
    ? crypto.randomUUID().slice(0, 8)
    : Math.random().toString(36).slice(2, 10)
  return `${prefix}-${Date.now().toString(36)}-${rand}`
}

function nowIso() {
  return new Date().toISOString()
}

function createSeed() {
  const t = nowIso()
  return {
    businesses: [
      {
        id: 'biz-neema-bakery',
        ownerId: MOCK_ME,
        name: 'Neema Fresh Bakery',
        slug: 'neema-fresh-bakery',
        category: 'Chakula',
        description: 'Mikate mipya ya kila siku, keki za sherehe na vinywaji asili — Dar es Salaam.',
        phone: '+255 712 000 111',
        location: 'Sinza, Dar es Salaam',
        logoUrl: null,
        channelId: null,
        currency: 'TZS',
        status: 'active',
        verified: false,
        createdAt: t,
        updatedAt: t,
      },
      {
        id: 'biz-kariakoo-tech',
        ownerId: 'seller-demo-2',
        name: 'Kariakoo Smart Gear',
        slug: 'kariakoo-smart-gear',
        category: 'Elektroniki',
        description: 'Chaja halisi, vifaa vya simu na huduma za matengenezo ya haraka.',
        phone: '+255 754 000 222',
        location: 'Kariakoo, Dar es Salaam',
        logoUrl: null,
        channelId: null,
        currency: 'TZS',
        status: 'active',
        verified: true,
        createdAt: t,
        updatedAt: t,
      },
    ],
    products: [
      {
        id: 'prod-1',
        businessId: 'biz-neema-bakery',
        title: 'Mkate wa Ngano Kamili',
        description: 'Mkate laini uliookwa asubuhi bila vihifadhi.',
        kind: 'product',
        category: 'Mikate',
        sku: 'NFB-001',
        priceTzs: 4500,
        stockQty: 24,
        lowStockThreshold: 8,
        isActive: true,
        imageUrl: null,
        createdAt: t,
        updatedAt: t,
      },
      {
        id: 'prod-2',
        businessId: 'biz-neema-bakery',
        title: 'Keki ya Sherehe (1kg)',
        description: 'Inatayarishwa kwa oda — vanila, chokoleti au karoti.',
        kind: 'service',
        category: 'Keki',
        sku: 'NFB-002',
        priceTzs: 45000,
        stockQty: 0,
        lowStockThreshold: 0,
        isActive: true,
        imageUrl: null,
        createdAt: t,
        updatedAt: t,
      },
      {
        id: 'prod-3',
        businessId: 'biz-neema-bakery',
        title: 'Maandazi ya Nazi (Pakiti 6)',
        description: 'Moto moto asubuhi na jioni.',
        kind: 'product',
        category: 'Vitafunwa',
        sku: 'NFB-003',
        priceTzs: 3000,
        stockQty: 4,
        lowStockThreshold: 6,
        isActive: true,
        imageUrl: null,
        createdAt: t,
        updatedAt: t,
      },
      {
        id: 'prod-4',
        businessId: 'biz-kariakoo-tech',
        title: 'Chaja ya USB-C 30W Fast Charge',
        description: 'Inalinda betri, waranti ya miezi 6.',
        kind: 'product',
        category: 'Chaja',
        sku: 'KSG-101',
        priceTzs: 28000,
        stockQty: 15,
        lowStockThreshold: 5,
        isActive: true,
        imageUrl: null,
        createdAt: t,
        updatedAt: t,
      },
      {
        id: 'prod-5',
        businessId: 'biz-kariakoo-tech',
        title: 'Kubadilisha Kioo cha Simu',
        description: 'Huduma ya haraka ndani ya saa 2.',
        kind: 'service',
        category: 'Matengenezo',
        sku: 'KSG-201',
        priceTzs: 35000,
        stockQty: 0,
        lowStockThreshold: 0,
        isActive: true,
        imageUrl: null,
        createdAt: t,
        updatedAt: t,
      },
    ],
    customers: [
      {
        id: 'cust-1',
        businessId: 'biz-neema-bakery',
        userId: 'amina',
        fullName: 'Amina Said',
        phone: '+255 713 000 333',
        email: '',
        notes: 'Mteja wa kawaida wa mikate kila Jumatatu.',
        totalOrders: 1,
        totalSpentTzs: 12000,
        createdAt: t,
        updatedAt: t,
      },
    ],
    orders: [
      {
        id: 'ord-1',
        orderNumber: 'PSH-20261216-DEMO01',
        businessId: 'biz-neema-bakery',
        buyerId: 'amina',
        customerId: 'cust-1',
        customerName: 'Amina Said',
        customerPhone: '+255 713 000 333',
        deliveryAddress: 'Mwenge, Dar es Salaam',
        notes: 'Lete kabla ya saa 4 asubuhi.',
        status: 'pending',
        totalTzs: 12000,
        currency: 'TZS',
        createdAt: t,
        updatedAt: t,
        items: [
          { id: 'oi-1', orderId: 'ord-1', productId: 'prod-1', title: 'Mkate wa Ngano Kamili', kind: 'product', unitPriceTzs: 4500, quantity: 2, lineTotalTzs: 9000 },
          { id: 'oi-2', orderId: 'ord-1', productId: 'prod-3', title: 'Maandazi ya Nazi (Pakiti 6)', kind: 'product', unitPriceTzs: 3000, quantity: 1, lineTotalTzs: 3000 },
        ],
      },
    ],
    campaigns: [
      {
        id: 'camp-1',
        businessId: 'biz-neema-bakery',
        title: 'Ofa ya Asubuhi (10%)',
        body: 'Punguzo la 10% kwa oda za mikate kabla ya saa 3 asubuhi.',
        discountPct: 10,
        status: 'active',
        startsAt: t,
        endsAt: null,
        createdAt: t,
        updatedAt: t,
      },
    ],
    tasks: [
      {
        id: 'task-1',
        businessId: 'biz-neema-bakery',
        title: 'Ongeza hifadhi ya maandazi ya nazi',
        status: 'todo',
        priority: 'high',
        dueDate: null,
        createdAt: t,
        updatedAt: t,
      },
    ],
  }
}

let memoryState = null

function loadState() {
  if (typeof localStorage !== 'undefined') {
    try {
      const raw = localStorage.getItem(STORAGE_KEY)
      if (raw) {
        const parsed = JSON.parse(raw)
        if (parsed && Array.isArray(parsed.businesses)) return parsed
      }
    } catch { /* fall through */ }
  }
  if (!memoryState) memoryState = createSeed()
  return memoryState
}

function saveState(state) {
  memoryState = state
  if (typeof localStorage !== 'undefined') {
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(state)) } catch { /* quota */ }
  }
}

export const mockBusinessRepository = {
  _reset() {
    memoryState = createSeed()
    saveState(memoryState)
  },

  async listPublicBusinesses({ query = '', category = '' } = {}) {
    const s = loadState()
    const q = String(query || '').trim().toLowerCase()
    return s.businesses
      .filter((b) => b.status === 'active')
      .filter((b) => !category || category === 'Zote' || b.category === category)
      .filter((b) => !q || b.name.toLowerCase().includes(q) || b.category.toLowerCase().includes(q) || b.location.toLowerCase().includes(q) || b.description.toLowerCase().includes(q))
      .map((b) => ({ ...b }))
  },

  async listMyBusinesses() {
    return loadState().businesses.filter((b) => b.ownerId === MOCK_ME).map((b) => ({ ...b }))
  },

  async getBusiness(id) {
    const b = loadState().businesses.find((x) => x.id === id)
    return b ? { ...b } : null
  },

  async createBusiness(input) {
    const s = loadState()
    if (s.businesses.some((b) => b.slug === input.slug)) {
      throw new ValidationError('Jina fupi (slug) hili tayari linatumika. Chagua jingine.')
    }
    const t = nowIso()
    const biz = {
      id: uid('biz'),
      ownerId: MOCK_ME,
      name: input.name,
      slug: input.slug,
      category: input.category || 'Rejareja',
      description: input.description || '',
      phone: input.phone || '',
      location: input.location || '',
      logoUrl: null,
      channelId: null,
      currency: input.currency || 'TZS',
      status: input.status === 'paused' ? 'paused' : 'active',
      verified: false,
      createdAt: t,
      updatedAt: t,
    }
    s.businesses.unshift(biz)
    saveState(s)
    return { ...biz }
  },

  async updateBusiness(id, patch) {
    const s = loadState()
    const biz = s.businesses.find((b) => b.id === id && b.ownerId === MOCK_ME)
    if (!biz) throw new ValidationError('Biashara haikupatikana.')
    if (patch.slug && patch.slug !== biz.slug && s.businesses.some((b) => b.slug === patch.slug)) {
      throw new ValidationError('Jina fupi (slug) hili tayari linatumika.')
    }
    for (const k of ['name', 'slug', 'category', 'description', 'phone', 'location', 'currency', 'status', 'channelId']) {
      if (patch[k] !== undefined) biz[k] = patch[k]
    }
    biz.updatedAt = nowIso()
    saveState(s)
    return { ...biz }
  },

  async listProducts(businessId) {
    return loadState().products.filter((p) => p.businessId === businessId).map((p) => ({ ...p }))
  },

  async createProduct(businessId, input) {
    const s = loadState()
    const t = nowIso()
    const prod = {
      id: uid('prod'),
      businessId,
      title: input.title,
      description: input.description || '',
      kind: input.kind === 'service' ? 'service' : 'product',
      category: input.category || 'Jumla',
      sku: input.sku || '',
      priceTzs: Math.round(Number(input.priceTzs) || 0),
      stockQty: Math.round(Number(input.stockQty) || 0),
      lowStockThreshold: Math.round(Number(input.lowStockThreshold ?? 5)),
      isActive: input.isActive !== false,
      imageUrl: input.imageUrl || null,
      createdAt: t,
      updatedAt: t,
    }
    s.products.unshift(prod)
    saveState(s)
    return { ...prod }
  },

  async updateProduct(productId, patch) {
    const s = loadState()
    const prod = s.products.find((p) => p.id === productId)
    if (!prod) throw new ValidationError('Bidhaa haikupatikana.')
    for (const k of ['title', 'description', 'kind', 'category', 'sku', 'priceTzs', 'stockQty', 'lowStockThreshold', 'isActive', 'imageUrl']) {
      if (patch[k] !== undefined) prod[k] = patch[k]
    }
    prod.updatedAt = nowIso()
    saveState(s)
    return { ...prod }
  },

  async adjustStock(productId, delta) {
    const s = loadState()
    const prod = s.products.find((p) => p.id === productId)
    if (!prod) throw new ValidationError('Bidhaa haikupatikana.')
    const next = prod.stockQty + Math.trunc(Number(delta))
    if (next < 0 || next > 1000000) throw new ValidationError('Idadi ya hifadhi haiwezi kuwa chini ya 0.')
    prod.stockQty = next
    prod.updatedAt = nowIso()
    saveState(s)
    return { id: prod.id, stockQty: next }
  },

  async deleteProduct(productId) {
    const s = loadState()
    s.products = s.products.filter((p) => p.id !== productId)
    saveState(s)
    return { deleted: true }
  },

  async listOrders(businessId) {
    return loadState().orders
      .filter((o) => o.businessId === businessId)
      .map((o) => ({ ...o, items: (o.items || []).map((it) => ({ ...it })) }))
  },

  async listMyOrders() {
    const s = loadState()
    return s.orders
      .filter((o) => o.buyerId === MOCK_ME)
      .map((o) => {
        const biz = s.businesses.find((b) => b.id === o.businessId)
        return { ...o, businessName: biz?.name || null, items: (o.items || []).map((it) => ({ ...it })) }
      })
  },

  async placeOrder({ businessId, items, customerName, customerPhone = '', deliveryAddress = '', notes = '' }) {
    const s = loadState()
    const biz = s.businesses.find((b) => b.id === businessId)
    if (!biz) throw new ValidationError('Biashara haikupatikana.')
    if (!Array.isArray(items) || items.length === 0) throw new ValidationError('Chagua angalau bidhaa moja.')

    // Validate stock first so partial mutation cannot happen
    const pendingQty = new Map()
    for (const it of items) {
      const qty = Math.trunc(Number(it.quantity))
      if (!Number.isFinite(qty) || qty < 1) throw new ValidationError('Idadi ya bidhaa si sahihi.')
      pendingQty.set(it.productId, (pendingQty.get(it.productId) || 0) + qty)
    }
    for (const [pid, qty] of pendingQty.entries()) {
      const prod = s.products.find((p) => p.id === pid && p.businessId === businessId)
      if (!prod || (!prod.isActive && biz.ownerId !== MOCK_ME)) throw new ValidationError('Bidhaa haipatikani.')
      if (prod.kind === 'product' && prod.stockQty < qty) {
        throw new ValidationError(`Hifadhi (stock) ya "${prod.title}" haitoshi kwa idadi uliyoomba.`)
      }
    }

    const t = nowIso()
    const orderId = uid('ord')
    let total = 0
    const orderItems = []
    for (const [pid, qty] of pendingQty.entries()) {
      const prod = s.products.find((p) => p.id === pid)
      if (prod.kind === 'product') prod.stockQty -= qty
      const lineTotal = prod.priceTzs * qty
      total += lineTotal
      orderItems.push({
        id: uid('oi'),
        orderId,
        productId: prod.id,
        title: prod.title,
        kind: prod.kind,
        unitPriceTzs: prod.priceTzs,
        quantity: qty,
        lineTotalTzs: lineTotal,
      })
    }

    const isOwner = biz.ownerId === MOCK_ME
    const buyerId = isOwner ? null : MOCK_ME
    let cust = buyerId ? s.customers.find((c) => c.businessId === businessId && c.userId === buyerId) : null
    if (cust) {
      cust.fullName = customerName
      if (customerPhone) cust.phone = customerPhone
      cust.totalOrders += 1
      cust.totalSpentTzs += total
      cust.updatedAt = t
    } else {
      cust = {
        id: uid('cust'),
        businessId,
        userId: buyerId,
        fullName: customerName,
        phone: customerPhone,
        email: '',
        notes: '',
        totalOrders: 1,
        totalSpentTzs: total,
        createdAt: t,
        updatedAt: t,
      }
      s.customers.unshift(cust)
    }

    const d = new Date()
    const stamp = `${d.getUTCFullYear()}${String(d.getUTCMonth() + 1).padStart(2, '0')}${String(d.getUTCDate()).padStart(2, '0')}`
    const order = {
      id: orderId,
      orderNumber: `PSH-${stamp}-${Math.random().toString(36).slice(2, 8).toUpperCase()}`,
      businessId,
      buyerId,
      customerId: cust.id,
      customerName,
      customerPhone,
      deliveryAddress,
      notes,
      status: 'pending',
      totalTzs: total,
      currency: biz.currency || 'TZS',
      createdAt: t,
      updatedAt: t,
      items: orderItems,
    }
    s.orders.unshift(order)
    saveState(s)
    return { id: order.id, orderNumber: order.orderNumber, businessId, status: order.status, totalTzs: total, currency: order.currency }
  },

  async updateOrderStatus(orderId, status) {
    const s = loadState()
    const order = s.orders.find((o) => o.id === orderId)
    if (!order) throw new ValidationError('Oda haikupatikana.')
    if (order.status === status) return { id: order.id, status, changed: false }
    if (order.status === 'completed' || order.status === 'cancelled') {
      throw new ValidationError('Oda iliyokamilika au kughairiwa haiwezi kubadilishwa hali tena.')
    }
    if (status === 'cancelled') {
      for (const it of order.items || []) {
        if (it.kind === 'product' && it.productId) {
          const prod = s.products.find((p) => p.id === it.productId)
          if (prod) prod.stockQty += it.quantity
        }
      }
      const cust = s.customers.find((c) => c.id === order.customerId)
      if (cust) cust.totalSpentTzs = Math.max(0, cust.totalSpentTzs - order.totalTzs)
    }
    order.status = status
    order.updatedAt = nowIso()
    saveState(s)
    return { id: order.id, status, changed: true }
  },

  async listCustomers(businessId) {
    return loadState().customers.filter((c) => c.businessId === businessId).map((c) => ({ ...c }))
  },

  async createCustomer(businessId, input) {
    const s = loadState()
    const t = nowIso()
    const c = {
      id: uid('cust'),
      businessId,
      userId: null,
      fullName: input.fullName,
      phone: input.phone || '',
      email: input.email || '',
      notes: input.notes || '',
      totalOrders: 0,
      totalSpentTzs: 0,
      createdAt: t,
      updatedAt: t,
    }
    s.customers.unshift(c)
    saveState(s)
    return { ...c }
  },

  async updateCustomer(customerId, patch) {
    const s = loadState()
    const c = s.customers.find((x) => x.id === customerId)
    if (!c) throw new ValidationError('Mteja hakupatikana.')
    for (const k of ['fullName', 'phone', 'email', 'notes']) {
      if (patch[k] !== undefined) c[k] = patch[k]
    }
    c.updatedAt = nowIso()
    saveState(s)
    return { ...c }
  },

  async deleteCustomer(customerId) {
    const s = loadState()
    s.customers = s.customers.filter((x) => x.id !== customerId)
    saveState(s)
    return { deleted: true }
  },

  async listCampaigns(businessId) {
    return loadState().campaigns.filter((c) => c.businessId === businessId).map((c) => ({ ...c }))
  },

  async createCampaign(businessId, input) {
    const s = loadState()
    const t = nowIso()
    const c = {
      id: uid('camp'),
      businessId,
      title: input.title,
      body: input.body || '',
      discountPct: Math.round(Number(input.discountPct) || 0),
      status: input.status || 'active',
      startsAt: t,
      endsAt: input.endsAt || null,
      createdAt: t,
      updatedAt: t,
    }
    s.campaigns.unshift(c)
    saveState(s)
    return { ...c }
  },

  async updateCampaign(campaignId, patch) {
    const s = loadState()
    const c = s.campaigns.find((x) => x.id === campaignId)
    if (!c) throw new ValidationError('Tangazo halikupatikana.')
    for (const k of ['title', 'body', 'discountPct', 'status', 'endsAt']) {
      if (patch[k] !== undefined) c[k] = patch[k]
    }
    c.updatedAt = nowIso()
    saveState(s)
    return { ...c }
  },

  async deleteCampaign(campaignId) {
    const s = loadState()
    s.campaigns = s.campaigns.filter((x) => x.id !== campaignId)
    saveState(s)
    return { deleted: true }
  },

  async listTasks(businessId) {
    return loadState().tasks.filter((x) => x.businessId === businessId).map((x) => ({ ...x }))
  },

  async createTask(businessId, input) {
    const s = loadState()
    const t = nowIso()
    const task = {
      id: uid('task'),
      businessId,
      title: input.title,
      status: input.status || 'todo',
      priority: input.priority || 'medium',
      dueDate: input.dueDate || null,
      createdAt: t,
      updatedAt: t,
    }
    s.tasks.unshift(task)
    saveState(s)
    return { ...task }
  },

  async updateTask(taskId, patch) {
    const s = loadState()
    const task = s.tasks.find((x) => x.id === taskId)
    if (!task) throw new ValidationError('Kazi haikupatikana.')
    for (const k of ['title', 'status', 'priority', 'dueDate']) {
      if (patch[k] !== undefined) task[k] = patch[k]
    }
    task.updatedAt = nowIso()
    saveState(s)
    return { ...task }
  },

  async deleteTask(taskId) {
    const s = loadState()
    s.tasks = s.tasks.filter((x) => x.id !== taskId)
    saveState(s)
    return { deleted: true }
  },

  async subscribeOrders() {
    return () => {}
  },
}
