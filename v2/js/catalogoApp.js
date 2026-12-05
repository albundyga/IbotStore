import {
    cargarCatalogoPublico,
    abrirFichaProducto,
    cerrarFichaProducto,
    seleccionarProductoCatalogo,
    cerrarInscripcionCliente,
    enviarInscripcionCliente
} from './modules/catalogoPublico.js';


Object.assign(window, {
    cargarCatalogoPublico,
    abrirFichaProducto,
    cerrarFichaProducto,
    seleccionarProductoCatalogo,
    cerrarInscripcionCliente,
    enviarInscripcionCliente
});

window.addEventListener('DOMContentLoaded', () => {
    window.lucide.createIcons();
    if (window.lucide) window.lucide.createIcons();
    cargarCatalogoPublico();
});