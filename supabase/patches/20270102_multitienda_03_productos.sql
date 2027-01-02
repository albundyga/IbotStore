-- Multitienda - Paso 3: tienda_id en productos, RLS por tienda y catalogo publico por slug.
--
-- Los productos actuales se asignan a ibotstore. El default temporal de
-- tienda_id mantiene funcionando el alta de productos del panel actual mientras
-- el frontend aprende a enviar la tienda activa.
--
-- La policy publica anonima anterior (USING true) se sustituye por:
--   1. Una policy temporal SOLO para ibotstore que mantiene el catalogo actual.
--   2. Una RPC publica obtener_catalogo_tienda(p_slug) para el catalogo nuevo.
-- La policy temporal se retirara cuando el frontend use la RPC.
--
-- Aplicar con:
--   npx supabase@latest db query --remote --yes --file supabase/patches/20270102_multitienda_03_productos.sql

BEGIN;

-- 1) Verificar la tienda semilla.
DO $do$
DECLARE
  v_tienda_id uuid;
BEGIN
  SELECT id INTO v_tienda_id
  FROM public.tiendas
  WHERE slug = 'ibotstore';

  IF v_tienda_id IS NULL THEN
    RAISE EXCEPTION 'No existe la tienda semilla ibotstore (ejecutar primero el paso 1).';
  END IF;
END;
$do$;

-- 2) Clave de tienda, backfill y default temporal.
ALTER TABLE public.productos
  ADD COLUMN IF NOT EXISTS tienda_id uuid;

UPDATE public.productos
SET tienda_id = (SELECT id FROM public.tiendas WHERE slug = 'ibotstore')
WHERE tienda_id IS NULL;

DO $do$
DECLARE
  v_tienda_id uuid;
BEGIN
  SELECT id INTO v_tienda_id
  FROM public.tiendas
  WHERE slug = 'ibotstore';

  EXECUTE format(
    'ALTER TABLE public.productos ALTER COLUMN tienda_id SET DEFAULT %L::uuid',
    v_tienda_id
  );
END;
$do$;

ALTER TABLE public.productos
  ALTER COLUMN tienda_id SET NOT NULL;

-- 3) Integridad referencial e indice.
DO $do$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'productos_tienda_id_fkey'
      AND conrelid = 'public.productos'::regclass
  ) THEN
    ALTER TABLE public.productos
      ADD CONSTRAINT productos_tienda_id_fkey
      FOREIGN KEY (tienda_id) REFERENCES public.tiendas(id) ON DELETE RESTRICT;
  END IF;
END;
$do$;

CREATE INDEX IF NOT EXISTS idx_productos_tienda_id
  ON public.productos USING btree (tienda_id);

COMMENT ON COLUMN public.productos.tienda_id IS
  'Tienda duena del producto y de su precio. Aisla el catalogo por tienda.';

-- 4) RLS de administracion: solo miembros de la tienda (o service_role).
--    No se usa el bypass de superadmin en datos de negocio para evitar que la
--    sesion de ibotstore mezcle el catalogo de otra tienda mientras el frontend
--    todavia no tiene selector de tienda activa.
ALTER TABLE public.productos ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "productos_admin_all" ON public.productos;
DROP POLICY IF EXISTS "productos_public_select" ON public.productos;
DROP POLICY IF EXISTS productos_publicos_legacy_ibotstore ON public.productos;

CREATE POLICY productos_admin_all ON public.productos
  FOR ALL
  TO authenticated
  USING (public.es_miembro_tienda(tienda_id))
  WITH CHECK (public.es_miembro_tienda(tienda_id));

-- Compatibilidad temporal con el catalogo publico actual de ibotstore, que
-- consulta la tabla directamente como anon. Solo expone productos activos de
-- ibotstore. Se eliminara cuando el frontend llame a obtener_catalogo_tienda().
CREATE POLICY productos_publicos_legacy_ibotstore ON public.productos
  FOR SELECT
  TO anon
  USING (
    tienda_id = 'feeb369d-a17d-4c3e-9aef-11b69e036c2a'::uuid
    AND COALESCE(activo, true) = true
  );

-- 5) Catalogo publico por tienda. Devuelve solo productos activos de una tienda
--    activa y omite campos internos (tienda_id, url_fuente).
CREATE OR REPLACE FUNCTION public.obtener_catalogo_tienda(p_slug text)
RETURNS SETOF jsonb
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $function$
  SELECT to_jsonb(p) - 'tienda_id' - 'url_fuente'
  FROM public.productos p
  JOIN public.tiendas t ON t.id = p.tienda_id
  WHERE t.slug = lower(btrim(COALESCE(p_slug, '')))
    AND t.activa = true
    AND COALESCE(p.activo, true) = true
  ORDER BY p.modelo;
$function$;

REVOKE ALL ON FUNCTION public.obtener_catalogo_tienda(text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.obtener_catalogo_tienda(text) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.obtener_catalogo_tienda(text) TO service_role;

-- productos_service_role_all y los GRANT existentes se conservan.

COMMIT;
