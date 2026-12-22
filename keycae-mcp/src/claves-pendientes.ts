/**
 * Idempotency-Key de las emisiones que pide el agente cuando no trae la suya.
 *
 * Mismo criterio que el conector remoto de keycae.ar (src/services/claves-pendientes.ts
 * del servidor): mientras una emisión no tiene resultado final, repetir el mismo pedido
 * usa la misma clave y no emite otro comprobante. Con resultado, el próximo pedido
 * igual es otra venta.
 *
 * Antes se mandaba un UUID nuevo en cada llamada. Si la respuesta no llegaba (corte,
 * timeout, ARCA lento) y el agente reintentaba, ARCA autorizaba una segunda factura.
 *
 * Vive en la memoria del proceso: este paquete corre por stdio, un proceso por cliente,
 * y no tiene base. Si el proceso muere a mitad de una emisión, la clave se pierde; por
 * eso el mensaje de "sin confirmar" dice cómo seguir sin duplicar.
 */

import { createHash, randomUUID } from "node:crypto";

/** Pasado un día, un pedido igual es otra venta: es lo que dura también una clave en el servidor. */
const TTL_MS = 24 * 60 * 60_000;

/**
 * Huella de un pedido. El modelo repite los datos en otro orden y a veces agrega los
 * valores por defecto: eso no es otra venta.
 */
export function huellaDePedido(apiKey: string, body: any): string {
  const ordenar = (v: any): any => {
    if (Array.isArray(v)) return v.map(ordenar);
    if (v && typeof v === "object") {
      return Object.fromEntries(Object.keys(v).sort().map(k => [k, ordenar(v[k])]));
    }
    return typeof v === "string" ? v.trim().toLowerCase() : v;
  };
  const conceptos = (body?.conceptos ?? []).map((c: any) => ({ cantidad: 1, alicuota_iva: 21, ...c }));
  return createHash("sha256")
    .update(`${apiKey}|${JSON.stringify(ordenar({ ...body, conceptos }))}`)
    .digest("hex");
}

/** Respuestas que todavía no son un resultado final: la clave tiene que seguir viva. */
export function sinResultado(status: number | undefined, code?: string): boolean {
  return status === undefined
    || status === 202
    || status >= 500
    || code === "EMISION_EN_CURSO"
    || code === "EMISION_SIN_CONFIRMAR"
    || code === "ARCA_SIN_CONFIRMAR";
}

export class ClavesPendientes {
  private claves = new Map<string, { clave: string; expira: number }>();

  constructor(private prefijo = "mcp-npm") {}

  para(apiKey: string, body: any): string {
    const huella = huellaDePedido(apiKey, body);
    const previa = this.claves.get(huella);
    if (previa && Date.now() < previa.expira) return previa.clave;
    const clave = `${this.prefijo}-${randomUUID()}`;
    this.claves.set(huella, { clave, expira: Date.now() + TTL_MS });
    return clave;
  }

  /** `status` undefined = no llegó respuesta (corte o timeout): no se sabe si ARCA autorizó. */
  respondio(apiKey: string, body: any, clave: string, status: number | undefined, code?: string): void {
    if (sinResultado(status, code)) return;
    const huella = huellaDePedido(apiKey, body);
    if (this.claves.get(huella)?.clave === clave) this.claves.delete(huella);
  }
}
