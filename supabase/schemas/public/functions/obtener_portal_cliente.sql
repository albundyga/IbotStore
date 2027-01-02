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
