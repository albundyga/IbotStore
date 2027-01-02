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
  p_fecha_inicio      date    DEFAULT CURRENT_DATE
)
  RETURNS jsonb
  LANGUAGE plpgsql
  SECURITY DEFINER
  SET search_path TO 'public', 'pg_temp'
  AS $function$
DECLARE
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
    IF length(v_nombre) < 3 OR length(v_cedula) < 5 OR length(v_tel) < 10 THEN
        RETURN jsonb_build_object(
            'ok', false,
            'code', 'INVALID_INPUT',
            'message', 'Datos de inscripción incompletos o inválidos.'
        );
    END IF;

    -- Resolver producto (si no viene ID, toma el primer producto activo como respaldo)
    IF v_producto_id IS NULL THEN
        SELECT id INTO v_producto_id
        FROM public.productos
        WHERE COALESCE(activo, true) = true
        ORDER BY fecha_creacion ASC NULLS LAST
        LIMIT 1;
    END IF;

    IF v_producto_id IS NULL OR NOT EXISTS (SELECT 1 FROM public.productos WHERE id = v_producto_id) THEN
        RETURN jsonb_build_object(
            'ok', false,
            'code', 'PRODUCT_NOT_FOUND',
            'message', 'El producto seleccionado no existe.'
        );
    END IF;

    SELECT
        COALESCE(NULLIF(p_precio_acordado, 0), precio_referencia, 0)
    INTO v_precio_acordado
    FROM public.productos
    WHERE id = v_producto_id;

    v_valor_cuota := CASE
        WHEN COALESCE(p_valor_cuota, 0) > 0 THEN p_valor_cuota
        ELSE ROUND(v_precio_acordado / v_cantidad_cuotas, 2)
    END;

    -- Buscar cliente existente por cédula o últimos 10 dígitos de WhatsApp
    SELECT id, COALESCE(admitido, false)
    INTO v_cliente_id, v_cliente_admitido
    FROM public.clientes
    WHERE cedula = v_cedula
       OR right(regexp_replace(COALESCE(telefono_whatsapp, ''), '\D', '', 'g'), 10) = right(v_tel, 10)
    LIMIT 1;

    IF v_cliente_id IS NOT NULL THEN
        IF v_cliente_admitido THEN
            RETURN jsonb_build_object(
                'ok', false,
                'code', 'ALREADY_REGISTERED',
                'message', 'Ya existe un cliente admitido con esa cédula o teléfono.'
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
        WHERE id = v_cliente_id;
    ELSE
        INSERT INTO public.clientes (
            nombre_completo,
            cedula,
            telefono_whatsapp,
            direccion,
            email,
            foto_cedula,
            admitido
        )
        VALUES (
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

    -- Evitar duplicados pendientes para el mismo cliente y producto
    IF EXISTS (
        SELECT 1
        FROM public.ventas
        WHERE cliente_id = v_cliente_id
          AND producto_id = v_producto_id
          AND estado = 'por_aprobar'
    ) THEN
        RETURN jsonb_build_object(
            'ok', false,
            'code', 'PENDING_EXISTS',
            'message', 'Ya tienes una solicitud pendiente de aprobación para este equipo.'
        );
    END IF;

    -- Bloqueo transaccional por grupo para evitar colisiones en numero_orden_entrega
    PERFORM pg_advisory_xact_lock(hashtext('ventas_orden_' || v_grupo));

    SELECT COALESCE(MAX(numero_orden_entrega), 0) + 1
    INTO v_orden
    FROM public.ventas
    WHERE grupo = v_grupo;

    INSERT INTO public.ventas (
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
        'cliente_id', v_cliente_id,
        'venta_id', v_venta_id,
        'numero_orden_entrega', v_orden,
        'estado', 'por_aprobar'
    );
END;
$function$;

REVOKE ALL ON FUNCTION "public"."registrar_solicitud_inscripcion"(text, text, text, text, text, text, uuid, text, numeric, integer, numeric, text, date) FROM PUBLIC, "service_role";

GRANT EXECUTE
  ON FUNCTION "public"."registrar_solicitud_inscripcion"(text, text, text, text, text, text, uuid, text, numeric, integer, numeric, text, date)
  TO "anon", "authenticated";

REVOKE ALL ON FUNCTION "public"."registrar_solicitud_inscripcion"(text, text, text, text, text, text, uuid, text, numeric, integer, numeric, text, date) FROM "postgres";

GRANT EXECUTE ON FUNCTION "public"."registrar_solicitud_inscripcion"(text, text, text, text, text, text, uuid, text, numeric, integer, numeric, text, date) TO "postgres";
