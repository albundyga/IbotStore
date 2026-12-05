import { cargarCuotasPendientes } from '../modules/cuotas.js';
import { cargarProductosEnSelect } from '../modules/productos.js';
import { cargarGruposEnSelect } from '../modules/grupos.js';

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

export async function cargarVersionGit() {
    const badgeVersion = document.getElementById('version-app');
    if (!badgeVersion) return;

    try {
        const respuesta = await fetch('https://api.github.com/repos/albundyga/IbotStore/commits?per_page=1');
        if (respuesta.ok) {
            const linkHeader = respuesta.headers.get('Link');
            let totalCommits = 1;
            if (linkHeader) {
                const match = linkHeader.match(/page=(\d+)>; rel="last"/);
                if (match) totalCommits = parseInt(match[1]);
            } else {
                const data = await respuesta.json();
                if (Array.isArray(data)) totalCommits = data.length;
            }
            badgeVersion.innerText = `v2.${totalCommits}-modular`;
        } else {
            badgeVersion.innerText = 'v2.x-modular';
        }
    } catch (e) {
        badgeVersion.innerText = 'v2.0-modular';
    }
}