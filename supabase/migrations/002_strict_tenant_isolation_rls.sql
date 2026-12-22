-- supabase/migrations/002_strict_tenant_isolation_rls.sql
-- Migration: Strict Tenant Data Isolation & RLS for BillDesk
-- Enforces zero cross-tenant leakage at the PostgreSQL database engine layer.

BEGIN;

-- 1. Helper function for triggers: prevent updating organization_id
CREATE OR REPLACE FUNCTION public.prevent_organization_id_update()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF TG_OP = 'UPDATE' AND (NEW.organization_id IS DISTINCT FROM OLD.organization_id) THEN
    RAISE EXCEPTION 'organization_id is immutable and cannot be changed';
  END IF;
  RETURN NEW;
END;
$$;

-- 2. Organizations Table
CREATE TABLE IF NOT EXISTS public.organizations (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    org_name text NOT NULL,
    username text DEFAULT '',
    contact_name text DEFAULT '',
    email text NOT NULL,
    phone text DEFAULT '',
    logo text DEFAULT '',
    address text DEFAULT '',
    gstin text DEFAULT '',
    status text NOT NULL DEFAULT 'APPROVED',
    created_at timestamp with time zone NOT NULL DEFAULT now()
);

-- 3. Roles Table
CREATE TABLE IF NOT EXISTS public.roles (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
    name text NOT NULL,
    description text DEFAULT '',
    is_system boolean NOT NULL DEFAULT false,
    created_at timestamp with time zone NOT NULL DEFAULT now(),
    CONSTRAINT uq_roles_org_name UNIQUE (organization_id, name),
    CONSTRAINT uq_roles_id_org UNIQUE (id, organization_id)
);
CREATE INDEX IF NOT EXISTS idx_roles_org ON public.roles(organization_id);

-- 4. Role Permissions Table
CREATE TABLE IF NOT EXISTS public.role_permissions (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    role_id uuid NOT NULL REFERENCES public.roles(id) ON DELETE CASCADE,
    module_key text NOT NULL,
    action_key text NOT NULL,
    CONSTRAINT uq_role_module_action UNIQUE (role_id, module_key, action_key)
);
CREATE INDEX IF NOT EXISTS idx_role_permissions_role ON public.role_permissions(role_id);

-- 5. Org Members Table
CREATE TABLE IF NOT EXISTS public.org_members (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
    user_id uuid NOT NULL,
    role_id uuid NOT NULL REFERENCES public.roles(id) ON DELETE RESTRICT,
    employee_id text DEFAULT '',
    name text NOT NULL,
    email text DEFAULT '',
    phone text DEFAULT '',
    status text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'deactivated', 'removed')),
    created_at timestamp with time zone NOT NULL DEFAULT now(),
    CONSTRAINT uq_org_members_user UNIQUE (organization_id, user_id),
    CONSTRAINT uq_org_members_id_org UNIQUE (id, organization_id)
);
CREATE INDEX IF NOT EXISTS idx_org_members_org ON public.org_members(organization_id);
CREATE INDEX IF NOT EXISTS idx_org_members_user ON public.org_members(user_id);
CREATE INDEX IF NOT EXISTS idx_org_members_active ON public.org_members(organization_id, user_id) WHERE status = 'active';

-- 6. Customers Table
CREATE TABLE IF NOT EXISTS public.customers (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
    name text NOT NULL,
    phone text,
    email text,
    address text,
    gstin text,
    billing_address text,
    shipping_address text,
    state text,
    created_at timestamp with time zone NOT NULL DEFAULT now(),
    CONSTRAINT uq_customers_id_org UNIQUE (id, organization_id)
);
CREATE INDEX IF NOT EXISTS idx_customers_org ON public.customers(organization_id);

-- 7. Products Table
CREATE TABLE IF NOT EXISTS public.products (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
    product_code text NOT NULL,
    name text NOT NULL,
    unit text NOT NULL DEFAULT 'PCS',
    price numeric(15, 2) NOT NULL DEFAULT 0.00,
    stock_qty numeric(15, 2) NOT NULL DEFAULT 0.00,
    min_stock numeric(15, 2) NOT NULL DEFAULT 0.00,
    description text,
    hsn_code text,
    gst_rate numeric(5, 2) NOT NULL DEFAULT 18.00,
    created_at timestamp with time zone NOT NULL DEFAULT now(),
    CONSTRAINT uq_products_org_code UNIQUE (organization_id, product_code),
    CONSTRAINT uq_products_id_org UNIQUE (id, organization_id)
);
CREATE INDEX IF NOT EXISTS idx_products_org ON public.products(organization_id);

-- 8. Stock Movements Table
CREATE TABLE IF NOT EXISTS public.stock_movements (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
    product_id uuid NOT NULL,
    doc_id uuid,
    qty_change numeric(15, 2) NOT NULL,
    reason text,
    created_at timestamp with time zone NOT NULL DEFAULT now(),
    CONSTRAINT fk_stock_movements_product FOREIGN KEY (product_id, organization_id) 
        REFERENCES public.products(id, organization_id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS idx_stock_movements_org ON public.stock_movements(organization_id);
CREATE INDEX IF NOT EXISTS idx_stock_movements_product ON public.stock_movements(organization_id, product_id);

-- 9. Invoices Table
CREATE TABLE IF NOT EXISTS public.invoices (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
    customer_id uuid,
    doc_no text NOT NULL,
    doc_type text NOT NULL CHECK (doc_type IN ('INVOICE', 'ESTIMATE', 'MEMO')),
    customer_name text NOT NULL,
    doc_date date NOT NULL,
    due_date date,
    tax_pct numeric(5, 2) NOT NULL DEFAULT 0.00,
    discount_pct numeric(5, 2) NOT NULL DEFAULT 0.00,
    status text NOT NULL DEFAULT 'draft',
    total numeric(15, 2) NOT NULL DEFAULT 0.00,
    balance_due numeric(15, 2) NOT NULL DEFAULT 0.00,
    created_at timestamp with time zone NOT NULL DEFAULT now(),
    CONSTRAINT uq_invoices_org_doc_no UNIQUE (organization_id, doc_no),
    CONSTRAINT uq_invoices_id_org UNIQUE (id, organization_id),
    CONSTRAINT fk_invoices_customer FOREIGN KEY (customer_id, organization_id) 
        REFERENCES public.customers(id, organization_id) ON DELETE SET NULL
);
CREATE INDEX IF NOT EXISTS idx_invoices_org ON public.invoices(organization_id);
CREATE INDEX IF NOT EXISTS idx_invoices_org_created ON public.invoices(organization_id, created_at DESC);

-- 10. Invoice Items Table
CREATE TABLE IF NOT EXISTS public.invoice_items (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
    invoice_id uuid NOT NULL,
    product_id uuid,
    product_name text,
    qty numeric(15, 2) NOT NULL DEFAULT 1.00,
    unit_price numeric(15, 2) NOT NULL DEFAULT 0.00,
    line_total numeric(15, 2) NOT NULL DEFAULT 0.00,
    CONSTRAINT fk_invoice_items_invoice FOREIGN KEY (invoice_id, organization_id) 
        REFERENCES public.invoices(id, organization_id) ON DELETE CASCADE,
    CONSTRAINT fk_invoice_items_product FOREIGN KEY (product_id, organization_id) 
        REFERENCES public.products(id, organization_id) ON DELETE SET NULL
);
CREATE INDEX IF NOT EXISTS idx_invoice_items_org ON public.invoice_items(organization_id);
CREATE INDEX IF NOT EXISTS idx_invoice_items_invoice ON public.invoice_items(organization_id, invoice_id);

-- 11. Estimates Table
CREATE TABLE IF NOT EXISTS public.estimates (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
    customer_id uuid,
    doc_no text NOT NULL,
    customer_name text NOT NULL,
    doc_date date NOT NULL,
    total numeric(15, 2) NOT NULL DEFAULT 0.00,
    status text NOT NULL DEFAULT 'draft',
    created_at timestamp with time zone NOT NULL DEFAULT now(),
    CONSTRAINT uq_estimates_org_doc_no UNIQUE (organization_id, doc_no),
    CONSTRAINT uq_estimates_id_org UNIQUE (id, organization_id),
    CONSTRAINT fk_estimates_customer FOREIGN KEY (customer_id, organization_id) 
        REFERENCES public.customers(id, organization_id) ON DELETE SET NULL
);
CREATE INDEX IF NOT EXISTS idx_estimates_org ON public.estimates(organization_id);

-- 12. Estimate Items Table
CREATE TABLE IF NOT EXISTS public.estimate_items (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
    estimate_id uuid NOT NULL,
    product_id uuid,
    product_name text,
    qty numeric(15, 2) NOT NULL DEFAULT 1.00,
    unit_price numeric(15, 2) NOT NULL DEFAULT 0.00,
    line_total numeric(15, 2) NOT NULL DEFAULT 0.00,
    CONSTRAINT fk_estimate_items_estimate FOREIGN KEY (estimate_id, organization_id) 
        REFERENCES public.estimates(id, organization_id) ON DELETE CASCADE,
    CONSTRAINT fk_estimate_items_product FOREIGN KEY (product_id, organization_id) 
        REFERENCES public.products(id, organization_id) ON DELETE SET NULL
);
CREATE INDEX IF NOT EXISTS idx_estimate_items_org ON public.estimate_items(organization_id);

-- 13. Memos Table
CREATE TABLE IF NOT EXISTS public.memos (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
    doc_no text NOT NULL,
    title text NOT NULL,
    content text,
    doc_date date NOT NULL,
    created_at timestamp with time zone NOT NULL DEFAULT now(),
    CONSTRAINT uq_memos_org_doc_no UNIQUE (organization_id, doc_no),
    CONSTRAINT uq_memos_id_org UNIQUE (id, organization_id)
);
CREATE INDEX IF NOT EXISTS idx_memos_org ON public.memos(organization_id);

-- 14. Memo Items Table
CREATE TABLE IF NOT EXISTS public.memo_items (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
    memo_id uuid NOT NULL,
    description text NOT NULL,
    amount numeric(15, 2) NOT NULL DEFAULT 0.00,
    CONSTRAINT fk_memo_items_memo FOREIGN KEY (memo_id, organization_id) 
        REFERENCES public.memos(id, organization_id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS idx_memo_items_org ON public.memo_items(organization_id);

-- 15. Approvals Table
CREATE TABLE IF NOT EXISTS public.approvals (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
    title text NOT NULL,
    requested_by text,
    status text NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING', 'APPROVED', 'REJECTED')),
    created_at timestamp with time zone NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_approvals_org ON public.approvals(organization_id);

-- 16. Audit Logs Table (Append-Only)
CREATE TABLE IF NOT EXISTS public.audit_logs (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
    action text NOT NULL,
    actor_id uuid NOT NULL,
    details jsonb,
    created_at timestamp with time zone NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_audit_logs_org ON public.audit_logs(organization_id);
CREATE INDEX IF NOT EXISTS idx_audit_logs_actor ON public.audit_logs(actor_id);

-- 17. Settings Table
CREATE TABLE IF NOT EXISTS public.settings (
    organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
    key text NOT NULL,
    value text NOT NULL DEFAULT '',
    PRIMARY KEY (organization_id, key)
);
CREATE INDEX IF NOT EXISTS idx_settings_org ON public.settings(organization_id);

-- 18. Sequences Table
CREATE TABLE IF NOT EXISTS public.sequences (
    organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
    doc_type text NOT NULL,
    next_no integer NOT NULL DEFAULT 1,
    PRIMARY KEY (organization_id, doc_type)
);
CREATE INDEX IF NOT EXISTS idx_sequences_org ON public.sequences(organization_id);

-- 19. Apply Immutability Triggers
DO $$
DECLARE
  t text;
BEGIN
  FOR t IN SELECT unnest(ARRAY[
    'roles', 'org_members', 'customers', 'products', 'stock_movements',
    'invoices', 'invoice_items', 'estimates', 'estimate_items',
    'memos', 'memo_items', 'approvals', 'audit_logs'
  ]) LOOP
    EXECUTE format('DROP TRIGGER IF EXISTS trg_immutable_org_id ON public.%I', t);
    EXECUTE format('CREATE TRIGGER trg_immutable_org_id BEFORE UPDATE ON public.%I FOR EACH ROW EXECUTE FUNCTION public.prevent_organization_id_update()', t);
  END LOOP;
END $$;

-- 20. Last Admin Protection Trigger
CREATE OR REPLACE FUNCTION public.protect_last_admin()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_admin_role_ids uuid[];
  v_remaining_admins int;
  v_org_id uuid;
BEGIN
  v_org_id := coalesce(OLD.organization_id, NEW.organization_id);

  SELECT array_agg(id) INTO v_admin_role_ids
  FROM public.roles
  WHERE organization_id = v_org_id AND lower(name) IN ('owner', 'admin');

  IF (TG_OP = 'DELETE') OR (TG_OP = 'UPDATE' AND (NEW.role_id <> OLD.role_id OR NEW.status <> 'active')) THEN
    IF OLD.role_id = ANY(v_admin_role_ids) AND OLD.status = 'active' THEN
      SELECT count(*) INTO v_remaining_admins
      FROM public.org_members
      WHERE organization_id = v_org_id
        AND role_id = ANY(v_admin_role_ids)
        AND status = 'active'
        AND id <> OLD.id;

      IF v_remaining_admins < 1 THEN
        RAISE EXCEPTION 'Cannot delete, demote or deactivate the last Administrator/Owner of the organization';
      END IF;
    END IF;
  END IF;

  RETURN coalesce(NEW, OLD);
END;
$$;

DROP TRIGGER IF EXISTS trg_protect_last_admin ON public.org_members;
CREATE TRIGGER trg_protect_last_admin
BEFORE UPDATE OR DELETE ON public.org_members
FOR EACH ROW EXECUTE FUNCTION public.protect_last_admin();

-- 21. Core Helper Functions
CREATE OR REPLACE FUNCTION public.is_org_member(p_org_id uuid)
RETURNS boolean
LANGUAGE sql
SECURITY DEFINER
STABLE
SET search_path = ''
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.org_members
    WHERE organization_id = p_org_id
      AND user_id = auth.uid()
      AND status = 'active'
  );
$$;

CREATE OR REPLACE FUNCTION public.has_permission(p_org_id uuid, p_module text, p_action text)
RETURNS boolean
LANGUAGE sql
SECURITY DEFINER
STABLE
SET search_path = ''
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.org_members m
    JOIN public.roles r ON r.id = m.role_id
    LEFT JOIN public.role_permissions rp ON rp.role_id = r.id
    WHERE m.organization_id = p_org_id
      AND m.user_id = auth.uid()
      AND m.status = 'active'
      AND (
        lower(r.name) IN ('owner', 'admin')
        OR (rp.module_key = p_module AND rp.action_key = p_action)
      )
  );
$$;

-- 22. Secure Atomic Document Counter RPC
CREATE OR REPLACE FUNCTION public.get_next_doc_number(p_org_id uuid, p_doc_type text)
RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_next integer;
  v_prefix text;
  v_normalized_type text;
BEGIN
  IF NOT public.is_org_member(p_org_id) THEN
    RAISE EXCEPTION 'Not a member of this organization';
  END IF;

  v_normalized_type := lower(p_doc_type);

  INSERT INTO public.sequences (organization_id, doc_type, next_no)
  VALUES (p_org_id, v_normalized_type, 2)
  ON CONFLICT (organization_id, doc_type)
  DO UPDATE SET next_no = sequences.next_no + 1
  RETURNING sequences.next_no - 1 INTO v_next;

  v_prefix := CASE upper(p_doc_type)
    WHEN 'INVOICE' THEN 'INV'
    WHEN 'ESTIMATE' THEN 'EST'
    WHEN 'MEMO' THEN 'MEM'
    ELSE 'DOC'
  END;

  RETURN v_prefix || '-' || lpad(v_next::text, 4, '0');
END;
$$;

-- 23. Enable & Force Row Level Security on ALL Business Tables
DO $$
DECLARE
  tbl text;
BEGIN
  FOR tbl IN SELECT unnest(ARRAY[
    'organizations', 'roles', 'role_permissions', 'org_members',
    'customers', 'products', 'stock_movements', 'invoices', 'invoice_items',
    'estimates', 'estimate_items', 'memos', 'memo_items',
    'approvals', 'audit_logs', 'settings', 'sequences'
  ]) LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', tbl);
    EXECUTE format('ALTER TABLE public.%I FORCE ROW LEVEL SECURITY', tbl);
  END LOOP;
END $$;

-- 24. Revoke public/anon access
REVOKE ALL ON ALL TABLES IN SCHEMA public FROM anon;
GRANT SELECT ON ALL TABLES IN SCHEMA public TO authenticated;
GRANT INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO authenticated;

-- Revoke write privileges on audit_logs (append-only)
REVOKE UPDATE, DELETE ON public.audit_logs FROM authenticated;

-- 25. RLS Policies Definition
-- Organizations
DROP POLICY IF EXISTS "org_select_member" ON public.organizations;
CREATE POLICY "org_select_member" ON public.organizations FOR SELECT TO authenticated
  USING (is_org_member(id));

-- Roles
DROP POLICY IF EXISTS "roles_select" ON public.roles;
CREATE POLICY "roles_select" ON public.roles FOR SELECT TO authenticated
  USING (is_org_member(organization_id));

DROP POLICY IF EXISTS "roles_write" ON public.roles;
CREATE POLICY "roles_write" ON public.roles FOR ALL TO authenticated
  USING (has_permission(organization_id, 'team', 'manage_roles'))
  WITH CHECK (has_permission(organization_id, 'team', 'manage_roles'));

-- Role Permissions
DROP POLICY IF EXISTS "rp_select" ON public.role_permissions;
CREATE POLICY "rp_select" ON public.role_permissions FOR SELECT TO authenticated
  USING (EXISTS (SELECT 1 FROM public.roles r WHERE r.id = role_permissions.role_id AND is_org_member(r.organization_id)));

DROP POLICY IF EXISTS "rp_write" ON public.role_permissions;
CREATE POLICY "rp_write" ON public.role_permissions FOR ALL TO authenticated
  USING (EXISTS (SELECT 1 FROM public.roles r WHERE r.id = role_permissions.role_id AND has_permission(r.organization_id, 'team', 'manage_roles')))
  WITH CHECK (EXISTS (SELECT 1 FROM public.roles r WHERE r.id = role_permissions.role_id AND has_permission(r.organization_id, 'team', 'manage_roles')));

-- Org Members
DROP POLICY IF EXISTS "members_select" ON public.org_members;
CREATE POLICY "members_select" ON public.org_members FOR SELECT TO authenticated
  USING (user_id = auth.uid() OR has_permission(organization_id, 'team', 'view'));

DROP POLICY IF EXISTS "members_insert" ON public.org_members;
CREATE POLICY "members_insert" ON public.org_members FOR INSERT TO authenticated
  WITH CHECK (has_permission(organization_id, 'team', 'manage_members'));

DROP POLICY IF EXISTS "members_update" ON public.org_members;
CREATE POLICY "members_update" ON public.org_members FOR UPDATE TO authenticated
  USING (has_permission(organization_id, 'team', 'manage_members'))
  WITH CHECK (has_permission(organization_id, 'team', 'manage_members'));

DROP POLICY IF EXISTS "members_delete" ON public.org_members;
CREATE POLICY "members_delete" ON public.org_members FOR DELETE TO authenticated
  USING (has_permission(organization_id, 'team', 'manage_members'));

-- Customers
DROP POLICY IF EXISTS "customers_select" ON public.customers;
CREATE POLICY "customers_select" ON public.customers FOR SELECT TO authenticated
  USING (has_permission(organization_id, 'invoices', 'view') OR has_permission(organization_id, 'estimates', 'view'));

DROP POLICY IF EXISTS "customers_insert" ON public.customers;
CREATE POLICY "customers_insert" ON public.customers FOR INSERT TO authenticated
  WITH CHECK (has_permission(organization_id, 'invoices', 'create') OR has_permission(organization_id, 'estimates', 'create'));

DROP POLICY IF EXISTS "customers_update" ON public.customers;
CREATE POLICY "customers_update" ON public.customers FOR UPDATE TO authenticated
  USING (has_permission(organization_id, 'invoices', 'create') OR has_permission(organization_id, 'estimates', 'create'))
  WITH CHECK (has_permission(organization_id, 'invoices', 'create') OR has_permission(organization_id, 'estimates', 'create'));

DROP POLICY IF EXISTS "customers_delete" ON public.customers;
CREATE POLICY "customers_delete" ON public.customers FOR DELETE TO authenticated
  USING (has_permission(organization_id, 'invoices', 'delete') OR has_permission(organization_id, 'estimates', 'delete'));

-- Products
DROP POLICY IF EXISTS "products_select" ON public.products;
CREATE POLICY "products_select" ON public.products FOR SELECT TO authenticated
  USING (has_permission(organization_id, 'inventory', 'view'));

DROP POLICY IF EXISTS "products_insert" ON public.products;
CREATE POLICY "products_insert" ON public.products FOR INSERT TO authenticated
  WITH CHECK (has_permission(organization_id, 'inventory', 'create'));

DROP POLICY IF EXISTS "products_update" ON public.products;
CREATE POLICY "products_update" ON public.products FOR UPDATE TO authenticated
  USING (has_permission(organization_id, 'inventory', 'edit'))
  WITH CHECK (has_permission(organization_id, 'inventory', 'edit'));

DROP POLICY IF EXISTS "products_delete" ON public.products;
CREATE POLICY "products_delete" ON public.products FOR DELETE TO authenticated
  USING (has_permission(organization_id, 'inventory', 'delete'));

-- Stock Movements
DROP POLICY IF EXISTS "movements_select" ON public.stock_movements;
CREATE POLICY "movements_select" ON public.stock_movements FOR SELECT TO authenticated
  USING (has_permission(organization_id, 'inventory', 'view'));

DROP POLICY IF EXISTS "movements_insert" ON public.stock_movements;
CREATE POLICY "movements_insert" ON public.stock_movements FOR INSERT TO authenticated
  WITH CHECK (has_permission(organization_id, 'inventory', 'create') OR has_permission(organization_id, 'inventory', 'adjust_stock'));

-- Invoices
DROP POLICY IF EXISTS "invoices_select" ON public.invoices;
CREATE POLICY "invoices_select" ON public.invoices FOR SELECT TO authenticated
  USING (has_permission(organization_id, 'invoices', 'view'));

DROP POLICY IF EXISTS "invoices_insert" ON public.invoices;
CREATE POLICY "invoices_insert" ON public.invoices FOR INSERT TO authenticated
  WITH CHECK (has_permission(organization_id, 'invoices', 'create'));

DROP POLICY IF EXISTS "invoices_update" ON public.invoices;
CREATE POLICY "invoices_update" ON public.invoices FOR UPDATE TO authenticated
  USING (has_permission(organization_id, 'invoices', 'edit'))
  WITH CHECK (has_permission(organization_id, 'invoices', 'edit'));

DROP POLICY IF EXISTS "invoices_delete" ON public.invoices;
CREATE POLICY "invoices_delete" ON public.invoices FOR DELETE TO authenticated
  USING (has_permission(organization_id, 'invoices', 'delete'));

-- Invoice Items
DROP POLICY IF EXISTS "inv_items_select" ON public.invoice_items;
CREATE POLICY "inv_items_select" ON public.invoice_items FOR SELECT TO authenticated
  USING (has_permission(organization_id, 'invoices', 'view'));

DROP POLICY IF EXISTS "inv_items_insert" ON public.invoice_items;
CREATE POLICY "inv_items_insert" ON public.invoice_items FOR INSERT TO authenticated
  WITH CHECK (has_permission(organization_id, 'invoices', 'create'));

DROP POLICY IF EXISTS "inv_items_update" ON public.invoice_items;
CREATE POLICY "inv_items_update" ON public.invoice_items FOR UPDATE TO authenticated
  USING (has_permission(organization_id, 'invoices', 'edit'))
  WITH CHECK (has_permission(organization_id, 'invoices', 'edit'));

DROP POLICY IF EXISTS "inv_items_delete" ON public.invoice_items;
CREATE POLICY "inv_items_delete" ON public.invoice_items FOR DELETE TO authenticated
  USING (has_permission(organization_id, 'invoices', 'delete'));

-- Estimates & Items
DROP POLICY IF EXISTS "estimates_select" ON public.estimates;
CREATE POLICY "estimates_select" ON public.estimates FOR SELECT TO authenticated
  USING (has_permission(organization_id, 'estimates', 'view'));

DROP POLICY IF EXISTS "estimates_insert" ON public.estimates;
CREATE POLICY "estimates_insert" ON public.estimates FOR INSERT TO authenticated
  WITH CHECK (has_permission(organization_id, 'estimates', 'create'));

DROP POLICY IF EXISTS "estimates_update" ON public.estimates;
CREATE POLICY "estimates_update" ON public.estimates FOR UPDATE TO authenticated
  USING (has_permission(organization_id, 'estimates', 'edit'))
  WITH CHECK (has_permission(organization_id, 'estimates', 'edit'));

DROP POLICY IF EXISTS "estimates_delete" ON public.estimates;
CREATE POLICY "estimates_delete" ON public.estimates FOR DELETE TO authenticated
  USING (has_permission(organization_id, 'estimates', 'delete'));

DROP POLICY IF EXISTS "est_items_select" ON public.estimate_items;
CREATE POLICY "est_items_select" ON public.estimate_items FOR SELECT TO authenticated
  USING (has_permission(organization_id, 'estimates', 'view'));

DROP POLICY IF EXISTS "est_items_insert" ON public.estimate_items;
CREATE POLICY "est_items_insert" ON public.estimate_items FOR INSERT TO authenticated
  WITH CHECK (has_permission(organization_id, 'estimates', 'create'));

-- Memos & Items
DROP POLICY IF EXISTS "memos_select" ON public.memos;
CREATE POLICY "memos_select" ON public.memos FOR SELECT TO authenticated
  USING (has_permission(organization_id, 'memos', 'view'));

DROP POLICY IF EXISTS "memos_insert" ON public.memos;
CREATE POLICY "memos_insert" ON public.memos FOR INSERT TO authenticated
  WITH CHECK (has_permission(organization_id, 'memos', 'create'));

DROP POLICY IF EXISTS "memo_items_select" ON public.memo_items;
CREATE POLICY "memo_items_select" ON public.memo_items FOR SELECT TO authenticated
  USING (has_permission(organization_id, 'memos', 'view'));

DROP POLICY IF EXISTS "memo_items_insert" ON public.memo_items;
CREATE POLICY "memo_items_insert" ON public.memo_items FOR INSERT TO authenticated
  WITH CHECK (has_permission(organization_id, 'memos', 'create'));

-- Approvals
DROP POLICY IF EXISTS "approvals_select" ON public.approvals;
CREATE POLICY "approvals_select" ON public.approvals FOR SELECT TO authenticated
  USING (has_permission(organization_id, 'approvals', 'view'));

DROP POLICY IF EXISTS "approvals_insert" ON public.approvals;
CREATE POLICY "approvals_insert" ON public.approvals FOR INSERT TO authenticated
  WITH CHECK (has_permission(organization_id, 'approvals', 'create'));

DROP POLICY IF EXISTS "approvals_update" ON public.approvals;
CREATE POLICY "approvals_update" ON public.approvals FOR UPDATE TO authenticated
  USING (has_permission(organization_id, 'approvals', 'approve'))
  WITH CHECK (has_permission(organization_id, 'approvals', 'approve'));

-- Audit Logs
DROP POLICY IF EXISTS "audit_select" ON public.audit_logs;
CREATE POLICY "audit_select" ON public.audit_logs FOR SELECT TO authenticated
  USING (has_permission(organization_id, 'audit', 'view'));

DROP POLICY IF EXISTS "audit_insert" ON public.audit_logs;
CREATE POLICY "audit_insert" ON public.audit_logs FOR INSERT TO authenticated
  WITH CHECK (is_org_member(organization_id));

-- Settings
DROP POLICY IF EXISTS "settings_select" ON public.settings;
CREATE POLICY "settings_select" ON public.settings FOR SELECT TO authenticated
  USING (has_permission(organization_id, 'settings', 'view'));

DROP POLICY IF EXISTS "settings_insert" ON public.settings;
CREATE POLICY "settings_insert" ON public.settings FOR INSERT TO authenticated
  WITH CHECK (has_permission(organization_id, 'settings', 'manage_organization'));

DROP POLICY IF EXISTS "settings_update" ON public.settings;
CREATE POLICY "settings_update" ON public.settings FOR UPDATE TO authenticated
  USING (has_permission(organization_id, 'settings', 'manage_organization'))
  WITH CHECK (has_permission(organization_id, 'settings', 'manage_organization'));

-- Sequences
DROP POLICY IF EXISTS "sequences_select" ON public.sequences;
CREATE POLICY "sequences_select" ON public.sequences FOR SELECT TO authenticated
  USING (is_org_member(organization_id));

DROP POLICY IF EXISTS "sequences_insert" ON public.sequences;
CREATE POLICY "sequences_insert" ON public.sequences FOR INSERT TO authenticated
  WITH CHECK (has_permission(organization_id, 'invoices', 'create'));

DROP POLICY IF EXISTS "sequences_update" ON public.sequences;
CREATE POLICY "sequences_update" ON public.sequences FOR UPDATE TO authenticated
  USING (has_permission(organization_id, 'invoices', 'create'))
  WITH CHECK (has_permission(organization_id, 'invoices', 'create'));

-- 26. Dashboard View & RPC with Security Isolation
CREATE OR REPLACE VIEW public.v_dashboard_summary AS
SELECT 
  organization_id,
  count(id) AS total_invoices,
  coalesce(sum(total), 0) AS total_revenue,
  coalesce(sum(balance_due), 0) AS total_outstanding
FROM public.invoices
GROUP BY organization_id;

CREATE OR REPLACE FUNCTION public.get_dashboard_metrics(p_org_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_res jsonb;
BEGIN
  IF NOT public.has_permission(p_org_id, 'dashboard', 'view') AND NOT public.is_org_member(p_org_id) THEN
    RAISE EXCEPTION 'Access denied to organization dashboard';
  END IF;

  SELECT jsonb_build_object(
    'total_invoices', coalesce(count(i.id), 0),
    'total_invoiced', coalesce(sum(i.total), 0),
    'stock_value', coalesce((
      SELECT sum(p.price * p.stock_qty)
      FROM public.products p
      WHERE p.organization_id = p_org_id
    ), 0),
    'low_stock_count', coalesce((
      SELECT count(*)
      FROM public.products p
      WHERE p.organization_id = p_org_id AND p.stock_qty <= p.min_stock
    ), 0)
  ) INTO v_res
  FROM public.invoices i
  WHERE i.organization_id = p_org_id;

  RETURN v_res;
END;
$$;

COMMIT;
