#!/usr/bin/env node
// Comprehensive unit + contract tests for the PasiHai Business module.
// Runs offline (no hosted Supabase required).
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const read = (rel) => readFileSync(join(root, rel), 'utf8')

// Minimal in-memory localStorage for Node
const store = new Map()
globalThis.localStorage = {
  getItem: (k) => (store.has(k) ? store.get(k) : null),
  setItem: (k, v) => store.set(k, String(v)),
  removeItem: (k) => store.delete(k),
  clear: () => store.clear(),
}

const { mockBusinessRepository } = await import('../src/data/repositories/businessRepository.js')
const {
  businessService,
  computeDashboardStats,
  formatMoney,
  isLowStock,
  slugifyBusinessName,
} = await import('../src/services/businessService.js')

let pass = 0
let fail = 0
async function test(name, fn) {
  try {
    await fn()
    console.log(`  PASS ${name}`)
    pass++
  } catch (err) {
    console.error(`  FAIL ${name}: ${err.message}`)
    fail++
  }
}

console.log('=== Business Module Tests ===')

await test('1. Helpers: slugify, formatMoney, isLowStock, stats', () => {
  assert.equal(slugifyBusinessName('Mama Amina — Duka!'), 'mama-amina-duka')
  assert.match(slugifyBusinessName('A'), /^duka-|a-/)
  assert.equal(formatMoney(12500, 'TZS'), 'TSh 12,500')
  assert.equal(formatMoney(50, 'USD'), 'USD 50')
  assert.equal(isLowStock({ kind: 'product', isActive: true, stockQty: 3, lowStockThreshold: 5 }), true)
  assert.equal(isLowStock({ kind: 'service', isActive: true, stockQty: 0, lowStockThreshold: 5 }), false)
  const st = computeDashboardStats({
    products: [{ kind: 'product', isActive: true, stockQty: 2, lowStockThreshold: 5 }, { kind: 'service', isActive: false }],
    orders: [{ status: 'pending', totalTzs: 5000 }, { status: 'cancelled', totalTzs: 99999 }, { status: 'completed', totalTzs: 10000 }],
    customers: [{ id: '1' }],
    tasks: [{ status: 'todo' }, { status: 'done' }],
  })
  assert.deepEqual(st, { activeProducts: 1, lowStockCount: 1, pendingOrders: 1, totalOrders: 3, revenueTzs: 15000, customerCount: 1, openTasks: 1 })
})

await test('2. Create, list, update business & reject duplicate slug / short name', async () => {
  mockBusinessRepository._reset()
  await assert.rejects(() => businessService.createBusiness({ name: 'X' }), /herufi 2/)
  const biz = await businessService.createBusiness({ name: 'Kilimanjaro Coffee', category: 'Chakula', location: 'Moshi', phone: '+255700000001' })
  assert.equal(biz.slug, 'kilimanjaro-coffee')
  assert.equal(biz.verified, false)
  await assert.rejects(() => businessService.createBusiness({ name: 'Kilimanjaro Coffee' }), /slug/i)
  const upd = await businessService.updateBusiness(biz.id, { ...biz, location: 'Arusha', status: 'paused' })
  assert.equal(upd.location, 'Arusha')
  assert.equal(upd.status, 'paused')
  const pub = await businessService.listPublicBusinesses()
  assert.equal(pub.some((b) => b.id === biz.id), false, 'paused business must be hidden from public catalog')
})

await test('3. Product CRUD, stock adjustments & negative stock guard', async () => {
  mockBusinessRepository._reset()
  const [mine] = await businessService.listMyBusinesses()
  await assert.rejects(() => businessService.createProduct(mine.id, { title: 'Test', priceTzs: -100 }), /bei/i)
  const p = await businessService.createProduct(mine.id, { title: 'Kahawa 250g', priceTzs: 12000, stockQty: 5, lowStockThreshold: 2, kind: 'product' })
  assert.equal(p.stockQty, 5)
  const inc = await businessService.adjustStock(p.id, 10)
  assert.equal(inc.stockQty, 15)
  await assert.rejects(() => businessService.adjustStock(p.id, -20), /chini ya 0/)
  const dec = await businessService.adjustStock(p.id, -5)
  assert.equal(dec.stockQty, 10)
  await businessService.deleteProduct(p.id)
  const list = await businessService.listProducts(mine.id)
  assert.equal(list.some((x) => x.id === p.id), false)
})

await test('4. Place order decrements stock, rejects oversell atomically, ignores client price, restores stock on cancel', async () => {
  mockBusinessRepository._reset()
  const pub = await businessService.listPublicBusinesses()
  const seller = pub.find((b) => b.id === 'biz-kariakoo-tech')
  assert.ok(seller)
  const [charger] = (await businessService.listProducts(seller.id)).filter((p) => p.id === 'prod-4')
  const startStock = charger.stockQty
  // Oversell must fail without changing stock
  await assert.rejects(
    () => businessService.placeOrder({ businessId: seller.id, items: [{ productId: charger.id, quantity: startStock + 5 }], customerName: 'Buyer' }),
    /Hifadhi/i,
  )
  const afterFail = (await businessService.listProducts(seller.id)).find((p) => p.id === charger.id)
  assert.equal(afterFail.stockQty, startStock)

  // Client attempting to pass forged price is ignored
  const order = await businessService.placeOrder({
    businessId: seller.id,
    items: [{ productId: charger.id, quantity: 2, unitPriceTzs: 1, priceTzs: 1 }],
    customerName: 'Neema Buyer',
    customerPhone: '+255700111222',
  })
  assert.equal(order.totalTzs, charger.priceTzs * 2)
  assert.match(order.orderNumber, /^PSH-\d{8}-[A-Z0-9]+$/)

  const afterOrder = (await businessService.listProducts(seller.id)).find((p) => p.id === charger.id)
  assert.equal(afterOrder.stockQty, startStock - 2)

  const myOrders = await businessService.listMyOrders()
  assert.ok(myOrders.some((o) => o.id === order.id && o.businessName === 'Kariakoo Smart Gear'))

  // Cancel restores stock & terminal status blocks further transitions
  await businessService.updateOrderStatus(order.id, 'cancelled')
  const afterCancel = (await businessService.listProducts(seller.id)).find((p) => p.id === charger.id)
  assert.equal(afterCancel.stockQty, startStock)
  await assert.rejects(() => businessService.updateOrderStatus(order.id, 'completed'), /haiwezi kubadilishwa/i)
})

await test('5. Customers, campaigns, and tasks CRUD + localStorage persistence', async () => {
  mockBusinessRepository._reset()
  const [mine] = await businessService.listMyBusinesses()
  const c = await businessService.createCustomer(mine.id, { fullName: 'Juma Ally', phone: '0711111111' })
  assert.ok((await businessService.listCustomers(mine.id)).some((x) => x.id === c.id))
  const camp = await businessService.createCampaign(mine.id, { title: 'Weekend 20%', discountPct: 20 })
  assert.equal(camp.discountPct, 20)
  const task = await businessService.createTask(mine.id, { title: 'Hesabu mzigo', priority: 'high' })
  assert.equal(task.status, 'todo')
  await businessService.updateTask(task.id, { status: 'done' })
  assert.equal((await businessService.listTasks(mine.id)).find((x) => x.id === task.id).status, 'done')
  assert.ok(store.has('pasihai.mock.business.v1'), 'mock repository persists to localStorage')
})

await test('6. Live repository contract parity, zero mock imports, and migration 082 security invariants', () => {
  const liveSrc = read('src/data/repositories/supabaseBusinessRepository.js')
  const mockSrc = read('src/data/repositories/businessRepository.js')
  const methods = (s) => new Set([...s.matchAll(/^  (?:async )?([a-zA-Z]\w*)\s*\([^)]*\)\s*\{/gm)].map((m) => m[1]).filter((n) => !n.startsWith('_')))
  const lm = methods(liveSrc)
  const mm = methods(mockSrc)
  for (const m of mm) assert.ok(lm.has(m), `supabaseBusinessRepository missing method: ${m}`)
  assert.ok(!/from\s+['"].*mock/i.test(liveSrc), 'supabaseBusinessRepository must never import mock')
  assert.ok(liveSrc.includes("rpc('place_business_order'"), 'placeOrder must use RPC')
  assert.ok(liveSrc.includes("rpc('update_business_order_status'"), 'updateOrderStatus must use RPC')
  assert.ok(liveSrc.includes("rpc('adjust_business_stock'"), 'adjustStock must use RPC')
  assert.ok(liveSrc.includes('082_business_module.sql'), 'must hint migration 082 on missing schema')

  const sql = read('supabase/migrations/082_business_module.sql')
  for (const tbl of ['businesses', 'business_products', 'business_customers', 'business_orders', 'business_order_items', 'business_campaigns', 'business_tasks']) {
    assert.ok(sql.includes(`ALTER TABLE public.${tbl} ENABLE ROW LEVEL SECURITY`), `missing RLS on ${tbl}`)
    assert.ok(sql.includes(`ALTER TABLE public.${tbl} FORCE ROW LEVEL SECURITY`), `missing FORCE RLS on ${tbl}`)
  }
  assert.ok(sql.includes('business_verified_immutable'), 'missing verified immutability trigger')
  assert.ok(sql.includes('business_owner_immutable'), 'missing owner immutability trigger')
  assert.ok(!/GRANT\s+(?:INSERT|UPDATE|DELETE|ALL)\b[^\n;]*business_orders\b/i.test(sql), 'business_orders must be RPC-only writes')
  assert.ok(!/GRANT\s+(?:INSERT|UPDATE|DELETE|ALL)\b[^\n;]*business_order_items\b/i.test(sql), 'business_order_items must be RPC-only writes')

  const css = read('src/styles/business.css')
  assert.ok(!/#[0-9a-fA-F]{3,8}/.test(css), 'business.css must use design tokens only (no hardcoded hex)')
  assert.ok(!/gradient\(/i.test(css) && !/backdrop-filter/i.test(css), 'business.css must follow flat token design')
  assert.ok(css.includes('min-height: 44px'), 'business.css must provide 44px touch targets')

  const app = read('src/App.jsx')
  assert.ok(!app.includes('pageKey="business"'), 'App.jsx must no longer render PlaceholderPage for Business')
  assert.ok(app.includes('./pages/Business.jsx'), 'App.jsx must lazy-load Business.jsx')
})

console.log(`\n=== BUSINESS RESULTS: ${pass}/${pass + fail} passed, ${fail} failed ===`)
process.exit(fail > 0 ? 1 : 0)
