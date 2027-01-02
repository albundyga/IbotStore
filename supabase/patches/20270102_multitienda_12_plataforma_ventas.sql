-- Multitienda - Paso 12: panel de plataforma, ventas y activacion de tiendas.
--
-- Aplicar con:
--   npx supabase@latest db query --remote --yes --file supabase/patches/20270102_multitienda_12_plataforma_ventas.sql

BEGIN;

-- 1) Correo del administrador para mostrarlo en el panel de plataforma.
ALTER TABLE public.tiendas
  ADD COLUMN IF NOT EXISTS admin_email text;

UPDATE public.tiendas t
SET admin_email = x.email
FROM (
  SELECT DISTINCT ON (tu.tienda_id)
    tu.tienda_id,
    u.email
  FROM public.tienda_usuarios tu
  JOIN auth.users u ON u.id = tu.user_id
  WHERE tu.rol IN ('owner', 'admin')
  ORDER BY tu.tienda_id,
    CASE WHEN tu.rol = 'owner' THEN 0 ELSE 1 END,
    tu.creado_en
) x
WHERE x.tienda_id = t.id
  AND t.admin_email IS NULL;

COMMENT ON COLUMN public.tiendas.admin_email IS
  'Correo del administrador principal de la tienda (solo visible en el panel de plataforma).';

-- 2) Ventas de tiendas (venta inicial, renovaciones, activaciones).
CREATE TABLE IF NOT EXISTS public.ventas_tienda (
  id                 uuid                     NOT NULL DEFAULT gen_random_uuid(),
  tienda_id          uuid                     NOT NULL,
  concepto           text                     NOT NULL DEFAULT 'Venta de tienda',
  monto              numeric(12,2)            NOT NULL DEFAULT 0,
  moneda             text                     NOT NULL DEFAULT 'USD',
  duracion_dias      integer                  NOT NULL DEFAULT 30,
  estado_pago        text                     NOT NULL DEFAULT 'pendiente',
  metodo_pago        text,
  referencia_pago    text,
  notas              text,
  fecha_venta        timestamp with time zone NOT NULL DEFAULT now(),
  fecha_pago         timestamp with time zone,
  fecha_inicio       date,
  fecha_vencimiento  date,
  creado_por         uuid,
  creado_en          timestamp with time zone NOT NULL DEFAULT now(),
  actualizado_en     timestamp with time zone NOT NULL DEFAULT now(),
  CONSTRAINT ventas_tienda_pkey PRIMARY KEY (id),
  CONSTRAINT ventas_tienda_tienda_id_fkey
    FOREIGN KEY (tienda_id) REFERENCES public.tiendas(id) ON DELETE CASCADE,
  CONSTRAINT ventas_tienda_creado_por_fkey
    FOREIGN KEY (creado_por) REFERENCES auth.users(id) ON DELETE SET NULL,
  CONSTRAINT ventas_tienda_monto_check CHECK (monto >= 0),
  CONSTRAINT ventas_tienda_duracion_check CHECK (duracion_dias > 0),
  CONSTRAINT ventas_tienda_estado_check
    CHECK (estado_pago = ANY (ARRAY['pendiente'::text, 'pagado'::text, 'cancelado'::text]))
);

CREATE INDEX IF NOT EXISTS idx_ventas_tienda_tienda
  ON public.ventas_tienda USING btree (tienda_id);
CREATE INDEX IF NOT EXISTS idx_ventas_tienda_estado
  ON public.ventas_tienda USING btree (estado_pago);
CREATE INDEX IF NOT EXISTS idx_ventas_tienda_vencimiento
  ON public.ventas_tienda USING btree (fecha_vencimiento);

DROP TRIGGER IF EXISTS trg_ventas_tienda_touch ON public.ventas_tienda;
CREATE TRIGGER trg_ventas_tienda_touch
  BEFORE UPDATE ON public.ventas_tienda
  FOR EACH ROW
  EXECUTE FUNCTION public.tiendas_touch_actualizado_en();

ALTER TABLE public.ventas_tienda ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.ventas_tienda FROM anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.ventas_tienda TO authenticated;
GRANT ALL ON TABLE public.ventas_tienda TO service_role;

DROP POLICY IF EXISTS ventas_tienda_superadmin_all ON public.ventas_tienda;
CREATE POLICY ventas_tienda_superadmin_all ON public.ventas_tienda
  FOR ALL TO authenticated
  USING (public.es_superadmin())
  WITH CHECK (public.es_superadmin());

-- 3) Crear una venta pendiente para una tienda existente.
CREATE OR REPLACE FUNCTION public.crear_venta_tienda(
  p_tienda_id uuid,
  p_concepto text DEFAULT 'Venta de tienda',
  p_monto numeric DEFAULT 0,
  p_moneda text DEFAULT 'USD',
  p_duracion_dias integer DEFAULT 30,
  p_notas text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $function$
DECLARE
  v_venta_id uuid;
  v_concepto text := COALESCE(NULLIF(btrim(COALESCE(p_concepto, '')), ''), 'Venta de tienda');
  v_moneda text := COALESCE(NULLIF(btrim(COALESCE(p_moneda, '')), ''), 'USD');
  v_monto numeric := COALESCE(p_monto, 0);
  v_duracion integer := GREATEST(COALESCE(p_duracion_dias, 30), 1);
BEGIN
  IF NOT public.es_superadmin() THEN
    RETURN jsonb_build_object('ok', false, 'code', 'FORBIDDEN', 'message', 'Solo el superadmin puede vender tiendas.');
  END IF;

  IF NOT EXISTS (SELECT 1 FROM public.tiendas WHERE id = p_tienda_id) THEN
    RETURN jsonb_build_object('ok', false, 'code', 'TIENDA_NOT_FOUND', 'message', 'La tienda no existe.');
  END IF;

  IF v_monto < 0 THEN
    RETURN jsonb_build_object('ok', false, 'code', 'INVALID_AMOUNT', 'message', 'El monto no puede ser negativo.');
  END IF;

  INSERT INTO public.ventas_tienda (
    tienda_id, concepto, monto, moneda, duracion_dias, estado_pago, notas, creado_por
  )
  VALUES (
    p_tienda_id, v_concepto, v_monto, v_moneda, v_duracion, 'pendiente', NULLIF(btrim(COALESCE(p_notas, '')), ''), auth.uid()
  )
  RETURNING id INTO v_venta_id;

  RETURN jsonb_build_object(
    'ok', true,
    'venta_id', v_venta_id,
    'estado_pago', 'pendiente',
    'monto', v_monto,
    'duracion_dias', v_duracion
  );
END;
$function$;

REVOKE ALL ON FUNCTION public.crear_venta_tienda(uuid, text, numeric, text, integer, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.crear_venta_tienda(uuid, text, numeric, text, integer, text) TO authenticated, service_role;

-- 4) Registrar pago de la venta y activar/renovar la tienda.
CREATE OR REPLACE FUNCTION public.activar_venta_tienda(
  p_venta_id uuid,
  p_metodo_pago text DEFAULT NULL,
  p_referencia_pago text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $function$
DECLARE
  v_venta public.ventas_tienda%ROWTYPE;
  v_inicio date;
  v_fin date;
BEGIN
  IF NOT public.es_superadmin() THEN
    RETURN jsonb_build_object('ok', false, 'code', 'FORBIDDEN', 'message', 'Solo el superadmin puede activar tiendas.');
  END IF;

  SELECT * INTO v_venta
  FROM public.ventas_tienda
  WHERE id = p_venta_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'code', 'VENTA_NOT_FOUND', 'message', 'La venta no existe.');
  END IF;

  IF v_venta.estado_pago = 'pagado' THEN
    RETURN jsonb_build_object(
      'ok', true,
      'code', 'ALREADY_PAID',
      'venta_id', v_venta.id,
      'tienda_id', v_venta.tienda_id,
      'fecha_inicio', v_venta.fecha_inicio,
      'fecha_vencimiento', v_venta.fecha_vencimiento
    );
  END IF;

  IF v_venta.estado_pago = 'cancelado' THEN
    RETURN jsonb_build_object('ok', false, 'code', 'CANCELLED', 'message', 'La venta está cancelada.');
  END IF;

  SELECT GREATEST(
    CURRENT_DATE,
    COALESCE(MAX(fecha_vencimiento), CURRENT_DATE)
  )
  INTO v_inicio
  FROM public.ventas_tienda
  WHERE tienda_id = v_venta.tienda_id
    AND estado_pago = 'pagado'
    AND fecha_vencimiento >= CURRENT_DATE;

  v_fin := v_inicio + v_venta.duracion_dias;

  UPDATE public.ventas_tienda
  SET estado_pago = 'pagado',
      fecha_pago = now(),
      metodo_pago = NULLIF(btrim(COALESCE(p_metodo_pago, '')), ''),
      referencia_pago = NULLIF(btrim(COALESCE(p_referencia_pago, '')), ''),
      fecha_inicio = v_inicio,
      fecha_vencimiento = v_fin
  WHERE id = p_venta_id;

  UPDATE public.tiendas
  SET activa = true,
      actualizado_en = now()
  WHERE id = v_venta.tienda_id;

  RETURN jsonb_build_object(
    'ok', true,
    'code', 'ACTIVATED',
    'venta_id', p_venta_id,
    'tienda_id', v_venta.tienda_id,
    'fecha_inicio', v_inicio,
    'fecha_vencimiento', v_fin
  );
END;
$function$;

REVOKE ALL ON FUNCTION public.activar_venta_tienda(uuid, text, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.activar_venta_tienda(uuid, text, text) TO authenticated, service_role;

-- 5) Suspender una tienda.
CREATE OR REPLACE FUNCTION public.suspender_tienda(p_tienda_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $function$
BEGIN
  IF NOT public.es_superadmin() THEN
    RETURN jsonb_build_object('ok', false, 'code', 'FORBIDDEN', 'message', 'Solo el superadmin puede suspender tiendas.');
  END IF;

  UPDATE public.tiendas
  SET activa = false,
      actualizado_en = now()
  WHERE id = p_tienda_id;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'code', 'TIENDA_NOT_FOUND', 'message', 'La tienda no existe.');
  END IF;

  RETURN jsonb_build_object('ok', true, 'tienda_id', p_tienda_id, 'activa', false);
END;
$function$;

REVOKE ALL ON FUNCTION public.suspender_tienda(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.suspender_tienda(uuid) TO authenticated, service_role;

NOTIFY pgrst, 'reload schema';

COMMIT;
