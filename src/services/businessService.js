// ══════════════════════════════════════════════════════════════
// PASIHAI — BUSINESS SERVICE
//
// Domain validation, formatting & state metadata over businessRepository.
// Never imports mock data or supabaseClient directly.
// ══════════════════════════════════════════════════════════════

import { businessRepository } from '../data/repositories/index.js'
import { ValidationError } from '../utils/errors.js'

export const BUSINESS_CATEGORIES = [
  'Rejareja',
  'Chakula',
  'Elektroniki',
  'Mavazi',
  'Kilimo',
  'Ujenzi',
  'Afya na Urembo',
  'Huduma za Kitaalamu',
  'Usafiri',
  'Nyingine',
]

export const CURRENCIES = ['TZS', 'KES', 'UGX', 'USD']

export const ORDER_STATUS_META = {
  pending: { label: 'Inasubiri', tone: 'gold', next: ['confirmed', 'cancelled'] },
  confirmed: { label: 'Imethibitishwa', tone: 'blue', next: ['processing', 'completed', 'cancelled'] },
  processing: { label: 'Inaandaliwa', tone: 'blue', next: ['shipped', 'completed', 'cancelled'] },
  shipped: { label: 'Imetumwa', tone: 'blue', next: ['completed', 'cancelled'] },
  completed: { label: 'Imekamilika', tone: 'green', next: [] },
  cancelled: { label: 'Imeghairiwa', tone: 'muted', next: [] },
}

export const CAMPAIGN_STATUS_META = {
  draft: { label: 'Rasimu', tone: 'muted' },
  active: { label: 'Hai', tone: 'green' },
  paused: { label: 'Imesimamishwa', tone: 'gold' },
  ended: { label: 'Imekwisha', tone: 'muted' },
}

export const TASK_STATUS_META = {
  todo: { label: 'Inasubiri', tone: 'muted', next: 'in_progress' },
  in_progress: { label: 'Inaendelea', tone: 'blue', next: 'done' },
  done: { label: 'Imekamilika', tone: 'green', next: 'todo' },
}

export const TASK_PRIORITY_META = {
  low: { label: 'Chini', tone: 'muted' },
  medium: { label: 'Wastani', tone: 'gold' },
  high: { label: 'Juu', tone: 'error' },
}

export function slugifyBusinessName(name) {
  const base = String(name || '')
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 56)
  return base.length >= 3 ? base : `${base || 'duka'}-${Math.floor(100 + Math.random() * 900)}`
}

export function formatMoney(amount, currency = 'TZS') {
  const n = Number(amount) || 0
  const prefix = currency === 'TZS' ? 'TSh' : currency
  return `${prefix} ${Math.round(n).toLocaleString('en-US')}`
}

export function isLowStock(product) {
  return product?.kind === 'product' && product.isActive !== false && Number(product.stockQty) <= Number(product.lowStockThreshold ?? 5)
}

export function computeDashboardStats({ products = [], orders = [], customers = [], tasks = [] }) {
  const activeProducts = products.filter((p) => p.isActive !== false).length
  const lowStockCount = products.filter(isLowStock).length
  const pendingOrders = orders.filter((o) => ['pending', 'confirmed', 'processing', 'shipped'].includes(o.status)).length
  const revenueTzs = orders
    .filter((o) => o.status !== 'cancelled')
    .reduce((sum, o) => sum + (Number(o.totalTzs) || 0), 0)
  const openTasks = tasks.filter((t) => t.status !== 'done').length
  return {
    activeProducts,
    lowStockCount,
    pendingOrders,
    totalOrders: orders.length,
    revenueTzs,
    customerCount: customers.length,
    openTasks,
  }
}

function validateBusinessInput(input) {
  const name = String(input?.name || '').trim()
  if (name.length < 2 || name.length > 100) {
    throw new ValidationError('Jina la biashara lazima liwe na herufi 2 hadi 100.')
  }
  const slug = String(input?.slug || '').trim().toLowerCase() || slugifyBusinessName(name)
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug) || slug.length < 3 || slug.length > 60) {
    throw new ValidationError('Slug lazima iwe herufi ndogo, namba na vistari pekee (angalau herufi 3).')
  }
  return {
    name,
    slug,
    category: String(input?.category || 'Rejareja').trim().slice(0, 50) || 'Rejareja',
    description: String(input?.description || '').trim().slice(0, 600),
    phone: String(input?.phone || '').trim().slice(0, 32),
    location: String(input?.location || '').trim().slice(0, 120),
    currency: CURRENCIES.includes(input?.currency) ? input.currency : 'TZS',
    status: input?.status === 'paused' ? 'paused' : 'active',
  }
}

function validateProductInput(input) {
  const title = String(input?.title || '').trim()
  if (title.length < 2 || title.length > 120) {
    throw new ValidationError('Jina la bidhaa/huduma lazima liwe na herufi 2 hadi 120.')
  }
  const priceTzs = Math.round(Number(input?.priceTzs))
  if (!Number.isFinite(priceTzs) || priceTzs < 0 || priceTzs > 1_000_000_000) {
    throw new ValidationError('Weka bei sahihi (0 au zaidi).')
  }
  const kind = input?.kind === 'service' ? 'service' : 'product'
  const stockQty = kind === 'service' ? 0 : Math.round(Number(input?.stockQty ?? 0))
  if (!Number.isFinite(stockQty) || stockQty < 0 || stockQty > 1_000_000) {
    throw new ValidationError('Idadi ya hifadhi (stock) lazima iwe 0 au zaidi.')
  }
  const lowStockThreshold = kind === 'service' ? 0 : Math.max(0, Math.round(Number(input?.lowStockThreshold ?? 5) || 0))
  return {
    title,
    description: String(input?.description || '').trim().slice(0, 600),
    kind,
    category: String(input?.category || 'Jumla').trim().slice(0, 50) || 'Jumla',
    sku: String(input?.sku || '').trim().slice(0, 40),
    priceTzs,
    stockQty,
    lowStockThreshold,
    isActive: input?.isActive !== false,
  }
}

export const businessService = {
  listPublicBusinesses(filters) {
    return businessRepository.listPublicBusinesses(filters)
  },
  listMyBusinesses() {
    return businessRepository.listMyBusinesses()
  },
  getBusiness(id) {
    return businessRepository.getBusiness(id)
  },
  async createBusiness(input) {
    return businessRepository.createBusiness(validateBusinessInput(input))
  },
  async updateBusiness(id, patch) {
    if (!id) throw new ValidationError('Kitambulisho cha biashara hakipo.')
    return businessRepository.updateBusiness(id, validateBusinessInput(patch))
  },

  listProducts(businessId) {
    return businessRepository.listProducts(businessId)
  },
  async createProduct(businessId, input) {
    if (!businessId) throw new ValidationError('Chagua biashara kwanza.')
    return businessRepository.createProduct(businessId, validateProductInput(input))
  },
  async updateProduct(productId, patch) {
    if (!productId) throw new ValidationError('Kitambulisho cha bidhaa hakipo.')
    return businessRepository.updateProduct(productId, patch)
  },
  async adjustStock(productId, delta, reason = '') {
    const d = Math.trunc(Number(delta))
    if (!productId || !Number.isFinite(d) || d === 0) {
      throw new ValidationError('Weka mabadiliko sahihi ya hifadhi.')
    }
    return businessRepository.adjustStock(productId, d, reason)
  },
  deleteProduct(productId) {
    return businessRepository.deleteProduct(productId)
  },

  listOrders(businessId) {
    return businessRepository.listOrders(businessId)
  },
  listMyOrders() {
    return businessRepository.listMyOrders()
  },
  async placeOrder({ businessId, items, customerName, customerPhone = '', deliveryAddress = '', notes = '' }) {
    if (!businessId) throw new ValidationError('Chagua biashara kwanza.')
    const cname = String(customerName || '').trim()
    if (!cname || cname.length > 100) throw new ValidationError('Weka jina la mteja.')
    if (!Array.isArray(items) || items.length === 0) throw new ValidationError('Chagua angalau bidhaa moja.')
    const cleanItems = items
      .map((it) => ({ productId: it.productId, quantity: Math.trunc(Number(it.quantity)) }))
      .filter((it) => it.productId && Number.isFinite(it.quantity) && it.quantity >= 1)
    if (!cleanItems.length) throw new ValidationError('Idadi ya bidhaa si sahihi.')
    return businessRepository.placeOrder({
      businessId,
      items: cleanItems,
      customerName: cname,
      customerPhone: String(customerPhone || '').trim().slice(0, 32),
      deliveryAddress: String(deliveryAddress || '').trim().slice(0, 240),
      notes: String(notes || '').trim().slice(0, 500),
    })
  },
  async updateOrderStatus(orderId, status) {
    if (!orderId || !ORDER_STATUS_META[status]) throw new ValidationError('Hali ya oda si sahihi.')
    return businessRepository.updateOrderStatus(orderId, status)
  },

  listCustomers(businessId) {
    return businessRepository.listCustomers(businessId)
  },
  async createCustomer(businessId, input) {
    const fullName = String(input?.fullName || '').trim()
    if (!fullName || fullName.length > 100) throw new ValidationError('Weka jina kamili la mteja.')
    return businessRepository.createCustomer(businessId, {
      fullName,
      phone: String(input?.phone || '').trim().slice(0, 32),
      email: String(input?.email || '').trim().slice(0, 120),
      notes: String(input?.notes || '').trim().slice(0, 500),
    })
  },
  updateCustomer(customerId, patch) {
    return businessRepository.updateCustomer(customerId, patch)
  },
  deleteCustomer(customerId) {
    return businessRepository.deleteCustomer(customerId)
  },

  listCampaigns(businessId) {
    return businessRepository.listCampaigns(businessId)
  },
  async createCampaign(businessId, input) {
    const title = String(input?.title || '').trim()
    if (title.length < 2 || title.length > 120) throw new ValidationError('Weka kichwa cha tangazo (herufi 2–120).')
    const discountPct = Math.max(0, Math.min(95, Math.round(Number(input?.discountPct || 0))))
    return businessRepository.createCampaign(businessId, {
      title,
      body: String(input?.body || '').trim().slice(0, 500),
      discountPct,
      status: CAMPAIGN_STATUS_META[input?.status] ? input.status : 'active',
      endsAt: input?.endsAt || null,
    })
  },
  updateCampaign(campaignId, patch) {
    return businessRepository.updateCampaign(campaignId, patch)
  },
  deleteCampaign(campaignId) {
    return businessRepository.deleteCampaign(campaignId)
  },

  listTasks(businessId) {
    return businessRepository.listTasks(businessId)
  },
  async createTask(businessId, input) {
    const title = String(input?.title || '').trim()
    if (title.length < 2 || title.length > 160) throw new ValidationError('Weka maelezo ya kazi (herufi 2–160).')
    return businessRepository.createTask(businessId, {
      title,
      status: TASK_STATUS_META[input?.status] ? input.status : 'todo',
      priority: TASK_PRIORITY_META[input?.priority] ? input.priority : 'medium',
      dueDate: input?.dueDate || null,
    })
  },
  updateTask(taskId, patch) {
    return businessRepository.updateTask(taskId, patch)
  },
  deleteTask(taskId) {
    return businessRepository.deleteTask(taskId)
  },

  subscribeOrders(businessId, onChange) {
    return businessRepository.subscribeOrders(businessId, onChange)
  },
}
