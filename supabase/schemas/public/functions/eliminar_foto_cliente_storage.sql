CREATE OR REPLACE FUNCTION public.eliminar_foto_cliente_storage()
  RETURNS TRIGGER
  LANGUAGE plpgsql
  AS $function$
begin
  -- Si el cliente tiene una URL de foto registrada, extraemos el nombre del archivo
  if old.foto_cedula is not null and old.foto_cedula != '' then
    -- Aquí Supabase puede usar una función HTTP o edge function, 
    -- pero lo más seguro y sencillo para evitar bloqueos es controlarlo 
    -- directamente al momento de hacer el borrado desde tu app en JS.
  end if;
  return old;
end;
$function$;

GRANT EXECUTE ON FUNCTION "public"."eliminar_foto_cliente_storage"() TO PUBLIC;

REVOKE ALL ON FUNCTION "public"."eliminar_foto_cliente_storage"() FROM "postgres";

GRANT EXECUTE ON FUNCTION "public"."eliminar_foto_cliente_storage"() TO "postgres";

REVOKE ALL ON FUNCTION "public"."eliminar_foto_cliente_storage"() FROM "anon", "authenticated", "service_role";
