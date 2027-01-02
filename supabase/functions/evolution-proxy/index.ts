import { serve } from "https://deno.land/std@0.168.0/http/server.ts"
import { createClient } from "https://esm.sh/@supabase/supabase-js@2"

const ALLOWED_ORIGINS = new Set([
  "https://ibotstore.san.co.ve",
  "https://albundyga.github.io",
  "http://localhost:3000",
  "http://127.0.0.1:5500",
])

function buildCorsHeaders(req: Request): HeadersInit {
  const origin = req.headers.get("origin") || ""
  const allowOrigin = ALLOWED_ORIGINS.has(origin) ? origin : "https://ibotstore.san.co.ve"
  return {
    "Access-Control-Allow-Origin": allowOrigin,
    "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
    "Vary": "Origin",
  }
}

function normalizarTelefono(telefono?: string): string {
  if (!telefono) return ""
  let limpio = String(telefono).replace(/\D/g, "")
  if (limpio.startsWith("0058")) limpio = limpio.substring(2)
  if (limpio.startsWith("0")) limpio = "58" + limpio.substring(1)
  return limpio
}

const rateMap = new Map<string, { count: number; resetAt: number }>()
function checkRateLimit(key: string, limit = 30, windowMs = 60_000): boolean {
  const now = Date.now()
  const entry = rateMap.get(key)
  if (!entry || now > entry.resetAt) {
    rateMap.set(key, { count: 1, resetAt: now + windowMs })
    return true
  }
  if (entry.count >= limit) return false
  entry.count += 1
  return true
}

async function fetchConTimeout(url: string, options: RequestInit, timeoutMs = 10_000) {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeoutMs)
  try {
    return await fetch(url, { ...options, signal: controller.signal })
  } finally {
    clearTimeout(timer)
  }
}

serve(async (req) => {
  const corsHeaders = buildCorsHeaders(req)

  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders })
  }
  if (req.method !== "POST") {
    return new Response(JSON.stringify({ error: "Método no permitido" }), {
      headers: { ...corsHeaders, "Content-Type": "application/json" },
      status: 405,
    })
  }

  try {
    const supabaseUrl = Deno.env.get("SUPABASE_URL")
    const supabaseAnonKey = Deno.env.get("SUPABASE_ANON_KEY")
    const supabaseServiceKey =
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ||
      Deno.env.get("SERVICE_ROLE_KEY")

    const EVOLUTION_URL = Deno.env.get("EVOLUTION_API_URL")
    const API_KEY = Deno.env.get("EVOLUTION_API_KEY")
    const INSTANCE = Deno.env.get("EVOLUTION_INSTANCE") || "ibotstore"

    if (!EVOLUTION_URL || !API_KEY || !supabaseUrl || !supabaseServiceKey) {
      return new Response(JSON.stringify({ error: "Configuración de secretos incompleta" }), {
        headers: { ...corsHeaders, "Content-Type": "application/json" },
        status: 500,
      })
    }

    // Validar JWT de usuario autenticado (panel admin)
    const authHeader = req.headers.get("authorization") || ""
    if (!authHeader.startsWith("Bearer ") || !supabaseAnonKey) {
      return new Response(JSON.stringify({ error: "No autorizado" }), {
        headers: { ...corsHeaders, "Content-Type": "application/json" },
        status: 401,
      })
    }

    const supabaseAuth = createClient(supabaseUrl, supabaseAnonKey, {
      global: { headers: { Authorization: authHeader } },
    })
    const { data: userData, error: authErr } = await supabaseAuth.auth.getUser()
    if (authErr || !userData?.user) {
      return new Response(JSON.stringify({ error: "Sesión inválida" }), {
        headers: { ...corsHeaders, "Content-Type": "application/json" },
        status: 401,
      })
    }

    const rateKey = `${userData.user.id}:${req.headers.get("x-forwarded-for") || "ip"}`
    if (!checkRateLimit(rateKey, 30, 60_000)) {
      return new Response(JSON.stringify({ error: "Límite de peticiones excedido" }), {
        headers: { ...corsHeaders, "Content-Type": "application/json" },
        status: 429,
      })
    }

    const body = await req.json()
    const { action, number, text, media, fileName, caption, tipo, mensajeLog } = body || {}

    const allowedActions = new Set(["status", "connectionState", "qr", "connect", "sendText", "sendMedia"])
    if (!allowedActions.has(action)) {
      return new Response(JSON.stringify({ error: "Acción no soportada" }), {
        headers: { ...corsHeaders, "Content-Type": "application/json" },
        status: 400,
      })
    }

    const supabaseAdmin = createClient(supabaseUrl, supabaseServiceKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    })

    const esEstado = action === "status" || action === "connectionState"
    const esQr = action === "qr" || action === "connect"
    const esMedia = action === "sendMedia"

    let endpoint = ""
    const fetchOptions: RequestInit = {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "apikey": API_KEY,
      },
    }

    const baseUrl = EVOLUTION_URL.replace(/\/+$/, "")

    if (esEstado) {
      endpoint = `${baseUrl}/instance/connectionState/${INSTANCE}`
      fetchOptions.method = "GET"
    } else if (esQr) {
      endpoint = `${baseUrl}/instance/connect/${INSTANCE}`
      fetchOptions.method = "GET"
    } else {
      const numeroLimpio = normalizarTelefono(number)
      if (!/^584\d{9}$/.test(numeroLimpio)) {
        return new Response(JSON.stringify({ error: "Número de destino inválido" }), {
          headers: { ...corsHeaders, "Content-Type": "application/json" },
          status: 400,
        })
      }

      if (esMedia) {
        if (typeof media !== "string" || media.length === 0 || media.length > 8_000_000) {
          return new Response(JSON.stringify({ error: "Archivo media faltante o demasiado grande" }), {
            headers: { ...corsHeaders, "Content-Type": "application/json" },
            status: 400,
          })
        }
        endpoint = `${baseUrl}/message/sendMedia/${INSTANCE}`
        fetchOptions.body = JSON.stringify({
          number: numeroLimpio,
          mediatype: "document",
          mimetype: "application/pdf",
          media,
          fileName: String(fileName || "Contrato_IbotStore.pdf").slice(0, 120),
          caption: String(caption || "").slice(0, 1000),
        })
      } else {
        if (typeof text !== "string" || text.trim().length === 0 || text.length > 4000) {
          return new Response(JSON.stringify({ error: "Texto inválido" }), {
            headers: { ...corsHeaders, "Content-Type": "application/json" },
            status: 400,
          })
        }
        endpoint = `${baseUrl}/message/sendText/${INSTANCE}`
        fetchOptions.body = JSON.stringify({
          number: numeroLimpio,
          text,
          delay: 1200,
        })
      }
    }

    const response = await fetchConTimeout(endpoint, fetchOptions, 10_000)
    let data: Record<string, unknown> = {}
    try {
      data = await response.json()
    } catch {
      data = { rawStatus: response.status, rawStatusText: response.statusText }
    }

    if (esEstado || esQr) {
      const instanciaObj = data?.instance as { state?: string } | undefined
      const estadoActual = instanciaObj?.state || (data?.state as string | undefined) || (esEstado ? "close" : undefined)
      if (estadoActual) {
        await supabaseAdmin
          .from("whatsapp_config")
          .update({ is_connected: estadoActual === "open", updated_at: new Date().toISOString() })
          .eq("instance_name", INSTANCE)
      }
    } else {
      const numeroLimpio = normalizarTelefono(number)
      const exitoEnvio = response.ok && !data?.error
      const tipoEvento = tipo || (esMedia ? "contrato_pdf" : "recordatorio_cuota")
      const contenidoAuditoria = mensajeLog || (esMedia ? (caption || fileName || "Contrato PDF") : (text || ""))

      const { error: errLog } = await supabaseAdmin
        .from("whatsapp_logs")
        .insert([{
          cliente_telefono: numeroLimpio,
          mensaje: String(contenidoAuditoria).slice(0, 4000),
          tipo: tipoEvento,
          estado: exitoEnvio ? "enviado" : "error",
          respuesta_api: data,
        }])

      return new Response(JSON.stringify({ ...data, logged: !errLog }), {
        headers: { ...corsHeaders, "Content-Type": "application/json" },
        status: response.status,
      })
    }

    return new Response(JSON.stringify(data), {
      headers: { ...corsHeaders, "Content-Type": "application/json" },
      status: response.status,
    })
  } catch (error) {
    const isAbort = (error as Error)?.name === "AbortError"
    return new Response(
      JSON.stringify({ error: isAbort ? "Timeout consultando Evolution API" : (error as Error).message }),
      {
        headers: { ...corsHeaders, "Content-Type": "application/json" },
        status: isAbort ? 504 : 500,
      }
    )
  }
})