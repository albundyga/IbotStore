CREATE TABLE "public"."clientes" (
  "id"                uuid                     NOT NULL DEFAULT gen_random_uuid(),
  "nombre_completo"   character varying(150)   NOT NULL,
  "telefono_whatsapp" character varying(30)    NOT NULL,
  "notas"             text,
  "fecha_registro"    timestamp with time zone DEFAULT now(),
  "cedula"            character varying(50),
  "email"             character varying(100),
  "foto_cedula"       text,
  "direccion"         text,
  "admitido"          boolean                  NOT NULL DEFAULT false,
  CONSTRAINT "clientes_pkey" PRIMARY KEY (id)
);

ALTER TABLE "public"."clientes"
  ENABLE ROW LEVEL SECURITY;

CREATE TRIGGER trg_normalizar_telefono_cliente
  BEFORE INSERT ON public.clientes
  FOR EACH ROW
  EXECUTE FUNCTION public.normalizar_telefono_cliente();

CREATE POLICY "Admin authenticated full access clientes" ON "public"."clientes"
  FOR ALL
  TO "authenticated"
  USING (((auth.jwt() ->> 'email'::text) = 'aarias74@gmail.com'::text))
  WITH CHECK (((auth.jwt() ->> 'email'::text) = 'aarias74@gmail.com'::text));

CREATE POLICY "clientes_anon_insert_only" ON "public"."clientes"
  FOR INSERT
  TO "anon"
  WITH CHECK (true);

CREATE POLICY "clientes_service_role_all" ON "public"."clientes"
  FOR ALL
  TO "service_role"
  USING (true)
  WITH CHECK (true);

COMMENT ON COLUMN "public"."clientes"."direccion" IS 'Direccion de habitación del firmante';

REVOKE ALL ON TABLE "public"."clientes" FROM "anon";

GRANT INSERT ON TABLE "public"."clientes" TO "anon";

REVOKE ALL ON TABLE "public"."clientes" FROM "authenticated";

GRANT DELETE, INSERT, SELECT, UPDATE ON TABLE "public"."clientes" TO "authenticated";

REVOKE ALL ON TABLE "public"."clientes" FROM "postgres";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."clientes" TO "postgres";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."clientes" TO "service_role";
