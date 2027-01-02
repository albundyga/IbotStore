-- Multitienda - Paso 7: movimientos_mercantil ligados a tienda.
--
-- Cambios:
--   1. tienda_id con backfill desde la cuota/venta o a ibotstore.
--   2. FK a tiendas, indice por tienda/fecha y unicidad por tienda.
--   3. RLS de lectura por membresia.
--   4. Trigger que impide enlazar una cuota de otra tienda.
--
-- La unicidad global anterior (fecha, referencia, monto) se conserva por
-- compatibilidad: la Edge Function mercantil-movimientos aun hace upsert con
-- onConflict "fecha_movimiento,referencia,monto_bs". Cuando esa funcion pase
-- a usar tienda_id se elimina la unicidad global.
--
-- Aplicar con:
--   npx supabase@latest db query --remote --yes --file supabase/patches/20270102_multitienda_07_movimientos_mercantil.sql

BEGIN;

DO $do$
DECLARE
  v_tienda_id uuid;
BEGIN
  SELECT id INTO v_tienda_id FROM public.tiendas WHERE slug = 'ibotstore';
  IF v_tienda_id IS NULL THEN
    RAISE EXCEPTION 'No existe la tienda semilla ibotstore.';
  END IF;
END;
$do$;

-- 1) tienda_id y backfill.
ALTER TABLE public.movimientos_mercantil
  ADD COLUMN IF NOT EXISTS tienda_id uuid;

UPDATE public.movimientos_mercantil m
SET tienda_id = v.tienda_id
FROM public.cuotas c
JOIN public.ventas v ON v.id = c.venta_id
WHERE m.cuota_id = c.id
  AND m.tienda_id IS NULL;

UPDATE public.movimientos_mercantil
SET tienda_id = (SELECT id FROM public.tiendas WHERE slug = 'ibotstore')
WHERE tienda_id IS NULL;

DO $do$
DECLARE
  v_tienda_id uuid;
BEGIN
  SELECT id INTO v_tienda_id FROM public.tiendas WHERE slug = 'ibotstore';
  EXECUTE format(
    'ALTER TABLE public.movimientos_mercantil ALTER COLUMN tienda_id SET DEFAULT %L::uuid',
    v_tienda_id
  );
END;
$do$;

ALTER TABLE public.movimientos_mercantil
  ALTER COLUMN tienda_id SET NOT NULL;

DO $do$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'movimientos_mercantil_tienda_id_fkey'
      AND conrelid = 'public.movimientos_mercantil'::regclass
  ) THEN
    ALTER TABLE public.movimientos_mercantil
      ADD CONSTRAINT movimientos_mercantil_tienda_id_fkey
      FOREIGN KEY (tienda_id) REFERENCES public.tiendas(id) ON DELETE RESTRICT;
  END IF;
END;
$do$;

CREATE INDEX IF NOT EXISTS idx_movimientos_mercantil_tienda_fecha
  ON public.movimientos_mercantil USING btree (tienda_id, fecha_movimiento DESC);

-- 2) Unicidad por tienda (se agrega la nueva; la global se mantiene temporalmente).
DO $do$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM (
      SELECT tienda_id, fecha_movimiento, referencia, monto_bs
      FROM public.movimientos_mercantil
      GROUP BY tienda_id, fecha_movimiento, referencia, monto_bs
      HAVING count(*) > 1
    ) d
  ) THEN
    RAISE EXCEPTION 'Hay movimientos duplicados por tienda; resolver antes de crear la unicidad.';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'movimientos_mercantil_tienda_unico'
      AND conrelid = 'public.movimientos_mercantil'::regclass
  ) THEN
    ALTER TABLE public.movimientos_mercantil
      ADD CONSTRAINT movimientos_mercantil_tienda_unico
      UNIQUE (tienda_id, fecha_movimiento, referencia, monto_bs);
  END IF;
END;
$do$;

-- 3) RLS de lectura por membresia.
ALTER TABLE public.movimientos_mercantil ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS movimientos_mercantil_admin_select ON public.movimientos_mercantil;
CREATE POLICY movimientos_mercantil_admin_select ON public.movimientos_mercantil
  FOR SELECT
  TO authenticated
  USING (public.es_miembro_tienda(tienda_id));

-- 4) La cuota enlazada debe pertenecer a la tienda del movimiento.
CREATE OR REPLACE FUNCTION public.validar_movimiento_tienda_cuota()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $function$
BEGIN
  IF NEW.cuota_id IS NOT NULL THEN
    IF NOT EXISTS (
      SELECT 1
      FROM public.cuotas c
      JOIN public.ventas v ON v.id = c.venta_id
      WHERE c.id = NEW.cuota_id
        AND v.tienda_id = NEW.tienda_id
    ) THEN
      RAISE EXCEPTION 'La cuota % no pertenece a la tienda del movimiento.', NEW.cuota_id
        USING ERRCODE = 'foreign_key_violation';
    END IF;
  END IF;

  RETURN NEW;
END;
$function$;

REVOKE ALL ON FUNCTION public.validar_movimiento_tienda_cuota() FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION public.validar_movimiento_tienda_cuota() FROM postgres;
GRANT EXECUTE ON FUNCTION public.validar_movimiento_tienda_cuota() TO postgres;

DROP TRIGGER IF EXISTS trg_movimientos_validar_tienda_cuota ON public.movimientos_mercantil;
CREATE TRIGGER trg_movimientos_validar_tienda_cuota
  BEFORE INSERT OR UPDATE OF tienda_id, cuota_id ON public.movimientos_mercantil
  FOR EACH ROW
  EXECUTE FUNCTION public.validar_movimiento_tienda_cuota();

COMMIT;
