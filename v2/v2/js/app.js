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
window.addEventListener('DOMContentLoaded', () => {
    window.lucide.createIcons();
    const fechaInput = document.getElementById('fecha_inicio');
    if (fechaInput) fechaInput.valueAsDate = new Date();

    cargarCuotasPendientes();
    cargarVersionGit();
    inicializarConfigWhatsApp();
    actualizarContadorAprobaciones();
});