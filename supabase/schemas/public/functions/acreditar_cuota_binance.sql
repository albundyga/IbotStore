CREATE OR REPLACE FUNCTION public.acreditar_cuota_binance (
  p_cuota_id            uuid,
  p_referencia          text,
  p_monto_verificado    numeric DEFAULT NULL::numeric,
  p_origen_verificacion text    DEFAULT 'aprobado_automatico'::text
)
  RETURNS jsonb
  LANGUAGE plpgsql
  SECURITY DEFINER
  SET search_path TO 'public', 'pg_temp'
  AS $function$
DECLARE
    v_cuota public.cuotas%ROWTYPE;
    v_ref text := btrim(COALESCE(p_referencia, ''));
BEGIN
    IF v_ref = '' THEN
        RETURN jsonb_build_object('ok', false, 'code', 'INVALID_REF', 'message', 'Referencia vacía.');
    END IF;

    -- Bloquea la fila de la cuota para evitar doble acreditación concurrente
    SELECT *
    INTO v_cuota
    FROM public.cuotas
    WHERE id = p_cuota_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RETURN jsonb_build_object('ok', false, 'code', 'NOT_FOUND', 'message', 'Cuota no encontrada.');
    END IF;

    IF v_cuota.pagada IS TRUE THEN
        RETURN jsonb_build_object('ok', false, 'code', 'ALREADY_PAID', 'message', 'La cuota ya está pagada.');
    END IF;

    IF p_monto_verificado IS NOT NULL AND abs(v_cuota.monto_esperado - p_monto_verificado) > 0.05 THEN
        RETURN jsonb_build_object(
            'ok', false,
            'code', 'AMOUNT_MISMATCH',
            'message', format('Monto verificado (%s) no coincide con cuota (%s).', p_monto_verificado, v_cuota.monto_esperado)
        );
    END IF;

    UPDATE public.cuotas
    SET
        pagada = true,
        fecha_pago = now(),
        metodo_pago = 'Binance',
        referencia_pago = v_ref,
        estado_verificacion = p_origen_verificacion
    WHERE id = p_cuota_id;

    RETURN jsonb_build_object(
        'ok', true,
        'code', 'CREDITED',
        'numero_cuota', v_cuota.numero_cuota,
        'message', format('Cuota N° %s acreditada con referencia %s.', v_cuota.numero_cuota, v_ref)
    );
EXCEPTION
    WHEN unique_violation THEN
        RETURN jsonb_build_object(
            'ok', false,
            'code', 'DUPLICATE_REF',
            'message', 'Esa referencia de Binance ya fue utilizada en otra cuota.'
        );
END;
$function$;

REVOKE ALL ON FUNCTION "public"."acreditar_cuota_binance"(uuid, text, numeric, text) FROM PUBLIC, "anon", "authenticated";

REVOKE ALL ON FUNCTION "public"."acreditar_cuota_binance"(uuid, text, numeric, text) FROM "postgres";

GRANT EXECUTE ON FUNCTION "public"."acreditar_cuota_binance"(uuid, text, numeric, text) TO "postgres";

GRANT EXECUTE ON FUNCTION "public"."acreditar_cuota_binance"(uuid, text, numeric, text) TO "service_role";
