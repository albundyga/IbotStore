import { supabaseClient } from './supabaseClient.js';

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

        return conectado;
    } catch (err) {
        console.warn('Aviso: Verificación de WhatsApp omitida o sin respuesta de la Edge Function:', err);
        if (statusText) {
            statusText.innerText = 'Estado no verificado';
            statusText.className = 'text-xs font-bold text-slate-400';
        }
        if (dotStatus) dotStatus.className = 'w-2 h-2 rounded-full bg-slate-500 absolute top-1.5 right-1.5';
        return false;
    }
}

export async function enviarMensajeWhatsAppAPI(telefono, mensaje, tipo = 'general') {
    if (!telefono) {
        alert('El cliente no tiene un número de teléfono registrado.');
        return false;
    }

    try {
        // Limpiar formato de teléfono (solo números)
        const telefonoLimpio = String(telefono).replace(/\D/g, '');

        const { data, error } = await supabaseClient.functions.invoke('evolution-proxy', {
            body: { 
                action: 'send_message',
                phone: telefonoLimpio,
                message: mensaje
            }
        });

        if (error) throw error;
        return true;
    } catch (e) {
        console.error('Error al enviar mensaje de WhatsApp:', e);
        // Fallback alternativo usando enlace directo web si la API falla//
        const urlWeb = `https://api.whatsapp.com/send?phone=${telefono}&text=${encodeURIComponent(mensaje)}`;
        window.open(urlWeb, '_blank');
        return false;
    }
}
