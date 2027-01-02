import { serve } from "https://deno.land/std@0.168.0/http/server.ts"
import { createClient } from "https://esm.sh/@supabase/supabase-js@2"

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
}

const ZONA_HORARIA_VE = 'America/Caracas'
const DIA_MS = 24 * 60 * 60 * 1000

function normalizarTelefono(telefono?: string | null): string {
  if (!telefono) return ""
  let limpio = String(telefono).replace(/\D/g, "")
  if (limpio.startsWith("0")) {
    limpio = "58" + limpio.substring(1)
  }
  return limpio
}

function obtenerFechaLocalVE(date: Date = new Date()): string {
  const partes = new Intl.DateTimeFormat('en-CA', {
    timeZone: ZONA_HORARIA_VE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit'
  }).formatToParts(date)

  const anio = partes.find(p => p.type === 'year')?.value
  const mes = partes.find(p => p.type === 'month')?.value
  const dia = partes.find(p => p.type === 'day')?.value
  return `${anio}-${mes}-${dia}`
}

function fechaStrToUtcMs(fechaStr: string): number {
  const soloFecha = String(fechaStr).slice(0, 10)
  const [y, m, d] = soloFecha.split('-').map(Number)
  return Date.UTC(y, (m || 1) - 1, d || 1)
}

function construirMensaje(
  nivel: 1 | 2 | 3,
  datos: {
    nombreCliente: string
    numeroCuota: number | string
    monto: number | string
    fechaVencimiento: string
    grupo: string
    orden: number | string
  }
): string {
  const { nombreCliente, numeroCuota, monto, fechaVencimiento, grupo, orden } = datos

  if (nivel === 1) {
    return (
      `👋 Hola *${nombreCliente}*, ¿cómo estás? Te escribimos con calma desde *IbotStore* ` +
      `para recordarte que en *2 días* (el *${fechaVencimiento}*) vence tu cuota N° *${numeroCuota}* ` +
      `por *$${monto}* (${grupo} • Orden #${orden}).\n\n` +
      `Cuando tengas oportunidad de realizarlo, por aquí estamos atentos para ayudarte. ` +
      `¡Que tengas un excelente día! 😊`
    )
  }

  if (nivel === 2) {
    return (
      `⏳ *IbotStore — Recordatorio de Vencimiento*\n\n` +
      `Hola *${nombreCliente}*, te recordamos que tu cuota N° *${numeroCuota}* por *$${monto}* ` +
      `vence *muy pronto* (*${fechaVencimiento}*).\n\n` +
      `Para mantener tu registro al día y evitar acumulaciones o contratiempos, te agradecemos ` +
      `reportar tu pago a la brevedad posible. ¡Quedamos a la orden!`
    )
  }

  return (
    `⚠️ *IbotStore — Compromiso de Pago y Responsabilidad*\n\n` +
    `Hola *${nombreCliente}*, tu cuota N° *${numeroCuota}* por *$${monto}* ` +
    `(vencimiento *${fechaVencimiento}*) figura aún pendiente.\n\n` +
    `Recuerda que este sistema funciona sobre la *confianza y el compromiso mutuo* de cada ` +
    `participante: cuando un pago se retrasa, se afecta el ritmo y la dinámica del grupo que ` +
    `depende de la puntualidad de todos. Honrar la fecha acordada habla de tu palabra y de tu ` +
    `respaldo al resto de los compañeros.\n\n` +
    `Por favor realiza y reporta tu pago hoy mismo para regularizar tu situación y mantener ` +
    `el buen ritmo del grupo.`
  )
}

serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders })
  }

  try {
    const supabaseUrl = Deno.env.get("SUPABASE_URL")
    const supabaseServiceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")
    const EVOLUTION_URL = Deno.env.get("EVOLUTION_API_URL") || Deno.env.get("EVOLUTION_URL")
    const API_KEY = Deno.env.get("EVOLUTION_API_KEY")
    const INSTANCE = Deno.env.get("EVOLUTION_INSTANCE") || "ibotstore"

    if (!supabaseUrl || !supabaseServiceKey || !EVOLUTION_URL || !API_KEY) {
      throw new Error("Faltan variables SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, EVOLUTION_API_URL o EVOLUTION_API_KEY")
    }

    const supabaseAdmin = createClient(supabaseUrl, supabaseServiceKey)
    const hoyStr = obtenerFechaLocalVE(new Date())
    const hoyMs = fechaStrToUtcMs(hoyStr)

    const { data: cuotas, error: errCuotas } = await supabaseAdmin
      .from('cuotas')
      .select(`
        id,
        numero_cuota,
        monto_esperado,
        fecha_vencimiento,
        pagada,
        estado_verificacion,
        notificacion,
        ventas (
          grupo,
          numero_orden_entrega,
          clientes ( nombre_completo, telefono_whatsapp )
        )
      `)
      .eq('pagada', false)
      .or('estado_verificacion.is.null,estado_verificacion.neq.en_revision')
      .order('fecha_vencimiento', { ascending: true })

    if (errCuotas) {
      throw new Error(`Error consultando cuotas: ${errCuotas.message}`)
    }

    let enviados = 0
    let omitidos = 0
    let errores = 0

    for (const cuota of cuotas || []) {
      if (!cuota.fecha_vencimiento) {
        omitidos++
        continue
      }

      const venceStr = String(cuota.fecha_vencimiento).slice(0, 10)
      const venceMs = fechaStrToUtcMs(venceStr)
      const diasRestantes = Math.round((venceMs - hoyMs) / DIA_MS)

      if (diasRestantes > 2) {
        omitidos++
        continue
      }

      let nivel: 1 | 2 | 3
      if (diasRestantes === 2) {
        nivel = 1
      } else if (diasRestantes === 1) {
        nivel = 2
      } else {
        nivel = 3
      }

      const venta = Array.isArray(cuota.ventas) ? cuota.ventas[0] : cuota.ventas
      const cliente = venta
        ? (Array.isArray(venta.clientes) ? venta.clientes[0] : venta.clientes)
        : null

      const telefonoLimpio = normalizarTelefono(cliente?.telefono_whatsapp)
      if (!telefonoLimpio) {
        omitidos++
        continue
      }

      const texto = construirMensaje(nivel, {
        nombreCliente: cliente?.nombre_completo || 'Participante',
        numeroCuota: cuota.numero_cuota,
        monto: cuota.monto_esperado,
        fechaVencimiento: venceStr,
        grupo: venta?.grupo || 'General',
        orden: venta?.numero_orden_entrega || '0'
      })

      let respuestaApi: Record<string, unknown> = {}
      let envioOk = false

      try {
        const resEvolution = await fetch(`${EVOLUTION_URL}/message/sendText/${INSTANCE}`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'apikey': API_KEY
          },
          body: JSON.stringify({
            number: telefonoLimpio,
            text: texto,
            delay: 1200
          })
        })

        try {
          respuestaApi = await resEvolution.json()
        } catch {
          respuestaApi = { rawStatus: resEvolution.status, rawStatusText: resEvolution.statusText }
        }

        envioOk = resEvolution.ok && !respuestaApi?.error
      } catch (errFetch) {
        respuestaApi = { error: (errFetch as Error).message }
        envioOk = false
      }

      await supabaseAdmin
        .from('whatsapp_logs')
        .insert([{
          cliente_telefono: telefonoLimpio,
          mensaje: texto,
          tipo: `recordatorio_automatico_n${nivel}`,
          estado: envioOk ? 'enviado' : 'error',
          respuesta_api: respuestaApi
        }])

      if (!envioOk) {
        errores++
        continue
      }

      const contadorActual = Number(cuota.notificacion || 0)
      const nuevoContador = contadorActual + 1

      const { error: errUpdate } = await supabaseAdmin
        .from('cuotas')
        .update({ notificacion: nuevoContador })
        .eq('id', cuota.id)

      if (errUpdate) {
        console.warn(`Error incrementando notificacion en cuota ${cuota.id}:`, errUpdate.message)
        errores++
      } else {
        enviados++
      }
    }

    return new Response(
      JSON.stringify({
        ok: true,
        fecha_evaluacion_ve: hoyStr,
        enviados,
        omitidos,
        errores
      }),
      {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        status: 200
      }
    )
  } catch (error) {
    return new Response(
      JSON.stringify({ ok: false, error: (error as Error).message }),
      {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        status: 500
      }
    )
  }
})
