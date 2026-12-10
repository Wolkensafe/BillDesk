/* Supabase migration - create all tables from original SQLite schema */

-- settings
create table if not exists settings (
  org_id text not null default 'default',
  key text not null,
  value text not null default '',
  primary key (org_id, key)
);

-- products
create table if not exists products (
  org_id text not null default 'default',
  product_id text not null,
  name text not null,
  unit text not null default 'pcs',
  price numeric not null default 0,
  stock_qty numeric not null default 0,
  min_stock numeric not null default 0,
  description text default '',
  hsn_code text default '',
  gst_rate numeric not null default 0,
  primary key (org_id, product_id)
);

-- customers
create table if not exists customers (
  org_id text not null default 'default',
  customer_id text not null,
  name text not null,
  phone text default '',
  email text default '',
  address text default '',
  gstin text default '',
  billing_address text default '',
  shipping_address text default '',
  state text default '',
  primary key (org_id, customer_id)
);

-- documents
create table if not exists documents (
  org_id text not null default 'default',
  doc_id text primary key,
  doc_no text not null,
  doc_type text not null check (doc_type in ('INVOICE','ESTIMATE','MEMO')),
  customer_name text not null,
  doc_date text not null,
  tax_pct numeric not null default 0,
  discount_pct numeric not null default 0,
  status text not null default 'PENDING',
  total numeric not null default 0,
  customer_id text default '',
  customer_gstin text default '',
  billing_address text default '',
  shipping_address text default '',
  place_of_supply text default '',
  terms text default '',
  due_date text default '',
  tax_type text default 'INTRA_STATE',
  cgst numeric default 0,
  sgst numeric default 0,
  igst numeric default 0,
  balance_due numeric default 0,
  unique (org_id, doc_no)
);

-- document_items
create table if not exists document_items (
  org_id text not null default 'default',
  id text primary key,
  doc_id text not null references documents(doc_id) on delete cascade,
  product_id text default '',
  product_name text default '',
  qty numeric not null default 0,
  unit_price numeric not null default 0,
  line_total numeric not null default 0,
  description text default '',
  hsn_code text default '',
  gst_rate numeric not null default 0
);

-- stock_movements
create table if not exists stock_movements (
  org_id text not null default 'default',
  id text primary key,
  product_id text not null,
  doc_id text default '',
  qty_change numeric not null default 0,
  reason text default '',
  created_at text not null
);

-- sequences
create table if not exists sequences (
  org_id text not null default 'default',
  doc_type text not null,
  next_no integer not null default 1,
  primary key (org_id, doc_type)
);

-- organizations
create table if not exists organizations (
  org_id text primary key,
  org_name text not null,
  username text default '',
  contact_name text default '',
  email text not null,
  phone text default '',
  logo text default '',
  address text default '',
  gstin text default '',
  status text not null default 'PENDING_APPROVAL',
  approval_token text default '',
  created_at text not null,
  approved_at text default '',
  rejected_at text default '',
  rejection_reason text default '',
  spreadsheet_id text default '',
  user_id text default '',
  phone_alias text default '',
  password_hash text not null default '',
  must_change_password integer not null default 1,
  current_session_token text default '',
  password_changed_at text default ''
);
