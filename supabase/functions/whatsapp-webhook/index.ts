import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL") ?? "";
const SUPABASE_SERVICE_ROLE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
const EVOLUTION_API_URL = (Deno.env.get("EVOLUTION_API_URL") ?? "").replace(/\/+$/, "");
const EVOLUTION_INSTANCE = Deno.env.get("EVOLUTION_INSTANCE") ?? "ibotstore";
const EVOLUTION_API_KEY = Deno.env.get("EVOLUTION_API_KEY") ?? "";

const CATALOGO_URL = "https://ibotstore.san.co.ve";
const COOLDOWN_BIENVENIDA_HORAS = 12;
const PAUSA_HUMANA_HORAS = 6;

const supabase = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY);

function normalizarTexto(texto: string): string {
  return texto
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .trim();
}

function normalizarTelefonoVE(raw: string): string {
  let digitos = String(raw ?? "").replace(/\D/g, "");
  if (/^04\d{9}$/.test(digitos)) {
    digitos = "58" + digitos.slice(1);
  } else if (/^0058\d+$/.test(digitos)) {
    digitos = digitos.slice(2);
  }
  return digitos;
}

function extraerTelefono(msg: any): string {
  const key = msg?.key ?? {};
  const candidato =
    key?.remoteJidAlt ||
    key?.participant ||
    key?.remoteJid ||
    "";

  const parteAntesArroba = String(candidato).split("@")[0] ?? "";
  return normalizarTelefonoVE(parteAntesArroba);
}

function extraerMensajeTexto(msg: any): string {
  const m = msg?.message;
  if (!m) return "";
  return (
    m.conversation ||
    m.extendedTextMessage?.text ||
    m.imageMessage?.caption ||
    m.videoMessage?.caption ||
    m.buttonsResponseMessage?.selectedButtonId ||
    m.listResponseMessage?.singleSelectReply?.selectedRowId ||
    ""
  ).trim();
}

function formatearPrimerNombre(nombre?: string | null): string | null {
  if (!nombre) return null;
  const limpio = nombre.trim().replace(/\s+/g, " ");
  if (!limpio) return null;
  const primerNombre = limpio.split(" ")[0] ?? "";
  if (!primerNombre) return null;
  return primerNombre.charAt(0).toUpperCase() + primerNombre.slice(1);
}

async function buscarClientePorTelefono(telefonoNormalizado: string): Promise<{
  registrado: boolean;
  primerNombre: string | null;
  nombreCompleto: string | null;
}> {
  if (!telefonoNormalizado) {
    return { registrado: false, primerNombre: null, nombreCompleto: null };
  }

  const variantes = new Set<string>([telefonoNormalizado]);
  if (/^584\d{9}$/.test(telefonoNormalizado)) {
    variantes.add("0" + telefonoNormalizado.slice(2));
  }

  const listaVariantes = Array.from(variantes);

  const { data, error } = await supabase
    .from("clientes")
    .select("nombre_completo, telefono_whatsapp")
    .in("telefono_whatsapp", listaVariantes)
    .limit(1)
    .maybeSingle();

  if (error) {
    console.warn("Aviso consultando tabla clientes:", error.message);
    return { registrado: false, primerNombre: null, nombreCompleto: null };
  }

  if (!data) {
    return { registrado: false, primerNombre: null, nombreCompleto: null };
  }

  const nombreBruto: string | null = data.nombre_completo ?? null;

  return {
    registrado: true,
    primerNombre: formatearPrimerNombre(nombreBruto),
    nombreCompleto: nombreBruto ? nombreBruto.trim() : null,
  };
}

async function enviarTextoWhatsApp(telefono: string, text: string): Promise<void> {
  if (!EVOLUTION_API_KEY || !EVOLUTION_API_URL || !telefono) return;
  const res = await fetch(`${EVOLUTION_API_URL}/message/sendText/${EVOLUTION_INSTANCE}`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "apikey": EVOLUTION_API_KEY,
    },
    body: JSON.stringify({
      number: telefono,
      text,
    }),
  });

  if (!res.ok) {
    const errText = await res.text();
    console.error("Error enviando mensaje por Evolution API:", res.status, errText);
  }
}

function construirBienvenida(primerNombre: string | null): string {
  const saludo = primerNombre
    ? `¡Hola, *${primerNombre}*! Qué bueno saludarte de nuevo en *IbotStore* 👋`
    : `¡Hola! Bienvenido a *IbotStore* 👋`;
  return `${saludo}

Aquí resolvemos las dudas rápidas antes de que te pongas creativo. Revisa nuestro catálogo aquí:
${CATALOGO_URL}

Responde con el *número* o *palabra clave* de lo que necesitas:
*1* — Dinámica del San y cómo funciona
*2* — Proceso para apartar cupo (13 base al 18)
*3* — Formas de pago y tasa en Bs
*4* — Ubicación y envíos por ZOOM
*5* — ¿Cómo sé que no es estafa?
*0* — Hablar con un humano (pauso el bot)`;
}

function construirRespuestaDinamica(primerNombre: string | null): string {
  const prefijo = primerNombre
    ? `*${primerNombre}, esta es la dinámica del San en IbotStore:*`
    : `*Dinámica del San en IbotStore:*`;
  return `${prefijo}

Son *10 cupos* (10 personas). Entras a nuestro catálogo (${CATALOGO_URL}), eliges el modelo que quieres, registras tus datos tal como indica la página y le das a registrar. Tu solicitud queda en revisión.

Al aprobarte, el sistema te envía automáticamente dos mensajes:
1️⃣ Bienvenida con el enlace a tu *control de cuotas*.
2️⃣ Copia del *contrato*.

Tienes *24 horas* tras la aprobación para pagar la *cuota de inscripción* (según el modelo elegido y lo indicado en tu control de cuotas) y registrarlo allí para asegurar tu cupo. Según disponibilidad, puedes elegir el número de entrega del equipo.

• *Pagos y entregas:* quincenales.
• *Equipos:* 100% de batería, en excelente estado estético y funcional.
• *Accesorios incluidos:* *2 forros* (del color de tu preferencia), *1 vidrio templado* y *1 cargador*.
• *Fuera de Aragua:* al llegar la fecha de entrega hacemos videollamada para que veas el equipo funcionando antes de enviarlo.

Y ojo al dato: si alguien recibe su equipo y decide dejar de pagar sin hablar, el sistema convierte el equipo en un pisapapeles bastante caro; y si se retira sin conversar, pierde cupo y dinero sin reembolso. Hablando se entiende la gente.`;
}

function construirRespuestaApartarCupo(primerNombre: string | null): string {
  const prefijo = primerNombre
    ? `*${primerNombre}, así apartas tu cupo (modelos del 13 base al 18):*`
    : `*Proceso para apartar cupo (modelos del 13 base al 18):*`;
  return `${prefijo}

Es el mismo proceso para todos:
1️⃣ Entra al catálogo (${CATALOGO_URL}) y elige el equipo que quieres para revisar cupos y fechas disponibles.
2️⃣ Regístrate y espera la aprobación; al aprobarse recibirás automáticamente el mensaje de bienvenida con tu enlace de *control de cuotas* y el contrato.
3️⃣ Paga tu *cuota de inscripción* para entrar a la lista de los *10 cupos*. Al completarse las 10 personas, creamos el grupo de WhatsApp con fechas de inicio, entregas y cierre del San.
4️⃣ Una vez iniciado el San y pagada la primera cuota, formalizamos/enviamos tu contrato (y si estás en Maracay, coordinamos cita para firmarlo).`;
}

function construirRespuestaPagos(primerNombre: string | null): string {
  const prefijo = primerNombre
    ? `*${primerNombre}, estas son las formas de pago y tasa:*`
    : `*Formas de pago y tasa:*`;
  return `${prefijo}

• *Bolívares (Bs):* Pago Móvil o transferencia a *Mercantil*, calculados a la *tasa Binance* del momento de la transacción.
• *Dólares / Cripto:* *USDT en Binance* o *efectivo en divisas* si estás en zona cercana a Maracay.`;
}

function construirRespuestaUbicacionEnvios(primerNombre: string | null): string {
  const prefijo = primerNombre
    ? `*${primerNombre}, aquí tienes nuestra ubicación y envíos:*`
    : `*Ubicación y envíos:*`;
  return `${prefijo}

Estamos en *Maracay, Edo. Aragua*.
Hacemos envíos asegurados a todo el país a través de *ZOOM*, bien embalados y protegidos, coordinando contigo la oficina de ZOOM que te quede más cómoda.`;
}

function construirRespuestaConfianza(primerNombre: string | null): string {
  const prefijo = primerNombre
    ? `*${primerNombre}, ¿cómo sé que no es estafa?*`
    : `*¿Cómo sé que no es estafa?*`;
  return `${prefijo}

Clásico. Ante la duda, la evidencia: revisa nuestras redes sociales, donde están las reseñas, comentarios y videos de personas que ya recibieron sus equipos tal como se acordó.`;
}

function construirRespuestaHumano(primerNombre: string | null): string {
  const saludo = primerNombre ? `Listo, *${primerNombre}*` : `Listo`;
  return `${saludo}, pauso el bot por *${PAUSA_HUMANA_HORAS} horas* para que te atienda una persona sin interrupciones. Si quieres volver a ver el menú antes, escribe *menu*.`;
}

function resolverClaveFaq(textoRaw: string): string | null {
  const t = normalizarTexto(textoRaw);

  if (
    t === "0" ||
    t.startsWith("0 ") ||
    t.startsWith("0-") ||
    /\b(asesor|humano|persona|hablar|atencion|alguien|pausar|pausa|apagar|silencio)\b/.test(t)
  ) {
    return "humano";
  }
  if (t === "menu" || t === "inicio" || t === "hola" || t === "buenas") {
    return "menu";
  }
  if (t === "1" || /\b(dinamica|como funciona|funciona|cuotas|san|bateria|forros|cargador|videollamada|pisapapeles)\b/.test(t)) {
    return "dinamica";
  }
  if (t === "2" || /\b(apartar|cupo|inscripcion|13|14|15|16|17|18|catalogo|registro|contrato|grupo)\b/.test(t)) {
    return "apartar_cupo";
  }
  if (t === "3" || /\b(pago|pagar|tasa|binance|bs|bolivares|mercantil|usdt|efectivo|divisas)\b/.test(t)) {
    return "pagos";
  }
  if (t === "4" || /\b(ubicacion|donde|maracay|aragua|envio|envios|zoom|oficina)\b/.test(t)) {
    return "ubicacion_envios";
  }
  if (t === "5" || /\b(estafa|confianza|seguro|evidencia|resenas|videos|redes)\b/.test(t)) {
    return "confianza";
  }

  return null;
}

function construirRespuestaPorClave(clave: string, primerNombre: string | null): string {
  switch (clave) {
    case "humano":
      return construirRespuestaHumano(primerNombre);
    case "menu":
      return construirBienvenida(primerNombre);
    case "dinamica":
      return construirRespuestaDinamica(primerNombre);
    case "apartar_cupo":
      return construirRespuestaApartarCupo(primerNombre);
    case "pagos":
      return construirRespuestaPagos(primerNombre);
    case "ubicacion_envios":
      return construirRespuestaUbicacionEnvios(primerNombre);
    case "confianza":
      return construirRespuestaConfianza(primerNombre);
    default:
      return construirBienvenida(primerNombre);
  }
}

Deno.serve(async (req) => {
  try {
    if (req.method !== "POST") {
      return new Response(JSON.stringify({ ok: true, msg: "Method not allowed" }), {
        status: 405,
        headers: { "Content-Type": "application/json" },
      });
    }

    const payload = await req.json();
    const evento = String(payload?.event ?? "").toLowerCase();
    if (evento && evento !== "messages.upsert") {
      return new Response(JSON.stringify({ ok: true, ignored: evento }), { status: 200 });
    }

    const data = payload?.data ?? payload;
    const messages = Array.isArray(data?.messages) ? data.messages : [data];

    for (const msg of messages) {
      const key = msg?.key;
      const remoteJid: string = key?.remoteJid ?? "";
      if (!remoteJid || remoteJid.endsWith("@g.us") || remoteJid === "status@broadcast") {
        continue;
      }

      const telefono = extraerTelefono(msg);
      if (!telefono) {
        console.warn("No se pudo extraer telefono válido de remoteJid:", remoteJid);
        continue;
      }

      const fromMe = Boolean(key?.fromMe);
      const nombreContacto: string | null = msg?.pushName ?? null;
      const ahora = new Date();

      if (fromMe) {
        const pausadoHasta = new Date(ahora.getTime() + PAUSA_HUMANA_HORAS * 60 * 60 * 1000).toISOString();
        const { error: errFromMe } = await supabase
          .from("whatsapp_sesiones")
          .upsert(
            {
              telefono,
              nombre_contacto: nombreContacto,
              pausado_por_humano: true,
              bot_pausado_hasta: pausadoHasta,
              ultimo_mensaje_en: ahora.toISOString(),
              updated_at: ahora.toISOString(),
            },
            { onConflict: "telefono" },
          );
        if (errFromMe) {
          console.error("Error pausando sesion por fromMe:", telefono, errFromMe);
        }
        continue;
      }

      const textoEntrante = extraerMensajeTexto(msg);
      if (!textoEntrante) continue;

      const { data: sesion, error: errSelect } = await supabase
        .from("whatsapp_sesiones")
        .select("*")
        .eq("telefono", telefono)
        .maybeSingle();

      if (errSelect) {
        console.error("Error consultando whatsapp_sesiones:", telefono, errSelect);
      }

      const estaPausadoPorTiempo =
        Boolean(sesion?.bot_pausado_hasta) && new Date(sesion.bot_pausado_hasta) > ahora;

      if (sesion?.pausado_por_humano && estaPausadoPorTiempo) {
        const { error: errUpdatePausa } = await supabase
          .from("whatsapp_sesiones")
          .update({
            ultimo_mensaje_en: ahora.toISOString(),
            updated_at: ahora.toISOString(),
          })
          .eq("telefono", telefono);

        if (errUpdatePausa) {
          console.error("Error actualizando sesion pausada:", telefono, errUpdatePausa);
        }
        continue;
      }

      const clienteInfo = await buscarClientePorTelefono(telefono);
      const nombreParaSaludo =
        clienteInfo.primerNombre ?? formatearPrimerNombre(nombreContacto) ?? null;

      const clave = resolverClaveFaq(textoEntrante);

      if (clave === "humano") {
        const pausadoHasta = new Date(ahora.getTime() + PAUSA_HUMANA_HORAS * 60 * 60 * 1000).toISOString();
        const { error: errUpsertHumano } = await supabase
          .from("whatsapp_sesiones")
          .upsert(
            {
              telefono,
              nombre_contacto: clienteInfo.nombreCompleto ?? nombreContacto ?? sesion?.nombre_contacto ?? null,
              pausado_por_humano: true,
              bot_pausado_hasta: pausadoHasta,
              ultimo_mensaje_en: ahora.toISOString(),
              ultimo_intento_faq: "humano",
              updated_at: ahora.toISOString(),
            },
            { onConflict: "telefono" },
          );

        if (errUpsertHumano) {
          console.error("Error guardando pausa humana en whatsapp_sesiones:", telefono, errUpsertHumano);
        }

        await enviarTextoWhatsApp(telefono, construirRespuestaHumano(nombreParaSaludo));
        continue;
      }

      const bienvenidaPrevia = sesion?.bienvenida_enviada_en
        ? new Date(sesion.bienvenida_enviada_en)
        : null;
      const horasDesdeBienvenida = bienvenidaPrevia
        ? (ahora.getTime() - bienvenidaPrevia.getTime()) / (1000 * 60 * 60)
        : Infinity;

      let mensajeAEnviar: string;
      let claveRegistrada: string;
      let marcarBienvenida = false;

      if (clave) {
        mensajeAEnviar = construirRespuestaPorClave(clave, nombreParaSaludo);
        claveRegistrada = clave;
      } else if (!bienvenidaPrevia || horasDesdeBienvenida >= COOLDOWN_BIENVENIDA_HORAS) {
        mensajeAEnviar = construirBienvenida(nombreParaSaludo);
        claveRegistrada = "bienvenida";
        marcarBienvenida = true;
      } else {
        const introNoReconocido = nombreParaSaludo
          ? `*${nombreParaSaludo}*, no pillé exactamente lo que buscas con eso 😅.`
          : `No pillé exactamente lo que buscas con eso 😅.`;
        mensajeAEnviar = `${introNoReconocido} Escribe un número del *1* al *5* (o *0* para hablar con un humano), o revisa el catálogo directo aquí:\n${CATALOGO_URL}`;
        claveRegistrada = "no_reconocido";
      }

      const { error: errUpsert } = await supabase
        .from("whatsapp_sesiones")
        .upsert(
          {
            telefono,
            nombre_contacto: clienteInfo.nombreCompleto ?? nombreContacto ?? sesion?.nombre_contacto ?? null,
            bienvenida_enviada_en: marcarBienvenida
              ? ahora.toISOString()
              : (sesion?.bienvenida_enviada_en ?? null),
            pausado_por_humano: false,
            bot_pausado_hasta: null,
            ultimo_mensaje_en: ahora.toISOString(),
            ultimo_intento_faq: claveRegistrada,
            updated_at: ahora.toISOString(),
          },
          { onConflict: "telefono" },
        );

      if (errUpsert) {
        console.error("Error actualizando sesion en whatsapp_sesiones:", telefono, errUpsert);
      }

      await enviarTextoWhatsApp(telefono, mensajeAEnviar);
    }

    return new Response(JSON.stringify({ ok: true }), {
      status: 200,
      headers: { "Content-Type": "application/json" },
    });
  } catch (err) {
    console.error("Error en whatsapp-webhook:", err);
    return new Response(JSON.stringify({ ok: false, error: String(err) }), {
      status: 500,
      headers: { "Content-Type": "application/json" },
    });
  }
});
