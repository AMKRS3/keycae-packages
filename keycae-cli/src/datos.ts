// Validaciones y formatos de la CLI. Sin dependencias, para poder probarlas solas.

export const CLAVE_DE_PRUEBA = 'sk_test_public_sandbox_cuit_20999999999';
export const CUIT_DE_PRUEBA = '20999999999';

/** Las claves sk_test_ simulan la emisión: nunca llegan a ARCA. */
export function esClaveDePrueba(apiKey: string): boolean {
  return apiKey.startsWith('sk_test_');
}

export function esClaveValida(apiKey: string): boolean {
  return /^sk_(partner_)?(test|live)_[A-Za-z0-9_-]{4,}$/.test(apiKey);
}

/** Saca los separadores que se suelen escribir en un CUIT o DNI. */
export function limpiarDocumento(valor: string): string {
  return valor.replace(/[\s.-]/g, '');
}

/** Dígito verificador del CUIT. El de prueba no lo cumple y se acepta aparte. */
export function esCuitValido(cuit: string): boolean {
  if (cuit === CUIT_DE_PRUEBA) return true;
  if (!/^\d{11}$/.test(cuit)) return false;
  const pesos = [5, 4, 3, 2, 7, 6, 5, 4, 3, 2];
  const suma = pesos.reduce((total, peso, i) => total + peso * Number(cuit[i]), 0);
  const resto = 11 - (suma % 11);
  const digito = resto === 11 ? 0 : resto;
  return digito === Number(cuit[10]);
}

/** ARCA acepta puntos de venta del 1 al 9998. Devuelve undefined si no sirve. */
export function leerPuntoDeVenta(valor: string): number | undefined {
  const texto = valor.trim();
  if (!/^\d{1,5}$/.test(texto)) return undefined;
  const numero = Number(texto);
  return numero >= 1 && numero <= 9998 ? numero : undefined;
}

/**
 * Lee un monto con punto o coma decimal y sin separador de miles. "1.500" es
 * ambiguo (¿mil quinientos o uno y medio?), así que se rechaza.
 */
export function leerMonto(valor: string): number | undefined {
  const texto = valor.trim();
  if (!/^\d+([.,]\d{1,2})?$/.test(texto)) return undefined;
  const monto = Number(texto.replace(',', '.'));
  return monto > 0 ? monto : undefined;
}

export interface ComprobanteAsociado {
  tipo: string;
  punto_de_venta: number;
  numero: number;
}

/** "C-1-421,C-1-422" → comprobantes asociados. Devuelve undefined si alguno está mal escrito. */
export function leerComprobantesAsociados(valor: string): ComprobanteAsociado[] | undefined {
  const comprobantes: ComprobanteAsociado[] = [];
  for (const item of valor.split(',')) {
    const partes = /^([A-Za-z]{1,4})-(\d{1,5})-(\d{1,8})$/.exec(item.trim());
    const punto = partes ? leerPuntoDeVenta(partes[2]) : undefined;
    if (!partes || !punto || Number(partes[3]) < 1) return undefined;
    comprobantes.push({ tipo: partes[1].toUpperCase(), punto_de_venta: punto, numero: Number(partes[3]) });
  }
  return comprobantes;
}

export function formatearNumero(tipo: string, puntoDeVenta: number, numero: number | string): string {
  return `${tipo}-${String(puntoDeVenta).padStart(4, '0')}-${String(numero).padStart(8, '0')}`;
}
