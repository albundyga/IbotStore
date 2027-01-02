-- Reconciliación automática con movimientos de Mercantil (lector local de solo lectura)
-- Aplicado con:
--   npx supabase@latest db query --remote --yes --file supabase/patches/20270102_mercantil_reconciliacion.sql
--
-- Regla de negocio (definida por el administrador):
--   Se auto-concilia una cuota reportada únicamente cuando coinciden AMBOS datos:
--     1. Los últimos 4 dígitos de la referencia reportada por el cliente.
--     2. El monto pagado en bolívares.
--   Solo se consideran movimientos detectados como créditos (abonos).
--
-- Objetivos:
--   1. Guardar en la cuota el monto pagado en Bs y los datos de la conciliación.
--   2. Crear la tabla de movimientos leídos desde Mercantil en Línea Personas.
--   3. Actualizar las RPC del portal para exigir y devolver el monto en Bs.

BEGIN;

-- 1) Datos de pago reportado y conciliación en cuotas.
ALTER TABLE public.cuotas
  ADD COLUMN IF NOT EXISTS monto_pagado_bs numeric(14,2),
  ADD COLUMN IF NOT EXISTS referencia_mercantil text,
  ADD COLUMN IF NOT EXISTS conciliado_en timestamp with time zone;

ALTER TABLE public.cuotas
  DROP CONSTRAINT IF EXISTS cuotas_monto_pagado_bs_check;

ALTER TABLE public.cuotas
  ADD CONSTRAINT cuotas_monto_pagado_bs_check
  CHECK ((monto_pagado_bs IS NULL) OR (monto_pagado_bs > 0));

-- 2) Movimientos leídos de la cuenta Mercantil.
CREATE TABLE IF NOT EXISTS public.movimientos_mercantil (
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  fecha_movimiento date NOT NULL,
  referencia text NOT NULL,
  descripcion text,
  monto_bs numeric(14,2) NOT NULL,
  tipo text NOT NULL DEFAULT 'movimiento'::text,
  signo text NOT NULL DEFAULT 'desconocido'::text,
  estado_conciliacion text NOT NULL DEFAULT 'pendiente'::text,
  cuota_id uuid,
  origen text NOT NULL DEFAULT 'lector_local'::text,
  raw jsonb,
  creado_en timestamp with time zone NOT NULL DEFAULT now(),
  actualizado_en timestamp with time zone NOT NULL DEFAULT now(),
  CONSTRAINT movimientos_mercantil_pkey PRIMARY KEY (id),
  CONSTRAINT movimientos_mercantil_cuota_id_fkey
    FOREIGN KEY (cuota_id) REFERENCES public.cuotas(id) ON DELETE SET NULL,
  CONSTRAINT movimientos_mercantil_monto_check CHECK (monto_bs > 0),
  CONSTRAINT movimientos_mercantil_signo_check
    CHECK (signo = ANY (ARRAY['credito'::text, 'debito'::text, 'desconocido'::text])),
  CONSTRAINT movimientos_mercantil_estado_check
    CHECK (estado_conciliacion = ANY (ARRAY['pendiente'::text, 'conciliado'::text, 'sin_coincidencia'::text, 'ambiguo'::text])),
  CONSTRAINT movimientos_mercantil_unico
    UNIQUE (fecha_movimiento, referencia, monto_bs)
);

CREATE INDEX IF NOT EXISTS idx_movimientos_mercantil_estado
  ON public.movimientos_mercantil USING btree (estado_conciliacion, signo);

CREATE INDEX IF NOT EXISTS idx_movimientos_mercantil_fecha
  ON public.movimientos_mercantil USING btree (fecha_movimiento DESC);

CREATE INDEX IF NOT EXISTS idx_movimientos_mercantil_cuota
  ON public.movimientos_mercantil USING btree (cuota_id)
  WHERE (cuota_id IS NOT NULL);

ALTER TABLE public.movimientos_mercantil ENABLE ROW LEVEL SECURITY;

-- El administrador puede consultar los movimientos desde el panel con su sesión.
-- El lector local y la conciliación escriben con service_role (que omite RLS).
DROP POLICY IF EXISTS "movimientos_mercantil_admin_select" ON public.movimientos_mercantil;
CREATE POLICY "movimientos_mercantil_admin_select"
  ON public.movimientos_mercantil
  FOR SELECT
  TO authenticated
  USING (((auth.jwt() ->> 'email'::text) = 'aarias74@gmail.com'::text));

REVOKE ALL ON TABLE public.movimientos_mercantil FROM anon, authenticated;
GRANT SELECT ON TABLE public.movimientos_mercantil TO authenticated;
GRANT ALL ON TABLE public.movimientos_mercantil TO service_role;
GRANT ALL ON TABLE public.movimientos_mercantil TO postgres;

-- 3) Trigger para mantener actualizado_en.
CREATE OR REPLACE FUNCTION public.movimientos_mercantil_touch()
  RETURNS trigger
  LANGUAGE plpgsql
  SET search_path TO 'public', 'pg_temp'
  AS $function$
BEGIN
  NEW.actualizado_en := now();
  RETURN NEW;
END;
$function$;

DROP TRIGGER IF EXISTS trg_movimientos_mercantil_touch ON public.movimientos_mercantil;
CREATE TRIGGER trg_movimientos_mercantil_touch
  BEFORE UPDATE ON public.movimientos_mercantil
  FOR EACH ROW
  EXECUTE FUNCTION public.movimientos_mercantil_touch();

REVOKE ALL ON FUNCTION public.movimientos_mercantil_touch() FROM PUBLIC, anon, authenticated;

-- 4) RPC para reportar un pago manual: ahora exige el monto pagado en Bs.
DROP FUNCTION IF EXISTS public.reportar_pago_manual_cuota(uuid, text, text, text, text);

CREATE OR REPLACE FUNCTION public.reportar_pago_manual_cuota (
  p_cuota_id uuid,
  p_telefono text,
  p_metodo text,
  p_banco text,
  p_referencia text,
  p_monto_pagado_bs numeric DEFAULT NULL
)
  RETURNS jsonb
  LANGUAGE plpgsql
  SECURITY DEFINER
  SET search_path TO 'public', 'pg_temp'
  AS $function$
DECLARE
    v_cuota public.cuotas%ROWTYPE;
    v_tel_limpio text := regexp_replace(COALESCE(p_telefono, ''), '\D', '', 'g');
    v_ref_limpia text := btrim(COALESCE(p_referencia, ''));
    v_metodo text := btrim(COALESCE(p_metodo, ''));
    v_banco text := btrim(COALESCE(p_banco, ''));
    v_metodo_completo text;
    v_monto_bs numeric(14,2);
BEGIN
    -- Normalizar 04xxxxxxxxx -> 584xxxxxxxxx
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

    -- El monto pagado en Bs es obligatorio para poder conciliar con Mercantil.
    IF p_monto_pagado_bs IS NULL OR p_monto_pagado_bs <= 0 OR p_monto_pagado_bs > 999999999999.99 THEN
        RETURN jsonb_build_object(
            'ok', false,
            'code', 'INVALID_AMOUNT_BS',
            'message', 'Debes indicar el monto pagado en bolívares, mayor que cero.'
        );
    END IF;

    v_monto_bs := round(p_monto_pagado_bs, 2);

    -- Bloquear la cuota y verificar que pertenezca al teléfono consultado
    SELECT c.*
    INTO v_cuota
    FROM public.cuotas c
    JOIN public.ventas v ON v.id = c.venta_id
    JOIN public.clientes cl ON cl.id = v.cliente_id
    WHERE c.id = p_cuota_id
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

REVOKE ALL ON FUNCTION "public"."reportar_pago_manual_cuota"(uuid, text, text, text, text, numeric) FROM PUBLIC, "service_role";
GRANT EXECUTE ON FUNCTION "public"."reportar_pago_manual_cuota"(uuid, text, text, text, text, numeric) TO "anon", "authenticated";
REVOKE ALL ON FUNCTION "public"."reportar_pago_manual_cuota"(uuid, text, text, text, text, numeric) FROM "postgres";
GRANT EXECUTE ON FUNCTION "public"."reportar_pago_manual_cuota"(uuid, text, text, text, text, numeric) TO "postgres";

-- 5) El portal devuelve el monto pagado en Bs para que el cliente vea lo que reportó.
CREATE OR REPLACE FUNCTION public.obtener_portal_cliente (
  p_telefono text
)
  RETURNS jsonb
  LANGUAGE plpgsql
  SECURITY DEFINER
  SET search_path TO 'public', 'pg_temp'
  AS $function$
DECLARE
    v_tel_limpio text := regexp_replace(COALESCE(p_telefono, ''), '\D', '', 'g');
    v_ultimos10 text;
    v_cliente record;
    v_venta record;
    v_producto jsonb;
    v_cuotas jsonb;
BEGIN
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
    WHERE right(regexp_replace(COALESCE(telefono_whatsapp, ''), '\D', '', 'g'), 10) = v_ultimos10
    ORDER BY id DESC
    LIMIT 1;

    IF NOT FOUND THEN
        RETURN jsonb_build_object(
            'ok', false,
            'code', 'NOT_FOUND',
            'message', 'No se encontró ningún cliente registrado con ese número de teléfono.'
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

REVOKE ALL ON FUNCTION "public"."obtener_portal_cliente"(text) FROM PUBLIC, "service_role";
GRANT EXECUTE ON FUNCTION "public"."obtener_portal_cliente"(text) TO "anon", "authenticated";
REVOKE ALL ON FUNCTION "public"."obtener_portal_cliente"(text) FROM "postgres";
GRANT EXECUTE ON FUNCTION "public"."obtener_portal_cliente"(text) TO "postgres";

COMMIT;
