import { supabaseClient } from '../config/supabase.js';
import { actualizarContadorAprobaciones } from './cuotas.js';

export function abrirModalBuscador() {
    document.getElementById('modal-buscador').classList.remove('hidden');
    document.getElementById('input-buscar-cliente').value = '';
    document.getElementById('resultados-busqueda-cliente').innerHTML = '<p class="text-center text-xs text-slate-500 py-4">Escribe un nombre para buscar...</p>';
    setTimeout(() => document.getElementById('input-buscar-cliente').focus(), 100);
}

export function cerrarModalBuscador() {
    document.getElementById('modal-buscador').classList.add('hidden');
}

export async function buscarClienteFiltro() {
    const query = document.getElementById('input-buscar-cliente').value.trim();
    const contenedor = document.getElementById('resultados-busqueda-cliente');

    if (query.length < 2) {
        contenedor.innerHTML = '<p class="text-center text-xs text-slate-500 py-4">Escribe al menos 2 letras...</p>';
        return;
    }

    contenedor.innerHTML = '<p class="text-center text-xs text-slate-500 py-4">Buscando...</p>';

    const { data, error } = await supabaseClient
        .from('clientes')
        .select(`
            id, nombre_completo, cedula, telefono_whatsapp, direccion, foto_cedula,
            ventas (
                grupo, numero_orden_entrega, estado, contrato_pdf,
                productos ( modelo ),
                cuotas ( id, numero_cuota, monto_esperado, fecha_vencimiento, pagada )
            )
        `)
        .ilike('nombre_completo', `%${query}%`)
        .limit(10);

    if (error) {
        contenedor.innerHTML = `<p class="text-center text-xs text-red-400 py-4">Error: ${error.message}</p>`;
        return;
    }

    if (!data || data.length === 0) {
        contenedor.innerHTML = '<p class="text-center text-xs text-slate-500 py-4">No se encontraron clientes.</p>';
        return;
    }

    contenedor.innerHTML = '';
    data.forEach(cliente => {
        const card = document.createElement('div');
        card.className = "bg-slate-900 border border-slate-700 p-3 rounded-xl space-y-2";

        const telCodificado = encodeURIComponent(cliente.telefono_whatsapp);
        const contratosUrls = (cliente.ventas || []).map(v => v.contrato_pdf).filter(Boolean).join(',');

        let htmlVentas = '';
        if (cliente.ventas && cliente.ventas.length > 0) {
            cliente.ventas.forEach(v => {
                const prodModelo = v.productos ? v.productos.modelo : 'N/D';
                const cuotasPendientes = v.cuotas ? v.cuotas.filter(c => !c.pagada).length : 0;
                const linkContrato = v.contrato_pdf
                    ? `<a href="${v.contrato_pdf}" target="_blank" class="text-emerald-400 hover:underline text-[10px] block mt-0.5">📄 Ver Contrato PDF guardado</a>`
                    : '';

                htmlVentas += `
                    <div class="bg-slate-800/80 p-2 rounded-lg border border-slate-700/50 mt-1.5 text-[11px]">
                        <div class="flex justify-between font-semibold text-emerald-400">
                            <span>${v.grupo} (Orden #${v.numero_orden_entrega})</span>
                            <span>Cuotas pendientes: ${cuotasPendientes}</span>
                        </div>
                        <p class="text-slate-300">Producto: ${prodModelo}</p>
                        <a 
                        href="./cliente.html?tel=${telCodificado}" target="_blank" class="text-sky-400 hover:underline text-[10px] block mt-1">
                            🔗 Ver portal del cliente
                        </a>
                        
                            
                        ${linkContrato}
                    </div>
                `;
            });
        } else {
            htmlVentas = '<p class="text-[11px] text-slate-400 italic mt-1">Sin ventas registradas.</p>';
        }

        card.innerHTML = `
            <div class="flex justify-between items-start">
                <div>
                    <h4 class="font-bold text-white text-xs">${cliente.nombre_completo}</h4>
                    <p class="text-[10px] text-slate-400">Cédula: ${cliente.cedula || 'N/D'} | Tel: ${cliente.telefono_whatsapp}</p>
                </div>
                <div class="flex gap-1.5">
                    <a href="https://api.whatsapp.com/send?phone=${cliente.telefono_whatsapp}&text=${encodeURIComponent('Hola ' + cliente.nombre_completo + ', nos comunicamos de IbotStore.')}" target="_blank" class="bg-emerald-950 text-emerald-400 border border-emerald-800 px-2 py-1 rounded text-[10px] font-semibold flex items-center gap-1">
                        💬 Chat
                    </a>
                    <button onclick="eliminarClienteCompleto('${cliente.id}', '${cliente.foto_cedula || ''}', '${contratosUrls}')" class="bg-rose-950 text-rose-400 border border-rose-800 px-2 py-1 rounded text-[10px] font-semibold flex items-center gap-1 hover:bg-rose-900 transition" title="Eliminar cliente y datos">
                        🗑️
                    </button>
                </div>
            </div>
            <div class="mt-1">
                <span class="text-[10px] text-slate-400 block">Dir: ${cliente.direccion || 'N/D'}</span>
                ${htmlVentas}
            </div>
        `;
        contenedor.appendChild(card);
    });
}

export async function eliminarClienteCompleto(clienteId, fotoUrl, contratosUrls = '') {
    if (!confirm('¿Estás seguro de eliminar este cliente y todos sus datos asociados (ventas, cuotas, fotos y contratos)?')) return;

    try {
        // 1. Borrar foto de cédula en Storage
        if (fotoUrl) {
            const partesUrl = fotoUrl.split('/');
            const nombreArchivo = partesUrl[partesUrl.length - 1];
            await supabaseClient.storage.from('cedulas').remove([nombreArchivo]);
        }

        // 2. Borrar contratos PDF asociados en Storage
        if (contratosUrls) {
            const listaContratos = contratosUrls.split(',').filter(Boolean);
            const archivosContratos = listaContratos.map(url => url.split('/').pop());
            if (archivosContratos.length > 0) {
                await supabaseClient.storage.from('contratos').remove(archivosContratos);
            }
        }

        // 3. Borrar cliente (CASCADE elimina ventas y cuotas)
        const { error } = await supabaseClient
            .from('clientes')
            .delete()
            .eq('id', clienteId);

        if (error) throw error;

        alert('Cliente y datos asociados eliminados correctamente.');
        buscarClienteFiltro();
        actualizarContadorAprobaciones();

    } catch (err) {
        alert('Error al eliminar el cliente: ' + err.message);
    }
}