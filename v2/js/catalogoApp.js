import {
    cargarCatalogoPublico,
    abrirFichaProducto,
    cerrarFichaProducto,
    seleccionarProductoCatalogo
} from './modules/catalogoPublico.js';

Object.assign(window, {
    cargarCatalogoPublico,
    abrirFichaProducto,
    cerrarFichaProducto,
    seleccionarProductoCatalogo
});

window.addEventListener('DOMContentLoaded', () => {
    window.lucide.createIcons();
    cargarCatalogoPublico();
});