import { cargarCuotasPendientes } from '../modules/cuotas.js';
import { cargarProductosEnSelect } from '../modules/productos.js';
import { cargarGruposEnSelect } from '../modules/grupos.js';

const REPO_API_COMMITS = 'https://api.github.com/repos/albundyga/IbotStore/commits?per_page=1';
let promesaVersionGit = null;

export async function obtenerVersionDinamicaGit() {
    if (promesaVersionGit) {
        return promesaVersionGit;
    }

    promesaVersionGit = (async () => {
        try {
            const respuesta = await fetch(REPO_API_COMMITS);
            if (!respuesta.ok) {
                return 'v2.0.x';
            }

            const linkHeader = respuesta.headers.get('Link');
            if (linkHeader) {
                const match = linkHeader.match(/page=(\d+)>; rel="last"/);
                if (match) {
                    return `v2.0.${parseInt(match[1], 10)}`;
                }
            }

            const data = await respuesta.json();
            if (Array.isArray(data) && data.length > 0) {
                return `v2.0.${data.length}`;
            }

            return 'v2.0.x';
        } catch (error) {
            return 'v2.0.x';
        }
    })();

    return promesaVersionGit;
}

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

    const version = await obtenerVersionDinamicaGit();
    badgeVersion.innerText = version;
}