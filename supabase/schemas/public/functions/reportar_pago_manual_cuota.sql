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
