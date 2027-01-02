CREATE TABLE "public"."grupos" (
  "id"        integer                  NOT NULL DEFAULT nextval('public.grupos_id_seq'::regclass),
  "grupo"     text                     NOT NULL,
  "activo"    boolean                  DEFAULT true,
  "creado_en" timestamp with time zone DEFAULT now(),
  CONSTRAINT "grupos_nombre_grupo_key" UNIQUE (grupo),
  CONSTRAINT "grupos_pkey" PRIMARY KEY (id)
);

ALTER TABLE "public"."grupos"
  ENABLE ROW LEVEL SECURITY;

ALTER SEQUENCE "public"."grupos_id_seq" OWNED BY "public"."grupos"."id";

CREATE POLICY "grupos_admin_all" ON "public"."grupos"
  FOR ALL
  TO "authenticated"
  USING (((auth.jwt() ->> 'email'::text) = 'aarias74@gmail.com'::text))
  WITH CHECK (((auth.jwt() ->> 'email'::text) = 'aarias74@gmail.com'::text));

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."grupos" TO "authenticated";

REVOKE ALL ON TABLE "public"."grupos" FROM "postgres";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."grupos" TO "postgres";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."grupos" TO "service_role";

REVOKE ALL ON TABLE "public"."grupos" FROM "anon";
