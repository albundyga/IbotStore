import { supabaseClient } from '../config/supabase.js';
import { actualizarContadorAprobaciones } from './cuotas.js';
import { abrirFichaClienteDesdeData } from './grupos.js';

let resultadosBusquedaActual = [];

export function abrirModalBuscador() {
    document.getElementById('modal-buscador').classList.remove('hidden');
    document.getElementById('input-buscar-cliente').value = '';
    document.getElementById('resultados-busqueda-cliente').innerHTML = '<p class="text-center text-xs text-slate-500 py-4">Escribe un nombre para buscar...</p>';
    setTimeout(() => document.getElementById('input-buscar-cliente').focus(), 100);
}

export function cerrarModalBuscador() {
    document.getElementById('modal-buscador').classList.add('hidden');
}

export function abrirFichaClienteBuscador(indexCliente, indexVenta = 0) {
    const cliente = resultadosBusquedaActual[indexCliente];
    if (!cliente) return;

    const venta = (cliente.ventas && cliente.ventas[indexVenta]) || null;
    abrirFichaClienteDesdeData(cliente, venta);
}

window.abrirFichaClienteBuscador = abrirFichaClienteBuscador;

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
            id, nombre_completo, cedula, telefono_whatsapp, direccion, email, foto_cedula, fecha_registro,
            ventas (
                id, grupo, numero_orden_entrega, precio_acordado, cantidad_cuotas, valor_cuota, frecuencia, fecha_inicio, estado, contrato_pdf,
                productos ( modelo ),
                cuotas ( id, numero_cuota, monto_esperado, fecha_vencimiento, pagada, fecha_pago, metodo_pago, referencia_pago )
            )
        `)
        .ilike('nombre_completo', `%${query}%`)
        .limit(10);

    if (error) {
        contenedor.innerHTML = `<p class="text-center text-xs text-red-400 py-4">Error: ${error.message}</p>`;
        return;
    }

    if (!data || data.length === 0) {
        resultadosBusquedaActual = [];
        contenedor.innerHTML = '<p class="text-center text-xs text-slate-500 py-4">No se encontraron clientes.</p>';
        return;
    }

    resultadosBusquedaActual = data;
    contenedor.innerHTML = '';

    data.forEach((cliente, idxCliente) => {
        const card = document.createElement('div');
        card.className = 'bg-slate-900 border border-slate-700 hover:border-sky-500/60 p-3 rounded-xl space-y-2 transition';

        const telCodificado = encodeURIComponent(cliente.telefono_whatsapp || '');
        const contratosUrls = (cliente.ventas || []).map(v => v.contrato_pdf).filter(Boolean).join(',');
        const cedulaEscapada = String(cliente.cedula || '').replace(/'/g, "\\'");

        let htmlVentas = '';
        if (cliente.ventas && cliente.ventas.length > 0) {
            cliente.ventas.forEach((v, idxVenta) => {
                const prodModelo = v.productos ? v.productos.modelo : 'N/D';
                const cuotasPendientes = v.cuotas ? v.cuotas.filter(c => !c.pagada).length : 0;
                const linkContrato = v.contrato_pdf
                    ? `<a href="${v.contrato_pdf}" target="_blank" class="text-emerald-400 hover:underline text-[10px] block mt-0.5">📄 Ver Contrato PDF guardado</a>`
                    : '';

                htmlVentas += `
                    <div onclick="abrirFichaClienteBuscador(${idxCliente}, ${idxVenta})" class="bg-slate-800/80 hover:bg-slate-800 p-2 rounded-lg border border-slate-700/50 mt-1.5 text-[11px] cursor-pointer transition" title="Abrir ficha de esta orden">
                        <div class="flex justify-between font-semibold text-emerald-400">
                            <span>${v.grupo} (Orden #${v.numero_orden_entrega})</span>
                            <span>Cuotas pendientes: ${cuotasPendientes}</span>
                        </div>
                        <p class="text-slate-300">Producto: ${prodModelo}</p>
                        <div class="flex items-center justify-between mt-1">
                            <a href="./cliente.html?tel=${telCodificado}" target="_blank" onclick="event.stopPropagation()" class="text-sky-400 hover:underline text-[10px]">
                                🔗 Ver portal del cliente
                            </a>
                            <span class="text-[10px] text-sky-300 font-semibold">Ver ficha →</span>
                        </div>
                        ${linkContrato}
                    </div>
                `;
            });
        } else {
            htmlVentas = `
                <div class="flex justify-between items-center mt-1">
                    <p class="text-[11px] text-slate-400 italic">Sin ventas registradas.</p>
                    <button type="button" onclick="abrirFichaClienteBuscador(${idxCliente}, 0)" class="text-[10px] text-sky-400 hover:underline font-semibold">
                        Ver ficha →
                    </button>
                </div>
            `;
        }

        card.innerHTML = `
            <div class="flex justify-between items-start gap-2">
                <div onclick="abrirFichaClienteBuscador(${idxCliente}, 0)" class="cursor-pointer flex-1">
                    <h4 class="font-bold text-white text-xs hover:text-sky-300 transition">${cliente.nombre_completo}</h4>
                    <p class="text-[10px] text-slate-400">Cédula: ${cliente.cedula || 'N/D'} | Tel: ${cliente.telefono_whatsapp}</p>
                </div>
                <div class="flex gap-1.5 shrink-0">
                    <button type="button" onclick="abrirFichaClienteBuscador(${idxCliente}, 0)" class="bg-sky-950 text-sky-300 border border-sky-800 px-2 py-1 rounded text-[10px] font-semibold flex items-center gap-1 hover:bg-sky-900 transition" title="Abrir ficha completa">
                        🪪 Ficha
                    </button>
                    <a href="https://api.whatsapp.com/send?phone=${cliente.telefono_whatsapp}&text=${encodeURIComponent('Hola ' + cliente.nombre_completo + ', nos comunicamos de IbotStore.')}" target="_blank" class="bg-emerald-950 text-emerald-400 border border-emerald-800 px-2 py-1 rounded text-[10px] font-semibold flex items-center gap-1">
                        💬 Chat
                    </a>
                    <button type="button" onclick="eliminarClienteCompleto('${cliente.id}', '${cliente.foto_cedula || ''}', '${contratosUrls}', '${cedulaEscapada}')" class="bg-rose-950 text-rose-400 border border-rose-800 px-2 py-1 rounded text-[10px] font-semibold flex items-center gap-1 hover:bg-rose-900 transition" title="Eliminar cliente y datos">
                        🗑️
                    </button>
                </div>
            </div>
            <div class="mt-1">
                <span onclick="abrirFichaClienteBuscador(${idxCliente}, 0)" class="text-[10px] text-slate-400 block cursor-pointer">Dir: ${cliente.direccion || 'N/D'}</span>
                ${htmlVentas}
            </div>
        `;
        contenedor.appendChild(card);
    });
}

export async function eliminarClienteCompleto(clienteId, fotoUrl, contratosUrls = '', cedula = '') {
    if (!confirm('¿Estás seguro de eliminar este cliente y todos sus datos asociados (ventas, cuotas, fotos y contratos)?')) return;

    try {
        const archivosCedulas = new Set();

        if (fotoUrl) {
            const partesUrl = fotoUrl.split('/');
            const nombreArchivo = partesUrl[partesUrl.length - 1]?.split('?')[0];
            if (nombreArchivo) {
                archivosCedulas.add(nombreArchivo);
            }
        }

        const cedulaLimpia = String(cedula || '').replace(/\D/g, '');
        if (cedulaLimpia) {
            const { data: archivos, error: errorLista } = await supabaseClient
                .storage
                .from('cedulas')
                .list('', { search: `${cedulaLimpia}_` });

            if (!errorLista && Array.isArray(archivos)) {
                archivos
                    .filter((item) => item && item.name && item.name.startsWith(`${cedulaLimpia}_`))
                    .forEach((item) => archivosCedulas.add(item.name));
            }
        }

        if (archivosCedulas.size > 0) {
            await supabaseClient
                .storage
                .from('cedulas')
                .remove(Array.from(archivosCedulas));
        }

        if (contratosUrls) {
            const listaContratos = contratosUrls.split(',').filter(Boolean);
            const archivosContratos = listaContratos
                .map((url) => url.split('/').pop()?.split('?')[0])
                .filter(Boolean);

            if (archivosContratos.length > 0) {
                await supabaseClient.storage.from('contratos').remove(archivosContratos);
            }
        }

        const { error } = await supabaseClient
            .from('clientes')
            .delete()
            .eq('id', clienteId);

        if (error) throw error;

        alert('Cliente y datos asociados eliminados correctamente.');
        const inputBusqueda = document.getElementById('input-buscar-cliente');
        if (inputBusqueda && inputBusqueda.value.trim().length >= 2) {
            await buscarClienteFiltro();
        }
        await actualizarContadorAprobaciones();
    } catch (err) {
        alert('Error al eliminar el cliente: ' + err.message);
    }
}