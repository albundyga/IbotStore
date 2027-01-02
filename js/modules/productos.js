import { supabaseClient } from '../config/supabase.js';
import { getTiendaId } from '../config/tienda.js';
import { escaparHtml, validarMonto, validarTexto } from '../utils/seguridad.js';

let catalogoProductos = [];

export function obtenerCatalogoProductos() {
    return catalogoProductos;
}

export function abrirModalProducto() {
    document.getElementById('modal-producto')?.classList.remove('hidden');
    cargarCatalogoProductoModal();
}

export function cerrarModalProducto() {
    document.getElementById('modal-producto')?.classList.add('hidden');
    document.getElementById('form-nuevo-producto')?.reset();
}

export async function cargarProductosEnSelect() {
    const select = document.getElementById('producto_select');
    if (!select) return;

    select.innerHTML = '<option value="">Seleccione un producto...</option>';
    const { data, error } = await supabaseClient
        .from('productos')
        .select('id, modelo, precio_referencia')
        .eq('tienda_id', getTiendaId())
        .order('modelo');

    if (error) {
        console.error('Error cargando productos:', error.message);
        return;
    }

    catalogoProductos = data || [];
    catalogoProductos.forEach(p => {
        const opt = document.createElement('option');
        opt.value = p.id;
        opt.textContent = `${p.modelo} ($${Number(p.precio_referencia || 0).toFixed(2)})`;
        select.appendChild(opt);
    });
}

export async function guardarProducto(e) {
    e.preventDefault();

    const modelo = validarTexto(document.getElementById('nuevo_modelo')?.value, { maximo: 120 });
    const precio = validarMonto(document.getElementById('nuevo_precio')?.value);

    if (!modelo || !precio) {
        alert('Ingresa un modelo válido y un precio mayor a 0.');
        return;
    }

    const { error } = await supabaseClient
        .from('productos')
        .insert([{ tienda_id: getTiendaId(), modelo, precio_referencia: precio }]);

    if (error) {
        alert('Error: ' + error.message);
    } else {
        alert('¡Producto guardado!');
        document.getElementById('form-nuevo-producto')?.reset();
        await Promise.all([
            cargarCatalogoProductoModal(),
            cargarProductosEnSelect()
        ]);
    }
}

export async function cargarCatalogoProductoModal() {
    const contenedor = document.getElementById('lista-productos-modal');
    if (!contenedor) return;

    contenedor.innerHTML = '<p class="text-xs text-slate-500 text-center py-2">Cargando...</p>';
    const { data, error } = await supabaseClient
        .from('productos')
        .select('modelo, precio_referencia')
        .eq('tienda_id', getTiendaId())
        .order('modelo');

    if (error) {
        contenedor.innerHTML = `<p class="text-xs text-rose-400 text-center py-2">Error: ${escaparHtml(error.message)}</p>`;
        return;
    }

    if (!data || data.length === 0) {
        contenedor.innerHTML = '<p class="text-xs text-slate-500 text-center py-2">Sin productos.</p>';
        return;
    }

    contenedor.innerHTML = '';
    data.forEach(p => {
        const item = document.createElement('div');
        item.className = 'flex justify-between items-center bg-slate-900 border border-slate-700 p-2.5 rounded-xl text-xs';
        item.innerHTML = `
            <span class="font-medium text-white">${escaparHtml(p.modelo || 'N/D')}</span>
            <span class="text-emerald-400 font-bold">$${escaparHtml(Number(p.precio_referencia || 0).toFixed(2))}</span>
        `;
        contenedor.appendChild(item);
    });
}
