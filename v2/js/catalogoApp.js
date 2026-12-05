import {
    cargarCatalogoPublico,
    abrirFichaProducto,
    cerrarFichaProducto,
    seleccionarProductoCatalogo
} from './modules/catalogoPublico.js';

import { cargarVersionGit } from './modules/gitVersion.js'; //Carga la versión de Git en el badge del header//

Object.assign(window, {
    cargarCatalogoPublico,
    abrirFichaProducto,
    cerrarFichaProducto,
    seleccionarProductoCatalogo
});

window.addEventListener('DOMContentLoaded', () => {
    window.lucide.createIcons();
    if (typeof cargarVersionGit === 'function') {
        cargarVersionGit();
    }
    cargarCatalogoPublico();
});