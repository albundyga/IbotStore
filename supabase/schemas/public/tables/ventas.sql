CREATE TABLE "public"."ventas" (
  "id"                   uuid                     NOT NULL DEFAULT gen_random_uuid(),
  "numero_orden_entrega" integer                  NOT NULL,
  "cliente_id"           uuid                     NOT NULL,
  "producto_id"          uuid                     NOT NULL,
  "precio_acordado"      numeric(12,2)            NOT NULL,
  "cantidad_cuotas"      integer                  NOT NULL DEFAULT 10,
  "valor_cuota"          numeric(12,2)            NOT NULL,
  "frecuencia"           character varying(20)    NOT NULL,
  "fecha_inicio"         date                     NOT NULL,
  "estado"               character varying(20)    NOT NULL DEFAULT 'activa'::character varying,
  "fecha_creacion"       timestamp with time zone DEFAULT now(),
  "grupo"                text                     DEFAULT 'General'::text,
  "contrato_pdf"         text,
  "entregado"            boolean                  NOT NULL DEFAULT false,
  CONSTRAINT "fk_ventas_grupo" FOREIGN KEY (grupo) REFERENCES public.grupos(grupo) ON UPDATE CASCADE ON DELETE RESTRICT,
  CONSTRAINT "ventas_cliente_id_fkey" FOREIGN KEY (cliente_id) REFERENCES public.clientes(id) ON DELETE CASCADE,
  CONSTRAINT "ventas_estado_check"
    CHECK
    (((estado)::text = ANY ((ARRAY['por_aprobar'::character varying, 'activa'::character varying, 'finalizada'::character varying, 'pendiente'::character varying,
    'cancelada'::character varying])::text[]))),
  CONSTRAINT "ventas_frecuencia_check"
    CHECK
    (((frecuencia)::text = ANY ((ARRAY['Quincenal'::character varying, 'Mensual'::character varying, 'Semanal'::character varying, 'quincenal'::character varying,
    'mensual'::character varying, 'semanal'::character varying])::text[]))),
  CONSTRAINT "ventas_pkey" PRIMARY KEY (id),
  CONSTRAINT "ventas_producto_id_fkey" FOREIGN KEY (producto_id) REFERENCES public.productos(id) ON DELETE RESTRICT
);

ALTER TABLE "public"."ventas"
  ENABLE ROW LEVEL SECURITY;

CREATE TRIGGER trg_enforce_grupo_cupo_maximo
  BEFORE INSERT OR UPDATE OF estado, grupo ON public.ventas
  FOR EACH ROW
  EXECUTE FUNCTION public.enforce_grupo_cupo_maximo();

CREATE TRIGGER trg_generar_cuotas
  AFTER INSERT ON public.ventas
  FOR EACH ROW
  EXECUTE FUNCTION public.fn_generar_cuotas_venta();

CREATE POLICY "ventas_admin_all" ON "public"."ventas"
  FOR ALL
  TO "authenticated"
  USING (((auth.jwt() ->> 'email'::text) = 'aarias74@gmail.com'::text))
  WITH CHECK (((auth.jwt() ->> 'email'::text) = 'aarias74@gmail.com'::text));

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."ventas" TO "authenticated";

REVOKE ALL ON TABLE "public"."ventas" FROM "postgres";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."ventas" TO "postgres";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."ventas" TO "service_role";

REVOKE ALL ON TABLE "public"."ventas" FROM "anon";
