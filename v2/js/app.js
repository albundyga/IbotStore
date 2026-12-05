import {
    inicializarConfigWhatsApp,
    abrirModalWhatsApp,
    cerrarModalWhatsApp,
    verificarEstadoWhatsApp,
    cargarQRWhatsApp,
    enviarMensajeWhatsAppAPI,
    probarEnvioWhatsApp
} from './services/whatsapp.js';

import {
    copiarContrato,
    enviarWhatsAppContrato
} from './services/pdfContrato.js';

import {
    actualizarContadorAprobaciones,
    abrirModalAprobaciones,
    cerrarModalAprobaciones,
    cargarPagosPorAprobar,
    aprobarPagoManual,
    rechazarPagoManual,
    cargarCuotasPendientes,
    marcarPagada
} from './modules/cuotas.js';

import {
    guardarVenta,
    calcularCuota,
    seleccionarProducto
} from './modules/ventas.js';

import {
    abrirModalGrupos,
    cerrarModalGrupos,
    guardarGrupo,
    cargarGruposEnSelect,
    cargarCatalogoGruposModal,
    verUsuariosDeGrupo,
    cerrarModalGrupoUsuarios,
    abrirFichaParticipante,
    cerrarModalFichaCliente,
    abrirHistorialCuotasParticipante,
    toggleDetallePago,
    cerrarModalHistorialCuotas
} from './modules/grupos.js';

import {
    abrirModalProducto,
    cerrarModalProducto,
    guardarProducto,
    cargarProductosEnSelect,
    cargarCatalogoProductoModal
} from './modules/productos.js';

import {
    abrirModalBuscador,
    cerrarModalBuscador,
    buscarClienteFiltro,
    eliminarClienteCompleto
} from './modules/clientes.js';

import {
    cambiarVista,
    cerrarModalContrato,
    cargarVersionGit
} from './utils/ui.js';

// Exponer todas las funciones en window para compatibilidad 100% con eventos inline HTML
Object.assign(window, {
    // WhatsApp
    inicializarConfigWhatsApp,
    abrirModalWhatsApp,
    cerrarModalWhatsApp,
    verificarEstadoWhatsApp,
    cargarQRWhatsApp,
    enviarMensajeWhatsAppAPI,
    probarEnvioWhatsApp,

    // Contrato PDF
    copiarContrato,
    enviarWhatsAppContrato,

    // Cuotas y Aprobaciones
    actualizarContadorAprobaciones,
    abrirModalAprobaciones,
    cerrarModalAprobaciones,
    cargarPagosPorAprobar,
    aprobarPagoManual,
    rechazarPagoManual,
    cargarCuotasPendientes,
    marcarPagada,

    // Ventas
    guardarVenta,
    calcularCuota,
    seleccionarProducto,

    // Grupos y Vista Multinivel
    abrirModalGrupos,
    cerrarModalGrupos,
    guardarGrupo,
    cargarGruposEnSelect,
    cargarCatalogoGruposModal,
    verUsuariosDeGrupo,
    cerrarModalGrupoUsuarios,
    abrirFichaParticipante,
    cerrarModalFichaCliente,
    abrirHistorialCuotasParticipante,
    toggleDetallePago,
    cerrarModalHistorialCuotas,

    // Productos
    abrirModalProducto,
    cerrarModalProducto,
    guardarProducto,
    cargarProductosEnSelect,
    cargarCatalogoProductoModal,

    // Clientes
    abrirModalBuscador,
    cerrarModalBuscador,
    buscarClienteFiltro,
    eliminarClienteCompleto,

    // UI General
    cambiarVista,
    cerrarModalContrato,
    cargarVersionGit
});

// Inicialización de la aplicación (los scripts type="module" se ejecutan con defer por defecto)
// Inicialización de la aplicación y detección de parámetros desde el Catálogo
window.addEventListener('DOMContentLoaded', async () => {
    window.lucide.createIcons();
    const fechaInput = document.getElementById('fecha_inicio');
    if (fechaInput) fechaInput.valueAsDate = new Date();

    cargarVersionGit();
    inicializarConfigWhatsApp();
    actualizarContadorAprobaciones();

    const params = new URLSearchParams(window.location.search);
    const productoId = params.get('producto_id');

    if (productoId) {
        await cambiarVista('nuevo');
        const selectProd = document.getElementById('producto_select');
        if (selectProd) {
            selectProd.value = productoId;
            seleccionarProducto();
        }
        // Limpiar los parámetros de la barra de direcciones sin recargar la página
        window.history.replaceState({}, document.title, window.location.pathname);
    } else {
        cargarCuotasPendientes();
    }
});
// Función para ejecutar el scraping de productos desde la Edge Function en Supabase
export async function ejecutarScrapingProductos() {
    const btn = event.currentTarget;
    const textoOriginal = btn.innerHTML;
    btn.innerHTML = `<i data-lucide="loader" class="w-4 h-4 animate-spin"></i> Procesando Scraping...`;
    btn.disabled = true;

    try {
        // Reemplaza con la URL de tu Edge Function en Supabase
        const urlFunction = 'https://nqjjnirfgnjrvrkswwqh.supabase.co/functions/v1/procesar-scraping';
        
        const response = await fetch(urlFunction, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                // Si la función está en VERIFY JWT = OFF, no se requiere cabecera de autorización de usuario
            },
            body: JSON.stringify({}) // Envía vacío para que procese todos los que tengan url_fuente
        });

        const resultado = await response.json();

        if (response.ok) {
            alert(`¡Scraping completado con éxito!\nRegistros procesados: ${resultado.resultados ? resultado.resultados.length : 'OK'}`);
            // Recargar la tabla o catálogo si es necesario
            if (typeof cargarCatalogoPublico === 'function') cargarCatalogoPublico();
        } else {
            alert(`Error en el servidor: ${resultado.error || 'No se pudo completar el proceso.'}`);
        }
    } catch (err) {
        console.error('Error de red:', err);
        alert('Ocurrió un error al conectar con la función de scraping.');
    } finally {
        btn.innerHTML = textoOriginal;
        btn.disabled = false;
        if (window.lucide) window.lucide.createIcons();
    }
}
    Object.assign(window, {
    // funciones expuestas ...//
    ejecutarScrapingProductos
});

// Inicialización de la aplicación al cargar el DOM
window.addEventListener('DOMContentLoaded', async () => {
    window.lucide.createIcons();
    const fechaInput = document.getElementById('fecha_inicio');
    if (fechaInput) fechaInput.valueAsDate = new Date();

    cargarVersionGit();
    inicializarConfigWhatsApp();
    actualizarContadorAprobaciones();

    const params = new URLSearchParams(window.location.search);
    const productoId = params.get('producto_id');

    if (productoId) {
        await cambiarVista('nuevo');
        const selectProd = document.getElementById('producto_select');
        if (selectProd) {
            selectProd.value = productoId;
            seleccionarProducto();
        }
        window.history.replaceState({}, document.title, window.location.pathname);
    } else {
        cargarCuotasPendientes();
    }
});
