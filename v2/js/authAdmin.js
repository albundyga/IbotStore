import { supabaseClient } from '../config/supabase.js';

let panelInicializado = false;
let onAuthenticatedCallback = null;

function mostrarErrorLogin(mensaje = '') {
    const el = document.getElementById('error-login-admin');
    if (!el) return;

    if (!mensaje) {
        el.textContent = '';
        el.classList.add('hidden');
    } else {
        el.textContent = mensaje;
        el.classList.remove('hidden');
    }
}

async function ejecutarArranquePanel(session) {
    if (!session?.user || panelInicializado) return;
    panelInicializado = true;

    if (typeof onAuthenticatedCallback === 'function') {
        await onAuthenticatedCallback(session);
    }
}

export async function aplicarEstadoSesion(session) {
    const loginVista = document.getElementById('vista-login-admin');
    const panelVista = document.getElementById('vista-panel-admin');
    const btnLogout = document.getElementById('btn-logout-admin');

    if (session && session.user) {
        loginVista?.classList.add('hidden');
        panelVista?.classList.remove('hidden');
        btnLogout?.classList.remove('hidden');
        mostrarErrorLogin('');
        await ejecutarArranquePanel(session);
    } else {
        panelVista?.classList.add('hidden');
        btnLogout?.classList.add('hidden');
        loginVista?.classList.remove('hidden');
    }
}

export async function initAuthAdmin(onAuthenticated = null) {
    onAuthenticatedCallback = onAuthenticated;

    const formLogin = document.getElementById('form-login-admin');
    const btnLogout = document.getElementById('btn-logout-admin');

    if (formLogin && !formLogin.dataset.authBound) {
        formLogin.dataset.authBound = 'true';
        formLogin.addEventListener('submit', async (e) => {
            e.preventDefault();
            mostrarErrorLogin('');

            const emailInput = document.getElementById('admin_email');
            const passwordInput = document.getElementById('admin_password');
            const btnSubmit = document.getElementById('btn-login-admin');

            const email = emailInput?.value.trim() || '';
            const password = passwordInput?.value || '';
            const textoOriginal = btnSubmit?.innerHTML || 'Iniciar Sesión';

            if (btnSubmit) {
                btnSubmit.disabled = true;
                btnSubmit.textContent = 'Verificando...';
            }

            try {
                const { data, error } = await supabaseClient.auth.signInWithPassword({
                    email,
                    password
                });

                if (error) {
                    mostrarErrorLogin('Correo o contraseña incorrectos.');
                    return;
                }

                await aplicarEstadoSesion(data.session);
            } catch (_err) {
                mostrarErrorLogin('Error de conexión al intentar iniciar sesión.');
            } finally {
                if (btnSubmit) {
                    btnSubmit.disabled = false;
                    btnSubmit.innerHTML = textoOriginal;
                }
            }
        });
    }

    if (btnLogout && !btnLogout.dataset.authBound) {
        btnLogout.dataset.authBound = 'true';
        btnLogout.addEventListener('click', async () => {
            panelInicializado = false;
            await supabaseClient.auth.signOut();
            await aplicarEstadoSesion(null);
        });
    }

    if (!window.__ibotAuthListenerRegistered) {
        window.__ibotAuthListenerRegistered = true;
        supabaseClient.auth.onAuthStateChange(async (_event, session) => {
            await aplicarEstadoSesion(session);
        });
    }

    const { data: { session } } = await supabaseClient.auth.getSession();
    await aplicarEstadoSesion(session);
    return session;
}