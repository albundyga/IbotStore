import { cargarVersionGit } from './utils/ui.js';
import { validarTelefonoVE } from './utils/seguridad.js';
import { initTienda, aplicarBrandingTienda } from './config/tienda.js';
import {
    cargarCatalogoPublico,
    abrirFichaProducto,
    cerrarFichaProducto,
    seleccionarProductoCatalogo,
    cerrarInscripcionCliente,
    enviarInscripcionCliente
} from './modules/catalogoPublico.js';

/**
 * Normaliza un número de teléfono venezolano al formato internacional sin '+' (ej: 584141234567).
 * Si recibe 04xxxxxxxxx (11 dígitos) o 00584xxxxxxxxx, lo convierte automáticamente.
 */
function normalizarTelefonoVE(valor) {
    return validarTelefonoVE(valor) || String(valor || '').replace(/\D/g, '');
}

/**
 * Envuelve el envío de inscripción para normalizar #cli-telefono antes de enviarlo a Supabase.
 */
function enviarInscripcionClienteConNormalizacion(event) {
    const inputTel = document.getElementById('cli-telefono');
    if (inputTel) {
        inputTel.value = normalizarTelefonoVE(inputTel.value);
    }
    return enviarInscripcionCliente(event);
}

Object.assign(window, {
    cargarCatalogoPublico,
    abrirFichaProducto,
    cerrarFichaProducto,
    seleccionarProductoCatalogo,
    cerrarInscripcionCliente,
    enviarInscripcionCliente: enviarInscripcionClienteConNormalizacion,
    normalizarTelefonoVE
});

await initTienda();
aplicarBrandingTienda();

function iniciarCatalogo() {
    if (window.lucide) window.lucide.createIcons();

    // Sincronizar versión desde la etiqueta fija centralizada en ui.js
    cargarVersionGit();

    // Cargar los productos en el catálogo público
    cargarCatalogoPublico();

    // Normalizar automáticamente #cli-telefono cuando el usuario salga del campo
    const inputTel = document.getElementById('cli-telefono');
    if (inputTel) {
        inputTel.addEventListener('blur', () => {
            inputTel.value = normalizarTelefonoVE(inputTel.value);
        });
    }
}

iniciarCatalogo();
