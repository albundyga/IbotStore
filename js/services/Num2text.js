/**
 * Num2text.js
 * Utilidad en JavaScript puro para convertir valores numéricos (montos en dólares y céntimos)
 * a texto en español, ideal para contratos y recibos de IbotStore.
 */

const UNIDADES = [
  "",
  "un",
  "dos",
  "tres",
  "cuatro",
  "cinco",
  "seis",
  "siete",
  "ocho",
  "nueve",
];

const ESPECIALES = [
  "diez",
  "once",
  "doce",
  "trece",
  "catorce",
  "quince",
  "dieciseis",
  "diecisiete",
  "dieciocho",
  "diecinueve",
];

const VEINTES = [
  "veinte",
  "veintiun",
  "veintidos",
  "veintitres",
  "veinticuatro",
  "veinticinco",
  "veintiseis",
  "veintisiete",
  "veintiocho",
  "veintinueve",
];

const DECENAS = [
  "",
  "diez",
  "veinte",
  "treinta",
  "cuarenta",
  "cincuenta",
  "sesenta",
  "setenta",
  "ochenta",
  "noventa",
];

const CENTENAS = [
  "",
  "ciento",
  "doscientos",
  "trescientos",
  "cuatrocientos",
  "quinientos",
  "seiscientos",
  "setecientos",
  "ochocientos",
  "novecientos",
];

function convertirGrupo(n) {
  let texto = "";
  const centena = Math.floor(n / 100);
  const resto = n % 100;

  if (n === 100) return "cien";

  if (centena > 0) {
    texto += CENTENAS[centena] + (resto > 0 ? " " : "");
  }

  if (resto > 0) {
    if (resto < 10) {
      texto += UNIDADES[resto];
    } else if (resto < 20) {
      texto += ESPECIALES[resto - 10];
    } else if (resto < 30) {
      texto += VEINTES[resto - 20];
    } else {
      const decena = Math.floor(resto / 10);
      const unidad = resto % 10;
      texto += DECENAS[decena];
      if (unidad > 0) {
        texto += " y " + UNIDADES[unidad];
      }
    }
  }

  return texto.trim();
}

function enteroALetras(numero) {
  if (numero === 0) return "cero";

  let partes = [];

  const millones = Math.floor(numero / 1000000);
  const restoMillones = numero % 1000000;

  if (millones > 0) {
    if (millones === 1) {
      partes.push("un millon");
    } else {
      partes.push(`${convertirGrupo(millones)} millones`);
    }
  }

  const miles = Math.floor(restoMillones / 1000);
  const cientos = restoMillones % 1000;

  if (miles > 0) {
    if (miles === 1) {
      partes.push("mil");
    } else {
      partes.push(`${convertirGrupo(miles)} mil`);
    }
  }

  if (cientos > 0) {
    partes.push(convertirGrupo(cientos));
  }

  let resultado = partes.join(" ").trim();

  // Ajuste de género neutro/masculino al final ("un" -> "uno" si no acompaña sustantivo)
  if (resultado.endsWith(" un")) {
    resultado = resultado.slice(0, -3) + " uno";
  } else if (resultado === "un") {
    resultado = "uno";
  } else if (resultado.endsWith("veintiun")) {
    resultado = resultado.slice(0, -8) + "veintiuno";
  }

  return resultado;
}

/**
 * Convierte un monto numérico a texto con formato de céntimos.
 * Ejemplo: 45 -> "cuarenta y cinco sin centimos"
 * Ejemplo: 45.50 -> "cuarenta y cinco con cincuenta centimos"
 * Ejemplo: 45.05 -> "cuarenta y cinco con cinco centimos"
 *
 * @param {number|string} monto - Valor numérico (ej. valorCuota o precioTotal)
 * @param {object} [opciones]
 * @param {boolean} [opciones.capitalizar=false] - Si true, pone la primera letra en mayúscula
 * @returns {string}
 */
export function numeroALetras(monto, opciones = {}) {
  const { capitalizar = false } = opciones;
  const valor = Number(monto);

  if (Number.isNaN(valor) || valor < 0) {
    return "";
  }

  const entero = Math.floor(valor);
  const centimos = Math.round((valor - entero) * 100);

  const textoEntero = enteroALetras(entero);
  let textoFinal = "";

  if (centimos === 0) {
    textoFinal = `${textoEntero} sin centimos`;
  } else {
    const textoCentimos = enteroALetras(centimos);
    const palabraCentimo = centimos === 1 ? "centimo" : "centimos";
    textoFinal = `${textoEntero} con ${textoCentimos} ${palabraCentimo}`;
  }

  if (capitalizar && textoFinal.length > 0) {
    return textoFinal.charAt(0).toUpperCase() + textoFinal.slice(1);
  }

  return textoFinal;
}

/**
 * Formatea ambos montos del contrato (valorCuota y precioTotal) listos para insertar en el PDF.
 *
 * @param {number|string} valorCuota
 * @param {number|string} precioTotal
 * @returns {{
 *   valorCuotaTexto: string,
 *   precioTotalTexto: string,
 *   cuotaFormateada: string,
 *   totalFormateado: string
 * }}
 */
export function formatearMontosContrato(valorCuota, precioTotal) {
  const valorCuotaTexto = numeroALetras(valorCuota);
  const precioTotalTexto = numeroALetras(precioTotal);

  return {
    valorCuotaTexto,
    precioTotalTexto,
    cuotaFormateada: `US$${valorCuota} (${valorCuotaTexto})`,
    totalFormateado: `US$${precioTotal} (${precioTotalTexto})`,
  };
}

// Compatibilidad opcional si se importa en navegador sin ES Modules (<script src="Num2text.js">)
if (typeof window !== "undefined") {
  window.Num2text = {
    numeroALetras,
    formatearMontosContrato,
  };
}
