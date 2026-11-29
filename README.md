# Mis Finanzas

Finanzas personales multiusuario: gastos, ingresos, tarjetas, deudas en cuotas, metas y presupuestos.
Web app instalable (PWA), funciona sin internet y sincroniza con la nube cuando hay cuenta.

## Stack

- Frontend: React + TypeScript + Vite, PWA con `vite-plugin-pwa`.
- Caché local: IndexedDB con Dexie. Toda escritura va primero a local y a un *outbox*.
- Nube: Supabase (Postgres + Auth + RLS). Esquema en `supabase/migrations/0001_init.sql`.
- Hospedaje del frontend: GitHub Pages (`.github/workflows/deploy.yml`).

## Modelo

Todo cuelga de un **espacio** (`workspaces`) con miembros y roles. Las tablas de dominio
(`categories`, `accounts`, `transactions`, `budgets`, `statements`, `payment_plans`, `goals`,
`recurring_rules`, `reminder_rules`) llevan `workspace_id`; RLS garantiza que cada usuario solo vea
sus espacios. Dinero en centavos enteros. Borrado lógico con `deleted_at`. Catálogos editables desde la app.

## Correr en local

```bash
npm install
npm run dev
```

Sin variables de entorno la app corre 100 % local (sin cuenta). Para la nube copia `.env.example`
a `.env` y rellena `VITE_SUPABASE_URL` y `VITE_SUPABASE_ANON_KEY`.

## Activar la nube (una vez)

1. Crear proyecto en <https://supabase.com> (plan gratis).
2. SQL Editor → pegar y ejecutar `supabase/migrations/0001_init.sql`.
3. Authentication → Providers → Email: activar. Opcional: desactivar "Confirm email" para entrar sin correo de confirmación.
4. Settings → API: copiar *Project URL* y *anon public key* al `.env` (local) y a los *Secrets* del repositorio en GitHub (`VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`).
5. En la app: Ajustes → Cuenta y sincronización → crear cuenta → "Subir este espacio a la nube".

## Publicar

1. Crear repositorio en GitHub y subir este proyecto a la rama `main`.
2. Settings → Pages → Source: GitHub Actions.
3. Cada push a `main` publica en `https://<usuario>.github.io/<repo>/`.
4. En el iPhone: abrir la URL en Safari → Compartir → "Agregar a pantalla de inicio".

## Fases

- **1 (esta):** espacio, catálogos, movimientos, presupuestos, tarjetas con cortes, planes de pago, metas, PWA, caché local, sync básica, importación inicial.
- **2:** recurrencias automáticas, notificaciones push (Edge Function + pg_cron), reporte semanal por correo, inversiones con valoraciones.
- **3:** invitaciones y roles, bitácora de cambios, importación de facturas XML (SAT) y estados de cuenta.
