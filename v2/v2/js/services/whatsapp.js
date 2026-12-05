import { supabaseClient } from '../config/supabase.js';

let INSTANCE_NAME = 'ibotstore';
let whatsappConfigId = null;

export async function inicializarConfigWhatsApp() {
    try {
        const { data } = await supabaseClient
            .from('whatsapp_config')
            .select('*')
            .limit(1)
            .single();

        if (data) {
            whatsappConfigId = data.id;
            INSTANCE_NAME = data.instance_name;
            const label = document.getElementById('wa-instance-label');
            if (label) label.innerText = INSTANCE_NAME;
        }
        verificarEstadoWhatsApp();
    } catch (e) {
        console.warn('Iniciando verificación de WhatsApp:', e);
        verificarEstadoWhatsApp();
    }
}

export function abrirModalWhatsApp() {
    document.getElementById('modal-whatsapp').classList.remove('hidden');
    verificarEstadoWhatsApp();
}

export function cerrarModalWhatsApp() {
    document.getElementById('modal-whatsapp').classList.add('hidden');
}

export async function verificarEstadoWhatsApp() {
    const statusText = document.getElementById('wa-status-text');
    const dotStatus = document.getElementById('wa-dot-status');
    if (statusText) {
        statusText.innerText = 'Consultando API...';
        statusText.className = 'text-xs font-bold text-amber-400';
    }

    try {
        const { data, error } = await supabaseClient.functions.invoke('evolution-proxy', {
            body: { action: 'status' }
        });

        if (error) throw error;

        const estado = data?.instance?.state || data?.state || 'close';
        const conectado = estado === 'open';

        if (conectado) {
            if (statusText) {
                statusText.innerText = 'Conectado (En línea)';
                statusText.className = 'text-xs font-bold text-emerald-400';
            }
            if (dotStatus) dotStatus.className = 'w-2 h-2 rounded-full bg-emerald-400 absolute top-1.5 right-1.5';

            const imgEl = document.getElementById('qr-whatsapp');
            const phEl = document.getElementById('qr-placeholder');
            if (imgEl && phEl) {
                imgEl.classList.add('hidden');
                phEl.classList.remove('hidden');
                phEl.innerText = '✅ Dispositivo vinculado correctamente.';
            }
        } else {
            if (statusText) {
                statusText.innerText = `Desconectado (${estado})`;
                statusText.className = 'text-xs font-bold text-rose-400';
            }
            if (dotStatus) dotStatus.className = 'w-2 h-2 rounded-full bg-rose-500 absolute top-1.5 right-1.5';
        }

        if (whatsappConfigId) {
            await supabaseClient
                .from('whatsapp_config')
                .update({ is_connected: conectado, updated_at: new Date().toISOString() })
                .eq('id', whatsappConfigId);
        }

        return conectado;
    } catch (err) {
        console.error('Error verificando estado vía Edge Function:', err);
        if (statusText) {
            statusText.innerText = 'Sin respuesta del servidor AWS';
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
    placeholder.innerText = 'Generando código QR...';

    try {
        const { data, error } = await supabaseClient.functions.invoke('evolution-proxy', {
            body: { action: 'qr' }
        });

        if (error) throw error;

        if (data?.base64) {
            imgElement.src = data.base64;
            imgElement.classList.remove('hidden');
            placeholder.classList.add('hidden');
        } else if (data?.instance?.state === 'open' || data?.state === 'open') {
            placeholder.innerText = '✅ ¡WhatsApp ya está conectado y activo!';
            verificarEstadoWhatsApp();
        } else {
            placeholder.innerText = 'No se recibió código QR. Verifica la instancia en AWS.';
        }
    } catch (err) {
        console.error('Error al obtener QR vía Edge Function:', err);
        placeholder.innerText = 'Error de conexión con Evolution API.';
    }
}

export async function enviarMensajeWhatsAppAPI(telefono, texto, tipo = 'recordatorio_cuota', silencioso = false) {
    let numeroLimpio = telefono.replace(/\D/g, '');
    if (numeroLimpio.startsWith('0')) {
        numeroLimpio = '58' + numeroLimpio.substring(1);
    }

    try {
        const { data, error } = await supabaseClient.functions.invoke('evolution-proxy', {
            body: {
                action: 'sendText',
                number: numeroLimpio,
                text: texto
            }
        });

        const exito = !error && !data?.error;

        await supabaseClient.from('whatsapp_logs').insert([{
            cliente_telefono: numeroLimpio,
            mensaje: texto,
            tipo: tipo,
            estado: exito ? 'enviado' : 'error',
            respuesta_api: data || error
        }]);

        if (exito) {
            if (!silencioso) alert('✅ Mensaje enviado automáticamente por WhatsApp.');
            return true;
        } else {
            throw new Error(data?.message || error?.message || 'Error en API');
        }
    } catch (error) {
        console.warn('Fallo envío automático vía API, abriendo WhatsApp Web como respaldo:', error);
        if (!silencioso) {
            window.open(`https://api.whatsapp.com/send?phone=${numeroLimpio}&text=${encodeURIComponent(texto)}`, '_blank');
        }
        return false;
    }
}

export async function enviarDocumentoWhatsAppAPI(telefono, base64, fileName, caption) {
    let numeroLimpio = telefono.replace(/\D/g, '');
    if (numeroLimpio.startsWith('0')) {
        numeroLimpio = '58' + numeroLimpio.substring(1);
    }

    const { data, error } = await supabaseClient.functions.invoke('evolution-proxy', {
        body: {
            action: 'sendMedia',
            number: numeroLimpio,
            media: base64,
            fileName: fileName,
            caption: caption
        }
    });

    const exito = !error && !data?.error;

    await supabaseClient.from('whatsapp_logs').insert([{
        cliente_telefono: numeroLimpio,
        mensaje: caption,
        tipo: 'contrato_pdf',
        estado: exito ? 'enviado' : 'error',
        respuesta_api: data || error
    }]);

    return exito;
}

export async function probarEnvioWhatsApp() {
    const tel = document.getElementById('wa-test-phone').value.trim();
    if (!tel) {
        alert('Ingresa un número de teléfono para la prueba.');
        return;
    }
    const btn = document.querySelector('button[onclick="probarEnvioWhatsApp()"]');
    const textoOriginal = btn ? btn.innerHTML : '';
    if (btn) {
        btn.disabled = true;
        btn.innerText = 'Enviando...';
    }

    await enviarMensajeWhatsAppAPI(tel, '🚀 *IbotStore*: Prueba de conexión exitosa con Evolution API.', 'prueba');

    if (btn) {
        btn.disabled = false;
        btn.innerHTML = textoOriginal;
    }
}