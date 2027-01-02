import { supabaseClient } from '../config/supabase.js';
import { getTiendaId, getTiendaNombre, getTiendaSlug } from '../config/tienda.js';

let INSTANCE_NAME = getTiendaSlug();
let whatsappConfigId = null;
let whatsappConfigurado = false;

function normalizarTelefono(telefono) {
    let numeroLimpio = String(telefono || '').replace(/\D/g, '');
    if (numeroLimpio.startsWith('0058')) {
        numeroLimpio = numeroLimpio.substring(2);
    } else if (numeroLimpio.startsWith('0')) {
        numeroLimpio = '58' + numeroLimpio.substring(1);
    }
    return numeroLimpio;
}

function decodificarTextoSeguro(texto) {
    const raw = String(texto ?? '');
    if (!/%[0-9A-Fa-f]{2}/.test(raw)) return raw;
    try {
        return decodeURIComponent(raw);
    } catch {
        return raw;
    }
}

function tieneConfirmacionEnvio(data) {
    if (!data || typeof data !== 'object' || data.error) return false;
    return Boolean(
        data.logged === true ||
        data.key?.id ||
        data.data?.key?.id ||
        data.messageId ||
        data.id ||
        data.status === 'PENDING' ||
        data.status === 'SENT' ||
        data.status === 'DELIVERED' ||
        data.state === 'open'
    );
}

async function tieneSesionActiva() {
    try {
        const { data, error } = await supabaseClient.auth.getSession();
        if (error) return false;
        return Boolean(data?.session?.access_token);
    } catch {
        return false;
    }
}

export async function inicializarConfigWhatsApp() {
    try {
        const { data, error } = await supabaseClient
            .from('whatsapp_config_public')
            .select('id, instance_name, is_connected, updated_at, tienda_id')
            .eq('tienda_id', getTiendaId())
            .maybeSingle();

        if (error) throw error;

        if (data) {
            whatsappConfigurado = true;
            whatsappConfigId = data.id;
            if (data.instance_name) {
                INSTANCE_NAME = data.instance_name;
            }
            const label = document.getElementById('wa-instance-label');
            if (label) label.textContent = INSTANCE_NAME;
        } else {
            whatsappConfigurado = false;
            whatsappConfigId = null;
            INSTANCE_NAME = getTiendaSlug();
            const label = document.getElementById('wa-instance-label');
            if (label) label.textContent = 'No configurado';
        }
    } catch (e) {
        console.warn('Iniciando verificación de WhatsApp:', e);
        whatsappConfigurado = false;
    }

    if (whatsappConfigurado) {
        await verificarEstadoWhatsApp();
    }
}

export function abrirModalWhatsApp() {
    if (!whatsappConfigurado) {
        alert(`WhatsApp API todavía no está configurado para ${getTiendaNombre()}.`);
        return;
    }
    document.getElementById('modal-whatsapp')?.classList.remove('hidden');
    verificarEstadoWhatsApp();
}

export function cerrarModalWhatsApp() {
    document.getElementById('modal-whatsapp')?.classList.add('hidden');
}

export async function verificarEstadoWhatsApp() {
    const statusText = document.getElementById('wa-status-text');
    const dotStatus = document.getElementById('wa-dot-status');
    if (statusText) {
        statusText.textContent = 'Consultando API...';
        statusText.className = 'text-xs font-bold text-amber-400';
    }

    if (!whatsappConfigurado) {
        if (statusText) {
            statusText.textContent = 'No configurado para esta tienda';
            statusText.className = 'text-xs font-bold text-slate-400';
        }
        return false;
    }

    try {
        if (!(await tieneSesionActiva())) {
            if (statusText) {
                statusText.textContent = 'Sesión requerida';
                statusText.className = 'text-xs font-bold text-slate-400';
            }
            return false;
        }

        const { data, error } = await supabaseClient.functions.invoke('evolution-proxy', {
            body: { action: 'status' }
        });

        if (error) throw error;

        const estado = data?.instance?.state || data?.state || 'close';
        const conectado = estado === 'open';

        if (conectado) {
            if (statusText) {
                statusText.textContent = 'Conectado (En línea)';
                statusText.className = 'text-xs font-bold text-emerald-400';
            }
            if (dotStatus) dotStatus.className = 'w-2 h-2 rounded-full bg-emerald-400 absolute top-1.5 right-1.5';

            const imgEl = document.getElementById('qr-whatsapp');
            const phEl = document.getElementById('qr-placeholder');
            if (imgEl && phEl) {
                imgEl.classList.add('hidden');
                phEl.classList.remove('hidden');
                phEl.textContent = '✅ Dispositivo vinculado correctamente.';
            }
        } else {
            if (statusText) {
                statusText.textContent = `Desconectado (${estado})`;
                statusText.className = 'text-xs font-bold text-rose-400';
            }
            if (dotStatus) dotStatus.className = 'w-2 h-2 rounded-full bg-rose-500 absolute top-1.5 right-1.5';
        }

        return conectado;
    } catch (err) {
        console.error('Error verificando estado vía Edge Function:', err);
        if (statusText) {
            statusText.textContent = 'Sin respuesta del servidor AWS';
            statusText.className = 'text-xs font-bold text-rose-400';
        }
        if (dotStatus) dotStatus.className = 'w-2 h-2 rounded-full bg-rose-500 absolute top-1.5 right-1.5';
        return false;
    }
}

export async function cargarQRWhatsApp() {
    const imgElement = document.getElementById('qr-whatsapp');
    const placeholder = document.getElementById('qr-placeholder');
    if (!imgElement || !placeholder) return;

    imgElement.classList.add('hidden');
    placeholder.classList.remove('hidden');
    placeholder.textContent = 'Generando código QR...';

    if (!whatsappConfigurado) {
        placeholder.textContent = 'WhatsApp API no está configurado para esta tienda.';
        return;
    }

    try {
        if (!(await tieneSesionActiva())) {
            placeholder.textContent = 'Inicia sesión como administrador para generar el QR.';
            return;
        }

        const { data, error } = await supabaseClient.functions.invoke('evolution-proxy', {
            body: { action: 'qr' }
        });

        if (error) throw error;

        if (data?.base64) {
            imgElement.src = data.base64;
            imgElement.classList.remove('hidden');
            placeholder.classList.add('hidden');
        } else if (data?.instance?.state === 'open' || data?.state === 'open') {
            placeholder.textContent = '✅ ¡WhatsApp ya está conectado y activo!';
            await verificarEstadoWhatsApp();
        } else {
            placeholder.textContent = 'No se recibió código QR. Verifica la instancia en AWS.';
        }
    } catch (err) {
        console.error('Error al obtener QR vía Edge Function:', err);
        placeholder.textContent = 'Error de conexión con Evolution API.';
    }
}

export async function enviarMensajeWhatsAppAPI(telefono, texto, tipo = 'recordatorio_cuota', silencioso = false) {
    const numeroLimpio = normalizarTelefono(telefono);
    const textoPlano = decodificarTextoSeguro(texto);

    if (!whatsappConfigurado) {
        if (!silencioso && numeroLimpio) {
            window.open(
                `https://api.whatsapp.com/send?phone=${numeroLimpio}&text=${encodeURIComponent(textoPlano)}`,
                '_blank',
                'noopener,noreferrer'
            );
        }
        return false;
    }

    try {
        if (!(await tieneSesionActiva())) {
            throw new Error('Sin sesión autenticado para invocar evolution-proxy');
        }

        const { data, error } = await supabaseClient.functions.invoke('evolution-proxy', {
            body: {
                action: 'sendText',
                number: numeroLimpio,
                text: textoPlano,
                tipo: tipo
            }
        });

        if (error || data?.error) {
            throw new Error(data?.error || data?.message || error?.message || 'Error en API');
        }

        if (!tieneConfirmacionEnvio(data)) {
            throw new Error('Evolution API no confirmó el envío ni el registro en log');
        }

        if (!silencioso) alert('✅ Mensaje enviado automáticamente por WhatsApp.');
        return true;
    } catch (error) {
        console.warn('Respaldo a WhatsApp Web activado:', error?.message || error);
        if (!silencioso && numeroLimpio) {
            window.open(
                `https://api.whatsapp.com/send?phone=${numeroLimpio}&text=${encodeURIComponent(textoPlano)}`,
                '_blank',
                'noopener,noreferrer'
            );
        }
        return false;
    }
}

export async function enviarDocumentoWhatsAppAPI(telefono, base64, fileName, caption) {
    const numeroLimpio = normalizarTelefono(telefono);
    const captionPlano = decodificarTextoSeguro(caption);

    if (!whatsappConfigurado) return false;

    try {
        if (!(await tieneSesionActiva())) {
            return false;
        }

        const { data, error } = await supabaseClient.functions.invoke('evolution-proxy', {
            body: {
                action: 'sendMedia',
                number: numeroLimpio,
                media: base64,
                fileName: fileName,
                caption: captionPlano,
                tipo: 'contrato_pdf'
            }
        });

        if (error || data?.error) return false;
        return tieneConfirmacionEnvio(data);
    } catch (error) {
        console.warn('Fallo envío de documento vía API:', error);
        return false;
    }
}

export async function probarEnvioWhatsApp() {
    const tel = document.getElementById('wa-test-phone')?.value.trim() || '';
    if (!tel) {
        alert('Ingresa un número de teléfono para la prueba.');
        return;
    }
    const btn = document.getElementById('btn-wa-test')
        || document.querySelector('button[onclick="probarEnvioWhatsApp()"]');
    const textoOriginal = btn ? btn.innerHTML : '';
    if (btn) {
        btn.disabled = true;
        btn.textContent = 'Enviando...';
    }

    await enviarMensajeWhatsAppAPI(tel, `🚀 *${getTiendaNombre()}*: Prueba de conexión exitosa con Evolution API.`, 'prueba');

    if (btn) {
        btn.disabled = false;
        btn.innerHTML = textoOriginal;
    }
}

export function obtenerConfigWhatsAppActual() {
    return { id: whatsappConfigId, instanceName: INSTANCE_NAME };
}