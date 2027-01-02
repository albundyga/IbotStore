-- Multitienda - Paso 4: grupos por tienda.
--
-- Cambios:
--   1. grupos.tienda_id, backfill a ibotstore y RLS por membresia.
--   2. Unicidad (tienda_id, grupo) en lugar del nombre global.
--   3. ventas.tienda_id (minimo necesario) para la FK compuesta del grupo.
--   4. Trigger de cupo y generar_cuotas_grupo filtrados por tienda.
--
-- No se toca aun la RLS de ventas ni las FK de ventas con clientes/productos:
-- eso corresponde al siguiente paso.
--
-- Aplicar con:
--   npx supabase@latest db query --remote --yes --file supabase/patches/20270102_multitienda_04_grupos.sql

BEGIN;

DO $do$
DECLARE
  v_tienda_id uuid;
BEGIN
  SELECT id INTO v_tienda_id FROM public.tiendas WHERE slug = 'ibotstore';
  IF v_tienda_id IS NULL THEN
    RAISE EXCEPTION 'No existe la tienda semilla ibotstore (ejecutar primero el paso 1).';
  END IF;
END;
$do$;

-- 1) grupos.tienda_id
ALTER TABLE public.grupos
  ADD COLUMN IF NOT EXISTS tienda_id uuid;

UPDATE public.grupos
SET tienda_id = (SELECT id FROM public.tiendas WHERE slug = 'ibotstore')
WHERE tienda_id IS NULL;

DO $do$
DECLARE
  v_tienda_id uuid;
BEGIN
  SELECT id INTO v_tienda_id FROM public.tiendas WHERE slug = 'ibotstore';
  EXECUTE format(
    'ALTER TABLE public.grupos ALTER COLUMN tienda_id SET DEFAULT %L::uuid',
    v_tienda_id
  );
END;
$do$;

ALTER TABLE public.grupos
  ALTER COLUMN tienda_id SET NOT NULL;

DO $do$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'grupos_tienda_id_fkey'
      AND conrelid = 'public.grupos'::regclass
  ) THEN
    ALTER TABLE public.grupos
      ADD CONSTRAINT grupos_tienda_id_fkey
      FOREIGN KEY (tienda_id) REFERENCES public.tiendas(id) ON DELETE RESTRICT;
  END IF;
END;
$do$;

CREATE INDEX IF NOT EXISTS idx_grupos_tienda_id
  ON public.grupos USING btree (tienda_id);

COMMENT ON COLUMN public.grupos.tienda_id IS
  'Tienda duena del grupo. Los nombres de grupo solo son unicos dentro de su tienda.';

DO $do$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'grupos_tienda_grupo_key'
      AND conrelid = 'public.grupos'::regclass
  ) THEN
    ALTER TABLE public.grupos
      ADD CONSTRAINT grupos_tienda_grupo_key UNIQUE (tienda_id, grupo);
  END IF;
END;
$do$;

-- 2) ventas.tienda_id: minimo necesario para la FK compuesta del grupo.
ALTER TABLE public.ventas
  ADD COLUMN IF NOT EXISTS tienda_id uuid;

UPDATE public.ventas v
SET tienda_id = c.tienda_id
FROM public.clientes c
WHERE c.id = v.cliente_id
  AND v.tienda_id IS NULL;

DO $do$
DECLARE
  v_tienda_id uuid;
BEGIN
  SELECT id INTO v_tienda_id FROM public.tiendas WHERE slug = 'ibotstore';
  EXECUTE format(
    'ALTER TABLE public.ventas ALTER COLUMN tienda_id SET DEFAULT %L::uuid',
    v_tienda_id
  );
END;
$do$;

ALTER TABLE public.ventas
  ALTER COLUMN tienda_id SET NOT NULL;

DO $do$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'ventas_tienda_id_fkey'
      AND conrelid = 'public.ventas'::regclass
  ) THEN
    ALTER TABLE public.ventas
      ADD CONSTRAINT ventas_tienda_id_fkey
      FOREIGN KEY (tienda_id) REFERENCES public.tiendas(id) ON DELETE RESTRICT;
  END IF;
END;
$do$;

COMMENT ON COLUMN public.ventas.tienda_id IS
  'Tienda de la venta. Debe coincidir con la tienda del cliente, producto y grupo.';

CREATE INDEX IF NOT EXISTS idx_ventas_tienda_grupo_estado
  ON public.ventas USING btree (tienda_id, grupo, estado);

-- Verificar que los datos historicos no mezclen tiendas entre cliente/producto/venta.
DO $do$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM public.ventas v
    JOIN public.clientes c ON c.id = v.cliente_id
    JOIN public.productos p ON p.id = v.producto_id
    WHERE c.tienda_id <> v.tienda_id
       OR p.tienda_id <> v.tienda_id
  ) THEN
    RAISE EXCEPTION 'Hay ventas con cliente o producto de otra tienda; corregir antes de continuar.';
  END IF;
END;
$do$;

-- 3) Cambiar la FK global (grupo) por la FK compuesta (tienda_id, grupo).
DO $do$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'grupos_tienda_grupo_key'
      AND conrelid = 'public.grupos'::regclass
  ) THEN
    RAISE EXCEPTION 'Falta la unicidad (tienda_id, grupo) en grupos.';
  END IF;
END;
$do$;

ALTER TABLE public.ventas
  DROP CONSTRAINT IF EXISTS fk_ventas_grupo;

ALTER TABLE public.ventas
  ADD CONSTRAINT fk_ventas_grupo
  FOREIGN KEY (tienda_id, grupo)
  REFERENCES public.grupos(tienda_id, grupo)
  ON UPDATE CASCADE
  ON DELETE RESTRICT;

ALTER TABLE public.grupos
  DROP CONSTRAINT IF EXISTS grupos_nombre_grupo_key;

-- 4) RLS de grupos: solo miembros de la tienda.
ALTER TABLE public.grupos ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "grupos_admin_all" ON public.grupos;
DROP POLICY IF EXISTS grupos_admin_all ON public.grupos;

CREATE POLICY grupos_admin_all ON public.grupos
  FOR ALL
  TO authenticated
  USING (public.es_miembro_tienda(tienda_id))
  WITH CHECK (public.es_miembro_tienda(tienda_id));

-- 5) Trigger de cupo: contar y actualizar SOLO el grupo de la tienda de la venta.
CREATE OR REPLACE FUNCTION public.enforce_grupo_cupo_maximo()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = public, pg_temp
AS $function$
DECLARE
  v_grupo_nombre text;
  v_total_activas integer;
BEGIN
  IF NEW.estado = 'activa' AND NEW.grupo IS NOT NULL AND btrim(NEW.grupo) <> '' THEN
    v_grupo_nombre := btrim(NEW.grupo);

    PERFORM 1
    FROM public.grupos
    WHERE tienda_id = NEW.tienda_id
      AND grupo = v_grupo_nombre
    FOR UPDATE;

    IF TG_OP = 'UPDATE' THEN
      SELECT COUNT(*)
      INTO v_total_activas
      FROM public.ventas
      WHERE tienda_id = NEW.tienda_id
        AND grupo = v_grupo_nombre
        AND estado = 'activa'
        AND id <> NEW.id;
    ELSE
      SELECT COUNT(*)
      INTO v_total_activas
      FROM public.ventas
      WHERE tienda_id = NEW.tienda_id
        AND grupo = v_grupo_nombre
        AND estado = 'activa';
    END IF;

    IF v_total_activas >= 10 THEN
      RAISE EXCEPTION 'El grupo "%" ya alcanzo el cupo maximo de 10 ventas activas.', v_grupo_nombre
        USING ERRCODE = 'check_violation';
    END IF;

    IF (v_total_activas + 1) >= 10 THEN
      UPDATE public.grupos
      SET activo = false
      WHERE tienda_id = NEW.tienda_id
        AND grupo = v_grupo_nombre
        AND activo IS DISTINCT FROM false;
    END IF;
  END IF;

  RETURN NEW;
END;
$function$;

REVOKE ALL ON FUNCTION public.enforce_grupo_cupo_maximo() FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION public.enforce_grupo_cupo_maximo() FROM postgres;
GRANT EXECUTE ON FUNCTION public.enforce_grupo_cupo_maximo() TO postgres;

-- 6) Generar cuotas del grupo con tienda explicita (opcional, legacy ibotstore).
DROP FUNCTION IF EXISTS public.generar_cuotas_grupo(text, date, integer);

CREATE OR REPLACE FUNCTION public.generar_cuotas_grupo (
  p_grupo_nombre text,
  p_fecha_inicio date,
  p_total_cuotas integer DEFAULT 10,
  p_tienda_id uuid DEFAULT NULL
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $function$
DECLARE
  v_tienda_id uuid;
  v_venta RECORD;
  v_i integer;
  v_fecha date;
  v_anio integer;
  v_mes integer;
  v_ultimo_dia integer;
  v_monto_cuota numeric;
  v_cuotas_a_generar integer;
BEGIN
  v_tienda_id := COALESCE(
    p_tienda_id,
    (SELECT id FROM public.tiendas WHERE slug = 'ibotstore')
  );

  IF v_tienda_id IS NULL THEN
    RAISE EXCEPTION 'No existe la tienda indicada.' USING ERRCODE = 'invalid_parameter_value';
  END IF;

  IF NOT (
    public.puede_administrar_tienda(v_tienda_id)
    OR COALESCE(auth.jwt() ->> 'role', '') = 'service_role'
  ) THEN
    RAISE EXCEPTION 'No autorizado' USING ERRCODE = 'insufficient_privilege';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.grupos
    WHERE tienda_id = v_tienda_id AND grupo = p_grupo_nombre
  ) THEN
    RAISE EXCEPTION 'El grupo "%" no existe en la tienda indicada.', p_grupo_nombre;
  END IF;

  IF EXISTS (
    SELECT 1
    FROM public.cuotas c
    JOIN public.ventas v ON v.id = c.venta_id
    WHERE v.tienda_id = v_tienda_id
      AND v.grupo = p_grupo_nombre
      AND c.numero_cuota > 0
  ) THEN
    RAISE EXCEPTION 'El grupo "%" ya tiene cuotas generadas (numero_cuota > 0).', p_grupo_nombre;
  END IF;

  FOR v_venta IN
    SELECT id, precio_acordado, cantidad_cuotas, valor_cuota
    FROM public.ventas
    WHERE tienda_id = v_tienda_id
      AND grupo = p_grupo_nombre
      AND estado = 'activa'
  LOOP
    v_cuotas_a_generar := GREATEST(COALESCE(v_venta.cantidad_cuotas, p_total_cuotas), 1);

    v_monto_cuota := COALESCE(
      NULLIF(v_venta.valor_cuota, 0),
      ROUND(v_venta.precio_acordado / v_cuotas_a_generar, 2)
    );

    v_fecha := p_fecha_inicio;

    FOR v_i IN 1..v_cuotas_a_generar LOOP
      INSERT INTO public.cuotas (
        venta_id,
        numero_cuota,
        monto_esperado,
        fecha_vencimiento,
        pagada
      )
      VALUES (
        v_venta.id,
        v_i,
        v_monto_cuota,
        v_fecha,
        false
      );

      v_anio := EXTRACT(YEAR FROM v_fecha)::integer;
      v_mes := EXTRACT(MONTH FROM v_fecha)::integer;
      v_ultimo_dia := EXTRACT(
        DAY FROM (make_date(v_anio, v_mes, 1) + INTERVAL '1 month' - INTERVAL '1 day')
      )::integer;

      IF EXTRACT(DAY FROM v_fecha)::integer < 15 THEN
        v_fecha := make_date(v_anio, v_mes, 15);
      ELSIF EXTRACT(DAY FROM v_fecha)::integer < v_ultimo_dia THEN
        v_fecha := make_date(v_anio, v_mes, v_ultimo_dia);
      ELSE
        IF v_mes = 12 THEN
          v_anio := v_anio + 1;
          v_mes := 1;
        ELSE
          v_mes := v_mes + 1;
        END IF;
        v_fecha := make_date(v_anio, v_mes, 15);
      END IF;
    END LOOP;
  END LOOP;
END;
$function$;

REVOKE ALL ON FUNCTION public.generar_cuotas_grupo(text, date, integer, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.generar_cuotas_grupo(text, date, integer, uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.generar_cuotas_grupo(text, date, integer, uuid) TO postgres;
GRANT EXECUTE ON FUNCTION public.generar_cuotas_grupo(text, date, integer, uuid) TO service_role;

COMMIT;
