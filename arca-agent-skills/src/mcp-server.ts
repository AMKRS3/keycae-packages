#!/usr/bin/env node
/**
 * Servidor MCP de arca-agent-skills — nombres en español.
 *
 * Ya no define tools: las importa de `keycae-mcp/definiciones` y sólo las renombra.
 *
 * Antes este archivo tenía sus propias 12 tools contra la misma API, con schemas y
 * descripciones escritos aparte. Las dos copias se corrieron, y en un servidor MCP
 * eso no es documentación vieja: la descripción ES la interfaz, porque el agente no
 * lee el código, lee ese texto y actúa. Tres divergencias concretas que había:
 *
 *   - `idempotency_key` decía acá "en producción es obligatoria". No lo es: si se
 *     omite se manda un UUID random, la llamada funciona igual y queda sin ninguna
 *     protección contra un reintento. Un agente que leyera esto confiaba en un
 *     rechazo que nunca llega.
 *   - `fecha_emision` no aclaraba "hora de Argentina". A las 22:00 en Argentina, en
 *     UTC ya es el día siguiente, y con concepto 'productos' eso cruza el mes de
 *     presentación y ARCA rechaza.
 *   - `fecha_servicio_desde` no decía que el período facturado NO está limitado por
 *     la ventana de `fecha_emision`, así que el agente no ofrecía facturar en
 *     septiembre un servicio prestado en enero.
 *
 * Además le faltaban 7 campos de `emitir_factura` que la API sí acepta —entre ellos
 * el IIBB de CABA y los datos del emisor— y 3 tools completas.
 *
 * Al renombrar en vez de redefinir, nada de eso puede volver a pasar: hay un solo
 * schema y una sola descripción por tool.
 */

import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { apiKey, crearServidor } from "keycae-mcp/definiciones";

if (!apiKey()) {
  console.error("❌ KEYCAE_API_KEY is required. Get one at https://keycae.ar/dashboard or use the public sandbox key: sk_test_public_sandbox_cuit_20999999999");
  process.exit(1);
}

/**
 * Nombre en keycae-mcp → nombre en español.
 *
 * Los 12 primeros son los que este paquete ya exponía, con el mismo nombre que
 * tenían, para no romper a quien los tuviera en uso. Los 3 últimos son las tools
 * que antes le faltaban y que ahora vienen incluidas.
 *
 * Si alguna vez se renombra una tool en keycae-mcp, `crearServidor` corta con un
 * error que dice cuál: un alias que no pega es una tool que el agente no ve.
 */
const NOMBRES_EN_ESPANOL: Record<string, string> = {
  lookup_taxpayer: "validar_cuit",
  request_delegation: "registrar_delegacion",
  check_delegation: "consultar_delegacion",
  emit_invoice: "emitir_factura",
  get_invoice: "consultar_factura",
  list_invoices: "listar_facturas",
  list_credentials: "listar_credenciales",
  create_credential: "crear_credencial",
  check_emission_capability: "consultar_emision",
  get_billing_status: "estado_facturacion",
  list_puntos_de_venta: "listar_puntos_de_venta",
  keycae_health: "health_check",

  get_sales_report: "reporte_ventas",
  get_condiciones_iva: "condiciones_iva",
  get_cotizacion: "cotizacion"
};

async function main() {
  const server = crearServidor({ name: "arca-keycae", version: "2.0.0" }, NOMBRES_EN_ESPANOL);
  const transport = new StdioServerTransport();
  await server.connect(transport);
  console.error("🚀 ARCA Agent Skills MCP Server running (stdio)");
}

main().catch((err) => {
  console.error("Fatal error:", err);
  process.exit(1);
});
