-- Multitienda - Paso 5: ventas aisladas por tienda.
--
-- Cambios:
--   1. Unicidad (tienda_id, id) en clientes y productos para FK compuestas.
--   2. FKs de ventas: cliente y producto deben ser de la misma tienda.
--   3. RLS de ventas y clientes por membresia de tienda.
--   4. registrar_solicitud_inscripcion recibe tienda opcional y filtra todo.
--
-- El default de ventas.tienda_id y el default de p_tienda_id siguen apuntando
-- temporalmente a ibotstore para no romper el frontend/Edge Function actuales.
--
-- Aplicar con:
--   npx supabase@latest db query --remote --yes --file supabase/patches/20270102_multitienda_05_ventas.sql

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

-- 1) Unicidades compuestas necesarias para las FK.
DO $do$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'clientes_tienda_id_id_key'
      AND conrelid = 'public.clientes'::regclass
  ) THEN
    ALTER TABLE public.clientes
      ADD CONSTRAINT clientes_tienda_id_id_key UNIQUE (tienda_id, id);
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'productos_tienda_id_id_key'
      AND conrelid = 'public.productos'::regclass
  ) THEN
    ALTER TABLE public.productos
      ADD CONSTRAINT productos_tienda_id_id_key UNIQUE (tienda_id, id);
  END IF;
END;
$do$;

-- 2) Verificar datos existentes antes de cambiar las FK.
DO $do$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM public.ventas v
    JOIN public.clientes c ON c.id = v.cliente_id
    WHERE c.tienda_id <> v.tienda_id
  ) THEN
    RAISE EXCEPTION 'Hay ventas con clientes de otra tienda.';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM public.ventas v
    JOIN public.productos p ON p.id = v.producto_id
    WHERE p.tienda_id <> v.tienda_id
  ) THEN
    RAISE EXCEPTION 'Hay ventas con productos de otra tienda.';
  END IF;
END;
$do$;

ALTER TABLE public.ventas
  DROP CONSTRAINT IF EXISTS ventas_cliente_id_fkey;
ALTER TABLE public.ventas
  DROP CONSTRAINT IF EXISTS ventas_producto_id_fkey;

ALTER TABLE public.ventas
  ADD CONSTRAINT ventas_cliente_id_fkey
  FOREIGN KEY (tienda_id, cliente_id)
  REFERENCES public.clientes(tienda_id, id)
  ON DELETE CASCADE;

ALTER TABLE public.ventas
  ADD CONSTRAINT ventas_producto_id_fkey
  FOREIGN KEY (tienda_id, producto_id)
  REFERENCES public.productos(tienda_id, id)
  ON DELETE RESTRICT;

CREATE INDEX IF NOT EXISTS idx_ventas_tienda_cliente
  ON public.ventas USING btree (tienda_id, cliente_id);

CREATE INDEX IF NOT EXISTS idx_ventas_tienda_producto
  ON public.ventas USING btree (tienda_id, producto_id);

-- 3) RLS de ventas por membresia.
ALTER TABLE public.ventas ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS ventas_admin_all ON public.ventas;
CREATE POLICY ventas_admin_all ON public.ventas
  FOR ALL
  TO authenticated
  USING (public.es_miembro_tienda(tienda_id))
  WITH CHECK (public.es_miembro_tienda(tienda_id));

-- clientes ya tenia tienda_id; se alinea con productos/grupos/ventas usando
-- membresia (sin bypass automatico de superadmin en datos de negocio).
DROP POLICY IF EXISTS clientes_admin_all ON public.clientes;
CREATE POLICY clientes_admin_all ON public.clientes
  FOR ALL
  TO authenticated
  USING (public.es_miembro_tienda(tienda_id))
  WITH CHECK (public.es_miembro_tienda(tienda_id));

-- 4) RPC de inscripcion con tienda explicita opcional.
DROP FUNCTION IF EXISTS public.registrar_solicitud_inscripcion(
  text, text, text, text, text, text, uuid, text, numeric, integer, numeric, text, date
);

CREATE OR REPLACE FUNCTION public.registrar_solicitud_inscripcion (
  p_nombre_completo   text,
  p_cedula            text,
  p_telefono_whatsapp text,
  p_direccion         text,
  p_email             text    DEFAULT NULL::text,
  p_foto_cedula       text    DEFAULT NULL::text,
  p_producto_id       uuid    DEFAULT NULL::uuid,
  p_grupo             text    DEFAULT 'General'::text,
  p_precio_acordado   numeric DEFAULT 0,
  p_cantidad_cuotas   integer DEFAULT 10,
  p_valor_cuota       numeric DEFAULT 0,
  p_frecuencia        text    DEFAULT 'quincenal'::text,
  p_fecha_inicio      date    DEFAULT CURRENT_DATE,
  p_tienda_id         uuid    DEFAULT NULL::uuid
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $function$
DECLARE
  v_tienda_id uuid;
  v_nombre text := btrim(COALESCE(p_nombre_completo, ''));
  v_cedula text := regexp_replace(COALESCE(p_cedula, ''), '\s+', '', 'g');
  v_tel text := regexp_replace(COALESCE(p_telefono_whatsapp, ''), '\D', '', 'g');
  v_grupo text := COALESCE(NULLIF(btrim(COALESCE(p_grupo, '')), ''), 'General');
  v_frecuencia text := COALESCE(NULLIF(btrim(COALESCE(p_frecuencia, '')), ''), 'quincenal');
  v_fecha_inicio date := COALESCE(p_fecha_inicio, CURRENT_DATE);
  v_cantidad_cuotas integer := GREATEST(COALESCE(p_cantidad_cuotas, 10), 1);
  v_precio_acordado numeric;
  v_valor_cuota numeric;
  v_producto_id uuid := p_producto_id;
  v_cliente_id uuid;
  v_cliente_admitido boolean;
  v_venta_id uuid;
  v_orden integer;
BEGIN
  v_tienda_id := COALESCE(
    p_tienda_id,
    (SELECT id FROM public.tiendas WHERE slug = 'ibotstore')
  );

  IF v_tienda_id IS NULL OR NOT EXISTS (
    SELECT 1 FROM public.tiendas WHERE id = v_tienda_id AND activa = true
  ) THEN
    RETURN jsonb_build_object(
      'ok', false,
      'code', 'STORE_NOT_FOUND',
      'message', 'La tienda indicada no existe o no está activa.'
    );
  END IF;

  IF length(v_nombre) < 3 OR length(v_cedula) < 5 OR length(v_tel) < 10 THEN
    RETURN jsonb_build_object(
      'ok', false,
      'code', 'INVALID_INPUT',
      'message', 'Datos de inscripción incompletos o inválidos.'
    );
  END IF;

  IF v_producto_id IS NULL THEN
    SELECT id INTO v_producto_id
    FROM public.productos
    WHERE tienda_id = v_tienda_id
      AND COALESCE(activo, true) = true
    ORDER BY fecha_creacion ASC NULLS LAST
    LIMIT 1;
  END IF;

  IF v_producto_id IS NULL OR NOT EXISTS (
    SELECT 1 FROM public.productos
    WHERE id = v_producto_id AND tienda_id = v_tienda_id
  ) THEN
    RETURN jsonb_build_object(
      'ok', false,
      'code', 'PRODUCT_NOT_FOUND',
      'message', 'El producto seleccionado no existe en la tienda indicada.'
    );
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.grupos
    WHERE tienda_id = v_tienda_id AND grupo = v_grupo
  ) THEN
    RETURN jsonb_build_object(
      'ok', false,
      'code', 'GROUP_NOT_FOUND',
      'message', 'El grupo indicado no existe en la tienda.'
    );
  END IF;

  SELECT
    COALESCE(NULLIF(p_precio_acordado, 0), precio_referencia, 0)
  INTO v_precio_acordado
  FROM public.productos
  WHERE id = v_producto_id
    AND tienda_id = v_tienda_id;

  v_valor_cuota := CASE
    WHEN COALESCE(p_valor_cuota, 0) > 0 THEN p_valor_cuota
    ELSE ROUND(v_precio_acordado / v_cantidad_cuotas, 2)
  END;

  -- Buscar cliente existente SOLO dentro de la tienda.
  SELECT id, COALESCE(admitido, false)
  INTO v_cliente_id, v_cliente_admitido
  FROM public.clientes
  WHERE tienda_id = v_tienda_id
    AND (
      cedula = v_cedula
      OR right(regexp_replace(COALESCE(telefono_whatsapp, ''), '\D', '', 'g'), 10) = right(v_tel, 10)
    )
  LIMIT 1;

  IF v_cliente_id IS NOT NULL THEN
    IF v_cliente_admitido THEN
      RETURN jsonb_build_object(
        'ok', false,
        'code', 'ALREADY_REGISTERED',
        'message', 'Ya existe un cliente admitido con esa cédula o teléfono en esta tienda.'
      );
    END IF;

    UPDATE public.clientes
    SET
      nombre_completo = v_nombre,
      cedula = COALESCE(NULLIF(cedula, ''), v_cedula),
      telefono_whatsapp = v_tel,
      direccion = COALESCE(NULLIF(btrim(COALESCE(p_direccion, '')), ''), direccion),
      email = COALESCE(NULLIF(btrim(COALESCE(p_email, '')), ''), email),
      foto_cedula = COALESCE(NULLIF(btrim(COALESCE(p_foto_cedula, '')), ''), foto_cedula)
    WHERE id = v_cliente_id
      AND tienda_id = v_tienda_id;
  ELSE
    INSERT INTO public.clientes (
      tienda_id,
      nombre_completo,
      cedula,
      telefono_whatsapp,
      direccion,
      email,
      foto_cedula,
      admitido
    )
    VALUES (
      v_tienda_id,
      v_nombre,
      v_cedula,
      v_tel,
      NULLIF(btrim(COALESCE(p_direccion, '')), ''),
      NULLIF(btrim(COALESCE(p_email, '')), ''),
      NULLIF(btrim(COALESCE(p_foto_cedula, '')), ''),
      false
    )
    RETURNING id INTO v_cliente_id;
  END IF;

  IF EXISTS (
    SELECT 1
    FROM public.ventas
    WHERE tienda_id = v_tienda_id
      AND cliente_id = v_cliente_id
      AND producto_id = v_producto_id
      AND estado = 'por_aprobar'
  ) THEN
    RETURN jsonb_build_object(
      'ok', false,
      'code', 'PENDING_EXISTS',
      'message', 'Ya tienes una solicitud pendiente de aprobación para este equipo.'
    );
  END IF;

  PERFORM pg_advisory_xact_lock(
    hashtext('ventas_orden_' || v_tienda_id::text || '_' || v_grupo)
  );

  SELECT COALESCE(MAX(numero_orden_entrega), 0) + 1
  INTO v_orden
  FROM public.ventas
  WHERE tienda_id = v_tienda_id
    AND grupo = v_grupo;

  INSERT INTO public.ventas (
    tienda_id,
    numero_orden_entrega,
    cliente_id,
    producto_id,
    precio_acordado,
    cantidad_cuotas,
    valor_cuota,
    frecuencia,
    fecha_inicio,
    estado,
    grupo,
    entregado
  )
  VALUES (
    v_tienda_id,
    v_orden,
    v_cliente_id,
    v_producto_id,
    v_precio_acordado,
    v_cantidad_cuotas,
    v_valor_cuota,
    v_frecuencia,
    v_fecha_inicio,
    'por_aprobar',
    v_grupo,
    false
  )
  RETURNING id INTO v_venta_id;

  RETURN jsonb_build_object(
    'ok', true,
    'tienda_id', v_tienda_id,
    'cliente_id', v_cliente_id,
    'venta_id', v_venta_id,
    'numero_orden_entrega', v_orden,
    'estado', 'por_aprobar'
  );
END;
$function$;

REVOKE ALL ON FUNCTION public.registrar_solicitud_inscripcion(
  text, text, text, text, text, text, uuid, text, numeric, integer, numeric, text, date, uuid
) FROM PUBLIC, anon, authenticated;

REVOKE ALL ON FUNCTION public.registrar_solicitud_inscripcion(
  text, text, text, text, text, text, uuid, text, numeric, integer, numeric, text, date, uuid
) FROM postgres;

GRANT EXECUTE ON FUNCTION public.registrar_solicitud_inscripcion(
  text, text, text, text, text, text, uuid, text, numeric, integer, numeric, text, date, uuid
) TO postgres;

GRANT EXECUTE ON FUNCTION public.registrar_solicitud_inscripcion(
  text, text, text, text, text, text, uuid, text, numeric, integer, numeric, text, date, uuid
) TO service_role;

NOTIFY pgrst, 'reload schema';

COMMIT;
