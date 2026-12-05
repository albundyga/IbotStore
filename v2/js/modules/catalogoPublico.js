import { supabaseClient } from '../config/supabase.js';

export async function cargarCatalogoPublico() {
    const contenedor = document.getElementById('grid-catalogo');
    if (!contenedor) return;

    try {
        const { data: productos, error } = await supabaseClient
            .from('productos')
            .select('*');

        if (error) {
            console.error('Error detallado de Supabase:', error);
            contenedor.innerHTML = `<div class="col-span-full text-center py-8 text-rose-400 text-xs">Error al cargar: ${error.message}</div>`;
            return;
        }

        if (!productos || productos.length === 0) {
            contenedor.innerHTML = `<div class="col-span-full text-center py-8 text-slate-500 text-xs">No hay productos registrados en la base de datos.</div>`;
            return;
        }

        // Filtrar solo los activos si la columna existe
        const listaMostrar = productos.filter(p => p.activo !== false);

        contenedor.innerHTML = '';
        listaMostrar.forEach(p => {
            const precio = parseFloat(p.precio_referencia) || 0;
            const cuotaSugerida = (precio / 10).toFixed(2);

            const card = document.createElement('div');
            card.className = "bg-slate-800 border border-slate-700/60 rounded-2xl overflow-hidden shadow-xl flex flex-col justify-between hover:border-emerald-500/50 transition group";
            card.innerHTML = `
                <div class="cursor-pointer" onclick="abrirFichaProducto('${p.id}')">
                    <div class="h-52 bg-slate-900 flex items-center justify-center relative overflow-hidden p-4">
                        ${p.imagen_url 
                            ? `<img src="${p.imagen_url}" alt="${p.modelo}" class="w-full h-full object-contain group-hover:scale-105 transition duration-300">` 
                            : '<i data-lucide="smartphone" class="w-12 h-12 text-slate-600"></i>'}
                        <span class="absolute top-2.5 right-2.5 bg-emerald-950/90 text-emerald-400 border border-emerald-800 text-[10px] font-bold px-2.5 py-0.5 rounded-full shadow">
                            Disponible
                        </span>
                    </div>
                    <div class="p-4 space-y-2">
                        <div class="flex justify-between items-start gap-2">
                            <h3 class="font-bold text-sm text-white group-hover:text-emerald-400 transition">${p.modelo || 'Equipo sin nombre'}</h3>
                            <span class="text-[10px] text-sky-400 flex items-center gap-0.5 shrink-0 font-medium">
                                <i data-lucide="eye" class="w-3 h-3"></i> Ver ficha
                            </span>
                        </div>
                        <p class="text-[11px] text-slate-400 line-clamp-2">${p.descripcion_larga || 'Equipo oficial verificado con garantía IbotStore.'}</p>
                        
                        <div class="pt-3 border-t border-slate-700/60 flex justify-between items-center">
                            <div>
                                <span class="text-[9px] uppercase tracking-wider text-slate-400 block font-semibold">Precio Referencia</span>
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
                    <button onclick="seleccionarProductoCatalogo('${p.id}', '${encodeURIComponent(p.modelo || 'Equipo')}', ${precio})" class="w-full bg-emerald-600 hover:bg-emerald-500 text-white py-2.5 rounded-xl text-xs font-bold transition flex items-center justify-center gap-1.5 shadow cursor-pointer">
                        <i data-lucide="shopping-bag" class="w-4 h-4"></i> Inscribirme en este Producto
                    </button>
                </div>
            `;
            contenedor.appendChild(card);
        });
        if (window.lucide) window.lucide.createIcons();

    } catch (err) {
        console.error('Excepción capturada al cargar catálogo:', err);
        contenedor.innerHTML = `<div class="col-span-full text-center py-8 text-rose-400 text-xs">Error de conexión con el catálogo.</div>`;
    }
}

export async function abrirFichaProducto(productoId) {
    const { data: p, error } = await supabaseClient
        .from('productos')
        .select('*')
        .eq('id', productoId)
        .single();

    if (error || !p) {
        alert('No se pudo cargar la información detallada del producto.');
        return;
    }

    document.getElementById('modal-ficha-titulo').innerText = p.modelo;
    document.getElementById('modal-ficha-precio').innerText = `$${parseFloat(p.precio_referencia || 0).toFixed(2)}`;
    document.getElementById('modal-ficha-desc').innerText = p.descripcion_larga || 'Equipo verificado con garantía de funcionamiento.';

    // Imagen principal del bucket
    const imgPrincipal = document.getElementById('modal-img-principal');
    imgPrincipal.src = p.imagen_url || '';
    imgPrincipal.alt = p.modelo;

    // Galería miniatura desde el array JSONB galeria_imagenes
    const galeriaCont = document.getElementById('modal-galeria-minis');
    galeriaCont.innerHTML = '';
    const galeria = Array.isArray(p.galeria_imagenes) ? p.galeria_imagenes : [];

    if (galeria.length > 0) {
        galeria.forEach((urlImg, idx) => {
            const thumb = document.createElement('img');
            thumb.src = urlImg;
            thumb.alt = `${p.modelo} vista ${idx + 1}`;
            thumb.className = "w-16 h-16 object-contain bg-slate-900 p-1 rounded-xl border border-slate-700 cursor-pointer hover:border-emerald-500 transition shrink-0";
            thumb.onclick = () => { imgPrincipal.src = urlImg; };
            galeriaCont.appendChild(thumb);
        });
    }

    // Especificaciones técnicas JSONB
    const specsCont = document.getElementById('modal-especificaciones');
    specsCont.innerHTML = '';
    const specs = p.especificaciones || {};
    const clavesSpecs = Object.keys(specs);

    if (clavesSpecs.length > 0) {
        clavesSpecs.forEach(clave => {
            const claveLimpia = clave.replace(/\d+$/, '');
            const row = document.createElement('div');
            row.className = "py-2 border-b border-slate-700/60 text-xs space-y-0.5";
            row.innerHTML = `
                <span class="text-emerald-400 font-semibold block">${claveLimpia}</span>
                <span class="text-slate-200 text-[11px] leading-relaxed block">${specs[clave]}</span>
            `;
            specsCont.appendChild(row);
        });
    } else {
        specsCont.innerHTML = `<p class="text-xs text-slate-500 italic">Especificaciones estándar garantizadas por IbotStore.</p>`;
    }

    // Botón de inscripción dentro del modal
    const btnInscribir = document.getElementById('modal-btn-inscribir');
    btnInscribir.onclick = () => seleccionarProductoCatalogo(p.id, p.modelo, p.precio_referencia);

    document.getElementById('modal-ficha-producto').classList.remove('hidden');
    if (window.lucide) window.lucide.createIcons();
}

export function cerrarFichaProducto() {
    document.getElementById('modal-ficha-producto').classList.add('hidden');
}

export function seleccionarProductoCatalogo(id, modelo, precio) {
    // 1. Rellenar los datos del producto seleccionado en el modal del cliente
    document.getElementById('inscripcion-producto-id').value = id;
    document.getElementById('inscripcion-modelo-txt').innerText = decodeURIComponent(modelo);
    document.getElementById('inscripcion-precio-txt').innerText = `$${parseFloat(precio).toFixed(2)}`;
    document.getElementById('inscripcion-precio-val').value = precio;

    // 2. Cerrar el modal de ficha técnica si se encontraba abierto
    const modalFicha = document.getElementById('modal-ficha-producto');
    if (modalFicha) modalFicha.classList.add('hidden');

    // 3. Mostrar directamente el modal de inscripción en la misma página pública
    const modalInscripcion = document.getElementById('modal-inscripcion-cliente');
    if (modalInscripcion) modalInscripcion.classList.remove('hidden');

    if (window.lucide) window.lucide.createIcons();
}

export function cerrarInscripcionCliente() {
    const modal = document.getElementById('modal-inscripcion-cliente');
    if (modal) modal.classList.add('hidden');
}

export async function enviarInscripcionCliente(event) {
    event.preventDefault();

    const btn = document.getElementById('btn-enviar-inscripcion');
    const textoOriginal = btn.innerHTML;
    btn.innerHTML = `<i data-lucide="loader" class="w-4 h-4 animate-spin"></i> Registrando solicitud...`;
    btn.disabled = true;

    try {
        const productoId = document.getElementById('inscripcion-producto-id').value;
        const modeloNombre = document.getElementById('inscripcion-modelo-txt').innerText;
        const precioTotal = parseFloat(document.getElementById('inscripcion-precio-val').value) || 0;
        
        const nombre = document.getElementById('cli-nombre').value.trim();
        const cedula = document.getElementById('cli-cedula').value.trim();
        const telefono = document.getElementById('cli-telefono').value.trim();
        const direccion = document.getElementById('cli-direccion').value.trim();
        const email = document.getElementById('cli-email').value.trim();

        // 1. Verificar o registrar al cliente en la tabla 'clientes'
        let clienteId = null;
        const { data: clienteExistente } = await supabaseClient
            .from('clientes')
            .select('id')
            .eq('cedula', cedula)
            .maybeSingle();

        if (clienteExistente) {
            clienteId = clienteExistente.id;
            await supabaseClient.from('clientes').update({ nombre, telefono, direccion, email }).eq('id', clienteId);
        } else {
            const { data: nuevoCliente, error: errCliente } = await supabaseClient
                .from('clientes')
                .insert([{ nombre, cedula, telefono, direccion, email }])
                .select('id')
                .single();

            if (errCliente) throw new Error('Error al registrar datos del cliente: ' + errCliente.message);
            clienteId = nuevoCliente.id;
        }

        // 2. Registrar la venta en estado pendiente de aprobación ('por_aprobar')
        const valorCuota = (precioTotal / 10).toFixed(2);
        const { error: errVenta } = await supabaseClient
            .from('ventas')
            .insert([{
                cliente_id: clienteId,
                producto_id: productoId,
                precio_total: precioTotal,
                estado: 'por_aprobar',
                observacion: `Inscripción directa desde Catálogo Público para ${modeloNombre} (Cuota estimada: $${valorCuota})`
            }]);

        if (errVenta) throw new Error('Error al registrar la venta: ' + errVenta.message);

        // 3. Generar notificación automática de WhatsApp para el administrador
        const telefonoAdmin = "17879562922"; // Número real de WhatsApp de administrador
        const mensajeWhatsApp = `*¡NUEVA INSCRIPCIÓN DESDE EL CATÁLOGO!*%0A%0A` +
            `📱 *Equipo:* ${modeloNombre}%0A` +
            `💰 *Precio Ref:* $${precioTotal.toFixed(2)} (Cuota: $${valorCuota})%0A%0A` +
            `👤 *Cliente:* ${nombre}%0A` +
            `🪪 *Cédula:* ${cedula}%0A` +
            `📞 *Teléfono:* ${telefono}%0A` +
            `📍 *Dirección:* ${direccion}%0A` +
            `📧 *Correo:* ${email || 'No proporcionado'}%0A%0A` +
            `_La solicitud ha sido registrada con estado pendiente de aprobación._`;

        const urlWhatsApp = `https://wa.me/${telefonoAdmin}?text=${mensajeWhatsApp}`;

        alert(`¡Solicitud enviada con éxito, ${nombre}!\nTu inscripción para el equipo ${modeloNombre} ha sido registrada correctamente.`);
        
        cerrarInscripcionCliente();
        document.getElementById('form-inscripcion-cliente').reset();

        // Abrir WhatsApp automáticamente para notificar al administrador
        window.open(urlWhatsApp, '_blank');

    } catch (err) {
        console.error('Error en inscripción:', err);
        alert(`No se pudo completar la solicitud: ${err.message}`);
    } finally {
        btn.innerHTML = textoOriginal;
        btn.disabled = false;
        if (window.lucide) window.lucide.createIcons();
    }
}