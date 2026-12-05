import { supabaseClient } from '../config/supabase.js';

export async function cargarCatalogoPublico() {
    const contenedor = document.getElementById('grid-catalogo');

    const { data: productos, error } = await supabaseClient
        .from('productos')
        .select('*')
        .order('modelo');

    if (error) {
        contenedor.innerHTML = `<div class="col-span-full text-center py-8 text-rose-400 text-xs">Error al cargar el catálogo: ${error.message}</div>`;
        return;
    }

    if (!productos || productos.length === 0) {
        contenedor.innerHTML = `<div class="col-span-full text-center py-8 text-slate-500 text-xs">No hay productos disponibles en este momento.</div>`;
        return;
    }

    contenedor.innerHTML = '';
    productos.forEach(p => {
        const precio = parseFloat(p.precio_referencia) || 0;
        const cuotaSugerida = (precio / 10).toFixed(2);

        const card = document.createElement('div');
        card.className = "bg-slate-800 border border-slate-700/60 rounded-2xl overflow-hidden shadow-xl flex flex-col justify-between hover:border-emerald-500/50 transition group";
        card.innerHTML = `
            <div>
                <div class="h-44 bg-slate-900 flex items-center justify-center relative overflow-hidden">
                    ${p.imagen_url ? `<img src="${p.imagen_url}" alt="${p.modelo}" class="w-full h-full object-cover group-hover:scale-105 transition duration-300">` : '<i data-lucide="package" class="w-12 h-12 text-slate-600"></i>'}
                    <span class="absolute top-2.5 right-2.5 bg-emerald-950/90 text-emerald-400 border border-emerald-800 text-[10px] font-bold px-2.5 py-0.5 rounded-full shadow">
                        Disponible
                    </span>
                </div>
                <div class="p-4 space-y-2">
                    <h3 class="font-bold text-sm text-white">${p.modelo}</h3>
                    <p class="text-[11px] text-slate-400 line-clamp-2">${p.descripcion || 'Equipo en excelente estado con garantía de funcionamiento.'}</p>
                    
                    <div class="pt-3 border-t border-slate-700/60 flex justify-between items-center">
                        <div>
                            <span class="text-[9px] uppercase tracking-wider text-slate-400 block font-semibold">Precio Total</span>
                            <strong class="text-emerald-400 text-base font-bold">$${precio.toFixed(2)}</strong>
                        </div>
                        <div class="text-right">
                            <span class="text-[9px] uppercase tracking-wider text-slate-400 block font-semibold">Ref. Cuota (x10)</span>
                            <strong class="text-slate-200 text-xs font-bold">~$${cuotaSugerida}</strong>
                        </div>
                    </div>
                </div>
            </div>
            <div class="p-4 pt-0">
                <button onclick="seleccionarProductoCatalogo('${p.id}', '${encodeURIComponent(p.modelo)}', ${precio})" class="w-full bg-emerald-600 hover:bg-emerald-500 text-white py-2.5 rounded-xl text-xs font-bold transition flex items-center justify-center gap-1.5 shadow cursor-pointer">
                    <i data-lucide="shopping-bag" class="w-4 h-4"></i> Inscribirme en este Producto
                </button>
            </div>
        `;
        contenedor.appendChild(card);
    });
    window.lucide.createIcons();
}

export function seleccionarProductoCatalogo(id, modelo, precio) {
    // Redirige al index.html de v2 pasando los datos del producto seleccionado por parámetros URL
    window.location.href = `index.html?producto_id=${id}&modelo=${encodeURIComponent(modelo)}&precio=${precio}`;
}