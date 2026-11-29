#!/bin/zsh
# Publica Mis Finanzas en GitHub Pages. Se corre una sola vez desde la carpeta del proyecto.
set -e
cd "$(dirname "$0")"

# 1) Repositorio público en GitHub (necesario para GitHub Pages gratis) y primer push
if ! git remote get-url origin >/dev/null 2>&1; then
  gh repo create mis-finanzas --public --source=. --remote=origin --push
else
  git push -u origin main
fi

# 2) Llaves públicas de la nube para que la app publicada sincronice
gh secret set VITE_SUPABASE_URL --body "https://lszpzqxshpexzqfjucct.supabase.co"
gh secret set VITE_SUPABASE_ANON_KEY --body "sb_publishable_bvddUs61r6__sJ55JroFXA_ZS29nj__"

# 3) Activa GitHub Pages con el flujo de trabajo y lanza la primera publicación
gh api -X POST repos/jsotoa1/mis-finanzas/pages -f build_type=workflow >/dev/null 2>&1 || true
gh workflow run deploy.yml || true

echo
echo "Listo. En 2 o 3 minutos la app estará en: https://jsotoa1.github.io/mis-finanzas/"
echo "Progreso: gh run watch"
