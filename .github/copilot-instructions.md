# IbotStore repository instructions

## Project type and entry points

- This is a static, browser-only application with no package manifest and no build step.
- The HTML pages are separate entry points:
  - `index.html`: administrative panel; authentication is initialized by `js/authAdmin.js`, then `js/app.js` is loaded dynamically after login.
  - `catalogo.html`: public product catalogue, entered through `js/catalogoApp.js`.
  - `cliente.html`: customer payment portal, entered through `js/clienteApp.js`.
- ES modules are relative-imported from `js/`; run the site over HTTP rather than by opening files with `file://`, because module imports and browser APIs need a web origin.

## Run, verify, and test

- Start the local site from the repository root:

  ```powershell
  python -m http.server 8000
  ```

- Open `http://localhost:8000/index.html`, `http://localhost:8000/catalogo.html`, and `http://localhost:8000/cliente.html`.
- There is no configured build, lint, test, or package-script command. Use the browser console and manual route checks for verification.
- For a quick JavaScript syntax check of one module:

  ```powershell
  node --check js/modules/cuotas.js
  ```

  Replace the path with the module being changed.
- External browser dependencies are loaded from CDNs in the HTML files: Tailwind browser build, Supabase JS, jsPDF, and Lucide.
- Supabase schema migrations and Edge Function source are not stored in this repository. Database tables, RPC functions, Storage buckets, and Edge Functions are external deployment dependencies.

## Architecture

- `js/config/supabase.js` creates the shared browser Supabase client. It also defines the Evolution/WhatsApp Edge Function proxy URL. Keep the public Supabase anon key in browser code; do not introduce a service-role key or other secret into this repository.
- `js/app.js` is the admin application composition root. It imports the feature modules and exposes selected functions on `window` for inline `onclick` and `onsubmit` handlers in `index.html`.
- `js/authAdmin.js` manages Supabase password login, logout, auth state, and lazy loading of the admin panel only after an authenticated session exists.
- Feature code is separated by page/domain:
  - `js/modules/ventas.js`: sale creation, client and sale inserts, contract/PDF delivery.
  - `js/modules/cuotas.js`: due dates, payment reports, manual approval/rejection.
  - `js/modules/grupos.js`: groups, 10-member capacity, group-level installment generation.
  - `js/modules/clientes.js`: client lookup and cleanup.
  - `js/modules/inscripciones.js`: public enrollment approval workflow.
  - `js/modules/catalogoPublico.js`: public catalogue and enrollment form.
  - `js/modules/portalCliente.js`: phone lookup and customer payment reporting.
  - `js/modules/productos.js`: product administration and cached catalogue data.
- `js/services/whatsapp.js` calls the Supabase `evolution-proxy` Edge Function for status, QR, text, and media operations. It falls back to `https://api.whatsapp.com` for text sending only when silent fallback is not requested.
- `js/services/pdfContrato.js` generates native PDFs with jsPDF and includes the contract format used for sales and approved registrations.
- `js/utils/ui.js` handles view switching and the GitHub-derived version badge.

## Supabase and integration conventions

- Query tables directly through `supabaseClient.from(...)`; use `.rpc(...)` for server-side operations such as `generar_cuotas_grupo`, `obtener_cliente_portal`, and payment verification.
- The main data relationships are `clientes -> ventas -> cuotas -> payments/report fields`; product data is linked through `ventas.productos`, and groups are identified by the `grupo` text field.
- The storage buckets used by browser code are `cedulas` for identity images and `contratos` for generated PDFs. Preserve public URL generation and saved contract URL behavior when changing uploads.
- WhatsApp numbers are normalized to Venezuela's international digits without `+` (for example, `04141234567` becomes `584141234567`). Keep this normalization before Supabase RPC or Edge Function calls.
- The known active group capacity is 10. Update UI filtering and database-side trigger assumptions together; do not rely only on a client-side capacity check.
- Installment scheduling calls `generar_cuotas_grupo` with the first installment date and uses the server-side 15th/last-day-of-month rule. Keep the UI and RPC parameters aligned.
- Payment states are significant: `pagada`, `estado_verificacion` values include `en_revision`, `rechazado`, `aprobado_manual`, and `aprobado_binance`, while `metodo_pago` and `referencia_pago` store report data.

## DOM and module conventions

- Page JavaScript uses Spanish identifiers and Spanish user-facing text. Follow the existing language and naming style in the module you modify.
- DOM updates commonly use `document.getElementById(...)`, Tailwind utility classes, `alert(...)`/`confirm(...)`, and `innerHTML` with data from Supabase. Before extending these patterns, check whether the target module already has a helper or render function.
- Functions that must be callable from existing HTML inline handlers are exported from feature modules and bridged with `Object.assign(window, { ... })` in `js/app.js`, `js/catalogoApp.js`, or `js/clienteApp.js`.
- Initialize icon rendering through `window.lucide.createIcons()` after adding Lucide markup dynamically.
- Loading modules on `index.html` is session-gated. Preserve `panelInicializado`/auth-listener behavior so the admin module does not start twice.
- Preserve `e.prevent...`/button disable/finally patterns in asynchronous forms because many flows perform file upload, database writes, PDF generation, and external notifications in sequence.
