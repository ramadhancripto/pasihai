// ══════════════════════════════════════════════════════════════
// PASIHAI — BUSINESS PAGE (Real Seller & Marketplace Module)
//
// Sehemu mbili kuu:
//   1. Biashara Yangu (Seller): Bidhaa na huduma + hifadhi, Oda,
//      Wateja (CRM), Matangazo, Kazi, Mipangilio & Channel.
//   2. Soko (Marketplace): Gundua biashara hai, tazama bidhaa,
//      weka oda halisi, na fuatilia Maagizo Yangu.
//
// Data yote inapitia businessService → businessRepository:
//   - live: Supabase (migration 082_business_module.sql) + RPC + Realtime
//   - mock: localStorage preview (inaonyeshwa wazi)
// ══════════════════════════════════════════════════════════════

import { useCallback, useEffect, useId, useMemo, useState } from 'react'
import {
  BUSINESS_CATEGORIES,
  CAMPAIGN_STATUS_META,
  CURRENCIES,
  ORDER_STATUS_META,
  TASK_PRIORITY_META,
  TASK_STATUS_META,
  businessService,
  computeDashboardStats,
  formatMoney,
  isLowStock,
  slugifyBusinessName,
} from '../services/businessService.js'
import { isSupabaseLive } from '../lib/supabaseClient.js'
import { Chip } from '../components/ui.jsx'
import {
  IconBusiness,
  IconCheck,
  IconChevronLeft,
  IconClose,
  IconFile,
  IconGauge,
  IconInfo,
  IconMapPin,
  IconMegaphone,
  IconPeople,
  IconPhone,
  IconPlus,
  IconRefresh,
  IconSettings,
  IconStorefront,
  IconTag,
} from '../components/icons.jsx'

const SELLER_TABS = [
  { id: 'products', label: 'Bidhaa na huduma', Icon: IconStorefront },
  { id: 'orders', label: 'Oda na maombi', Icon: IconFile },
  { id: 'customers', label: 'Wateja', Icon: IconPeople },
  { id: 'campaigns', label: 'Matangazo', Icon: IconMegaphone },
  { id: 'tasks', label: 'Ufuatiliaji wa kazi', Icon: IconGauge },
  { id: 'settings', label: 'Mipangilio & Channel', Icon: IconSettings },
]

function errMsg(err, fallback) {
  return err?.message || fallback
}

function BusinessForm({ initial, submitLabel, onSubmit, onCancel, busy }) {
  const fid = useId()
  const [name, setName] = useState(initial?.name || '')
  const [slug, setSlug] = useState(initial?.slug || '')
  const [slugTouched, setSlugTouched] = useState(Boolean(initial?.slug))
  const [category, setCategory] = useState(initial?.category || 'Rejareja')
  const [currency, setCurrency] = useState(initial?.currency || 'TZS')
  const [phone, setPhone] = useState(initial?.phone || '')
  const [location, setLocation] = useState(initial?.location || '')
  const [description, setDescription] = useState(initial?.description || '')
  const [status, setStatus] = useState(initial?.status || 'active')

  useEffect(() => {
    if (!slugTouched && name.trim().length >= 2) {
      setSlug(slugifyBusinessName(name))
    }
  }, [name, slugTouched])

  const handleSubmit = (e) => {
    e.preventDefault()
    onSubmit({ name, slug, category, currency, phone, location, description, status })
  }

  return (
    <form className="psh-biz__form" onSubmit={handleSubmit}>
      <div className="psh-biz__form-grid">
        <div className="psh-biz__field">
          <label className="psh-biz__label" htmlFor={`${fid}-name`}>Jina la biashara *</label>
          <input
            id={`${fid}-name`}
            className="psh-biz__input"
            value={name}
            onChange={(e) => setName(e.target.value)}
            required
            minLength={2}
            maxLength={100}
            placeholder="Mf. Mama Amina Duka"
          />
        </div>
        <div className="psh-biz__field">
          <label className="psh-biz__label" htmlFor={`${fid}-slug`}>Jina fupi (slug) *</label>
          <input
            id={`${fid}-slug`}
            className="psh-biz__input"
            value={slug}
            onChange={(e) => { setSlugTouched(true); setSlug(e.target.value.toLowerCase()) }}
            required
            minLength={3}
            maxLength={60}
            placeholder="mama-amina-duka"
          />
        </div>
        <div className="psh-biz__field">
          <label className="psh-biz__label" htmlFor={`${fid}-cat`}>Kategoria</label>
          <select id={`${fid}-cat`} className="psh-biz__input" value={category} onChange={(e) => setCategory(e.target.value)}>
            {BUSINESS_CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
          </select>
        </div>
        <div className="psh-biz__field">
          <label className="psh-biz__label" htmlFor={`${fid}-cur`}>Sarafu</label>
          <select id={`${fid}-cur`} className="psh-biz__input" value={currency} onChange={(e) => setCurrency(e.target.value)}>
            {CURRENCIES.map((c) => <option key={c} value={c}>{c}</option>)}
          </select>
        </div>
        <div className="psh-biz__field">
          <label className="psh-biz__label" htmlFor={`${fid}-phone`}>Namba ya simu</label>
          <input id={`${fid}-phone`} className="psh-biz__input" value={phone} onChange={(e) => setPhone(e.target.value)} maxLength={32} placeholder="+255 7XX XXX XXX" />
        </div>
        <div className="psh-biz__field">
          <label className="psh-biz__label" htmlFor={`${fid}-loc`}>Eneo</label>
          <input id={`${fid}-loc`} className="psh-biz__input" value={location} onChange={(e) => setLocation(e.target.value)} maxLength={120} placeholder="Dar es Salaam" />
        </div>
        {initial ? (
          <div className="psh-biz__field">
            <label className="psh-biz__label" htmlFor={`${fid}-status`}>Hali ya duka</label>
            <select id={`${fid}-status`} className="psh-biz__input" value={status} onChange={(e) => setStatus(e.target.value)}>
              <option value="active">Wazi (inaonekana Sokoni)</option>
              <option value="paused">Imesimamishwa (imefichwa)</option>
            </select>
          </div>
        ) : null}
        <div className="psh-biz__field psh-biz__field--full">
          <label className="psh-biz__label" htmlFor={`${fid}-desc`}>Maelezo mafupi</label>
          <textarea id={`${fid}-desc`} className="psh-biz__textarea" value={description} onChange={(e) => setDescription(e.target.value)} maxLength={600} placeholder="Unauza nini au unatoa huduma zipi?" />
        </div>
      </div>
      <div className="psh-biz__actions">
        <button type="submit" className="psh-btn psh-btn--primary" disabled={busy}>
          <IconCheck size={16} aria-hidden="true" /> {busy ? 'Inahifadhi…' : submitLabel}
        </button>
        {onCancel ? (
          <button type="button" className="psh-btn" onClick={onCancel} disabled={busy}>Ghairi</button>
        ) : null}
      </div>
    </form>
  )
}

function ProductForm({ initial, currency, onSubmit, onCancel, busy }) {
  const fid = useId()
  const [title, setTitle] = useState(initial?.title || '')
  const [kind, setKind] = useState(initial?.kind || 'product')
  const [category, setCategory] = useState(initial?.category || 'Jumla')
  const [sku, setSku] = useState(initial?.sku || '')
  const [priceTzs, setPriceTzs] = useState(initial ? String(initial.priceTzs) : '')
  const [stockQty, setStockQty] = useState(initial ? String(initial.stockQty) : '10')
  const [lowStockThreshold, setLowStockThreshold] = useState(initial ? String(initial.lowStockThreshold) : '5')
  const [description, setDescription] = useState(initial?.description || '')
  const [isActive, setIsActive] = useState(initial ? initial.isActive !== false : true)

  const handleSubmit = (e) => {
    e.preventDefault()
    onSubmit({
      title,
      kind,
      category,
      sku,
      priceTzs: Number(priceTzs),
      stockQty: kind === 'service' ? 0 : Number(stockQty),
      lowStockThreshold: kind === 'service' ? 0 : Number(lowStockThreshold),
      description,
      isActive,
    })
  }

  return (
    <form className="psh-biz__form" onSubmit={handleSubmit}>
      <h3 className="psh-biz__card-title">{initial ? 'Hariri bidhaa/huduma' : 'Ongeza bidhaa au huduma mpya'}</h3>
      <div className="psh-biz__form-grid">
        <div className="psh-biz__field">
          <label className="psh-biz__label" htmlFor={`${fid}-title`}>Jina *</label>
          <input id={`${fid}-title`} className="psh-biz__input" value={title} onChange={(e) => setTitle(e.target.value)} required minLength={2} maxLength={120} />
        </div>
        <div className="psh-biz__field">
          <label className="psh-biz__label" htmlFor={`${fid}-kind`}>Aina</label>
          <select id={`${fid}-kind`} className="psh-biz__input" value={kind} onChange={(e) => setKind(e.target.value)}>
            <option value="product">Bidhaa (yenye hifadhi/stock)</option>
            <option value="service">Huduma</option>
          </select>
        </div>
        <div className="psh-biz__field">
          <label className="psh-biz__label" htmlFor={`${fid}-price`}>Bei ({currency}) *</label>
          <input id={`${fid}-price`} type="number" min={0} step={1} className="psh-biz__input" value={priceTzs} onChange={(e) => setPriceTzs(e.target.value)} required />
        </div>
        <div className="psh-biz__field">
          <label className="psh-biz__label" htmlFor={`${fid}-cat`}>Kategoria</label>
          <input id={`${fid}-cat`} className="psh-biz__input" value={category} onChange={(e) => setCategory(e.target.value)} maxLength={50} />
        </div>
        {kind === 'product' ? (
          <>
            <div className="psh-biz__field">
              <label className="psh-biz__label" htmlFor={`${fid}-stock`}>Idadi kwenye hifadhi</label>
              <input id={`${fid}-stock`} type="number" min={0} step={1} className="psh-biz__input" value={stockQty} onChange={(e) => setStockQty(e.target.value)} />
            </div>
            <div className="psh-biz__field">
              <label className="psh-biz__label" htmlFor={`${fid}-low`}>Kikomo cha tahadhari (low stock)</label>
              <input id={`${fid}-low`} type="number" min={0} step={1} className="psh-biz__input" value={lowStockThreshold} onChange={(e) => setLowStockThreshold(e.target.value)} />
            </div>
          </>
        ) : null}
        <div className="psh-biz__field">
          <label className="psh-biz__label" htmlFor={`${fid}-sku`}>SKU / Msimbo (hiari)</label>
          <input id={`${fid}-sku`} className="psh-biz__input" value={sku} onChange={(e) => setSku(e.target.value)} maxLength={40} />
        </div>
        <div className="psh-biz__field">
          <label className="psh-biz__label" htmlFor={`${fid}-active`}>Hali</label>
          <select id={`${fid}-active`} className="psh-biz__input" value={isActive ? '1' : '0'} onChange={(e) => setIsActive(e.target.value === '1')}>
            <option value="1">Inauzwa (inapatikana)</option>
            <option value="0">Imefichwa</option>
          </select>
        </div>
        <div className="psh-biz__field psh-biz__field--full">
          <label className="psh-biz__label" htmlFor={`${fid}-desc`}>Maelezo</label>
          <textarea id={`${fid}-desc`} className="psh-biz__textarea" value={description} onChange={(e) => setDescription(e.target.value)} maxLength={600} />
        </div>
      </div>
      <div className="psh-biz__actions">
        <button type="submit" className="psh-btn psh-btn--primary" disabled={busy}>
          <IconCheck size={16} aria-hidden="true" /> {busy ? 'Inahifadhi…' : initial ? 'Hifadhi mabadiliko' : 'Ongeza bidhaa'}
        </button>
        <button type="button" className="psh-btn" onClick={onCancel} disabled={busy}>Ghairi</button>
      </div>
    </form>
  )
}

function ManualOrderForm({ products, currency, onSubmit, onCancel, busy }) {
  const fid = useId()
  const [customerName, setCustomerName] = useState('')
  const [customerPhone, setCustomerPhone] = useState('')
  const [deliveryAddress, setDeliveryAddress] = useState('')
  const [notes, setNotes] = useState('')
  const [selected, setSelected] = useState({})

  const activeProducts = products.filter((p) => p.isActive !== false && (p.kind === 'service' || p.stockQty > 0))
  const items = Object.entries(selected)
    .filter(([, qty]) => qty > 0)
    .map(([productId, quantity]) => ({ productId, quantity }))
  const estTotal = items.reduce((sum, it) => {
    const p = products.find((x) => x.id === it.productId)
    return sum + (p ? p.priceTzs * it.quantity : 0)
  }, 0)

  const handleSubmit = (e) => {
    e.preventDefault()
    onSubmit({ items, customerName, customerPhone, deliveryAddress, notes })
  }

  return (
    <form className="psh-biz__form" onSubmit={handleSubmit}>
      <h3 className="psh-biz__card-title">Rekodi oda mpya</h3>
      {activeProducts.length === 0 ? (
        <p className="psh-biz__desc">Hakuna bidhaa yenye hifadhi au huduma hai. Ongeza bidhaa kwanza.</p>
      ) : (
        <div className="psh-biz__grid">
          {activeProducts.map((p) => {
            const qty = selected[p.id] || 0
            return (
              <div key={p.id} className="psh-biz__card">
                <div className="psh-biz__card-head">
                  <div>
                    <div className="psh-biz__card-title">{p.title}</div>
                    <div className="psh-biz__card-meta">
                      <span>{formatMoney(p.priceTzs, currency)}</span>
                      {p.kind === 'product' ? <span>Hifadhi: {p.stockQty}</span> : <span>Huduma</span>}
                    </div>
                  </div>
                  <div className="psh-biz__stock">
                    <button
                      type="button"
                      className="psh-biz__qty-btn"
                      aria-label={`Punguza ${p.title}`}
                      disabled={qty <= 0}
                      onClick={() => setSelected((s) => ({ ...s, [p.id]: Math.max(0, (s[p.id] || 0) - 1) }))}
                    >−</button>
                    <span className="psh-biz__qty-val">{qty}</span>
                    <button
                      type="button"
                      className="psh-biz__qty-btn"
                      aria-label={`Ongeza ${p.title}`}
                      disabled={p.kind === 'product' && qty >= p.stockQty}
                      onClick={() => setSelected((s) => ({ ...s, [p.id]: (s[p.id] || 0) + 1 }))}
                    >+</button>
                  </div>
                </div>
              </div>
            )
          })}
        </div>
      )}
      <div className="psh-biz__form-grid">
        <div className="psh-biz__field">
          <label className="psh-biz__label" htmlFor={`${fid}-cn`}>Jina la mteja *</label>
          <input id={`${fid}-cn`} className="psh-biz__input" value={customerName} onChange={(e) => setCustomerName(e.target.value)} required />
        </div>
        <div className="psh-biz__field">
          <label className="psh-biz__label" htmlFor={`${fid}-cp`}>Simu ya mteja</label>
          <input id={`${fid}-cp`} className="psh-biz__input" value={customerPhone} onChange={(e) => setCustomerPhone(e.target.value)} />
        </div>
        <div className="psh-biz__field">
          <label className="psh-biz__label" htmlFor={`${fid}-ca`}>Anuani ya kufikisha</label>
          <input id={`${fid}-ca`} className="psh-biz__input" value={deliveryAddress} onChange={(e) => setDeliveryAddress(e.target.value)} />
        </div>
        <div className="psh-biz__field">
          <label className="psh-biz__label" htmlFor={`${fid}-no`}>Maelezo</label>
          <input id={`${fid}-no`} className="psh-biz__input" value={notes} onChange={(e) => setNotes(e.target.value)} />
        </div>
      </div>
      <div className="psh-biz__card-foot">
        <strong className="psh-biz__price">Jumla: {formatMoney(estTotal, currency)}</strong>
        <div className="psh-biz__actions">
          <button type="submit" className="psh-btn psh-btn--primary" disabled={busy || items.length === 0}>
            {busy ? 'Inatuma…' : 'Thibitisha oda'}
          </button>
          <button type="button" className="psh-btn" onClick={onCancel} disabled={busy}>Ghairi</button>
        </div>
      </div>
    </form>
  )
}

export default function Business({ onToast, onOpenSpaces, onCreateChannel }) {
  const [surface, setSurface] = useState('seller') // 'seller' | 'market'
  const [sellerTab, setSellerTab] = useState('products')
  const [marketView, setMarketView] = useState('browse') // 'browse' | 'myOrders'

  const [myBusinesses, setMyBusinesses] = useState([])
  const [activeBizId, setActiveBizId] = useState(null)
  const [creatingBiz, setCreatingBiz] = useState(false)

  const [products, setProducts] = useState([])
  const [orders, setOrders] = useState([])
  const [customers, setCustomers] = useState([])
  const [campaigns, setCampaigns] = useState([])
  const [tasks, setTasks] = useState([])

  const [publicBusinesses, setPublicBusinesses] = useState([])
  const [marketQuery, setMarketQuery] = useState('')
  const [marketCategory, setMarketCategory] = useState('Zote')
  const [selectedStore, setSelectedStore] = useState(null)
  const [storeProducts, setStoreProducts] = useState([])
  const [cart, setCart] = useState({})
  const [buyerCheckout, setBuyerCheckout] = useState({ name: '', phone: '', address: '', notes: '' })
  const [myOrders, setMyOrders] = useState([])

  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)

  const [productQuery, setProductQuery] = useState('')
  const [productFilter, setProductFilter] = useState('all')
  const [editingProduct, setEditingProduct] = useState(null)
  const [showProductForm, setShowProductForm] = useState(false)
  const [orderFilter, setOrderFilter] = useState('all')
  const [showOrderForm, setShowOrderForm] = useState(false)
  const [customerQuery, setCustomerQuery] = useState('')
  const [custDraft, setCustDraft] = useState(null)
  const [campDraft, setCampDraft] = useState(null)
  const [taskDraft, setTaskDraft] = useState({ title: '', priority: 'medium', dueDate: '' })

  const activeBiz = useMemo(
    () => myBusinesses.find((b) => b.id === activeBizId) || myBusinesses[0] || null,
    [myBusinesses, activeBizId],
  )

  const loadWorkspace = useCallback(async (bizId) => {
    if (!bizId) {
      setProducts([]); setOrders([]); setCustomers([]); setCampaigns([]); setTasks([])
      return
    }
    const [p, o, c, ca, t] = await Promise.all([
      businessService.listProducts(bizId),
      businessService.listOrders(bizId),
      businessService.listCustomers(bizId),
      businessService.listCampaigns(bizId),
      businessService.listTasks(bizId),
    ])
    setProducts(p); setOrders(o); setCustomers(c); setCampaigns(ca); setTasks(t)
  }, [])

  const loadInitial = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      const [mine, pub] = await Promise.all([
        businessService.listMyBusinesses(),
        businessService.listPublicBusinesses(),
      ])
      setMyBusinesses(mine)
      setPublicBusinesses(pub)
      const chosen = mine.find((b) => b.id === activeBizId) || mine[0] || null
      setActiveBizId(chosen?.id || null)
      if (chosen) await loadWorkspace(chosen.id)
    } catch (err) {
      setError(errMsg(err, 'Imeshindwa kupakia moduli ya Business.'))
    } finally {
      setLoading(false)
    }
  }, [activeBizId, loadWorkspace])

  useEffect(() => {
    loadInitial()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // Realtime subscription for incoming orders on active business (live mode)
  useEffect(() => {
    if (!activeBiz?.id || surface !== 'seller') return undefined
    let active = true
    let unsub = null
    Promise.resolve(businessService.subscribeOrders(activeBiz.id, () => {
      if (active) loadWorkspace(activeBiz.id).catch(() => {})
    })).then((fn) => {
      if (active) unsub = fn
      else fn?.()
    }).catch(() => {})
    return () => {
      active = false
      unsub?.()
    }
  }, [activeBiz?.id, surface, loadWorkspace])

  const switchBusiness = async (id) => {
    setActiveBizId(id)
    setShowProductForm(false); setEditingProduct(null); setShowOrderForm(false)
    setError(null)
    try {
      await loadWorkspace(id)
    } catch (err) {
      setError(errMsg(err, 'Imeshindwa kupakia data ya biashara.'))
    }
  }

  const runAction = async (fn, successToast) => {
    setBusy(true)
    setError(null)
    try {
      const res = await fn()
      if (successToast) onToast?.(successToast)
      return res
    } catch (err) {
      const msg = errMsg(err, 'Kitendo kimeshindwa.')
      setError(msg)
      onToast?.(msg)
      return null
    } finally {
      setBusy(false)
    }
  }

  const stats = useMemo(
    () => computeDashboardStats({ products, orders, customers, tasks }),
    [products, orders, customers, tasks],
  )

  const filteredProducts = useMemo(() => {
    const q = productQuery.trim().toLowerCase()
    return products.filter((p) => {
      if (productFilter === 'product' && p.kind !== 'product') return false
      if (productFilter === 'service' && p.kind !== 'service') return false
      if (productFilter === 'low' && !isLowStock(p)) return false
      if (!q) return true
      return p.title.toLowerCase().includes(q) || p.sku.toLowerCase().includes(q) || p.category.toLowerCase().includes(q)
    })
  }, [products, productQuery, productFilter])

  const filteredOrders = useMemo(
    () => orders.filter((o) => orderFilter === 'all' || o.status === orderFilter),
    [orders, orderFilter],
  )

  const filteredCustomers = useMemo(() => {
    const q = customerQuery.trim().toLowerCase()
    return customers.filter((c) => !q || c.fullName.toLowerCase().includes(q) || c.phone.toLowerCase().includes(q))
  }, [customers, customerQuery])

  const refreshMarket = async (q = marketQuery, cat = marketCategory) => {
    setError(null)
    try {
      setPublicBusinesses(await businessService.listPublicBusinesses({ query: q, category: cat }))
    } catch (err) {
      setError(errMsg(err, 'Imeshindwa kupakia orodha ya biashara.'))
    }
  }

  const openStore = async (biz) => {
    setSelectedStore(biz)
    setCart({})
    setError(null)
    try {
      setStoreProducts((await businessService.listProducts(biz.id)).filter((p) => p.isActive !== false))
    } catch (err) {
      setError(errMsg(err, 'Imeshindwa kupakia bidhaa za duka.'))
    }
  }

  const loadBuyerOrders = async () => {
    setError(null)
    try {
      setMyOrders(await businessService.listMyOrders())
    } catch (err) {
      setError(errMsg(err, 'Imeshindwa kupakia maagizo yako.'))
    }
  }

  const cartItems = Object.entries(cart)
    .filter(([, qty]) => qty > 0)
    .map(([productId, quantity]) => ({ productId, quantity }))
  const cartTotal = cartItems.reduce((sum, it) => {
    const p = storeProducts.find((x) => x.id === it.productId)
    return sum + (p ? p.priceTzs * it.quantity : 0)
  }, 0)

  const currency = activeBiz?.currency || 'TZS'

  return (
    <div className="psh-col psh-col--page psh-biz">
      <header className="psh-biz__head">
        <div className="psh-biz__head-left">
          <span className="psh-biz__badge" aria-hidden="true">
            <IconBusiness size={24} />
          </span>
          <div>
            <h1 className="psh-biz__title">Business</h1>
            <p className="psh-biz__sub">Simamia bidhaa, hifadhi, oda, wateja au nunua kutoka kwa wauzaji wa PasiHai.</p>
          </div>
        </div>
        <div className="psh-biz__mode" role="tablist" aria-label="Eneo la Business">
          <button
            type="button"
            role="tab"
            aria-selected={surface === 'seller'}
            className={`psh-biz__mode-btn ${surface === 'seller' ? 'is-active' : ''}`}
            onClick={() => setSurface('seller')}
          >
            <IconStorefront size={16} aria-hidden="true" /> Biashara Yangu
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={surface === 'market'}
            className={`psh-biz__mode-btn ${surface === 'market' ? 'is-active' : ''}`}
            onClick={() => {
              setSurface('market')
              refreshMarket()
              if (marketView === 'myOrders') loadBuyerOrders()
            }}
          >
            <IconTag size={16} aria-hidden="true" /> Soko
          </button>
        </div>
      </header>

      {!isSupabaseLive ? (
        <aside className="psh-biz__banner psh-biz__banner--info" role="note">
          <span>
            <IconInfo size={16} aria-hidden="true" style={{ verticalAlign: 'text-bottom', marginRight: 6 }} />
            <strong>Hali ya Demo (local):</strong> Mabadiliko yako yanahifadhiwa kwenye kifaa hiki pekee. Unganisha Supabase live (<code>migration 082_business_module.sql</code>) kwa usawazishaji wa wateja wengi.
          </span>
        </aside>
      ) : null}

      {error ? (
        <div className="psh-biz__banner psh-biz__banner--error" role="alert">
          <span>{error}</span>
          <button type="button" className="psh-btn psh-btn--sm" onClick={loadInitial}>
            <IconRefresh size={14} aria-hidden="true" /> Jaribu tena
          </button>
        </div>
      ) : null}

      {loading ? (
        <div className="psh-biz__empty">
          <p>Inapakia moduli ya Business…</p>
        </div>
      ) : surface === 'seller' ? (
        <>
          {creatingBiz || !activeBiz ? (
            <section className="psh-biz__card" aria-label="Fungua biashara mpya">
              <h2 className="psh-biz__card-title">Fungua duka au biashara yako</h2>
              <p className="psh-biz__desc">Weka maelezo ya msingi ili kuanza kuorodhesha bidhaa, kufuatilia hifadhi (stock), na kupokea oda.</p>
              <BusinessForm
                submitLabel="Fungua biashara"
                busy={busy}
                onCancel={activeBiz ? () => setCreatingBiz(false) : undefined}
                onSubmit={(input) => runAction(async () => {
                  const created = await businessService.createBusiness(input)
                  const next = [created, ...myBusinesses]
                  setMyBusinesses(next)
                  setActiveBizId(created.id)
                  setCreatingBiz(false)
                  await loadWorkspace(created.id)
                  refreshMarket()
                }, `Biashara "${input.name}" imeundwa.`)}
              />
            </section>
          ) : (
            <>
              <section className="psh-biz__switcher" aria-label="Chagua biashara">
                <div className="psh-biz__switcher-meta">
                  <label className="u-sr" htmlFor="psh-biz-select">Biashara hai</label>
                  <select
                    id="psh-biz-select"
                    className="psh-biz__select"
                    value={activeBiz.id}
                    onChange={(e) => switchBusiness(e.target.value)}
                  >
                    {myBusinesses.map((b) => (
                      <option key={b.id} value={b.id}>{b.name}</option>
                    ))}
                  </select>
                  <Chip tone={activeBiz.status === 'active' ? 'green' : 'gold'}>
                    {activeBiz.status === 'active' ? 'Wazi' : 'Imesimamishwa'}
                  </Chip>
                  <Chip tone="muted">{activeBiz.category}</Chip>
                </div>
                <div className="psh-biz__actions">
                  <button type="button" className="psh-btn psh-btn--sm" onClick={() => switchBusiness(activeBiz.id)} disabled={busy}>
                    <IconRefresh size={14} aria-hidden="true" /> Sasisha
                  </button>
                  <button type="button" className="psh-btn psh-btn--sm psh-btn--primary" onClick={() => setCreatingBiz(true)}>
                    <IconPlus size={14} aria-hidden="true" /> Biashara mpya
                  </button>
                </div>
              </section>

              <section className="psh-biz__kpis" aria-label="Muhtasari wa biashara">
                <div className="psh-biz__kpi">
                  <span className="psh-biz__kpi-label">Bidhaa hai</span>
                  <span className="psh-biz__kpi-val">{stats.activeProducts}</span>
                </div>
                <div className={`psh-biz__kpi ${stats.lowStockCount > 0 ? 'psh-biz__kpi--warn' : ''}`}>
                  <span className="psh-biz__kpi-label">Hifadhi ndogo</span>
                  <span className="psh-biz__kpi-val">{stats.lowStockCount}</span>
                </div>
                <div className="psh-biz__kpi">
                  <span className="psh-biz__kpi-label">Oda wazi</span>
                  <span className="psh-biz__kpi-val">{stats.pendingOrders}</span>
                </div>
                <div className="psh-biz__kpi">
                  <span className="psh-biz__kpi-label">Mauzo jumla</span>
                  <span className="psh-biz__kpi-val">{formatMoney(stats.revenueTzs, currency)}</span>
                </div>
              </section>

              <div className="psh-biz__tabs" role="tablist" aria-label="Sehemu za usimamizi wa biashara">
                {SELLER_TABS.map(({ id, label, Icon }) => (
                  <button
                    key={id}
                    type="button"
                    role="tab"
                    aria-selected={sellerTab === id}
                    className="psh-biz__tab"
                    onClick={() => setSellerTab(id)}
                  >
                    <Icon size={16} aria-hidden="true" /> {label}
                  </button>
                ))}
              </div>

              {sellerTab === 'products' ? (
                <section className="psh-biz" aria-label="Bidhaa na huduma">
                  <div className="psh-biz__toolbar">
                    <input
                      type="search"
                      className="psh-biz__search"
                      aria-label="Tafuta bidhaa"
                      placeholder="Tafuta kwa jina, SKU au kategoria…"
                      value={productQuery}
                      onChange={(e) => setProductQuery(e.target.value)}
                    />
                    <div className="psh-biz__filters">
                      {[
                        ['all', 'Zote'],
                        ['product', 'Bidhaa'],
                        ['service', 'Huduma'],
                        ['low', `Hifadhi ndogo (${stats.lowStockCount})`],
                      ].map(([k, lbl]) => (
                        <button
                          key={k}
                          type="button"
                          className={`psh-btn psh-btn--sm ${productFilter === k ? 'psh-btn--primary' : ''}`}
                          onClick={() => setProductFilter(k)}
                        >{lbl}</button>
                      ))}
                      <button
                        type="button"
                        className="psh-btn psh-btn--primary"
                        onClick={() => { setEditingProduct(null); setShowProductForm((v) => !v) }}
                      >
                        <IconPlus size={16} aria-hidden="true" /> Ongeza bidhaa
                      </button>
                    </div>
                  </div>

                  {showProductForm ? (
                    <ProductForm
                      initial={editingProduct}
                      currency={currency}
                      busy={busy}
                      onCancel={() => { setShowProductForm(false); setEditingProduct(null) }}
                      onSubmit={(input) => runAction(async () => {
                        if (editingProduct) {
                          await businessService.updateProduct(editingProduct.id, input)
                        } else {
                          await businessService.createProduct(activeBiz.id, input)
                        }
                        setShowProductForm(false)
                        setEditingProduct(null)
                        await loadWorkspace(activeBiz.id)
                      }, editingProduct ? 'Bidhaa imesasishwa.' : 'Bidhaa imeongezwa.')}
                    />
                  ) : null}

                  {filteredProducts.length === 0 ? (
                    <div className="psh-biz__empty">
                      <p>Hakuna bidhaa zinazolingana bado.</p>
                      <button type="button" className="psh-btn psh-btn--primary" onClick={() => setShowProductForm(true)}>
                        <IconPlus size={16} aria-hidden="true" /> Ongeza bidhaa ya kwanza
                      </button>
                    </div>
                  ) : (
                    <div className="psh-biz__grid">
                      {filteredProducts.map((p) => {
                        const low = isLowStock(p)
                        return (
                          <article key={p.id} className="psh-biz__card">
                            <div className="psh-biz__card-head">
                              <div>
                                <h3 className="psh-biz__card-title">{p.title}</h3>
                                <div className="psh-biz__card-meta">
                                  <span>{p.kind === 'service' ? 'Huduma' : 'Bidhaa'}</span>
                                  <span>· {p.category}</span>
                                  {p.sku ? <span>· SKU: {p.sku}</span> : null}
                                  {!p.isActive ? <Chip tone="muted">Imefichwa</Chip> : null}
                                  {low ? <span className="psh-biz__pill-err">Hifadhi ndogo</span> : null}
                                </div>
                              </div>
                              <span className="psh-biz__price">{formatMoney(p.priceTzs, currency)}</span>
                            </div>
                            {p.description ? <p className="psh-biz__desc">{p.description}</p> : null}
                            <div className="psh-biz__card-foot">
                              {p.kind === 'product' ? (
                                <div className="psh-biz__stock" aria-label={`Hifadhi ya ${p.title}`}>
                                  <button
                                    type="button"
                                    className="psh-biz__qty-btn"
                                    aria-label={`Punguza hifadhi ya ${p.title}`}
                                    disabled={busy || p.stockQty <= 0}
                                    onClick={() => runAction(async () => {
                                      await businessService.adjustStock(p.id, -1, 'manual')
                                      await loadWorkspace(activeBiz.id)
                                    })}
                                  >−1</button>
                                  <span className="psh-biz__qty-val">{p.stockQty} pcs</span>
                                  <button
                                    type="button"
                                    className="psh-biz__qty-btn"
                                    aria-label={`Ongeza hifadhi ya ${p.title}`}
                                    disabled={busy}
                                    onClick={() => runAction(async () => {
                                      await businessService.adjustStock(p.id, 1, 'manual')
                                      await loadWorkspace(activeBiz.id)
                                    })}
                                  >+1</button>
                                  <button
                                    type="button"
                                    className="psh-biz__qty-btn"
                                    aria-label={`Ongeza 10 kwenye hifadhi ya ${p.title}`}
                                    disabled={busy}
                                    onClick={() => runAction(async () => {
                                      await businessService.adjustStock(p.id, 10, 'restock')
                                      await loadWorkspace(activeBiz.id)
                                    })}
                                  >+10</button>
                                </div>
                              ) : (
                                <Chip tone="blue">Huduma (haina stock)</Chip>
                              )}
                              <div className="psh-biz__actions">
                                <button
                                  type="button"
                                  className="psh-btn psh-btn--sm"
                                  onClick={() => { setEditingProduct(p); setShowProductForm(true) }}
                                >Hariri</button>
                                <button
                                  type="button"
                                  className="psh-btn psh-btn--sm"
                                  disabled={busy}
                                  onClick={() => runAction(async () => {
                                    await businessService.deleteProduct(p.id)
                                    await loadWorkspace(activeBiz.id)
                                  }, 'Bidhaa imeondolewa.')}
                                >Futa</button>
                              </div>
                            </div>
                          </article>
                        )
                      })}
                    </div>
                  )}
                </section>
              ) : null}

              {sellerTab === 'orders' ? (
                <section className="psh-biz" aria-label="Oda na maombi">
                  <div className="psh-biz__toolbar">
                    <div className="psh-biz__filters">
                      {[['all', 'Zote'], ...Object.entries(ORDER_STATUS_META).map(([k, m]) => [k, m.label])].map(([k, lbl]) => (
                        <button
                          key={k}
                          type="button"
                          className={`psh-btn psh-btn--sm ${orderFilter === k ? 'psh-btn--primary' : ''}`}
                          onClick={() => setOrderFilter(k)}
                        >{lbl}</button>
                      ))}
                    </div>
                    <button type="button" className="psh-btn psh-btn--primary" onClick={() => setShowOrderForm((v) => !v)}>
                      <IconPlus size={16} aria-hidden="true" /> Oda mpya
                    </button>
                  </div>

                  {showOrderForm ? (
                    <ManualOrderForm
                      products={products}
                      currency={currency}
                      busy={busy}
                      onCancel={() => setShowOrderForm(false)}
                      onSubmit={(payload) => runAction(async () => {
                        const created = await businessService.placeOrder({ businessId: activeBiz.id, ...payload })
                        setShowOrderForm(false)
                        await loadWorkspace(activeBiz.id)
                        onToast?.(`Oda ${created.orderNumber} imesajiliwa.`)
                      })}
                    />
                  ) : null}

                  {filteredOrders.length === 0 ? (
                    <div className="psh-biz__empty">
                      <p>Hakuna oda katika kichujio hiki bado.</p>
                    </div>
                  ) : (
                    <div className="psh-biz__grid">
                      {filteredOrders.map((o) => {
                        const meta = ORDER_STATUS_META[o.status] || { label: o.status, tone: 'muted', next: [] }
                        return (
                          <article key={o.id} className="psh-biz__card">
                            <div className="psh-biz__card-head">
                              <div>
                                <h3 className="psh-biz__card-title">{o.orderNumber}</h3>
                                <div className="psh-biz__card-meta">
                                  <span>{o.customerName}</span>
                                  {o.customerPhone ? <span>· {o.customerPhone}</span> : null}
                                  {o.deliveryAddress ? <span>· {o.deliveryAddress}</span> : null}
                                </div>
                              </div>
                              <Chip tone={meta.tone}>{meta.label}</Chip>
                            </div>
                            <ul className="psh-biz__items-list">
                              {(o.items || []).map((it) => (
                                <li key={it.id}>
                                  <span>{it.quantity}× {it.title}</span>
                                  <span>{formatMoney(it.lineTotalTzs, o.currency)}</span>
                                </li>
                              ))}
                            </ul>
                            {o.notes ? <p className="psh-biz__desc">Maoni: {o.notes}</p> : null}
                            <div className="psh-biz__card-foot">
                              <strong className="psh-biz__price">{formatMoney(o.totalTzs, o.currency)}</strong>
                              <div className="psh-biz__actions">
                                {meta.next.map((nextStatus) => (
                                  <button
                                    key={nextStatus}
                                    type="button"
                                    className={`psh-btn psh-btn--sm ${nextStatus === 'cancelled' ? '' : 'psh-btn--primary'}`}
                                    disabled={busy}
                                    onClick={() => runAction(async () => {
                                      await businessService.updateOrderStatus(o.id, nextStatus)
                                      await loadWorkspace(activeBiz.id)
                                    }, nextStatus === 'cancelled' ? 'Oda imeghairiwa na hifadhi imerudishwa.' : `Hali ya oda: ${ORDER_STATUS_META[nextStatus].label}`)}
                                  >
                                    {nextStatus === 'cancelled' ? 'Ghairi oda' : ORDER_STATUS_META[nextStatus].label}
                                  </button>
                                ))}
                              </div>
                            </div>
                          </article>
                        )
                      })}
                    </div>
                  )}
                </section>
              ) : null}

              {sellerTab === 'customers' ? (
                <section className="psh-biz" aria-label="Wateja">
                  <div className="psh-biz__toolbar">
                    <input
                      type="search"
                      className="psh-biz__search"
                      aria-label="Tafuta mteja"
                      placeholder="Tafuta mteja kwa jina au simu…"
                      value={customerQuery}
                      onChange={(e) => setCustomerQuery(e.target.value)}
                    />
                    <button
                      type="button"
                      className="psh-btn psh-btn--primary"
                      onClick={() => setCustDraft({ fullName: '', phone: '', email: '', notes: '' })}
                    >
                      <IconPlus size={16} aria-hidden="true" /> Ongeza mteja
                    </button>
                  </div>

                  {custDraft ? (
                    <form
                      className="psh-biz__form"
                      onSubmit={(e) => {
                        e.preventDefault()
                        runAction(async () => {
                          if (custDraft.id) await businessService.updateCustomer(custDraft.id, custDraft)
                          else await businessService.createCustomer(activeBiz.id, custDraft)
                          setCustDraft(null)
                          await loadWorkspace(activeBiz.id)
                        }, 'Taarifa za mteja zimehifadhiwa.')
                      }}
                    >
                      <div className="psh-biz__form-grid">
                        <div className="psh-biz__field">
                          <label className="psh-biz__label" htmlFor="cust-name">Jina kamili *</label>
                          <input id="cust-name" className="psh-biz__input" required value={custDraft.fullName} onChange={(e) => setCustDraft({ ...custDraft, fullName: e.target.value })} />
                        </div>
                        <div className="psh-biz__field">
                          <label className="psh-biz__label" htmlFor="cust-phone">Simu</label>
                          <input id="cust-phone" className="psh-biz__input" value={custDraft.phone} onChange={(e) => setCustDraft({ ...custDraft, phone: e.target.value })} />
                        </div>
                        <div className="psh-biz__field">
                          <label className="psh-biz__label" htmlFor="cust-email">Barua pepe</label>
                          <input id="cust-email" type="email" className="psh-biz__input" value={custDraft.email} onChange={(e) => setCustDraft({ ...custDraft, email: e.target.value })} />
                        </div>
                        <div className="psh-biz__field">
                          <label className="psh-biz__label" htmlFor="cust-notes">Maelezo</label>
                          <input id="cust-notes" className="psh-biz__input" value={custDraft.notes} onChange={(e) => setCustDraft({ ...custDraft, notes: e.target.value })} />
                        </div>
                      </div>
                      <div className="psh-biz__actions">
                        <button type="submit" className="psh-btn psh-btn--primary" disabled={busy}>Hifadhi</button>
                        <button type="button" className="psh-btn" onClick={() => setCustDraft(null)}>Ghairi</button>
                      </div>
                    </form>
                  ) : null}

                  {filteredCustomers.length === 0 ? (
                    <div className="psh-biz__empty"><p>Hakuna wateja bado. Wataongezeka kiotomatiki wanapoweka oda.</p></div>
                  ) : (
                    <div className="psh-biz__grid">
                      {filteredCustomers.map((c) => (
                        <article key={c.id} className="psh-biz__card">
                          <div className="psh-biz__card-head">
                            <div>
                              <h3 className="psh-biz__card-title">{c.fullName}</h3>
                              <div className="psh-biz__card-meta">
                                {c.phone ? <span><IconPhone size={12} aria-hidden="true" /> {c.phone}</span> : null}
                                {c.email ? <span>{c.email}</span> : null}
                              </div>
                            </div>
                            <Chip tone="green">{c.totalOrders} oda</Chip>
                          </div>
                          {c.notes ? <p className="psh-biz__desc">{c.notes}</p> : null}
                          <div className="psh-biz__card-foot">
                            <strong className="psh-biz__price">{formatMoney(c.totalSpentTzs, currency)}</strong>
                            <div className="psh-biz__actions">
                              <button type="button" className="psh-btn psh-btn--sm" onClick={() => setCustDraft({ ...c })}>Hariri</button>
                              <button
                                type="button"
                                className="psh-btn psh-btn--sm"
                                disabled={busy}
                                onClick={() => runAction(async () => {
                                  await businessService.deleteCustomer(c.id)
                                  await loadWorkspace(activeBiz.id)
                                }, 'Mteja ameondolewa.')}
                              >Futa</button>
                            </div>
                          </div>
                        </article>
                      ))}
                    </div>
                  )}
                </section>
              ) : null}

              {sellerTab === 'campaigns' ? (
                <section className="psh-biz" aria-label="Matangazo">
                  <div className="psh-biz__toolbar">
                    <h2 className="psh-biz__card-title">Matangazo na Ofa</h2>
                    <button
                      type="button"
                      className="psh-btn psh-btn--primary"
                      onClick={() => setCampDraft({ title: '', body: '', discountPct: 10, status: 'active' })}
                    >
                      <IconPlus size={16} aria-hidden="true" /> Unda tangazo
                    </button>
                  </div>
                  {campDraft ? (
                    <form
                      className="psh-biz__form"
                      onSubmit={(e) => {
                        e.preventDefault()
                        runAction(async () => {
                          if (campDraft.id) await businessService.updateCampaign(campDraft.id, campDraft)
                          else await businessService.createCampaign(activeBiz.id, campDraft)
                          setCampDraft(null)
                          await loadWorkspace(activeBiz.id)
                        }, 'Tangazo limehifadhiwa.')
                      }}
                    >
                      <div className="psh-biz__form-grid">
                        <div className="psh-biz__field">
                          <label className="psh-biz__label" htmlFor="camp-title">Kichwa *</label>
                          <input id="camp-title" className="psh-biz__input" required value={campDraft.title} onChange={(e) => setCampDraft({ ...campDraft, title: e.target.value })} />
                        </div>
                        <div className="psh-biz__field">
                          <label className="psh-biz__label" htmlFor="camp-disc">Punguzo (%)</label>
                          <input id="camp-disc" type="number" min={0} max={95} className="psh-biz__input" value={campDraft.discountPct} onChange={(e) => setCampDraft({ ...campDraft, discountPct: e.target.value })} />
                        </div>
                        <div className="psh-biz__field psh-biz__field--full">
                          <label className="psh-biz__label" htmlFor="camp-body">Maelezo</label>
                          <textarea id="camp-body" className="psh-biz__textarea" value={campDraft.body} onChange={(e) => setCampDraft({ ...campDraft, body: e.target.value })} />
                        </div>
                      </div>
                      <div className="psh-biz__actions">
                        <button type="submit" className="psh-btn psh-btn--primary" disabled={busy}>Hifadhi</button>
                        <button type="button" className="psh-btn" onClick={() => setCampDraft(null)}>Ghairi</button>
                      </div>
                    </form>
                  ) : null}
                  {campaigns.length === 0 ? (
                    <div className="psh-biz__empty"><p>Hakuna matangazo bado.</p></div>
                  ) : (
                    <div className="psh-biz__grid">
                      {campaigns.map((c) => {
                        const meta = CAMPAIGN_STATUS_META[c.status] || { label: c.status, tone: 'muted' }
                        return (
                          <article key={c.id} className="psh-biz__card">
                            <div className="psh-biz__card-head">
                              <div>
                                <h3 className="psh-biz__card-title">{c.title}</h3>
                                {c.discountPct > 0 ? <div className="psh-biz__card-meta"><span>Punguzo {c.discountPct}%</span></div> : null}
                              </div>
                              <Chip tone={meta.tone}>{meta.label}</Chip>
                            </div>
                            {c.body ? <p className="psh-biz__desc">{c.body}</p> : null}
                            <div className="psh-biz__card-foot">
                              <button
                                type="button"
                                className="psh-btn psh-btn--sm"
                                disabled={busy}
                                onClick={() => runAction(async () => {
                                  await businessService.updateCampaign(c.id, { status: c.status === 'active' ? 'paused' : 'active' })
                                  await loadWorkspace(activeBiz.id)
                                })}
                              >{c.status === 'active' ? 'Simamisha' : 'Washa'}</button>
                              <button
                                type="button"
                                className="psh-btn psh-btn--sm"
                                disabled={busy}
                                onClick={() => runAction(async () => {
                                  await businessService.deleteCampaign(c.id)
                                  await loadWorkspace(activeBiz.id)
                                }, 'Tangazo limefutwa.')}
                              >Futa</button>
                            </div>
                          </article>
                        )
                      })}
                    </div>
                  )}
                </section>
              ) : null}

              {sellerTab === 'tasks' ? (
                <section className="psh-biz" aria-label="Ufuatiliaji wa kazi">
                  <form
                    className="psh-biz__toolbar"
                    onSubmit={(e) => {
                      e.preventDefault()
                      runAction(async () => {
                        await businessService.createTask(activeBiz.id, taskDraft)
                        setTaskDraft({ title: '', priority: 'medium', dueDate: '' })
                        await loadWorkspace(activeBiz.id)
                      }, 'Kazi imeongezwa.')
                    }}
                  >
                    <input
                      className="psh-biz__search"
                      aria-label="Kazi mpya"
                      placeholder="Ongeza kazi ya biashara (mf. Agiza bidhaa)…"
                      value={taskDraft.title}
                      onChange={(e) => setTaskDraft({ ...taskDraft, title: e.target.value })}
                      required
                    />
                    <select
                      aria-label="Kipaumbele"
                      className="psh-biz__select"
                      value={taskDraft.priority}
                      onChange={(e) => setTaskDraft({ ...taskDraft, priority: e.target.value })}
                    >
                      <option value="low">Kipaumbele: Chini</option>
                      <option value="medium">Kipaumbele: Wastani</option>
                      <option value="high">Kipaumbele: Juu</option>
                    </select>
                    <button type="submit" className="psh-btn psh-btn--primary" disabled={busy}>
                      <IconPlus size={16} aria-hidden="true" /> Ongeza
                    </button>
                  </form>
                  {tasks.length === 0 ? (
                    <div className="psh-biz__empty"><p>Hakuna kazi za kufuatilia bado.</p></div>
                  ) : (
                    <div className="psh-biz__grid">
                      {tasks.map((t) => {
                        const sm = TASK_STATUS_META[t.status] || TASK_STATUS_META.todo
                        const pm = TASK_PRIORITY_META[t.priority] || TASK_PRIORITY_META.medium
                        return (
                          <article key={t.id} className="psh-biz__card">
                            <div className="psh-biz__card-head">
                              <h3 className="psh-biz__card-title">{t.title}</h3>
                              {t.priority === 'high'
                                ? <span className="psh-biz__pill-err">{pm.label}</span>
                                : <Chip tone={pm.tone}>{pm.label}</Chip>}
                            </div>
                            <div className="psh-biz__card-foot">
                              <Chip tone={sm.tone}>{sm.label}</Chip>
                              <div className="psh-biz__actions">
                                <button
                                  type="button"
                                  className="psh-btn psh-btn--sm"
                                  disabled={busy}
                                  onClick={() => runAction(async () => {
                                    await businessService.updateTask(t.id, { status: sm.next })
                                    await loadWorkspace(activeBiz.id)
                                  })}
                                >→ {TASK_STATUS_META[sm.next].label}</button>
                                <button
                                  type="button"
                                  className="psh-btn psh-btn--sm"
                                  disabled={busy}
                                  onClick={() => runAction(async () => {
                                    await businessService.deleteTask(t.id)
                                    await loadWorkspace(activeBiz.id)
                                  })}
                                >Futa</button>
                              </div>
                            </div>
                          </article>
                        )
                      })}
                    </div>
                  )}
                </section>
              ) : null}

              {sellerTab === 'settings' ? (
                <section className="psh-biz" aria-label="Mipangilio na Channel">
                  <BusinessForm
                    key={activeBiz.id}
                    initial={activeBiz}
                    submitLabel="Hifadhi mipangilio"
                    busy={busy}
                    onSubmit={(patch) => runAction(async () => {
                      const updated = await businessService.updateBusiness(activeBiz.id, patch)
                      setMyBusinesses((prev) => prev.map((b) => (b.id === updated.id ? updated : b)))
                      refreshMarket()
                    }, 'Mipangilio ya biashara imehifadhiwa.')}
                  />
                  <div className="psh-biz__card">
                    <h3 className="psh-biz__card-title">Channel ya biashara</h3>
                    <p className="psh-biz__desc">Wasiliana na wateja wako na tangaza bidhaa mpya kupitia Channel yako ndani ya Spaces.</p>
                    <div className="psh-biz__actions">
                      {onCreateChannel ? (
                        <button type="button" className="psh-btn psh-btn--primary" onClick={onCreateChannel}>
                          <IconPlus size={16} aria-hidden="true" /> Unda Channel ya biashara
                        </button>
                      ) : null}
                      {onOpenSpaces ? (
                        <button type="button" className="psh-btn" onClick={onOpenSpaces}>Fungua Spaces</button>
                      ) : null}
                    </div>
                  </div>
                </section>
              ) : null}
            </>
          )}
        </>
      ) : (
        <section className="psh-biz" aria-label="Soko la PasiHai">
          <div className="psh-biz__toolbar">
            <div className="psh-biz__filters">
              <button
                type="button"
                className={`psh-btn psh-btn--sm ${marketView === 'browse' ? 'psh-btn--primary' : ''}`}
                onClick={() => { setMarketView('browse'); setSelectedStore(null) }}
              >Maduka ({publicBusinesses.length})</button>
              <button
                type="button"
                className={`psh-btn psh-btn--sm ${marketView === 'myOrders' ? 'psh-btn--primary' : ''}`}
                onClick={() => { setMarketView('myOrders'); loadBuyerOrders() }}
              >Maagizo Yangu</button>
            </div>
          </div>

          {marketView === 'myOrders' ? (
            myOrders.length === 0 ? (
              <div className="psh-biz__empty">
                <p>Bado hujaweka oda yoyote Sokoni.</p>
                <button type="button" className="psh-btn psh-btn--primary" onClick={() => setMarketView('browse')}>Tazama maduka</button>
              </div>
            ) : (
              <div className="psh-biz__grid">
                {myOrders.map((o) => {
                  const meta = ORDER_STATUS_META[o.status] || { label: o.status, tone: 'muted' }
                  return (
                    <article key={o.id} className="psh-biz__card">
                      <div className="psh-biz__card-head">
                        <div>
                          <h3 className="psh-biz__card-title">{o.orderNumber}</h3>
                          <div className="psh-biz__card-meta"><span>{o.businessName || 'Biashara'}</span></div>
                        </div>
                        <Chip tone={meta.tone}>{meta.label}</Chip>
                      </div>
                      <ul className="psh-biz__items-list">
                        {(o.items || []).map((it) => (
                          <li key={it.id}>
                            <span>{it.quantity}× {it.title}</span>
                            <span>{formatMoney(it.lineTotalTzs, o.currency)}</span>
                          </li>
                        ))}
                      </ul>
                      <div className="psh-biz__card-foot">
                        <strong className="psh-biz__price">{formatMoney(o.totalTzs, o.currency)}</strong>
                        {o.status === 'pending' ? (
                          <button
                            type="button"
                            className="psh-btn psh-btn--sm"
                            disabled={busy}
                            onClick={() => runAction(async () => {
                              await businessService.updateOrderStatus(o.id, 'cancelled')
                              await loadBuyerOrders()
                            }, 'Oda yako imeghairiwa.')}
                          >Ghairi oda</button>
                        ) : null}
                      </div>
                    </article>
                  )
                })}
              </div>
            )
          ) : selectedStore ? (
            <div className="psh-biz">
              <div className="psh-biz__toolbar">
                <button type="button" className="psh-btn" onClick={() => setSelectedStore(null)}>
                  <IconChevronLeft size={16} aria-hidden="true" /> Rudi Sokoni
                </button>
                <div className="psh-biz__card-meta">
                  <strong>{selectedStore.name}</strong>
                  {selectedStore.location ? <span><IconMapPin size={12} aria-hidden="true" /> {selectedStore.location}</span> : null}
                  {selectedStore.phone ? <span><IconPhone size={12} aria-hidden="true" /> {selectedStore.phone}</span> : null}
                </div>
              </div>
              {selectedStore.description ? <p className="psh-biz__desc">{selectedStore.description}</p> : null}

              {storeProducts.length === 0 ? (
                <div className="psh-biz__empty"><p>Duka hili bado halijaorodhesha bidhaa.</p></div>
              ) : (
                <div className="psh-biz__grid">
                  {storeProducts.map((p) => {
                    const qty = cart[p.id] || 0
                    const out = p.kind === 'product' && p.stockQty <= 0
                    return (
                      <article key={p.id} className="psh-biz__card">
                        <div className="psh-biz__card-head">
                          <div>
                            <h3 className="psh-biz__card-title">{p.title}</h3>
                            <div className="psh-biz__card-meta">
                              <span>{p.kind === 'service' ? 'Huduma' : out ? 'Imeisha' : `Zipo ${p.stockQty}`}</span>
                            </div>
                          </div>
                          <span className="psh-biz__price">{formatMoney(p.priceTzs, selectedStore.currency)}</span>
                        </div>
                        {p.description ? <p className="psh-biz__desc">{p.description}</p> : null}
                        <div className="psh-biz__card-foot">
                          <span />
                          <div className="psh-biz__stock">
                            <button
                              type="button"
                              className="psh-biz__qty-btn"
                              aria-label={`Punguza ${p.title} kwenye kikapu`}
                              disabled={qty <= 0}
                              onClick={() => setCart((c) => ({ ...c, [p.id]: Math.max(0, (c[p.id] || 0) - 1) }))}
                            >−</button>
                            <span className="psh-biz__qty-val">{qty}</span>
                            <button
                              type="button"
                              className="psh-biz__qty-btn"
                              aria-label={`Ongeza ${p.title} kwenye kikapu`}
                              disabled={out || (p.kind === 'product' && qty >= p.stockQty)}
                              onClick={() => setCart((c) => ({ ...c, [p.id]: (c[p.id] || 0) + 1 }))}
                            >+</button>
                          </div>
                        </div>
                      </article>
                    )
                  })}
                </div>
              )}

              {cartItems.length > 0 ? (
                <form
                  className="psh-biz__cart"
                  onSubmit={(e) => {
                    e.preventDefault()
                    runAction(async () => {
                      const created = await businessService.placeOrder({
                        businessId: selectedStore.id,
                        items: cartItems,
                        customerName: buyerCheckout.name,
                        customerPhone: buyerCheckout.phone,
                        deliveryAddress: buyerCheckout.address,
                        notes: buyerCheckout.notes,
                      })
                      setCart({})
                      setBuyerCheckout({ name: '', phone: '', address: '', notes: '' })
                      await openStore(selectedStore)
                      if (activeBiz?.id === selectedStore.id) await loadWorkspace(activeBiz.id)
                      onToast?.(`Oda ${created.orderNumber} imetumwa!`)
                    })
                  }}
                >
                  <div className="psh-biz__card-head">
                    <h3 className="psh-biz__card-title">Kamilisha oda ({formatMoney(cartTotal, selectedStore.currency)})</h3>
                    <button type="button" className="psh-btn psh-btn--sm" onClick={() => setCart({})}>
                      <IconClose size={14} aria-hidden="true" /> Futa kikapu
                    </button>
                  </div>
                  <div className="psh-biz__form-grid">
                    <div className="psh-biz__field">
                      <label className="psh-biz__label" htmlFor="buy-name">Jina lako *</label>
                      <input id="buy-name" className="psh-biz__input" required value={buyerCheckout.name} onChange={(e) => setBuyerCheckout({ ...buyerCheckout, name: e.target.value })} />
                    </div>
                    <div className="psh-biz__field">
                      <label className="psh-biz__label" htmlFor="buy-phone">Simu *</label>
                      <input id="buy-phone" className="psh-biz__input" required value={buyerCheckout.phone} onChange={(e) => setBuyerCheckout({ ...buyerCheckout, phone: e.target.value })} />
                    </div>
                    <div className="psh-biz__field psh-biz__field--full">
                      <label className="psh-biz__label" htmlFor="buy-addr">Anuani ya kufikishiwa</label>
                      <input id="buy-addr" className="psh-biz__input" value={buyerCheckout.address} onChange={(e) => setBuyerCheckout({ ...buyerCheckout, address: e.target.value })} />
                    </div>
                  </div>
                  <div className="psh-biz__actions">
                    <button type="submit" className="psh-btn psh-btn--primary" disabled={busy}>
                      {busy ? 'Inatuma oda…' : `Tuma oda (${formatMoney(cartTotal, selectedStore.currency)})`}
                    </button>
                  </div>
                </form>
              ) : null}
            </div>
          ) : (
            <>
              <div className="psh-biz__toolbar">
                <input
                  type="search"
                  className="psh-biz__search"
                  aria-label="Tafuta biashara sokoni"
                  placeholder="Tafuta duka, huduma au eneo…"
                  value={marketQuery}
                  onChange={(e) => { setMarketQuery(e.target.value); refreshMarket(e.target.value, marketCategory) }}
                />
                <select
                  aria-label="Chuja kwa kategoria"
                  className="psh-biz__select"
                  value={marketCategory}
                  onChange={(e) => { setMarketCategory(e.target.value); refreshMarket(marketQuery, e.target.value) }}
                >
                  <option value="Zote">Kategoria zote</option>
                  {BUSINESS_CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
                </select>
              </div>
              {publicBusinesses.length === 0 ? (
                <div className="psh-biz__empty">
                  <p>Hakuna biashara zilizopatikana.</p>
                </div>
              ) : (
                <div className="psh-biz__grid">
                  {publicBusinesses.map((b) => (
                    <article key={b.id} className="psh-biz__card">
                      <div className="psh-biz__card-head">
                        <div>
                          <h3 className="psh-biz__card-title">{b.name}</h3>
                          <div className="psh-biz__card-meta">
                            <span>{b.category}</span>
                            {b.location ? <span>· {b.location}</span> : null}
                          </div>
                        </div>
                        {b.verified ? <Chip tone="green">Imethibitishwa</Chip> : <Chip tone="muted">Wazi</Chip>}
                      </div>
                      {b.description ? <p className="psh-biz__desc">{b.description}</p> : null}
                      <div className="psh-biz__card-foot">
                        <span className="psh-biz__card-meta">{b.phone || '—'}</span>
                        <button type="button" className="psh-btn psh-btn--primary" onClick={() => openStore(b)}>
                          Fungua duka
                        </button>
                      </div>
                    </article>
                  ))}
                </div>
              )}
            </>
          )}
        </section>
      )}
    </div>
  )
}
