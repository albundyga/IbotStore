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
    if (window.lucide) window.lucide.createIcons();
    
    // Sincronizar automáticamente la versión con el estándar actual del sistema
    const spanVersion = document.getElementById('version-app');
    if (spanVersion) {
        spanVersion.innerText = 'v2.0.121-modular'; 
    }
    
    // Cargar los productos en el catálogo público
    cargarCatalogoPublico();
});