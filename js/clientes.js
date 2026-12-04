import { supabaseClient } from './supabaseClient.js';

/**
 * Abre el modal para buscar y filtrar clientes.
 */
export function abrirModalBuscador() {
    const modal = document.getElementById('modal-buscador-clientes');
    if (modal) {
        modal.classList.remove('hidden');
        // Enfocar automáticamente el campo de búsqueda si existe
        const inputBusqueda = document.getElementById('input-buscar-cliente');
        if (inputBusqueda) {
            inputBusqueda.value = '';
            inputBusqueda.focus();
        }
        // Cargar lista inicial completa
        buscarClienteFiltro();
    } else {
        console.warn('No se encontró el elemento #modal-buscador-clientes en el DOM.');
    }
}

/**
 * Cierra el modal de búsqueda de clientes.
 */
export function cerrarModalBuscador() {
    const modal = document.getElementById('modal-buscador-clientes');
    if (modal) {
        modal.classList.add('hidden');
    }
}

/**
 * Filtra y busca clientes en tiempo real dentro de la tabla de Supabase.
 */
export function buscarClienteFiltro() {
    const inputBusqueda = document.getElementById('input-buscar-cliente');
    const contenedorResultados = document.getElementById('lista-resultados-clientes');
    
    if (!contenedorResultados) return;

    const textoFiltro = inputBusqueda ? inputBusqueda.value.trim() : '';

    // Consultar clientes en Supabase aplicando un filtro por nombre o cédula si se escribió algo
    let query = supabaseClient.from('clientes').select('*').order('nombre', { ascending: true });

    if (textoFiltro) {
        query = query.or(`nombre.ilike.%${textoFiltro}%,cedula.ilike.%${textoFiltro}%`);
    }

    query.then(({ data: clientes, error }) => {
        if (error) {
            console.error('Error al buscar clientes:', error);
            contenedorResultados.innerHTML = `<p class="text-rose-400 text-xs text-center py-4">Error al cargar clientes.</p>`;
            return;
        }

        if (!clientes || clientes.length === 0) {
            contenedorResultados.innerHTML = `<p class="text-slate-500 text-xs text-center py-4">No se encontraron clientes registrados.</p>`;
            return;
        }

        contenedorResultados.innerHTML = '';
        clientes.forEach(cliente => {
            const item = document.createElement('div');
            item.className = "bg-slate-900 border border-slate-700/60 p-3 rounded-xl flex justify-between items-center hover:border-emerald-500/50 transition";
            item.innerHTML = `
                <div>
                    <strong class="text-white text-xs block">${cliente.nombre || 'Sin Nombre'}</strong>
                    <span class="text-[11px] text-slate-400">Cédula/ID: ${cliente.cedula || 'N/A'} | Tel: ${cliente.telefono || 'N/A'}</span>
                </div>
                <div class="flex gap-2">
                    <button onclick="window.seleccionarClienteDesdeBuscador('${cliente.id}', '${cliente.nombre}')" class="bg-emerald-600 hover:bg-emerald-500 text-white px-3 py-1.5 rounded-lg text-xs font-bold transition">
                        Seleccionar
                    </button>
                    <button onclick="eliminarClienteCompleto('${cliente.id}')" class="bg-rose-900/60 hover:bg-rose-800 text-rose-300 px-2 py-1.5 rounded-lg text-xs transition" title="Eliminar cliente">
                        🗑️
                    </button>
                </div>
            `;
            contenedorResultados.appendChild(item);
        });
    });
}

/**
 * Elimina un cliente por su ID de forma segura de la base de datos.
 */
export async function eliminarClienteCompleto(clienteId) {
    if (!confirm('¿Estás seguro de que deseas eliminar este cliente y sus registros asociados?')) {
        return;
    }

    try {
        const { error } = await supabaseClient
            .from('clientes')
            .delete()
            .eq('id', clienteId);

        if (error) throw error;

        alert('Cliente eliminado exitosamente.');
        buscarClienteFiltro(); // Actualizar la lista en pantalla
    } catch (err) {
        console.error('Error al eliminar el cliente:', err);
        alert('No se pudo eliminar el cliente. Verifique si tiene ventas activas asociadas.');
    }
}