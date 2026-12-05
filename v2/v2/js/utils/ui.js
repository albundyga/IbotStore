import { cargarCuotasPendientes } from '../modules/cuotas.js';
import { cargarProductosEnSelect } from '../modules/productos.js';
import { cargarGruposEnSelect } from '../modules/grupos.js';

export function cambiarVista(vista) {
    if (vista === 'lista') {
        document.getElementById('vista-lista').classList.remove('hidden');
        document.getElementById('vista-nuevo').classList.add('hidden');
        cargarCuotasPendientes();
    } else {
        document.getElementById('vista-lista').classList.add('hidden');
        document.getElementById('vista-nuevo').classList.remove('hidden');
        cargarProductosEnSelect();
        cargarGruposEnSelect();
    }
}

export function cerrarModalContrato() {
    document.getElementById('modal-contrato').classList.add('hidden');
    cambiarVista('lista');
}

export async function cargarVersionGit() {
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
            document.getElementById('version-app').innerText = `v1.${totalCommits}`;
        } else {
            document.getElementById('version-app').innerText = 'v1.x';
        }
    } catch (e) {
        document.getElementById('version-app').innerText = 'v1.0';
    }
}