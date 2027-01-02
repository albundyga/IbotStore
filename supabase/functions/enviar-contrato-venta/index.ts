import { serve } from "https://deno.land/std@0.224.0/http/server.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

serve(async (req: Request) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  try {
    if (req.method !== "POST") {
      return new Response(
        JSON.stringify({ ok: false, error: "Método no permitido. Usa POST." }),
        { status: 405, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    const body = await req.json().catch(() => ({}));
    const { ventaId, clienteId, origen = "prueba" } = body;

    // Esqueleto de prueba sin lógica de negocio ni envío real
    return new Response(
      JSON.stringify({
        ok: true,
        modo: "dry-run-esqueleto",
        mensaje: "Edge Function operativa y recibiendo payload correctamente.",
        recibido: {
          ventaId: ventaId ?? null,
          clienteId: clienteId ?? null,
          origen,
          timestamp: new Date().toISOString(),
        },
        envCheck: {
          tieneSupabaseUrl: Boolean(Deno.env.get("SUPABASE_URL")),
          tieneServiceRoleKey: Boolean(Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")),
        },
      }),
      { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  } catch (err) {
    return new Response(
      JSON.stringify({
        ok: false,
        error: err instanceof Error ? err.message : "Error inesperado en el esqueleto.",
      }),
      { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  }
});