CREATE TABLE "public"."grupos" (
  "id"        integer                  NOT NULL DEFAULT nextval('public.grupos_id_seq'::regclass),
  "grupo"     text                     NOT NULL,
  "activo"    boolean                  DEFAULT true,
  "creado_en" timestamp with time zone DEFAULT now(),
  CONSTRAINT "grupos_nombre_grupo_key" UNIQUE (grupo),
  CONSTRAINT "grupos_pkey" PRIMARY KEY (id)
);

ALTER SEQUENCE "public"."grupos_id_seq" OWNED BY "public"."grupos"."id";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."grupos" TO "anon", "authenticated";

REVOKE ALL ON TABLE "public"."grupos" FROM "postgres";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."grupos" TO "postgres";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."grupos" TO "service_role";
