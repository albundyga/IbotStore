CREATE OR REPLACE FUNCTION public.reportar_pago_manual_cuota (
  p_cuota_id   uuid,
  p_telefono   text,
  p_metodo     text,
  p_banco      text,
  p_referencia text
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
        estado_verificacion = 'en_revision'
    WHERE id = p_cuota_id;

    RETURN jsonb_build_object(
        'ok', true,
        'code', 'SENT_TO_REVIEW',
        'metodo_completo', v_metodo_completo,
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

REVOKE ALL ON FUNCTION "public"."reportar_pago_manual_cuota"(uuid, text, text, text, text) FROM PUBLIC, "service_role";

GRANT EXECUTE ON FUNCTION "public"."reportar_pago_manual_cuota"(uuid, text, text, text, text) TO "anon", "authenticated";

REVOKE ALL ON FUNCTION "public"."reportar_pago_manual_cuota"(uuid, text, text, text, text) FROM "postgres";

GRANT EXECUTE ON FUNCTION "public"."reportar_pago_manual_cuota"(uuid, text, text, text, text) TO "postgres";
