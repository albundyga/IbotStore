import { supabaseClient } from '../config/supabase.js';

let catalogoProductos = [];

export function obtenerCatalogoProductos() {
    return catalogoProductos;
}

export function abrirModalProducto() {
    document.getElementById('modal-producto').classList.remove('hidden');
    cargarCatalogoProductoModal();
}

export function cerrarModalProducto() {
    document.getElementById('modal-producto').classList.add('hidden');
    document.getElementById('form-nuevo-producto').reset();
}

export async function cargarProductosEnSelect() {
    const select = document.getElementById('producto_select');
    select.innerHTML = '<option value="">Seleccione un producto...</option>';
    const { data } = await supabaseClient
        .from('productos')
        .select('id, modelo, precio_referencia')
        .order('modelo');

    catalogoProductos = data || [];
    catalogoProductos.forEach(p => {
        const opt = document.createElement('option');
        opt.value = p.id;
        opt.textContent = `${p.modelo} ($${p.precio_referencia})`;
        select.appendChild(opt);
    });
}

export async function guardarProducto(e) {
    e.preventDefault();
    const modelo = document.getElementById('nuevo_modelo').value;
    const precio = parseFloat(document.getElementById('nuevo_precio').value);
    const { error } = await supabaseClient
        .from('productos')
        .insert([{ modelo: modelo, precio_referencia: precio }]);

    if (error) {
        alert('Error: ' + error.message);
    } else {
        alert('¡Producto guardado!');
        document.getElementById('form-nuevo-producto').reset();
        cargarCatalogoProductoModal();
    }
}

export async function cargarCatalogoProductoModal() {
    const contenedor = document.getElementById('lista-productos-modal');
    contenedor.innerHTML = '<p class="text-xs text-slate-500 text-center py-2">Cargando...</p>';
    const { data } = await supabaseClient
        .from('productos')
        .select('modelo, precio_referencia')
        .order('modelo');

    if (!data || data.length === 0) {
        contenedor.innerHTML = '<p class="text-xs text-slate-500 text-center py-2">Sin productos.</p>';
        return;
    }

    contenedor.innerHTML = '';
    data.forEach(p => {
        const item = document.createElement('div');
        item.className = "flex justify-between items-center bg-slate-900 border border-slate-700 p-2.5 rounded-xl text-xs";
        item.innerHTML = `<span class="font-medium text-white">${p.modelo}</span><span class="text-emerald-400 font-bold">$${p.precio_referencia}</span>`;
        contenedor.appendChild(item);
    });
}