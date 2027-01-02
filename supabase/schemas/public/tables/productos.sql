CREATE TABLE "public"."productos" (
  "id"                uuid                     NOT NULL DEFAULT gen_random_uuid(),
  "modelo"            character varying(150)   NOT NULL,
  "precio_referencia" numeric(12,2)            NOT NULL DEFAULT 0.00,
  "activo"            boolean                  DEFAULT true,
  "fecha_creacion"    timestamp with time zone DEFAULT now(),
  "descripcion_larga" text,
  "especificaciones"  jsonb                    DEFAULT '{}'::jsonb,
  "galeria_imagenes"  jsonb                    DEFAULT '[]'::jsonb,
  "imagen_url"        text                     DEFAULT ''::text,
  "url_fuente"        text,
  "ApartadoDeCupo"    numeric                  DEFAULT '10'::numeric,
  CONSTRAINT "productos_pkey" PRIMARY KEY (id)
);

ALTER TABLE "public"."productos"
  ENABLE ROW LEVEL SECURITY;

CREATE POLICY "productos_admin_all" ON "public"."productos"
  FOR ALL
  TO "authenticated"
  USING (((auth.jwt() ->> 'email'::text) = 'aarias74@gmail.com'::text))
  WITH CHECK (((auth.jwt() ->> 'email'::text) = 'aarias74@gmail.com'::text));

CREATE POLICY "productos_public_select" ON "public"."productos"
  FOR SELECT
  TO "anon", "authenticated"
  USING (true);

CREATE POLICY "productos_service_role_all" ON "public"."productos"
  FOR ALL
  TO "service_role"
  USING (true)
  WITH CHECK (true);

COMMENT ON COLUMN "public"."productos"."ApartadoDeCupo" IS 'Tarifa de Inscripción';

REVOKE ALL ON TABLE "public"."productos" FROM "anon";

GRANT MAINTAIN, REFERENCES, SELECT, TRIGGER ON TABLE "public"."productos" TO "anon";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."productos" TO "authenticated";

REVOKE ALL ON TABLE "public"."productos" FROM "postgres";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."productos" TO "postgres";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."productos" TO "service_role";
