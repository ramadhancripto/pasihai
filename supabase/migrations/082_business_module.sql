-- ══════════════════════════════════════════════════════════════
-- PASIHAI — Migration 082: Business module (storefronts, products,
--           inventory, customers, orders, campaigns, tasks, RPCs)
--
-- Dependency: profiles (001), spaces (014), set_updated_at() (001)
-- Security:
--   - ENABLE + FORCE ROW LEVEL SECURITY on every table.
--   - Public/authenticated read is limited to active storefronts,
--     active catalog products, and active campaigns (for discovery).
--   - Sellers (owner_id = auth.uid()) manage only their own business,
--     products, customers, campaigns, tasks, and orders.
--   - Buyers can read only their own orders (buyer_id = auth.uid()).
--   - Order totals and stock decrements are computed strictly
--     server-side inside place_business_order() / update_business_order_status()
--     / adjust_business_stock() (SECURITY DEFINER, SET search_path TO '').
--   - Direct client INSERT/UPDATE/DELETE on business_orders and
--     business_order_items are blocked by RLS (RPC-only writes).
--
-- Rollback (only before production data exists):
--   DROP FUNCTION IF EXISTS public.adjust_business_stock(uuid, integer, text);
--   DROP FUNCTION IF EXISTS public.update_business_order_status(uuid, text);
--   DROP FUNCTION IF EXISTS public.place_business_order(uuid, jsonb, text, text, text, text);
--   DROP TABLE IF EXISTS public.business_tasks CASCADE;
--   DROP TABLE IF EXISTS public.business_campaigns CASCADE;
--   DROP TABLE IF EXISTS public.business_order_items CASCADE;
--   DROP TABLE IF EXISTS public.business_orders CASCADE;
--   DROP TABLE IF EXISTS public.business_customers CASCADE;
--   DROP TABLE IF EXISTS public.business_products CASCADE;
--   DROP TABLE IF EXISTS public.businesses CASCADE;
-- ══════════════════════════════════════════════════════════════

BEGIN;

-- ── 1. Storefronts / Businesses ───────────────────────────────
CREATE TABLE IF NOT EXISTS public.businesses (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id    UUID NOT NULL REFERENCES public.profiles(user_id) ON DELETE CASCADE,
  name        TEXT NOT NULL
                CHECK (char_length(trim(name)) >= 2 AND char_length(name) <= 100),
  slug        TEXT UNIQUE NOT NULL
                CHECK (char_length(slug) >= 3 AND char_length(slug) <= 60
                       AND slug ~ '^[a-z0-9]+(?:-[a-z0-9]+)*$'),
  category    TEXT NOT NULL DEFAULT 'Rejareja'
                CHECK (char_length(category) >= 1 AND char_length(category) <= 50),
  description TEXT NOT NULL DEFAULT ''
                CHECK (char_length(description) <= 600),
  phone       TEXT NOT NULL DEFAULT ''
                CHECK (char_length(phone) <= 32),
  location    TEXT NOT NULL DEFAULT ''
                CHECK (char_length(location) <= 120),
  logo_url    TEXT CHECK (logo_url IS NULL OR logo_url ~ '^https://'),
  channel_id  UUID REFERENCES public.spaces(id) ON DELETE SET NULL,
  currency    TEXT NOT NULL DEFAULT 'TZS'
                CHECK (currency IN ('TZS', 'KES', 'UGX', 'USD')),
  status      TEXT NOT NULL DEFAULT 'active'
                CHECK (status IN ('active', 'paused')),
  verified    BOOLEAN NOT NULL DEFAULT FALSE,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_businesses_owner ON public.businesses(owner_id);
CREATE INDEX IF NOT EXISTS idx_businesses_status_cat ON public.businesses(status, category);

-- ── 2. Products & Services (with Inventory) ───────────────────
CREATE TABLE IF NOT EXISTS public.business_products (
  id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id         UUID NOT NULL REFERENCES public.businesses(id) ON DELETE CASCADE,
  title               TEXT NOT NULL
                        CHECK (char_length(trim(title)) >= 2 AND char_length(title) <= 120),
  description         TEXT NOT NULL DEFAULT ''
                        CHECK (char_length(description) <= 600),
  kind                TEXT NOT NULL DEFAULT 'product'
                        CHECK (kind IN ('product', 'service')),
  category            TEXT NOT NULL DEFAULT 'Jumla'
                        CHECK (char_length(category) <= 50),
  sku                 TEXT NOT NULL DEFAULT ''
                        CHECK (char_length(sku) <= 40),
  price_tzs           BIGINT NOT NULL CHECK (price_tzs >= 0 AND price_tzs <= 1000000000),
  stock_qty           INTEGER NOT NULL DEFAULT 0 CHECK (stock_qty >= 0 AND stock_qty <= 1000000),
  low_stock_threshold INTEGER NOT NULL DEFAULT 5 CHECK (low_stock_threshold >= 0 AND low_stock_threshold <= 100000),
  is_active           BOOLEAN NOT NULL DEFAULT TRUE,
  image_url           TEXT CHECK (image_url IS NULL OR image_url ~ '^https://'),
  created_at          TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at          TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_business_products_biz ON public.business_products(business_id, is_active);

-- ── 3. Customers (CRM per business) ───────────────────────────
CREATE TABLE IF NOT EXISTS public.business_customers (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id     UUID NOT NULL REFERENCES public.businesses(id) ON DELETE CASCADE,
  user_id         UUID REFERENCES public.profiles(user_id) ON DELETE SET NULL,
  full_name       TEXT NOT NULL
                    CHECK (char_length(trim(full_name)) >= 1 AND char_length(full_name) <= 100),
  phone           TEXT NOT NULL DEFAULT ''
                    CHECK (char_length(phone) <= 32),
  email           TEXT NOT NULL DEFAULT ''
                    CHECK (char_length(email) <= 120),
  notes           TEXT NOT NULL DEFAULT ''
                    CHECK (char_length(notes) <= 500),
  total_orders    INTEGER NOT NULL DEFAULT 0 CHECK (total_orders >= 0),
  total_spent_tzs BIGINT NOT NULL DEFAULT 0 CHECK (total_spent_tzs >= 0),
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (business_id, user_id)
);

CREATE INDEX IF NOT EXISTS idx_business_customers_biz ON public.business_customers(business_id, updated_at DESC);

-- ── 4. Orders & Requests (RPC-only writes) ────────────────────
CREATE TABLE IF NOT EXISTS public.business_orders (
  id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  order_number     TEXT UNIQUE NOT NULL,
  business_id      UUID NOT NULL REFERENCES public.businesses(id) ON DELETE CASCADE,
  buyer_id         UUID REFERENCES public.profiles(user_id) ON DELETE SET NULL,
  customer_id      UUID REFERENCES public.business_customers(id) ON DELETE SET NULL,
  customer_name    TEXT NOT NULL
                     CHECK (char_length(trim(customer_name)) >= 1 AND char_length(customer_name) <= 100),
  customer_phone   TEXT NOT NULL DEFAULT ''
                     CHECK (char_length(customer_phone) <= 32),
  delivery_address TEXT NOT NULL DEFAULT ''
                     CHECK (char_length(delivery_address) <= 240),
  notes            TEXT NOT NULL DEFAULT ''
                     CHECK (char_length(notes) <= 500),
  status           TEXT NOT NULL DEFAULT 'pending'
                     CHECK (status IN ('pending', 'confirmed', 'processing', 'shipped', 'completed', 'cancelled')),
  total_tzs        BIGINT NOT NULL CHECK (total_tzs >= 0),
  currency         TEXT NOT NULL DEFAULT 'TZS',
  created_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at       TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_business_orders_biz ON public.business_orders(business_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_business_orders_buyer ON public.business_orders(buyer_id, created_at DESC);

-- ── 5. Order Items (RPC-only writes) ──────────────────────────
CREATE TABLE IF NOT EXISTS public.business_order_items (
  id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id       UUID NOT NULL REFERENCES public.business_orders(id) ON DELETE CASCADE,
  product_id     UUID REFERENCES public.business_products(id) ON DELETE SET NULL,
  title_snapshot TEXT NOT NULL,
  kind_snapshot  TEXT NOT NULL DEFAULT 'product' CHECK (kind_snapshot IN ('product', 'service')),
  unit_price_tzs BIGINT NOT NULL CHECK (unit_price_tzs >= 0),
  quantity       INTEGER NOT NULL CHECK (quantity >= 1 AND quantity <= 10000),
  line_total_tzs BIGINT NOT NULL CHECK (line_total_tzs >= 0)
);

CREATE INDEX IF NOT EXISTS idx_business_order_items_order ON public.business_order_items(order_id);

-- ── 6. Campaigns / Promotions ─────────────────────────────────
CREATE TABLE IF NOT EXISTS public.business_campaigns (
  id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id  UUID NOT NULL REFERENCES public.businesses(id) ON DELETE CASCADE,
  title        TEXT NOT NULL
                 CHECK (char_length(trim(title)) >= 2 AND char_length(title) <= 120),
  body         TEXT NOT NULL DEFAULT ''
                 CHECK (char_length(body) <= 500),
  discount_pct INTEGER NOT NULL DEFAULT 0 CHECK (discount_pct >= 0 AND discount_pct <= 95),
  status       TEXT NOT NULL DEFAULT 'active'
                 CHECK (status IN ('draft', 'active', 'paused', 'ended')),
  starts_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  ends_at      TIMESTAMPTZ,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_business_campaigns_biz ON public.business_campaigns(business_id, status);

-- ── 7. Operations Tasks ───────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.business_tasks (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id UUID NOT NULL REFERENCES public.businesses(id) ON DELETE CASCADE,
  title       TEXT NOT NULL
                CHECK (char_length(trim(title)) >= 2 AND char_length(title) <= 160),
  status      TEXT NOT NULL DEFAULT 'todo'
                CHECK (status IN ('todo', 'in_progress', 'done')),
  priority    TEXT NOT NULL DEFAULT 'medium'
                CHECK (priority IN ('low', 'medium', 'high')),
  due_date    DATE,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_business_tasks_biz ON public.business_tasks(business_id, status);

-- ── updated_at triggers (reuses set_updated_at from 001) ──────
DO $$
DECLARE tbl text;
BEGIN
  FOREACH tbl IN ARRAY ARRAY[
    'businesses',
    'business_products',
    'business_customers',
    'business_orders',
    'business_campaigns',
    'business_tasks'
  ] LOOP
    EXECUTE format('DROP TRIGGER IF EXISTS trg_%I_updated_at ON public.%I', tbl, tbl);
    EXECUTE format(
      'CREATE TRIGGER trg_%I_updated_at BEFORE UPDATE ON public.%I FOR EACH ROW EXECUTE FUNCTION public.set_updated_at()',
      tbl, tbl
    );
  END LOOP;
END $$;

-- ── Guard verified column on businesses (owner cannot self-verify) ──
CREATE OR REPLACE FUNCTION public.guard_business_protected_fields()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path TO ''
AS $$
DECLARE
  v_role text := coalesce(nullif(current_setting('role', true), ''), 'none');
BEGIN
  IF v_role IN ('anon', 'authenticated') THEN
    IF TG_OP = 'INSERT' THEN
      NEW.verified := FALSE;
    ELSIF TG_OP = 'UPDATE' THEN
      IF NEW.verified IS DISTINCT FROM OLD.verified THEN
        RAISE EXCEPTION 'business_verified_immutable' USING ERRCODE = '42501';
      END IF;
      IF NEW.owner_id IS DISTINCT FROM OLD.owner_id THEN
        RAISE EXCEPTION 'business_owner_immutable' USING ERRCODE = '42501';
      END IF;
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.guard_business_protected_fields() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_guard_business_protected_fields ON public.businesses;
CREATE TRIGGER trg_guard_business_protected_fields
  BEFORE INSERT OR UPDATE ON public.businesses
  FOR EACH ROW EXECUTE FUNCTION public.guard_business_protected_fields();

-- ── Enable & Force RLS on all Business tables ─────────────────
ALTER TABLE public.businesses ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.businesses FORCE ROW LEVEL SECURITY;
ALTER TABLE public.business_products ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.business_products FORCE ROW LEVEL SECURITY;
ALTER TABLE public.business_customers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.business_customers FORCE ROW LEVEL SECURITY;
ALTER TABLE public.business_orders ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.business_orders FORCE ROW LEVEL SECURITY;
ALTER TABLE public.business_order_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.business_order_items FORCE ROW LEVEL SECURITY;
ALTER TABLE public.business_campaigns ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.business_campaigns FORCE ROW LEVEL SECURITY;
ALTER TABLE public.business_tasks ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.business_tasks FORCE ROW LEVEL SECURITY;

-- ── Helper: owns a business (invoker-safe under RLS) ──────────
CREATE OR REPLACE FUNCTION public.owns_business(p_business_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path TO ''
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.businesses b
    WHERE b.id = p_business_id AND b.owner_id = auth.uid()
  );
$$;

REVOKE ALL ON FUNCTION public.owns_business(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.owns_business(uuid) TO authenticated;

-- ── RLS Policies: businesses ──────────────────────────────────
DROP POLICY IF EXISTS "businesses_select_active_or_owner" ON public.businesses;
CREATE POLICY "businesses_select_active_or_owner"
  ON public.businesses FOR SELECT
  TO authenticated, anon
  USING (status = 'active' OR owner_id = auth.uid());

DROP POLICY IF EXISTS "businesses_insert_owner" ON public.businesses;
CREATE POLICY "businesses_insert_owner"
  ON public.businesses FOR INSERT
  TO authenticated
  WITH CHECK (owner_id = auth.uid());

DROP POLICY IF EXISTS "businesses_update_owner" ON public.businesses;
CREATE POLICY "businesses_update_owner"
  ON public.businesses FOR UPDATE
  TO authenticated
  USING (owner_id = auth.uid())
  WITH CHECK (owner_id = auth.uid());

DROP POLICY IF EXISTS "businesses_delete_owner" ON public.businesses;
CREATE POLICY "businesses_delete_owner"
  ON public.businesses FOR DELETE
  TO authenticated
  USING (owner_id = auth.uid());

-- ── RLS Policies: business_products ───────────────────────────
DROP POLICY IF EXISTS "business_products_select_visible" ON public.business_products;
CREATE POLICY "business_products_select_visible"
  ON public.business_products FOR SELECT
  TO authenticated, anon
  USING (
    EXISTS (
      SELECT 1 FROM public.businesses b
      WHERE b.id = business_id
        AND (b.owner_id = auth.uid() OR (b.status = 'active' AND is_active = TRUE))
    )
  );

DROP POLICY IF EXISTS "business_products_insert_owner" ON public.business_products;
CREATE POLICY "business_products_insert_owner"
  ON public.business_products FOR INSERT
  TO authenticated
  WITH CHECK (public.owns_business(business_id));

DROP POLICY IF EXISTS "business_products_update_owner" ON public.business_products;
CREATE POLICY "business_products_update_owner"
  ON public.business_products FOR UPDATE
  TO authenticated
  USING (public.owns_business(business_id))
  WITH CHECK (public.owns_business(business_id));

DROP POLICY IF EXISTS "business_products_delete_owner" ON public.business_products;
CREATE POLICY "business_products_delete_owner"
  ON public.business_products FOR DELETE
  TO authenticated
  USING (public.owns_business(business_id));

-- ── RLS Policies: business_customers (owner only) ─────────────
DROP POLICY IF EXISTS "business_customers_owner_all" ON public.business_customers;
CREATE POLICY "business_customers_owner_all"
  ON public.business_customers FOR ALL
  TO authenticated
  USING (public.owns_business(business_id))
  WITH CHECK (public.owns_business(business_id));

-- ── RLS Policies: business_orders (SELECT only; writes via RPC)
DROP POLICY IF EXISTS "business_orders_select_party" ON public.business_orders;
CREATE POLICY "business_orders_select_party"
  ON public.business_orders FOR SELECT
  TO authenticated
  USING (buyer_id = auth.uid() OR public.owns_business(business_id));

-- ── RLS Policies: business_order_items (SELECT only; writes via RPC)
DROP POLICY IF EXISTS "business_order_items_select_party" ON public.business_order_items;
CREATE POLICY "business_order_items_select_party"
  ON public.business_order_items FOR SELECT
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.business_orders o
      WHERE o.id = order_id
        AND (o.buyer_id = auth.uid() OR public.owns_business(o.business_id))
    )
  );

-- ── RLS Policies: business_campaigns ──────────────────────────
DROP POLICY IF EXISTS "business_campaigns_select_visible" ON public.business_campaigns;
CREATE POLICY "business_campaigns_select_visible"
  ON public.business_campaigns FOR SELECT
  TO authenticated, anon
  USING (
    EXISTS (
      SELECT 1 FROM public.businesses b
      WHERE b.id = business_id
        AND (b.owner_id = auth.uid() OR (b.status = 'active' AND business_campaigns.status = 'active'))
    )
  );

DROP POLICY IF EXISTS "business_campaigns_owner_write" ON public.business_campaigns;
CREATE POLICY "business_campaigns_owner_write"
  ON public.business_campaigns FOR ALL
  TO authenticated
  USING (public.owns_business(business_id))
  WITH CHECK (public.owns_business(business_id));

-- ── RLS Policies: business_tasks (owner only) ─────────────────
DROP POLICY IF EXISTS "business_tasks_owner_all" ON public.business_tasks;
CREATE POLICY "business_tasks_owner_all"
  ON public.business_tasks FOR ALL
  TO authenticated
  USING (public.owns_business(business_id))
  WITH CHECK (public.owns_business(business_id));

-- ── Explicit table grants (no anon writes) ────────────────────
REVOKE ALL ON public.businesses, public.business_products, public.business_customers,
  public.business_orders, public.business_order_items, public.business_campaigns,
  public.business_tasks FROM PUBLIC, anon;

GRANT SELECT ON public.businesses, public.business_products, public.business_campaigns TO anon, authenticated;
GRANT INSERT, UPDATE, DELETE ON public.businesses, public.business_products, public.business_campaigns TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.business_customers, public.business_tasks TO authenticated;
GRANT SELECT ON public.business_orders, public.business_order_items TO authenticated;

-- ── RPC 1: place_business_order (atomic, server-priced) ───────
CREATE OR REPLACE FUNCTION public.place_business_order(
  p_business_id      uuid,
  p_items            jsonb,
  p_customer_name    text,
  p_customer_phone   text default '',
  p_delivery_address text default '',
  p_notes            text default ''
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $$
DECLARE
  v_actor        uuid := auth.uid();
  v_biz          public.businesses%ROWTYPE;
  v_item         jsonb;
  v_prod         public.business_products%ROWTYPE;
  v_prod_id      uuid;
  v_qty          integer;
  v_line_total   bigint;
  v_total        bigint := 0;
  v_order_id     uuid;
  v_order_number text;
  v_customer_id  uuid;
  v_cname        text := trim(coalesce(p_customer_name, ''));
  v_cphone       text := left(trim(coalesce(p_customer_phone, '')), 32);
  v_addr         text := left(trim(coalesce(p_delivery_address, '')), 240);
  v_notes        text := left(trim(coalesce(p_notes, '')), 500);
  v_buyer_ref    uuid;
BEGIN
  IF v_actor IS NULL THEN
    RAISE EXCEPTION 'business_order_unauthenticated' USING ERRCODE = '42501';
  END IF;
  IF p_business_id IS NULL OR jsonb_typeof(p_items) <> 'array' OR jsonb_array_length(p_items) = 0 THEN
    RAISE EXCEPTION 'business_order_empty_items' USING ERRCODE = '22023';
  END IF;
  IF jsonb_array_length(p_items) > 50 THEN
    RAISE EXCEPTION 'business_order_too_many_items' USING ERRCODE = '22023';
  END IF;
  IF char_length(v_cname) < 1 OR char_length(v_cname) > 100 THEN
    RAISE EXCEPTION 'business_order_invalid_customer' USING ERRCODE = '22023';
  END IF;

  SELECT * INTO v_biz FROM public.businesses WHERE id = p_business_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'business_not_found' USING ERRCODE = '22023';
  END IF;
  IF v_biz.status <> 'active' AND v_biz.owner_id <> v_actor THEN
    RAISE EXCEPTION 'business_unavailable' USING ERRCODE = '42501';
  END IF;

  -- Walk-in manual orders entered by owner store buyer_id = v_actor (creator) unless separate customer record.
  v_buyer_ref := CASE WHEN v_biz.owner_id = v_actor THEN NULL ELSE v_actor END;

  v_order_number := 'PSH-' || to_char(now() AT TIME ZONE 'UTC', 'YYYYMMDD') || '-' || upper(substring(replace(gen_random_uuid()::text, '-', ''), 1, 6));

  INSERT INTO public.business_orders (
    order_number, business_id, buyer_id, customer_name, customer_phone,
    delivery_address, notes, status, total_tzs, currency
  ) VALUES (
    v_order_number, p_business_id, v_buyer_ref, left(v_cname, 100), v_cphone,
    v_addr, v_notes, 'pending', 0, v_biz.currency
  ) RETURNING id INTO v_order_id;

  FOR v_item IN SELECT * FROM jsonb_array_elements(p_items) LOOP
    v_prod_id := NULLIF(trim(coalesce(v_item->>'productId', v_item->>'product_id', '')), '')::uuid;
    v_qty := coalesce((v_item->>'quantity')::integer, 0);
    IF v_prod_id IS NULL OR v_qty < 1 OR v_qty > 10000 THEN
      RAISE EXCEPTION 'business_order_invalid_item' USING ERRCODE = '22023';
    END IF;

    SELECT * INTO v_prod
    FROM public.business_products
    WHERE id = v_prod_id AND business_id = p_business_id
    FOR UPDATE;

    IF NOT FOUND OR (v_prod.is_active IS NOT TRUE AND v_biz.owner_id <> v_actor) THEN
      RAISE EXCEPTION 'business_product_unavailable' USING ERRCODE = '22023';
    END IF;

    IF v_prod.kind = 'product' THEN
      IF v_prod.stock_qty < v_qty THEN
        RAISE EXCEPTION 'business_insufficient_stock:%', v_prod.title USING ERRCODE = '22023';
      END IF;
      UPDATE public.business_products
      SET stock_qty = stock_qty - v_qty
      WHERE id = v_prod.id;
    END IF;

    v_line_total := v_prod.price_tzs * v_qty;
    v_total := v_total + v_line_total;

    INSERT INTO public.business_order_items (
      order_id, product_id, title_snapshot, kind_snapshot,
      unit_price_tzs, quantity, line_total_tzs
    ) VALUES (
      v_order_id, v_prod.id, v_prod.title, v_prod.kind,
      v_prod.price_tzs, v_qty, v_line_total
    );
  END LOOP;

  -- Upsert customer CRM record for authenticated buyer (or match by phone for walk-in).
  IF v_buyer_ref IS NOT NULL THEN
    INSERT INTO public.business_customers (business_id, user_id, full_name, phone, total_orders, total_spent_tzs)
    VALUES (p_business_id, v_buyer_ref, left(v_cname, 100), v_cphone, 1, v_total)
    ON CONFLICT (business_id, user_id) DO UPDATE
      SET full_name = EXCLUDED.full_name,
          phone = CASE WHEN EXCLUDED.phone <> '' THEN EXCLUDED.phone ELSE public.business_customers.phone END,
          total_orders = public.business_customers.total_orders + 1,
          total_spent_tzs = public.business_customers.total_spent_tzs + EXCLUDED.total_spent_tzs,
          updated_at = now()
    RETURNING id INTO v_customer_id;
  ELSE
    INSERT INTO public.business_customers (business_id, user_id, full_name, phone, total_orders, total_spent_tzs)
    VALUES (p_business_id, NULL, left(v_cname, 100), v_cphone, 1, v_total)
    RETURNING id INTO v_customer_id;
  END IF;

  UPDATE public.business_orders
  SET total_tzs = v_total, customer_id = v_customer_id
  WHERE id = v_order_id;

  RETURN jsonb_build_object(
    'id', v_order_id,
    'order_number', v_order_number,
    'business_id', p_business_id,
    'customer_id', v_customer_id,
    'status', 'pending',
    'total_tzs', v_total,
    'currency', v_biz.currency
  );
END;
$$;

REVOKE ALL ON FUNCTION public.place_business_order(uuid, jsonb, text, text, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.place_business_order(uuid, jsonb, text, text, text, text) TO authenticated;

-- ── RPC 2: update_business_order_status (restores stock on cancel)
CREATE OR REPLACE FUNCTION public.update_business_order_status(
  p_order_id uuid,
  p_status   text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $$
DECLARE
  v_actor    uuid := auth.uid();
  v_order    public.business_orders%ROWTYPE;
  v_is_owner boolean;
  v_is_buyer boolean;
  v_row      record;
BEGIN
  IF v_actor IS NULL THEN
    RAISE EXCEPTION 'business_order_unauthenticated' USING ERRCODE = '42501';
  END IF;
  IF p_status NOT IN ('pending', 'confirmed', 'processing', 'shipped', 'completed', 'cancelled') THEN
    RAISE EXCEPTION 'business_order_invalid_status' USING ERRCODE = '22023';
  END IF;

  SELECT * INTO v_order FROM public.business_orders WHERE id = p_order_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'business_order_not_found' USING ERRCODE = '22023';
  END IF;

  SELECT EXISTS (
    SELECT 1 FROM public.businesses b WHERE b.id = v_order.business_id AND b.owner_id = v_actor
  ) INTO v_is_owner;
  v_is_buyer := (v_order.buyer_id IS NOT NULL AND v_order.buyer_id = v_actor);

  IF NOT v_is_owner AND NOT (v_is_buyer AND p_status = 'cancelled' AND v_order.status = 'pending') THEN
    RAISE EXCEPTION 'business_order_forbidden' USING ERRCODE = '42501';
  END IF;

  IF v_order.status = p_status THEN
    RETURN jsonb_build_object('id', v_order.id, 'status', v_order.status, 'changed', false);
  END IF;
  IF v_order.status IN ('completed', 'cancelled') THEN
    RAISE EXCEPTION 'business_order_terminal_status' USING ERRCODE = '22023';
  END IF;

  -- Restore stock and customer total when cancelling an active order.
  IF p_status = 'cancelled' THEN
    FOR v_row IN
      SELECT product_id, quantity, kind_snapshot
      FROM public.business_order_items
      WHERE order_id = v_order.id AND product_id IS NOT NULL
    LOOP
      IF v_row.kind_snapshot = 'product' THEN
        UPDATE public.business_products
        SET stock_qty = stock_qty + v_row.quantity
        WHERE id = v_row.product_id;
      END IF;
    END LOOP;

    IF v_order.customer_id IS NOT NULL THEN
      UPDATE public.business_customers
      SET total_spent_tzs = GREATEST(0, total_spent_tzs - v_order.total_tzs)
      WHERE id = v_order.customer_id;
    END IF;
  END IF;

  UPDATE public.business_orders
  SET status = p_status
  WHERE id = v_order.id;

  RETURN jsonb_build_object('id', v_order.id, 'status', p_status, 'changed', true);
END;
$$;

REVOKE ALL ON FUNCTION public.update_business_order_status(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.update_business_order_status(uuid, text) TO authenticated;

-- ── RPC 3: adjust_business_stock (owner-only atomic delta) ────
CREATE OR REPLACE FUNCTION public.adjust_business_stock(
  p_product_id uuid,
  p_delta      integer,
  p_reason     text default null
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $$
DECLARE
  v_actor   uuid := auth.uid();
  v_prod    public.business_products%ROWTYPE;
  v_new_qty integer;
BEGIN
  IF v_actor IS NULL THEN
    RAISE EXCEPTION 'business_stock_unauthenticated' USING ERRCODE = '42501';
  END IF;
  IF p_product_id IS NULL OR p_delta IS NULL THEN
    RAISE EXCEPTION 'business_stock_invalid_input' USING ERRCODE = '22023';
  END IF;

  SELECT p.* INTO v_prod
  FROM public.business_products p
  JOIN public.businesses b ON b.id = p.business_id
  WHERE p.id = p_product_id AND b.owner_id = v_actor
  FOR UPDATE OF p;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'business_product_forbidden' USING ERRCODE = '42501';
  END IF;

  v_new_qty := v_prod.stock_qty + p_delta;
  IF v_new_qty < 0 OR v_new_qty > 1000000 THEN
    RAISE EXCEPTION 'business_stock_out_of_range' USING ERRCODE = '22023';
  END IF;

  UPDATE public.business_products
  SET stock_qty = v_new_qty
  WHERE id = v_prod.id;

  RETURN jsonb_build_object(
    'id', v_prod.id,
    'stock_qty', v_new_qty,
    'reason', left(coalesce(p_reason, ''), 120)
  );
END;
$$;

REVOKE ALL ON FUNCTION public.adjust_business_stock(uuid, integer, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.adjust_business_stock(uuid, integer, text) TO authenticated;

-- ── Realtime publication (guarded, idempotent) ────────────────
DO $$
DECLARE t text;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime') THEN
    RAISE NOTICE '082: publication supabase_realtime haipo — imerukwa.';
    RETURN;
  END IF;
  FOREACH t IN ARRAY ARRAY['business_orders', 'business_products'] LOOP
    IF to_regclass('public.' || t) IS NOT NULL AND NOT EXISTS (
      SELECT 1 FROM pg_publication_tables
      WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = t
    ) THEN
      EXECUTE format('ALTER PUBLICATION supabase_realtime ADD TABLE public.%I', t);
    END IF;
  END LOOP;
END $$;

COMMIT;
