-- Multitienda - Paso 10: configuracion publica de tienda y RPC de portal por tienda.
--
-- Crea tienda_config (una fila por tienda), migra tiendas.config_publica y
-- agrega RPC para que el frontend resuelva la tienda por slug/subdominio.
--
-- Aplicar con:
--   npx supabase@latest db query --remote --yes --file supabase/patches/20270102_multitienda_10_config_tienda.sql

BEGIN;

-- 1) Tabla de configuracion publica por tienda.
CREATE TABLE IF NOT EXISTS public.tienda_config (
  tienda_id         uuid                     NOT NULL,
  nombre            text                     NOT NULL,
  logo_url          text,
  color_primario    text                     NOT NULL DEFAULT '#059669',
  color_secundario  text                     NOT NULL DEFAULT '#0f172a',
  descripcion       text,
  categoria         text,
  whatsapp          text,
  texto_bienvenida  text,
  config_pago       jsonb                    NOT NULL DEFAULT '{}'::jsonb,
  detalles          jsonb                    NOT NULL DEFAULT '{}'::jsonb,
  creado_en         timestamp with time zone NOT NULL DEFAULT now(),
  actualizado_en    timestamp with time zone NOT NULL DEFAULT now(),
  CONSTRAINT tienda_config_pkey PRIMARY KEY (tienda_id),
  CONSTRAINT tienda_config_tienda_id_fkey
    FOREIGN KEY (tienda_id) REFERENCES public.tiendas(id) ON DELETE CASCADE
);

COMMENT ON TABLE public.tienda_config IS
  'Configuracion publica y personalizacion visual de cada tienda.';
COMMENT ON COLUMN public.tienda_config.nombre IS
  'Nombre comercial que muestra el frontend.';
COMMENT ON COLUMN public.tienda_config.logo_url IS
  'URL publica del logo de la tienda.';
COMMENT ON COLUMN public.tienda_config.descripcion IS
  'Texto publico para portada/catalogo.';
COMMENT ON COLUMN public.tienda_config.config_pago IS
  'Datos publicos de metodos de pago (por ejemplo pago_movil). No guardar secretos.';
COMMENT ON COLUMN public.tienda_config.detalles IS
  'Detalles publicos adicionales de la tienda en formato JSON.';

DROP TRIGGER IF EXISTS trg_tienda_config_touch ON public.tienda_config;
CREATE TRIGGER trg_tienda_config_touch
  BEFORE UPDATE ON public.tienda_config
  FOR EACH ROW
  EXECUTE FUNCTION public.tiendas_touch_actualizado_en();

-- 2) Semilla desde tiendas.config_publica. El pago movil de ibotstore se
--    conserva desde los datos que ya usaba el portal.
INSERT INTO public.tienda_config (
  tienda_id, nombre, logo_url, color_primario, color_secundario,
  descripcion, categoria, whatsapp, texto_bienvenida, config_pago, detalles
)
SELECT
  t.id,
  COALESCE(NULLIF(t.config_publica ->> 'nombre', ''), t.nombre),
  NULLIF(t.config_publica ->> 'logo_url', ''),
  COALESCE(NULLIF(t.config_publica ->> 'color_primario', ''), '#059669'),
  COALESCE(NULLIF(t.config_publica ->> 'color_secundario', ''), '#0f172a'),
  COALESCE(
    NULLIF(t.config_publica ->> 'descripcion', ''),
    CASE WHEN t.slug = 'ibotstore'
      THEN 'Equipos y productos disponibles con financiamiento en cuotas programadas.'
      ELSE NULL END
  ),
  COALESCE(
    NULLIF(t.config_publica ->> 'categoria', ''),
    CASE WHEN t.slug = 'ibotstore' THEN 'Equipos' ELSE NULL END
  ),
  NULLIF(t.config_publica ->> 'whatsapp', ''),
  NULLIF(t.config_publica ->> 'texto_bienvenida', ''),
  CASE WHEN t.slug = 'ibotstore'
    THEN jsonb_build_object(
      'pago_movil', jsonb_build_object(
        'banco', '0105 Mercantil',
        'cedula', '29660089',
        'telefono', '04243752291'
      ),
      'transferencia', jsonb_build_object('habilitado', true),
      'binance', jsonb_build_object('habilitado', true)
    )
    ELSE '{}'::jsonb
  END,
  COALESCE(t.config_publica -> 'detalles', '{}'::jsonb)
FROM public.tiendas t
ON CONFLICT (tienda_id) DO NOTHING;

-- Asegurar los metodos de pago que ya usaba ibotstore.
UPDATE public.tienda_config
SET config_pago = config_pago
  || '{"transferencia":{"habilitado":true},"binance":{"habilitado":true}}'::jsonb
WHERE tienda_id = (SELECT id FROM public.tiendas WHERE slug = 'ibotstore')
  AND NOT (config_pago ? 'binance');

-- 3) RLS de configuracion: lectura publica via RPC; lectura autenticada solo
--    para miembros/superadmin. No hay escritura directa desde el frontend.
ALTER TABLE public.tienda_config ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.tienda_config FROM anon, authenticated;
GRANT SELECT ON TABLE public.tienda_config TO authenticated;
GRANT ALL ON TABLE public.tienda_config TO service_role;

DROP POLICY IF EXISTS tienda_config_select_admin ON public.tienda_config;
CREATE POLICY tienda_config_select_admin ON public.tienda_config
  FOR SELECT
  TO authenticated
  USING (public.puede_administrar_tienda(tienda_id));

-- 4) RPC publica para resolver tienda por slug o dominio.
CREATE OR REPLACE FUNCTION public.obtener_tienda_publica(p_slug text)
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $function$
  SELECT jsonb_build_object(
    'id', t.id,
    'slug', t.slug,
    'nombre', COALESCE(c.nombre, t.nombre),
    'dominio', t.dominio,
    'zona_horaria', t.zona_horaria,
    'logo_url', c.logo_url,
    'color_primario', COALESCE(c.color_primario, '#059669'),
    'color_secundario', COALESCE(c.color_secundario, '#0f172a'),
    'descripcion', c.descripcion,
    'categoria', c.categoria,
    'whatsapp', c.whatsapp,
    'texto_bienvenida', c.texto_bienvenida,
    'config_pago', COALESCE(c.config_pago, '{}'::jsonb),
    'detalles', COALESCE(c.detalles, '{}'::jsonb)
  )
  FROM public.tiendas t
  LEFT JOIN public.tienda_config c ON c.tienda_id = t.id
  WHERE t.activa = true
    AND (
      lower(t.slug) = lower(btrim(COALESCE(p_slug, '')))
      OR lower(COALESCE(t.dominio, '')) = lower(btrim(COALESCE(p_slug, '')))
    )
  LIMIT 1;
$function$;

REVOKE ALL ON FUNCTION public.obtener_tienda_publica(text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.obtener_tienda_publica(text) TO anon, authenticated, service_role;

-- 5) Portal del cliente: filtrar por tienda opcional (legacy default ibotstore).
DROP FUNCTION IF EXISTS public.obtener_portal_cliente(text);

CREATE OR REPLACE FUNCTION public.obtener_portal_cliente (
  p_telefono    text,
  p_tienda_slug text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $function$
DECLARE
  v_tienda_id uuid;
  v_tel_limpio text := regexp_replace(COALESCE(p_telefono, ''), '\D', '', 'g');
  v_ultimos10 text;
  v_cliente record;
  v_venta record;
  v_producto jsonb;
  v_cuotas jsonb;
BEGIN
  SELECT t.id INTO v_tienda_id
  FROM public.tiendas t
  WHERE t.activa = true
    AND (
      lower(t.slug) = lower(COALESCE(NULLIF(btrim(COALESCE(p_tienda_slug, '')), ''), 'ibotstore'))
      OR lower(COALESCE(t.dominio, '')) = lower(btrim(COALESCE(p_tienda_slug, '')))
    )
  LIMIT 1;

  IF v_tienda_id IS NULL THEN
    RETURN jsonb_build_object(
      'ok', false,
      'code', 'STORE_NOT_FOUND',
      'message', 'La tienda indicada no existe o no está activa.'
    );
  END IF;

  IF v_tel_limpio ~ '^04[0-9]{9}$' THEN
    v_tel_limpio := '58' || substring(v_tel_limpio FROM 2);
  END IF;

  v_ultimos10 := right(v_tel_limpio, 10);
  IF length(v_ultimos10) < 10 THEN
    RETURN jsonb_build_object(
      'ok', false,
      'code', 'INVALID_PHONE',
      'message', 'Teléfono inválido.'
    );
  END IF;

  SELECT id, nombre_completo, telefono_whatsapp
  INTO v_cliente
  FROM public.clientes
  WHERE tienda_id = v_tienda_id
    AND right(regexp_replace(COALESCE(telefono_whatsapp, ''), '\D', '', 'g'), 10) = v_ultimos10
  ORDER BY id DESC
  LIMIT 1;

  IF NOT FOUND THEN
    RETURN jsonb_build_object(
      'ok', false,
      'code', 'NOT_FOUND',
      'message', 'No se encontró ningún cliente registrado con ese número de teléfono en esta tienda.'
    );
  END IF;

  SELECT
    v.id,
    v.cliente_id,
    v.producto_id,
    v.grupo,
    v.numero_orden_entrega,
    v.precio_acordado,
    v.estado,
    v.contrato_pdf,
    to_jsonb(p.*) - 'costo' AS producto_obj
  INTO v_venta
  FROM public.ventas v
  LEFT JOIN public.productos p ON p.id = v.producto_id
  WHERE v.cliente_id = v_cliente.id
    AND v.tienda_id = v_tienda_id
  ORDER BY
    CASE WHEN EXISTS (
      SELECT 1 FROM public.cuotas c WHERE c.venta_id = v.id
    ) THEN 0 ELSE 1 END,
    CASE WHEN v.estado = 'activa' THEN 0 ELSE 1 END,
    v.id DESC
  LIMIT 1;

  IF NOT FOUND THEN
    RETURN jsonb_build_object(
      'ok', false,
      'code', 'NO_SALES',
      'message', 'El cliente existe pero no tiene ninguna venta o crédito registrado.'
    );
  END IF;

  SELECT COALESCE(
    jsonb_agg(
      jsonb_build_object(
        'id', c.id,
        'venta_id', c.venta_id,
        'numero_cuota', c.numero_cuota,
        'monto_esperado', c.monto_esperado,
        'fecha_vencimiento', c.fecha_vencimiento,
        'pagada', c.pagada,
        'metodo_pago', c.metodo_pago,
        'referencia_pago', c.referencia_pago,
        'monto_pagado_bs', c.monto_pagado_bs,
        'estado_verificacion', c.estado_verificacion
      )
      ORDER BY c.numero_cuota ASC
    ),
    '[]'::jsonb
  )
  INTO v_cuotas
  FROM public.cuotas c
  WHERE c.venta_id = v_venta.id;

  v_producto := CASE
    WHEN v_venta.producto_obj IS NULL THEN NULL
    ELSE jsonb_build_object(
      'modelo', v_venta.producto_obj->>'modelo',
      'precio_referencia', v_venta.producto_obj->'precio_referencia'
    )
  END;

  RETURN jsonb_build_object(
    'ok', true,
    'cliente', jsonb_build_object(
      'id', v_cliente.id,
      'nombre_completo', v_cliente.nombre_completo,
      'telefono_whatsapp', v_cliente.telefono_whatsapp
    ),
    'venta', jsonb_build_object(
      'id', v_venta.id,
      'grupo', v_venta.grupo,
      'numero_orden_entrega', v_venta.numero_orden_entrega,
      'precio_acordado', v_venta.precio_acordado,
      'estado', v_venta.estado,
      'contrato_pdf', v_venta.contrato_pdf,
      'productos', v_producto
    ),
    'cuotas', v_cuotas
  );
END;
$function$;

REVOKE ALL ON FUNCTION public.obtener_portal_cliente(text, text) FROM PUBLIC, service_role;
GRANT EXECUTE ON FUNCTION public.obtener_portal_cliente(text, text) TO anon, authenticated;
REVOKE ALL ON FUNCTION public.obtener_portal_cliente(text, text) FROM postgres;
GRANT EXECUTE ON FUNCTION public.obtener_portal_cliente(text, text) TO postgres;

-- 6) RPC de reporte de pago: la cuota debe pertenecer al cliente/tienda.
DROP FUNCTION IF EXISTS public.reportar_pago_manual_cuota(uuid, text, text, text, text, numeric);

CREATE OR REPLACE FUNCTION public.reportar_pago_manual_cuota (
  p_cuota_id       uuid,
  p_telefono       text,
  p_metodo         text,
  p_banco          text,
  p_referencia     text,
  p_monto_pagado_bs numeric DEFAULT NULL,
  p_tienda_slug    text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $function$
DECLARE
  v_tienda_id uuid;
  v_cuota public.cuotas%ROWTYPE;
  v_tel_limpio text := regexp_replace(COALESCE(p_telefono, ''), '\D', '', 'g');
  v_ref_limpia text := btrim(COALESCE(p_referencia, ''));
  v_metodo text := btrim(COALESCE(p_metodo, ''));
  v_banco text := btrim(COALESCE(p_banco, ''));
  v_metodo_completo text;
  v_monto_bs numeric(14,2);
BEGIN
  SELECT t.id INTO v_tienda_id
  FROM public.tiendas t
  WHERE t.activa = true
    AND (
      lower(t.slug) = lower(COALESCE(NULLIF(btrim(COALESCE(p_tienda_slug, '')), ''), 'ibotstore'))
      OR lower(COALESCE(t.dominio, '')) = lower(btrim(COALESCE(p_tienda_slug, '')))
    )
  LIMIT 1;

  IF v_tienda_id IS NULL THEN
    RETURN jsonb_build_object(
      'ok', false,
      'code', 'STORE_NOT_FOUND',
      'message', 'La tienda indicada no existe o no está activa.'
    );
  END IF;

  IF v_tel_limpio ~ '^04[0-9]{9}$' THEN
    v_tel_limpio := '58' || substring(v_tel_limpio FROM 2);
  END IF;

  IF v_metodo NOT IN ('Pago Móvil', 'Transferencia') THEN
    RETURN jsonb_build_object(
      'ok', false,
      'code', 'INVALID_METHOD',
      'message', 'Método manual no válido.'
    );
  END IF;

  IF v_ref_limpia !~ '^[A-Za-z0-9_-]{4,64}$' THEN
    RETURN jsonb_build_object(
      'ok', false,
      'code', 'INVALID_REF',
      'message', 'Número de referencia inválido.'
    );
  END IF;

  IF p_monto_pagado_bs IS NULL OR p_monto_pagado_bs <= 0 OR p_monto_pagado_bs > 999999999999.99 THEN
    RETURN jsonb_build_object(
      'ok', false,
      'code', 'INVALID_AMOUNT_BS',
      'message', 'Debes indicar el monto pagado en bolívares, mayor que cero.'
    );
  END IF;

  v_monto_bs := round(p_monto_pagado_bs, 2);

  SELECT c.*
  INTO v_cuota
  FROM public.cuotas c
  JOIN public.ventas v ON v.id = c.venta_id
  JOIN public.clientes cl ON cl.id = v.cliente_id
  WHERE c.id = p_cuota_id
    AND v.tienda_id = v_tienda_id
    AND cl.tienda_id = v_tienda_id
    AND right(regexp_replace(COALESCE(cl.telefono_whatsapp, ''), '\D', '', 'g'), 10) = right(v_tel_limpio, 10)
  FOR UPDATE OF c;

  IF NOT FOUND THEN
    RETURN jsonb_build_object(
      'ok', false,
      'code', 'NOT_FOUND_OR_MISMATCH',
      'message', 'No se encontró la cuota para el teléfono indicado.'
    );
  END IF;

  IF v_cuota.pagada IS TRUE THEN
    RETURN jsonb_build_object(
      'ok', false,
      'code', 'ALREADY_PAID',
      'message', 'Esta cuota ya se encuentra pagada.'
    );
  END IF;

  IF v_cuota.estado_verificacion = 'en_revision' THEN
    RETURN jsonb_build_object(
      'ok', false,
      'code', 'ALREADY_IN_REVIEW',
      'message', 'Esta cuota ya tiene un pago en revisión.'
    );
  END IF;

  v_metodo_completo := CASE
    WHEN v_banco <> '' THEN v_metodo || ' - ' || v_banco
    ELSE v_metodo
  END;

  UPDATE public.cuotas
  SET
    metodo_pago = v_metodo_completo,
    referencia_pago = v_ref_limpia,
    monto_pagado_bs = v_monto_bs,
    referencia_mercantil = NULL,
    conciliado_en = NULL,
    estado_verificacion = 'en_revision'
  WHERE id = p_cuota_id;

  RETURN jsonb_build_object(
    'ok', true,
    'code', 'SENT_TO_REVIEW',
    'metodo_completo', v_metodo_completo,
    'monto_pagado_bs', v_monto_bs,
    'message', 'Reporte enviado. Tu pago quedó "En Revisión".'
  );
EXCEPTION
  WHEN unique_violation THEN
    RETURN jsonb_build_object(
      'ok', false,
      'code', 'DUPLICATE_REF',
      'message', 'Ese número de referencia ya fue reportado anteriormente.'
    );
END;
$function$;

REVOKE ALL ON FUNCTION public.reportar_pago_manual_cuota(uuid, text, text, text, text, numeric, text) FROM PUBLIC, service_role;
GRANT EXECUTE ON FUNCTION public.reportar_pago_manual_cuota(uuid, text, text, text, text, numeric, text) TO anon, authenticated;
REVOKE ALL ON FUNCTION public.reportar_pago_manual_cuota(uuid, text, text, text, text, numeric, text) FROM postgres;
GRANT EXECUTE ON FUNCTION public.reportar_pago_manual_cuota(uuid, text, text, text, text, numeric, text) TO postgres;

NOTIFY pgrst, 'reload schema';

COMMIT;
