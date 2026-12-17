// ══════════════════════════════════════════════════════════════
// PASIHAI — SUPABASE BUSINESS REPOSITORY (LIVE)
//
// Tables (migration 082_business_module.sql):
//   businesses, business_products, business_customers,
//   business_orders, business_order_items, business_campaigns,
//   business_tasks
//
// RPCs (server-authoritative, atomic):
//   place_business_order, update_business_order_status,
//   adjust_business_stock
//
// Zero mock fallback, zero fake success, strict error propagation.
// ══════════════════════════════════════════════════════════════

import { supabase, isSupabaseLive, requireCurrentSession } from '../../lib/supabaseClient.js'
import { AuthError, SchemaError, ValidationError, parseSupabaseError } from '../../utils/errors.js'

const MIGRATION_HINT = 'Moduli ya Business inahitaji migration supabase/migrations/082_business_module.sql kwenye Supabase.'

function ensureLive(context) {
  if (!isSupabaseLive || !supabase) {
    throw Object.assign(new Error(`Business backend haipatikani (${context}).`), { code: 'LIVE_NOT_IMPLEMENTED' })
  }
}

function handleError(error, context) {
  if (error instanceof SchemaError || error instanceof ValidationError || error instanceof AuthError) {
    throw error
  }
  const code = error?.code || ''
  const msg = String(error?.message || '')
  if (
    code === '42P01'
    || code === 'PGRST205'
    || code === 'PGRST202'
    || /Could not find the (table|function) 'public\.(business|place_business|update_business|adjust_business)/i.test(msg)
  ) {
    throw new SchemaError(MIGRATION_HINT, { originalError: error, context })
  }
  if (msg.includes('business_insufficient_stock:')) {
    const title = msg.split('business_insufficient_stock:')[1]?.trim() || 'bidhaa'
    throw new ValidationError(`Hifadhi (stock) ya "${title}" haitoshi kwa idadi uliyoomba.`)
  }
  if (msg.includes('business_order_terminal_status')) {
    throw new ValidationError('Oda iliyokamilika au kughairiwa haiwezi kubadilishwa hali tena.')
  }
  if (msg.includes('business_stock_out_of_range')) {
    throw new ValidationError('Idadi ya hifadhi haiwezi kuwa chini ya 0.')
  }
  throw parseSupabaseError(error, `business.${context}`)
}

async function requireUser(context) {
  ensureLive(context)
  const session = await requireCurrentSession(`business.${context}`)
  const user = session?.user
  if (!user?.id) throw new AuthError('Ingia kwanza ili kuendelea na Business.')
  return user
}

function mapBusiness(row) {
  if (!row) return null
  return {
    id: row.id,
    ownerId: row.owner_id,
    name: row.name,
    slug: row.slug,
    category: row.category || 'Rejareja',
    description: row.description || '',
    phone: row.phone || '',
    location: row.location || '',
    logoUrl: row.logo_url || null,
    channelId: row.channel_id || null,
    currency: row.currency || 'TZS',
    status: row.status || 'active',
    verified: Boolean(row.verified),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  }
}

function mapProduct(row) {
  return {
    id: row.id,
    businessId: row.business_id,
    title: row.title,
    description: row.description || '',
    kind: row.kind === 'service' ? 'service' : 'product',
    category: row.category || 'Jumla',
    sku: row.sku || '',
    priceTzs: Number(row.price_tzs) || 0,
    stockQty: Number(row.stock_qty) || 0,
    lowStockThreshold: Number(row.low_stock_threshold ?? 5),
    isActive: row.is_active !== false,
    imageUrl: row.image_url || null,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  }
}

function mapCustomer(row) {
  return {
    id: row.id,
    businessId: row.business_id,
    userId: row.user_id || null,
    fullName: row.full_name,
    phone: row.phone || '',
    email: row.email || '',
    notes: row.notes || '',
    totalOrders: Number(row.total_orders) || 0,
    totalSpentTzs: Number(row.total_spent_tzs) || 0,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  }
}

function mapOrder(row, items = [], businessName = null) {
  return {
    id: row.id,
    orderNumber: row.order_number,
    businessId: row.business_id,
    businessName: businessName || row.businesses?.name || null,
    buyerId: row.buyer_id || null,
    customerId: row.customer_id || null,
    customerName: row.customer_name,
    customerPhone: row.customer_phone || '',
    deliveryAddress: row.delivery_address || '',
    notes: row.notes || '',
    status: row.status,
    totalTzs: Number(row.total_tzs) || 0,
    currency: row.currency || 'TZS',
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    items: items.map((it) => ({
      id: it.id,
      orderId: it.order_id,
      productId: it.product_id,
      title: it.title_snapshot,
      kind: it.kind_snapshot || 'product',
      unitPriceTzs: Number(it.unit_price_tzs) || 0,
      quantity: Number(it.quantity) || 0,
      lineTotalTzs: Number(it.line_total_tzs) || 0,
    })),
  }
}

function mapCampaign(row) {
  return {
    id: row.id,
    businessId: row.business_id,
    title: row.title,
    body: row.body || '',
    discountPct: Number(row.discount_pct) || 0,
    status: row.status || 'active',
    startsAt: row.starts_at,
    endsAt: row.ends_at || null,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  }
}

function mapTask(row) {
  return {
    id: row.id,
    businessId: row.business_id,
    title: row.title,
    status: row.status || 'todo',
    priority: row.priority || 'medium',
    dueDate: row.due_date || null,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  }
}

export const supabaseBusinessRepository = {
  async listPublicBusinesses({ query = '', category = '' } = {}) {
    ensureLive('listPublicBusinesses')
    try {
      let req = supabase
        .from('businesses')
        .select('*')
        .eq('status', 'active')
        .order('created_at', { ascending: false })
        .limit(60)
      if (category && category !== 'Zote') {
        req = req.eq('category', category)
      }
      const { data, error } = await req
      if (error) handleError(error, 'listPublicBusinesses')
      let rows = (data || []).map(mapBusiness)
      const q = String(query || '').trim().toLowerCase()
      if (q) {
        rows = rows.filter((b) =>
          b.name.toLowerCase().includes(q)
          || b.category.toLowerCase().includes(q)
          || b.location.toLowerCase().includes(q)
          || b.description.toLowerCase().includes(q),
        )
      }
      return rows
    } catch (err) {
      handleError(err, 'listPublicBusinesses')
    }
  },

  async listMyBusinesses() {
    const user = await requireUser('listMyBusinesses')
    try {
      const { data, error } = await supabase
        .from('businesses')
        .select('*')
        .eq('owner_id', user.id)
        .order('created_at', { ascending: false })
      if (error) handleError(error, 'listMyBusinesses')
      return (data || []).map(mapBusiness)
    } catch (err) {
      handleError(err, 'listMyBusinesses')
    }
  },

  async getBusiness(id) {
    ensureLive('getBusiness')
    try {
      const { data, error } = await supabase
        .from('businesses')
        .select('*')
        .eq('id', id)
        .maybeSingle()
      if (error) handleError(error, 'getBusiness')
      return mapBusiness(data)
    } catch (err) {
      handleError(err, 'getBusiness')
    }
  },

  async createBusiness(input) {
    const user = await requireUser('createBusiness')
    try {
      const { data, error } = await supabase
        .from('businesses')
        .insert({
          owner_id: user.id,
          name: input.name,
          slug: input.slug,
          category: input.category || 'Rejareja',
          description: input.description || '',
          phone: input.phone || '',
          location: input.location || '',
          currency: input.currency || 'TZS',
          status: input.status === 'paused' ? 'paused' : 'active',
        })
        .select('*')
        .single()
      if (error) handleError(error, 'createBusiness')
      return mapBusiness(data)
    } catch (err) {
      handleError(err, 'createBusiness')
    }
  },

  async updateBusiness(id, patch) {
    const user = await requireUser('updateBusiness')
    try {
      const safe = {}
      if (patch.name !== undefined) safe.name = patch.name
      if (patch.slug !== undefined) safe.slug = patch.slug
      if (patch.category !== undefined) safe.category = patch.category
      if (patch.description !== undefined) safe.description = patch.description
      if (patch.phone !== undefined) safe.phone = patch.phone
      if (patch.location !== undefined) safe.location = patch.location
      if (patch.currency !== undefined) safe.currency = patch.currency
      if (patch.status !== undefined) safe.status = patch.status === 'paused' ? 'paused' : 'active'
      if (patch.channelId !== undefined) safe.channel_id = patch.channelId || null

      const { data, error } = await supabase
        .from('businesses')
        .update(safe)
        .eq('id', id)
        .eq('owner_id', user.id)
        .select('*')
        .single()
      if (error) handleError(error, 'updateBusiness')
      return mapBusiness(data)
    } catch (err) {
      handleError(err, 'updateBusiness')
    }
  },

  async listProducts(businessId) {
    ensureLive('listProducts')
    try {
      const { data, error } = await supabase
        .from('business_products')
        .select('*')
        .eq('business_id', businessId)
        .order('created_at', { ascending: false })
      if (error) handleError(error, 'listProducts')
      return (data || []).map(mapProduct)
    } catch (err) {
      handleError(err, 'listProducts')
    }
  },

  async createProduct(businessId, input) {
    await requireUser('createProduct')
    try {
      const { data, error } = await supabase
        .from('business_products')
        .insert({
          business_id: businessId,
          title: input.title,
          description: input.description || '',
          kind: input.kind === 'service' ? 'service' : 'product',
          category: input.category || 'Jumla',
          sku: input.sku || '',
          price_tzs: Math.round(Number(input.priceTzs) || 0),
          stock_qty: Math.round(Number(input.stockQty) || 0),
          low_stock_threshold: Math.round(Number(input.lowStockThreshold ?? 5)),
          is_active: input.isActive !== false,
          image_url: input.imageUrl || null,
        })
        .select('*')
        .single()
      if (error) handleError(error, 'createProduct')
      return mapProduct(data)
    } catch (err) {
      handleError(err, 'createProduct')
    }
  },

  async updateProduct(productId, patch) {
    await requireUser('updateProduct')
    try {
      const safe = {}
      if (patch.title !== undefined) safe.title = patch.title
      if (patch.description !== undefined) safe.description = patch.description
      if (patch.kind !== undefined) safe.kind = patch.kind === 'service' ? 'service' : 'product'
      if (patch.category !== undefined) safe.category = patch.category
      if (patch.sku !== undefined) safe.sku = patch.sku
      if (patch.priceTzs !== undefined) safe.price_tzs = Math.round(Number(patch.priceTzs) || 0)
      if (patch.stockQty !== undefined) safe.stock_qty = Math.round(Number(patch.stockQty) || 0)
      if (patch.lowStockThreshold !== undefined) safe.low_stock_threshold = Math.round(Number(patch.lowStockThreshold) || 0)
      if (patch.isActive !== undefined) safe.is_active = Boolean(patch.isActive)
      if (patch.imageUrl !== undefined) safe.image_url = patch.imageUrl || null

      const { data, error } = await supabase
        .from('business_products')
        .update(safe)
        .eq('id', productId)
        .select('*')
        .single()
      if (error) handleError(error, 'updateProduct')
      return mapProduct(data)
    } catch (err) {
      handleError(err, 'updateProduct')
    }
  },

  async adjustStock(productId, delta, reason = '') {
    await requireUser('adjustStock')
    try {
      const { data, error } = await supabase.rpc('adjust_business_stock', {
        p_product_id: productId,
        p_delta: Math.trunc(Number(delta)),
        p_reason: reason || null,
      })
      if (error) handleError(error, 'adjustStock')
      if (!data || typeof data.stock_qty !== 'number') {
        throw new Error('Server haikuthibitisha mabadiliko ya hifadhi.')
      }
      return { id: data.id, stockQty: data.stock_qty }
    } catch (err) {
      handleError(err, 'adjustStock')
    }
  },

  async deleteProduct(productId) {
    await requireUser('deleteProduct')
    try {
      const { error } = await supabase
        .from('business_products')
        .delete()
        .eq('id', productId)
      if (error) handleError(error, 'deleteProduct')
      return { deleted: true }
    } catch (err) {
      handleError(err, 'deleteProduct')
    }
  },

  async listOrders(businessId) {
    await requireUser('listOrders')
    try {
      const { data: orders, error } = await supabase
        .from('business_orders')
        .select('*')
        .eq('business_id', businessId)
        .order('created_at', { ascending: false })
        .limit(100)
      if (error) handleError(error, 'listOrders')
      const ids = (orders || []).map((o) => o.id)
      let byOrder = new Map()
      if (ids.length) {
        const { data: items, error: itemErr } = await supabase
          .from('business_order_items')
          .select('*')
          .in('order_id', ids)
        if (itemErr) handleError(itemErr, 'listOrders.items')
        for (const it of items || []) {
          if (!byOrder.has(it.order_id)) byOrder.set(it.order_id, [])
          byOrder.get(it.order_id).push(it)
        }
      }
      return (orders || []).map((o) => mapOrder(o, byOrder.get(o.id) || []))
    } catch (err) {
      handleError(err, 'listOrders')
    }
  },

  async listMyOrders() {
    const user = await requireUser('listMyOrders')
    try {
      const { data: orders, error } = await supabase
        .from('business_orders')
        .select('*, businesses(name)')
        .eq('buyer_id', user.id)
        .order('created_at', { ascending: false })
        .limit(100)
      if (error) handleError(error, 'listMyOrders')
      const ids = (orders || []).map((o) => o.id)
      let byOrder = new Map()
      if (ids.length) {
        const { data: items, error: itemErr } = await supabase
          .from('business_order_items')
          .select('*')
          .in('order_id', ids)
        if (itemErr) handleError(itemErr, 'listMyOrders.items')
        for (const it of items || []) {
          if (!byOrder.has(it.order_id)) byOrder.set(it.order_id, [])
          byOrder.get(it.order_id).push(it)
        }
      }
      return (orders || []).map((o) => mapOrder(o, byOrder.get(o.id) || []))
    } catch (err) {
      handleError(err, 'listMyOrders')
    }
  },

  async placeOrder({ businessId, items, customerName, customerPhone = '', deliveryAddress = '', notes = '' }) {
    await requireUser('placeOrder')
    try {
      const { data, error } = await supabase.rpc('place_business_order', {
        p_business_id: businessId,
        p_items: items.map((it) => ({ productId: it.productId, quantity: Math.trunc(Number(it.quantity)) })),
        p_customer_name: customerName,
        p_customer_phone: customerPhone,
        p_delivery_address: deliveryAddress,
        p_notes: notes,
      })
      if (error) handleError(error, 'placeOrder')
      if (!data?.id) throw new Error('Server haikuthibitisha oda mpya.')
      return {
        id: data.id,
        orderNumber: data.order_number,
        businessId: data.business_id,
        status: data.status,
        totalTzs: Number(data.total_tzs) || 0,
        currency: data.currency || 'TZS',
      }
    } catch (err) {
      handleError(err, 'placeOrder')
    }
  },

  async updateOrderStatus(orderId, status) {
    await requireUser('updateOrderStatus')
    try {
      const { data, error } = await supabase.rpc('update_business_order_status', {
        p_order_id: orderId,
        p_status: status,
      })
      if (error) handleError(error, 'updateOrderStatus')
      if (!data?.id) throw new Error('Server haikuthibitisha mabadiliko ya hali ya oda.')
      return { id: data.id, status: data.status, changed: Boolean(data.changed) }
    } catch (err) {
      handleError(err, 'updateOrderStatus')
    }
  },

  async listCustomers(businessId) {
    await requireUser('listCustomers')
    try {
      const { data, error } = await supabase
        .from('business_customers')
        .select('*')
        .eq('business_id', businessId)
        .order('updated_at', { ascending: false })
        .limit(200)
      if (error) handleError(error, 'listCustomers')
      return (data || []).map(mapCustomer)
    } catch (err) {
      handleError(err, 'listCustomers')
    }
  },

  async createCustomer(businessId, input) {
    await requireUser('createCustomer')
    try {
      const { data, error } = await supabase
        .from('business_customers')
        .insert({
          business_id: businessId,
          full_name: input.fullName,
          phone: input.phone || '',
          email: input.email || '',
          notes: input.notes || '',
        })
        .select('*')
        .single()
      if (error) handleError(error, 'createCustomer')
      return mapCustomer(data)
    } catch (err) {
      handleError(err, 'createCustomer')
    }
  },

  async updateCustomer(customerId, patch) {
    await requireUser('updateCustomer')
    try {
      const safe = {}
      if (patch.fullName !== undefined) safe.full_name = patch.fullName
      if (patch.phone !== undefined) safe.phone = patch.phone
      if (patch.email !== undefined) safe.email = patch.email
      if (patch.notes !== undefined) safe.notes = patch.notes
      const { data, error } = await supabase
        .from('business_customers')
        .update(safe)
        .eq('id', customerId)
        .select('*')
        .single()
      if (error) handleError(error, 'updateCustomer')
      return mapCustomer(data)
    } catch (err) {
      handleError(err, 'updateCustomer')
    }
  },

  async deleteCustomer(customerId) {
    await requireUser('deleteCustomer')
    try {
      const { error } = await supabase.from('business_customers').delete().eq('id', customerId)
      if (error) handleError(error, 'deleteCustomer')
      return { deleted: true }
    } catch (err) {
      handleError(err, 'deleteCustomer')
    }
  },

  async listCampaigns(businessId) {
    ensureLive('listCampaigns')
    try {
      const { data, error } = await supabase
        .from('business_campaigns')
        .select('*')
        .eq('business_id', businessId)
        .order('created_at', { ascending: false })
      if (error) handleError(error, 'listCampaigns')
      return (data || []).map(mapCampaign)
    } catch (err) {
      handleError(err, 'listCampaigns')
    }
  },

  async createCampaign(businessId, input) {
    await requireUser('createCampaign')
    try {
      const { data, error } = await supabase
        .from('business_campaigns')
        .insert({
          business_id: businessId,
          title: input.title,
          body: input.body || '',
          discount_pct: Math.round(Number(input.discountPct) || 0),
          status: input.status || 'active',
          ends_at: input.endsAt || null,
        })
        .select('*')
        .single()
      if (error) handleError(error, 'createCampaign')
      return mapCampaign(data)
    } catch (err) {
      handleError(err, 'createCampaign')
    }
  },

  async updateCampaign(campaignId, patch) {
    await requireUser('updateCampaign')
    try {
      const safe = {}
      if (patch.title !== undefined) safe.title = patch.title
      if (patch.body !== undefined) safe.body = patch.body
      if (patch.discountPct !== undefined) safe.discount_pct = Math.round(Number(patch.discountPct) || 0)
      if (patch.status !== undefined) safe.status = patch.status
      if (patch.endsAt !== undefined) safe.ends_at = patch.endsAt || null
      const { data, error } = await supabase
        .from('business_campaigns')
        .update(safe)
        .eq('id', campaignId)
        .select('*')
        .single()
      if (error) handleError(error, 'updateCampaign')
      return mapCampaign(data)
    } catch (err) {
      handleError(err, 'updateCampaign')
    }
  },

  async deleteCampaign(campaignId) {
    await requireUser('deleteCampaign')
    try {
      const { error } = await supabase.from('business_campaigns').delete().eq('id', campaignId)
      if (error) handleError(error, 'deleteCampaign')
      return { deleted: true }
    } catch (err) {
      handleError(err, 'deleteCampaign')
    }
  },

  async listTasks(businessId) {
    await requireUser('listTasks')
    try {
      const { data, error } = await supabase
        .from('business_tasks')
        .select('*')
        .eq('business_id', businessId)
        .order('created_at', { ascending: false })
      if (error) handleError(error, 'listTasks')
      return (data || []).map(mapTask)
    } catch (err) {
      handleError(err, 'listTasks')
    }
  },

  async createTask(businessId, input) {
    await requireUser('createTask')
    try {
      const { data, error } = await supabase
        .from('business_tasks')
        .insert({
          business_id: businessId,
          title: input.title,
          status: input.status || 'todo',
          priority: input.priority || 'medium',
          due_date: input.dueDate || null,
        })
        .select('*')
        .single()
      if (error) handleError(error, 'createTask')
      return mapTask(data)
    } catch (err) {
      handleError(err, 'createTask')
    }
  },

  async updateTask(taskId, patch) {
    await requireUser('updateTask')
    try {
      const safe = {}
      if (patch.title !== undefined) safe.title = patch.title
      if (patch.status !== undefined) safe.status = patch.status
      if (patch.priority !== undefined) safe.priority = patch.priority
      if (patch.dueDate !== undefined) safe.due_date = patch.dueDate || null
      const { data, error } = await supabase
        .from('business_tasks')
        .update(safe)
        .eq('id', taskId)
        .select('*')
        .single()
      if (error) handleError(error, 'updateTask')
      return mapTask(data)
    } catch (err) {
      handleError(err, 'updateTask')
    }
  },

  async deleteTask(taskId) {
    await requireUser('deleteTask')
    try {
      const { error } = await supabase.from('business_tasks').delete().eq('id', taskId)
      if (error) handleError(error, 'deleteTask')
      return { deleted: true }
    } catch (err) {
      handleError(err, 'deleteTask')
    }
  },

  async subscribeOrders(businessId, onChange) {
    if (!isSupabaseLive || !supabase || !businessId || typeof onChange !== 'function') {
      return () => {}
    }
    const channel = supabase
      .channel(`pasihai-biz-orders-${businessId}`)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'business_orders', filter: `business_id=eq.${businessId}` },
        () => {
          try { onChange() } catch { /* ignore listener error */ }
        },
      )
      .subscribe()
    return () => {
      try { supabase.removeChannel(channel) } catch { /* ignore cleanup error */ }
    }
  },
}
