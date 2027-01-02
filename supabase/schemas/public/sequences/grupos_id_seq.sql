CREATE SEQUENCE "public"."grupos_id_seq" AS integer INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1 NO CYCLE;

GRANT SELECT, UPDATE, USAGE ON SEQUENCE "public"."grupos_id_seq" TO "authenticated", "service_role";

REVOKE ALL ON SEQUENCE "public"."grupos_id_seq" FROM "anon";
