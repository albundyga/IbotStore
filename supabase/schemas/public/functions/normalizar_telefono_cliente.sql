CREATE OR REPLACE FUNCTION public.normalizar_telefono_cliente()
  RETURNS TRIGGER
  LANGUAGE plpgsql
  AS $function$
declare
  limpio text;
begin
  if new.telefono_whatsapp is null then
    return new;
  end if;

  -- Quitar todo lo que no sea dígito
  limpio := regexp_replace(new.telefono_whatsapp, '[^0-9]', '', 'g');

  -- Caso típico Venezuela: 04xxxxxxxxx (11 dígitos) -> 584xxxxxxxxx
  if limpio ~ '^04[0-9]{9}$' then
    new.telefono_whatsapp := '58' || substring(limpio from 2);
  -- Si ya viene con 0058...
  elsif limpio ~ '^0058[0-9]+$' then
    new.telefono_whatsapp := substring(limpio from 3);
  else
    new.telefono_whatsapp := limpio;
  end if;

  return new;
end;
$function$;

GRANT EXECUTE ON FUNCTION "public"."normalizar_telefono_cliente"() TO PUBLIC;

REVOKE ALL ON FUNCTION "public"."normalizar_telefono_cliente"() FROM "postgres";

GRANT EXECUTE ON FUNCTION "public"."normalizar_telefono_cliente"() TO "postgres";

REVOKE ALL ON FUNCTION "public"."normalizar_telefono_cliente"() FROM "anon", "authenticated", "service_role";
