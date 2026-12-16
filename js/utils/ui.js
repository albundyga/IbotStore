import { cargarCuotasPendientes } from '../modules/cuotas.js';
import { cargarProductosEnSelect } from '../modules/productos.js';
import { cargarGruposEnSelect } from '../modules/grupos.js';

export const APP_VERSION = 'v2.0.x'; // Actualizar esta versión cada vez que se haga un despliegue en producción

export async function cambiarVista(vista) {
    if (vista === 'lista') {
        document.getElementById('vista-lista').classList.remove('hidden');
        document.getElementById('vista-nuevo').classList.add('hidden');
        await cargarCuotasPendientes();
    } else {
        document.getElementById('vista-lista').classList.add('hidden');
        document.getElementById('vista-nuevo').classList.remove('hidden');
        await Promise.all([
            cargarProductosEnSelect(),
            cargarGruposEnSelect()
        ]);
    }
}

export function cerrarModalContrato() {
    document.getElementById('modal-contrato').classList.add('hidden');
    cambiarVista('lista');
}

export function cargarVersionGit(version = APP_VERSION) {
    const badgeVersion = document.getElementById('version-app');
    if (!badgeVersion) return;

    badgeVersion.innerText = version;
}