import { supabaseClient } from '../config/supabase.js';

export async function actualizarContadorInscripciones() {
    try {
        const { data, error } = await supabaseClient
            .from('clientes')
            .select('id')
            .eq('admitido', false);

        const badge = document.getElementById('badge-por-admitir');
        if (!badge) return;

        if (data && data.length > 0) {
            badge.innerText = data.length;
            badge.classList.remove('hidden');
        } else {
            badge.classList.add('hidden');
        }
    } catch (err) {
        console.error('Error al contar inscripciones pendientes:', err);
    }
}

export async function abrirModalInscripciones() {
    document.getElementById('modal-inscripciones').classList.remove('hidden');
    const contenedor = document.getElementById('lista-inscripciones-pendientes');
    if (!contenedor) return;

    contenedor.innerHTML = `<p class="text-center text-xs text-slate-500 py-6">Cargando solicitudes y grupos...</p>`;

    try {
        // 1. Obtener grupos activos para el selector de asignación
        const { data: gruposActivos } = await supabaseClient
            .from('grupos')
            .select('grupo')
            .eq('activo', true)
            .order('grupo');

        // 2. Obtener ventas por aprobar
        const { data: ventas, error } = await supabaseClient
            .from('ventas')
            .select(`
                id,
                grupo,
                precio_acordado,
                fecha_creacion,
                clientes (id, nombre_completo, cedula, telefono_whatsapp, direccion, email, admitido)
            `)
            .eq('estado', 'por_aprobar');

        if (error) throw error;

        const pendientes = ventas ? ventas.filter(v => v.clientes && v.clientes.admitido === false) : [];

        if (pendientes.length === 0) {
            contenedor.innerHTML = `<p class="text-center text-xs text-slate-500 py-6">No hay solicitudes de inscripción pendientes.</p>`;
            return;
        }

        // Construir opciones de grupos para el HTML
        let opcionesGrupos = '<option value="">Seleccione grupo de destino...</option>';
        if (gruposActivos && gruposActivos.length > 0) {
            gruposActivos.forEach(g => {
                opcionesGrupos += `<option value="${g.grupo}">${g.grupo}</option>`;
            });
        }

        contenedor.innerHTML = '';
        pendientes.forEach(v => {
            const cli = v.clientes;
            const card = document.createElement('div');
            card.className = "bg-slate-900 border border-slate-700 p-3 rounded-xl space-y-2.5";
            card.innerHTML = `
                <div class="flex justify-between items-start">
                    <div>
                        <strong class="text-white text-sm block">${cli.nombre_completo || 'Sin nombre'}</strong>
                        <span class="text-[10px] text-sky-400 font-mono">Cédula: ${cli.cedula || 'N/A'}</span>
                    </div>
                    <span class="text-emerald-400 font-bold text-xs">$${parseFloat(v.precio_acordado || 0).toFixed(2)}</span>
                </div>
                
                <div class="text-[11px] text-slate-300 space-y-0.5">
                    <p><strong>Teléfono:</strong> ${cli.telefono_whatsapp || 'N/A'}</p>
                    <p><strong>Solicitud Catálogo:</strong> ${v.grupo || 'N/A'}</p>
                    <p><strong>Dirección:</strong> ${cli.direccion || 'No especificada'}</p>
                </div>

                <!-- Selector de Grupo para el Administrador -->
                <div class="space-y-1 pt-1">
                    <label class="text-[10px] uppercase font-semibold text-emerald-400 block">Asignar Grupo / Tanda Definitiva:</label>
                    <select id="select-grupo-${v.id}" class="w-full bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-1.5 text-white text-xs focus:outline-none focus:border-emerald-500">
                        ${opcionesGrupos}
                    </select>
                </div>

                <div class="flex gap-2 pt-2 border-t border-slate-800">
                    <button onclick="aprobarInscripcion('${cli.id}', '${v.id}')" class="flex-1 bg-emerald-600 hover:bg-emerald-500 text-white py-2 rounded-lg text-xs font-bold transition cursor-pointer shadow">
                        Aprobar y Asignar Grupo
                    </button>
                    <button onclick="rechazarInscripcion('${cli.id}', '${v.id}')" class="bg-rose-600/80 hover:bg-rose-600 text-white px-3 py-2 rounded-lg text-xs transition cursor-pointer">
                        Rechazar
                    </button>
                </div>
            `;
            contenedor.appendChild(card);
        });

    } catch (err) {
        console.error('Error cargando inscripciones:', err);
        contenedor.innerHTML = `<p class="text-center text-xs text-rose-400 py-6">Error al cargar las solicitudes.</p>`;
    }
}

export function cerrarModalInscripciones() {
    const modal = document.getElementById('modal-inscripciones');
    if (modal) modal.classList.add('hidden');
}

export async function aprobarInscripcion(clienteId, ventaId) {
    return aprobarInscripcionConGrupo(clienteId, ventaId);
}

export async function aprobarInscripcionConGrupo(clienteId, ventaId) {
    const selectGrupo = document.getElementById(`select-grupo-${ventaId}`);
    const grupoSeleccionado = selectGrupo ? selectGrupo.value : '';

    if (!grupoSeleccionado) {
        alert('Por favor, selecciona un grupo o tanda para asignar al cliente antes de aprobar.');
        return;
    }

    if (!confirm(`¿Deseas aprobar la inscripción y asignar al participante al grupo "${grupoSeleccionado}"?`)) return;

    try {
        // 1. Marcar cliente como admitido (true)
        const { error: errCli } = await supabaseClient
            .from('clientes')
            .update({ admitido: true })
            .eq('id', clienteId);

        if (errCli) throw errCli;
        
        // 2. Activar la venta, cambiar su estado a 'activa' y actualizar el grupo definitivo
        const { error: errVenta } = await supabaseClient
            .from('ventas')
            .update({ 
                estado: 'activa',
                grupo: grupoSeleccionado 
            })
            .eq('id', ventaId);

        if (errVenta) throw errVenta;

        alert('¡Inscripción aprobada y grupo asignado con éxito!');
        abrirModalInscripciones();
        actualizarContadorInscripciones();

        // Recargar la lista principal de cuotas
        if (typeof window.cargarCuotasPendientes === 'function') {
            window.cargarCuotasPendientes();
        }
    } catch (err) {
        alert('Error al aprobar: ' + err.message);
    }
}

export async function rechazarInscripcion(clienteId, ventaId) {
    if (!confirm('¿Estás seguro de rechazar y eliminar esta solicitud?')) return;

    try {
        await supabaseClient.from('ventas').delete().eq('id', ventaId);
        await supabaseClient.from('clientes').delete().eq('id', clienteId);

        alert('Solicitud rechazada y eliminada.');
        abrirModalInscripciones();
        actualizarContadorInscripciones();
    } catch (err) {
        alert('Error al rechazar: ' + err.message);
    }
}
```

---

### Comandos GIT para actualizar y desplegar

Copia y pega estos comandos en tu terminal de Visual Studio Code para registrar los cambios y subirlos tanto a tu rama de desarrollo como a producción:

```bash
git add .
git commit -m "fix(v2): unificar aprobarInscripcion y exportar funciones correctamente en inscripciones.js"
git push origin dev-modular

git checkout main
git merge dev-modular -m "merge: consolidar correccion de funciones en modulo de inscripciones"
git push origin main

git checkout dev-modular