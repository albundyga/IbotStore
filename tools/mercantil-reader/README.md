# Lector local de Mercantil (solo lectura)

Herramienta local para IbotStore que lee la tabla de movimientos de **Mercantil en Línea Personas** y envía los datos normalizados a la Edge Function `mercantil-movimientos` de Supabase. La función concilia las cuotas reportadas por los clientes y marca como pagadas únicamente las coincidencias inequívocas.

## Regla de conciliación

Una cuota reportada por el cliente se auto-concilia solo si se cumplen **ambas** condiciones:

1. Los **últimos 4 dígitos** de la referencia reportada por el cliente coinciden con los últimos 4 dígitos de la referencia de Mercantil.
2. El **monto pagado en Bs** reportado por el cliente es igual al monto del movimiento de Mercantil.
3. El movimiento se detectó como **crédito** (abono). Los débitos nunca se usan para conciliar.
4. La coincidencia es única: exactamente un movimiento y una cuota para esa combinación. Si hay varias, queda como ambiguo para revisión manual.

La cuota pasa a `pagada = true` y `estado_verificacion = 'aprobado_mercantil'`. La función reintenta la conciliación en cada envío, así que no importa si el movimiento aparece antes o después de que el cliente reporte el pago. Al conciliar, la Edge Function envía automáticamente el WhatsApp de confirmación al cliente y registra el resultado en `whatsapp_logs`.

## Cómo funciona

- Abre Google Chrome con un **perfil persistente local** (`G:\Proyectos San\.gitignore_Ibotstore\mercantil-profile`).
- El administrador inicia sesión **manualmente** en Mercantil en Línea. El lector nunca escribe usuario, clave ni OTP.
- El administrador navega manualmente a **Consultas → Detalle de cuenta** y pulsa Enter en la consola.
- Cada `MERCANTIL_POLL_SECONDS` segundos (60 por defecto) lee las tablas visibles con encabezados Fecha / Referencia / Descripción / Monto.
- Normaliza fecha, referencia, descripción, monto en Bs y signo, y envía los movimientos a Supabase con el token del lector.
- La Edge Function concilia la cuota y envía el WhatsApp de confirmación al cliente (usando Evolution API del servidor). El lector solo muestra cuántos mensajes se enviaron o fallaron.
- No hace clic en Transferencias, Pagos, Configuración ni en ningún botón que mueva dinero. Solo lee el DOM ya cargado.
- Si la sesión expira, hay que iniciar sesión manualmente otra vez. El lector sigue esperando la tabla.

## Requisitos

- Node.js 20 o superior.
- Google Chrome instalado (se usa el Chrome del sistema; no se descarga otro navegador).
- Conexión a Internet.

## Configuración

El archivo de configuración **no vive en el repositorio**. Por defecto se lee:

```text
G:\Proyectos San\.gitignore_Ibotstore\mercantil-reader.env
```

Contenido (los valores son secretos, no los compartas ni los subas a Git):

```dotenv
SUPABASE_URL=https://TU-PROYECTO.supabase.co
MERCANTIL_READER_TOKEN=token-generado-para-este-lector
MERCANTIL_LOGIN_URL=https://www30.mercantilbanco.com/
MERCANTIL_POLL_SECONDS=60
```

`MERCANTIL_READER_TOKEN` debe ser el mismo valor del secreto `MERCANTIL_READER_TOKEN` configurado en Supabase para la función `mercantil-movimientos`. Para rotarlo:

1. Genera un token aleatorio nuevo.
2. Actualiza el secreto en Supabase: `npx supabase@latest secrets set --env-file <archivo-con-el-token>`.
3. Actualiza el archivo local y reinicia el lector.

Variables opcionales:

| Variable | Uso |
|---|---|
| `MERCANTIL_PROFILE_DIR` | Carpeta del perfil persistente de Chrome. |
| `MERCANTIL_CHROME_PATH` | Ruta de `chrome.exe` si no se detecta automáticamente. |
| `MERCANTIL_ENV_FILE` | Ruta alternativa del archivo de configuración. |

## Instalación y ejecución

```powershell
cd tools\mercantil-reader
npm install
npm start
```

Pasos:

1. Se abre Chrome con la página de Mercantil.
2. Inicia sesión manualmente y entra a **Consultas → Detalle de cuenta**.
3. Cuando veas la tabla de movimientos, vuelve a la consola y pulsa **Enter**.
4. Deja la ventana de Chrome y la consola abiertas mientras quieras verificar pagos. Para detener: `Ctrl+C`.

La primera vez el perfil está vacío: el inicio de sesión manual crea la sesión. Las siguientes veces el perfil conserva la sesión hasta que Mercantil la expire.

## Prueba del extractor

```powershell
npm test
```

La prueba usa HTML sintético (no datos bancarios reales) y valida fechas, montos venezolanos, créditos, débitos, saldos y la lectura dentro de iframes.

## Seguridad y limitaciones

- **No se guardan credenciales del banco** en el repositorio, en Supabase ni en la consola. El perfil de Chrome contiene las cookies de la sesión: protégelo y no lo copies a equipos ajenos.
- El token del lector autoriza escrituras sobre la conciliación. Mantenlo en el archivo local restringido y en los secretos de Supabase; si se filtra, rótalo.
- Es automatización del portal web, **no una API oficial de Mercantil**. La interfaz puede cambiar y romper la extracción; el uso de automatización debe revisarse contra los términos de Mercantil en Línea.
- Solo lee la tabla actualmente visible. No automatiza paginación ni descarga de estados de cuenta. El estado de cuenta mensual sigue siendo útil para auditoría posterior, pero no es en tiempo real.
- Si un movimiento queda con signo **desconocido**, se almacena pero **no** se auto-concilia. La cuota sigue en revisión para que el administrador la apruebe manualmente. Ante cambios de la interfaz, es preferible revisar que el lector esté clasificando los créditos correctamente.
- La confirmación por WhatsApp al cliente la envía la Edge Function al conciliar automáticamente, no el lector. Si el envío falla, la cuota permanece pagada, el error se registra en `whatsapp_logs` y la consola del lector lo muestra como mensaje fallido. El lector no envía WhatsApp por su cuenta.
