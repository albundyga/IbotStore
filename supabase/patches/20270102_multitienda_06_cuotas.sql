-- Multitienda - Paso 6: cuotas aisladas a traves de su venta.
--
-- cuotas NO lleva tienda_id por normalizacion: la tienda se obtiene con
-- cuotas.venta_id -> ventas.tienda_id.
--
-- Cambios:
--   1. Funcion es_miembro_de_venta(venta_id) para RLS.
--   2. RLS de cuotas por pertenencia a la tienda de la venta.
--   3. Indice cuotas(venta_id).
--   4. Unicidad de referencia_pago por venta, no global.
--
-- Aplicar con:
--   npx supabase@latest db query --remote --yes --file supabase/patches/20270102_multitienda_06_cuotas.sql

BEGIN;

-- 1) Pertenencia a la tienda a traves de la venta.
CREATE OR REPLACE FUNCTION public.es_miembro_de_venta(p_venta_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $function$
  SELECT EXISTS (
    SELECT 1
    FROM public.ventas v
    WHERE v.id = p_venta_id
      AND public.es_miembro_tienda(v.tienda_id)
  );
$function$;

REVOKE ALL ON FUNCTION public.es_miembro_de_venta(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.es_miembro_de_venta(uuid) TO authenticated, service_role;

-- 2) Indice para joins y filtros por venta.
CREATE INDEX IF NOT EXISTS idx_cuotas_venta_id
  ON public.cuotas USING btree (venta_id);

-- 3) RLS de cuotas por tienda de la venta.
ALTER TABLE public.cuotas ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS cuotas_admin_all ON public.cuotas;
CREATE POLICY cuotas_admin_all ON public.cuotas
  FOR ALL
  TO authenticated
  USING (public.es_miembro_de_venta(venta_id))
  WITH CHECK (public.es_miembro_de_venta(venta_id));

-- 4) Referencia unica dentro de cada venta, no global entre tiendas.
--    Se mantiene la misma semantica para referencias vacias/nulas.
DROP INDEX IF EXISTS public.idx_cuotas_referencia_unica;

CREATE UNIQUE INDEX IF NOT EXISTS idx_cuotas_venta_referencia_unica
  ON public.cuotas USING btree (venta_id, referencia_pago)
  WHERE referencia_pago IS NOT NULL
    AND referencia_pago <> ''::text;

COMMIT;
