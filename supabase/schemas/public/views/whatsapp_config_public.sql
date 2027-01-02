CREATE VIEW "public"."whatsapp_config_public" AS  SELECT id,
    instance_name,
    is_connected,
    updated_at
   FROM public.whatsapp_config;

REVOKE ALL ON TABLE "public"."whatsapp_config_public" FROM "anon";

GRANT SELECT ON TABLE "public"."whatsapp_config_public" TO "anon";

REVOKE ALL ON TABLE "public"."whatsapp_config_public" FROM "authenticated";

GRANT SELECT ON TABLE "public"."whatsapp_config_public" TO "authenticated";

REVOKE ALL ON TABLE "public"."whatsapp_config_public" FROM "postgres";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."whatsapp_config_public" TO "postgres";

REVOKE ALL ON TABLE "public"."whatsapp_config_public" FROM "service_role";

GRANT MAINTAIN, REFERENCES, TRIGGER, TRUNCATE ON TABLE "public"."whatsapp_config_public" TO "service_role";
