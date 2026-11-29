-- Cuadra · registro rápido desde Atajos, Apple Watch, Siri y automatizaciones de Wallet.
-- Una llave personal por dispositivo/atajo; el movimiento entra como "pendiente" si falta categoría.

-- Llaves de API personales (solo se guarda el hash)
create table public.api_keys (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  name text not null,                       -- "iPhone atajo", "Watch", "Wallet"
  key_hash text not null unique,            -- sha256 de la llave
  key_prefix text not null,                 -- primeros 8 caracteres, para reconocerla
  last_used_at timestamptz,
  revoked boolean not null default false,
  created_at timestamptz not null default now()
);
alter table public.api_keys enable row level security;
create policy "mis llaves" on public.api_keys for all using (user_id = auth.uid()) with check (user_id = auth.uid() and public.can_edit(workspace_id));

-- Reglas comercio → categoría/cuenta (se aprenden al confirmar)
create table public.merchant_rules (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  pattern text not null,                    -- texto a buscar en el comercio, en minúsculas
  category_id uuid references public.categories(id) on delete cascade,
  account_id uuid references public.accounts(id) on delete set null,
  hits integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  unique (workspace_id, pattern)
);
alter table public.merchant_rules enable row level security;
create policy "merchant_rules_select" on public.merchant_rules for select using (public.is_member(workspace_id));
create policy "merchant_rules_write" on public.merchant_rules for all using (public.can_edit(workspace_id)) with check (public.can_edit(workspace_id));
create trigger merchant_rules_updated_at before update on public.merchant_rules for each row execute function public.set_updated_at();

-- Movimientos: origen y estado
alter table public.transactions
  add column if not exists source text not null default 'app'      -- app | shortcut | wallet | watch | import
    check (source in ('app','shortcut','wallet','watch','import')),
  add column if not exists status text not null default 'confirmed' -- pending = falta categoría/cuenta por confirmar
    check (status in ('pending','confirmed')),
  add column if not exists merchant text,                            -- comercio tal como llegó
  add column if not exists external_id text;                         -- id de la transacción de Wallet, evita duplicados
create unique index if not exists transactions_external_id on public.transactions (workspace_id, external_id) where external_id is not null;

-- Función usada por la Edge Function (service role) para resolver la llave
create or replace function public.resolve_api_key(p_hash text)
returns table (workspace_id uuid, user_id uuid, key_id uuid)
language sql security definer set search_path = public as $$
  update public.api_keys k set last_used_at = now()
  where k.key_hash = p_hash and not k.revoked
  returning k.workspace_id, k.user_id, k.id;
$$;
revoke all on function public.resolve_api_key(text) from public, anon, authenticated;
