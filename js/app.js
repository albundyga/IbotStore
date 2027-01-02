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
    iniciarGrupoCuotas,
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
    actualizarContadorInscripciones,
    abrirModalInscripciones,
    cerrarModalInscripciones,
    aprobarInscripcion,
    rechazarInscripcion
} from './modules/inscripciones.js';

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

    // Inscripciones Web
    actualizarContadorInscripciones,
    abrirModalInscripciones,
    cerrarModalInscripciones,
    aprobarInscripcion,
    rechazarInscripcion,

    // Grupos y Vista Multinivel
    abrirModalGrupos,
    cerrarModalGrupos,
    guardarGrupo,
    iniciarGrupoCuotas,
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

let panelArrancado = false;

export async function iniciarPanelAdmin() {
    if (panelArrancado) return;
    panelArrancado = true;

    window.lucide?.createIcons?.();

    const fechaInput = document.getElementById('fecha_inicio');
    if (fechaInput && !fechaInput.value) {
        fechaInput.valueAsDate = new Date();
    }

    cargarVersionGit?.();
    await inicializarConfigWhatsApp?.();
    actualizarContadorAprobaciones?.();
    actualizarContadorInscripciones?.();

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
        await cargarCuotasPendientes();
    }
}

window.iniciarPanelAdmin = iniciarPanelAdmin;

if (document.readyState === 'loading') {
    window.addEventListener('DOMContentLoaded', () => {
        iniciarPanelAdmin();
    }, { once: true });
} else {
    iniciarPanelAdmin();
}
