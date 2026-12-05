import {
    cargarCatalogoPublico,
    seleccionarProductoCatalogo
} from './modules/catalogoPublico.js';

Object.assign(window, {
    cargarCatalogoPublico,
    seleccionarProductoCatalogo
});

window.addEventListener('DOMContentLoaded', () => {
    window.lucide.createIcons();
    cargarCatalogoPublico();
});