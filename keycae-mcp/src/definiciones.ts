/**
 * Definiciones de las tools y los recursos del servidor MCP de KeyCAE.
 *
 * Esto es la ÚNICA fuente de verdad de los schemas y las descripciones. Se separó
 * del ejecutable para que otros paquetes las reusen en lugar de reescribirlas:
 * `arca-agent-skills` las expone con nombres en español importando de acá.
 *
 * El motivo no es ahorrar líneas. En un servidor MCP la descripción ES la
 * interfaz —el agente no lee el código, lee ese texto y actúa—, así que dos copias
 * son dos interfaces que pueden contradecirse. Cuando existían las dos, una decía
 * que `idempotency_key` era obligatoria en producción y la otra que sin ella la
 * llamada funciona pero queda sin protección contra un reintento. La segunda es la
 * verdadera, y la primera habría llevado a un agente a confiar en algo que no pasa.
 *
 * Al agregar o cambiar una tool se toca este archivo y nada más.
 */

import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { randomUUID } from "node:crypto";
import { z, type ZodRawShape } from "zod";

// ── Config ──────────────────────────────────────────────────────────
// Se leen en cada llamada, no al importar: este módulo es una biblioteca y no
// puede matar el proceso de quien lo importe antes de que pueda dar su propio
// mensaje de error. La validación vive en el ejecutable.
export function apiKey(): string {
  return process.env.KEYCAE_API_KEY || "";
}
export function baseUrl(): string {
  return (process.env.KEYCAE_API_URL || "https://keycae.ar").replace(/\/$/, "");
}

// ── HTTP Client ─────────────────────────────────────────────────────
async function api(method: string, path: string, body?: unknown, idempotencyKey?: string): Promise<any> {
  const url = `${baseUrl()}${path}`;
  const headers: Record<string, string> = {
    "Authorization": `Bearer ${apiKey()}`,
    "Content-Type": "application/json"
  };

  if (idempotencyKey) {
    headers["Idempotency-Key"] = idempotencyKey;
  }

  const res = await fetch(url, {
    method,
    headers,
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(30000)
  });

  const data = await res.json();

  if (!res.ok) {
    const hint = data?.error?.ai_action_hint || "";
    throw new Error(`API Error (${res.status}): ${data?.error?.message || JSON.stringify(data)}${hint ? ` [hint: ${hint}]` : ""}`);
  }

  return data;
}

export interface DefinicionTool {
  name: string;
  description: string;
  schema: Record<string, any>;
  handler: (...args: any[]) => any;
}

export interface DefinicionRecurso {
  name: string;
  uri: string;
  handler: (...args: any[]) => any;
}

export const TOOLS: DefinicionTool[] = [];
export const RECURSOS: DefinicionRecurso[] = [];

/**
 * Colector con la misma forma que McpServer, para que los `server.tool(...)` de
 * abajo queden tal cual estaban en vez de reescribirlos como objetos.
 */
const server = {
  tool<S extends ZodRawShape>(
    name: string,
    description: string,
    schema: S,
    handler: (args: z.infer<z.ZodObject<S>>, extra?: any) => any
  ) {
    TOOLS.push({ name, description, schema, handler });
  },
  resource(name: string, uri: string, handler: any) {
    RECURSOS.push({ name, uri, handler });
  }
};

// ════════════════════════════════════════════════════════════════════
//  TOOLS
// ════════════════════════════════════════════════════════════════════

// 1. EMIT INVOICE ────────────────────────────────────────────────────
server.tool(
  "emit_invoice",
  "Emit an Argentine electronic invoice (factura electrónica) via ARCA/AFIP. Returns CAE, PDF URL, and QR code. Supports 24 invoice types including FCE MiPyMEs, tributos, foreign currency.",
  {
    cuit_emisor: z.string().describe("CUIT of the invoice issuer (11 digits)"),
    punto_de_venta: z.number().describe("Point of sale number (punto de venta)"),
    tipo_comprobante: z.enum(["A", "B", "C", "M", "E", "NCA", "NCB", "NCC", "NCE", "NCM", "NDA", "NDB", "NDC", "NDE", "NDM", "FCE_A", "FCE_B", "FCE_C", "FCE_NDA", "FCE_NDB", "FCE_NDC", "FCE_NCA", "FCE_NCB", "FCE_NCC"]).describe("Invoice type: A/B/C/M/E + NC (5) + ND (5) + FCE MiPyMEs (9)"),
    receptor: z.object({
      tipo_doc: z.enum(["CUIT", "CUIL", "DNI", "PASAPORTE", "SIN_IDENTIFICAR"]),
      nro_doc: z.string().describe("Document number"),
      razon_social: z.string().optional().describe("Business name"),
      condicion_iva: z.string().optional().describe("IVA condition, as a name (Responsable Inscripto, Monotributo, Consumidor Final, Exento) or as the ARCA code from get_condiciones_iva (e.g. '4' = Exento). ARCA checks it against the invoice letter."),
      direccion: z.string().optional().describe("Address of the recipient"),
      provincia: z.string().optional().describe("Province of the recipient")
    }).describe("Invoice recipient"),
    conceptos: z.array(z.object({
      descripcion: z.string().describe("Item description"),
      precio: z.number().describe("Unit price in ARS (final price with VAT included unless iva_incluido:false)"),
      precio_original: z.number().optional().describe("Original unit list price before discount"),
      descuento: z.union([z.number(), z.string()]).optional().describe("Discount amount ($) or percentage string (e.g. '15%')"),
      descuento_monto: z.number().optional().describe("Absolute discount amount in ARS"),
      descuento_porcentaje: z.number().optional().describe("Discount percentage (1 to 100)"),
      cantidad: z.number().optional().default(1),
      alicuota_iva: z.number().optional().default(21).describe("IVA rate: 21, 10.5, 27, 5, 2, 0"),
      codigo: z.string().optional().describe("Internal product code / SKU. Printed in its own column before the description on the A4 PDF, and as a '[code]' prefix on the 80mm ticket.")
    })).describe("Line items"),
    tributos: z.array(z.object({
      id: z.number().describe("Tax code: 9=IIBB, 12=IIBB CABA, 13=IIBB BSAS, 14=IIBB Santa Fe, 5=Impuesto Interno, 1=Ganancias"),
      descripcion: z.string(),
      base_imponible: z.number(),
      alicuota: z.number(),
      importe: z.number()
    })).optional().describe("Tax items (IIBB, Impuesto Interno, etc.)"),
    moneda: z.string().optional().default("PES").describe("Currency: PES, DOL, EUR, BRL, UYU, GBP, etc."),
    moneda_cotizacion: z.number().optional().describe("Exchange rate vs peso (required if moneda != PES)"),
    concepto: z.union([
      z.enum(["productos", "servicios", "productos_y_servicios"]),
      z.literal(1), z.literal(2), z.literal(3)
    ]).optional().describe("ARCA concept (RG 4291). Sets the window ARCA accepts for fecha_emision and whether the billed period applies: 'productos' allows CbteFch within 5 calendar days either side of the authorization request and not past the current month, and ARCA REJECTS the three service dates; 'servicios' and 'productos_y_servicios' allow 10 days and take the billed period. Defaults to 'servicios'."),
    fecha_emision: z.string().optional().describe("Invoice date / CbteFch (YYYY-MM-DD). Defaults to today in Argentina time. Must fall inside the window allowed for the chosen concepto. ARCA also rejects a date earlier than the last authorized invoice for the same point of sale and document type."),
    fecha_comprobante: z.string().optional().describe("DEPRECATED alias of fecha_emision, still accepted. Prefer fecha_emision."),
    fecha_servicio_desde: z.string().optional().describe("Start of the billed period (YYYY-MM-DD). Only when concepto includes services; ARCA rejects it for 'productos'. Must be sent together with fecha_servicio_hasta. Not limited by the fecha_emision window: you can invoice in September a service delivered in January."),
    fecha_servicio_hasta: z.string().optional().describe("End of the billed period (YYYY-MM-DD). Sent together with fecha_servicio_desde."),
    fecha_vto_pago: z.string().optional().describe("Payment due date (YYYY-MM-DD). Only when concepto includes services."),
    condicion_iva_receptor: z.number().optional().describe("Alternative to receptor.condicion_iva, as an ARCA code (1=RI, 4=Exento, 5=CF, 6=Monotributo). Get the full table from get_condiciones_iva. Prefer receptor.condicion_iva; if both are sent they must match."),
    opcionales: z.array(z.object({
      id: z.string().describe("Optional data ID (see ARCA table)"),
      valor: z.string()
    })).optional().describe("Optional data fields"),
    cbtes_asociados: z.array(z.object({
      tipo: z.union([z.string(), z.number()]).describe("Document type of the associated invoice (e.g. 'A', 'B', 'C' or numeric code)"),
      punto_de_venta: z.number().describe("Point of sale of the associated invoice"),
      numero: z.number().describe("Sequential number of the associated invoice"),
      cuit: z.string().optional().describe("CUIT of the issuer of the associated invoice if different"),
      fecha: z.string().optional().describe("Date of the associated invoice (YYYYMMDD)")
    })).optional().describe("Associated documents (required for credit/debit notes)"),
    iva_incluido: z.boolean().optional().describe("If false, conceptos[].precio are treated as NET (VAT-excluded) and IVA is added automatically per each item's alicuota_iva. Default true (prices already include VAT). No effect on types C/E."),
    emisor_razon_social: z.string().optional().describe("Issuer business name printed on the PDF header. Per-invoice override, no account needed; takes precedence over account branding."),
    emisor_direccion: z.string().optional().describe("Issuer fiscal address printed on the PDF (per-invoice override)."),
    emisor_ingresos_brutos: z.string().optional().describe("Issuer Ingresos Brutos number printed on the PDF (per-invoice override, no account needed)."),
    emisor_inicio_actividades: z.string().optional().describe("Issuer activity start date printed on the PDF, DD/MM/YYYY (per-invoice override)."),
    isib_caba_condicion: z.enum(["no_aplica", "general", "simplificado", "exento", "promocion"]).optional().describe("ISIB CABA condition for the Res. 169/AGIP/2026 PDF legend."),
    isib_caba_alicuota: z.number().min(0).max(100).optional().describe("ISIB CABA rate. Required for general/promocion conditions."),
    email: z.string().email().optional().describe("Recipient of the authorized PDF. Requires enviar_email:true."),
    enviar_email: z.boolean().optional().describe("Send the PDF by email after ARCA authorizes the invoice."),
    email_respuesta: z.string().email().optional().describe("Reply-To for this invoice. Does not change the recipient."),
    idempotency_key: z.string().optional().describe("Stable key identifying THIS invoice, so a retry returns the original one instead of emitting a duplicate at ARCA. Derive it from the operation being invoiced (e.g. 'order_10482_v1'), not at random. Required in production: if omitted a random UUID is sent, which keeps the call working but gives no protection against a retry.")
  },
  async (args) => {
    // El servidor exige Idempotency-Key en producción. Se manda siempre: la
    // clave provista por el agente si la hay, y si no un UUID, para que la
    // emisión no falle con 400 por un header ausente.
    const { idempotency_key, ...invoice } = args;
    const result = await api("POST", "/v1/invoices", invoice, idempotency_key || randomUUID());
    const tipo = args.tipo_comprobante || 'C';
    return {
      content: [{
        type: "text" as const,
        text: JSON.stringify({
          success: true,
          id: result.id,
          cae: result.cae,
          numero_factura: result.numero_factura,
          punto_de_venta: result.punto_de_venta,
          tipo_comprobante: tipo,
          url_pdf: result.url_pdf,
          url_qr: result.url_qr,
          email_envio: result.email_envio,
          vencimiento_cae: result.cae_vencimiento,
          message: `✅ Factura ${tipo} emitida. CAE: ${result.cae}. PDF: ${result.url_pdf} (Añadir ?format=ticket para Ticket 80mm)`
        }, null, 2)
      }]
    };
  }
);

// 2. GET INVOICE ─────────────────────────────────────────────────────
server.tool(
  "get_invoice",
  "Get details of a previously emitted invoice by its ID.",
  {
    invoice_id: z.string().describe("The invoice ID returned by emit_invoice")
  },
  async (args) => {
    const result = await api("GET", `/v1/invoices/${args.invoice_id}`);
    return {
      content: [{
        type: "text" as const,
        text: JSON.stringify(result, null, 2)
      }]
    };
  }
);

// 3. LIST INVOICES ───────────────────────────────────────────────────
server.tool(
  "list_invoices",
  "List recent invoices for the authenticated tenant.",
  {
    limit: z.number().optional().default(10).describe("Number of invoices to return"),
    offset: z.number().optional().default(0).describe("Offset for pagination")
  },
  async (args) => {
    const params = new URLSearchParams({ limit: String(args.limit), offset: String(args.offset) });
    const result = await api("GET", `/v1/invoices?${params}`);
    return {
      content: [{
        type: "text" as const,
        text: JSON.stringify(result, null, 2)
      }]
    };
  }
);

// 3b. SALES REPORT ───────────────────────────────────────────────────
server.tool(
  "get_sales_report",
  "Monthly sales report for the accountant: period totals aggregated by comprobante type (A/B/C, Credit/Debit Notes) and by VAT rate (neto gravado, IVA, exento, total), plus a per-comprobante detail. Credit Notes subtract and Debit Notes add.",
  {
    from: z.string().describe("Start date, YYYY-MM-DD (inclusive)"),
    to: z.string().describe("End date, YYYY-MM-DD (inclusive)")
  },
  async (args) => {
    const params = new URLSearchParams({ from: args.from, to: args.to });
    const result = await api("GET", `/v1/invoices/report?${params}`);
    return {
      content: [{
        type: "text" as const,
        text: JSON.stringify(result, null, 2)
      }]
    };
  }
);

// 4. LIST CREDENTIALS ────────────────────────────────────────────────
server.tool(
  "list_credentials",
  "List all digital certificates (credentials) registered for the authenticated CUIT.",
  {},
  async () => {
    const result = await api("GET", "/v1/credentials");
    return {
      content: [{
        type: "text" as const,
        text: JSON.stringify(result, null, 2)
      }]
    };
  }
);

// 5. CREATE CREDENTIAL ───────────────────────────────────────────────
server.tool(
  "create_credential",
  "Generate a new RSA keypair and Certificate Signing Request (CSR) for ARCA/AFIP. The CSR must be submitted to AFIP to obtain a digital certificate.",
  {
    cuit: z.string().describe("CUIT to create the credential for (11 digits)"),
    organization: z.string().describe("Organization name"),
    common_name: z.string().optional().describe("Common name for the certificate")
  },
  async (args) => {
    const result = await api("POST", "/v1/credentials", args);
    return {
      content: [{
        type: "text" as const,
        text: JSON.stringify({
          success: true,
          id: result.id,
          csr: result.csr,
          message: "✅ Key pair and CSR generated. Submit the CSR to AFIP to obtain your digital certificate, then upload it with upload_certificate."
        }, null, 2)
      }]
    };
  }
);

// 6. CHECK DELEGATION STATUS ─────────────────────────────────────────
server.tool(
  "check_delegation",
  "Check the ARCA/AFIP delegation status for the authenticated CUIT. Delegation is required before emitting invoices.",
  {},
  async () => {
    const result = await api("GET", "/v1/delegations/status");
    return {
      content: [{
        type: "text" as const,
        text: JSON.stringify(result, null, 2)
      }]
    };
  }
);

// 7. REQUEST DELEGATION ──────────────────────────────────────────────
server.tool(
  "request_delegation",
  "Request ARCA/AFIP delegation for electronic invoicing. This authorizes KeyCAE (the representative) to emit invoices on your behalf. If Hermes auto-delegation is enabled, this is processed automatically.",
  {
    cuit: z.string().describe("CUIT to delegate (11 digits)"),
    organization: z.string().describe("Organization name")
  },
  async (args) => {
    const result = await api("POST", "/v1/delegations", args);
    return {
      content: [{
        type: "text" as const,
        text: JSON.stringify({
          success: true,
          delegation_id: result.delegation_id,
          status: result.status,
          message: result.status === "pending_auto" 
            ? "✅ Delegation request submitted. Hermes will process it automatically via ARCA."
            : "✅ Delegation request submitted. Awaiting manual acceptance in ARCA."
        }, null, 2)
      }]
    };
  }
);

// 8. LOOKUP TAXPAYER ─────────────────────────────────────────────────
server.tool(
  "lookup_taxpayer",
  "Look up an Argentine taxpayer (contribuyente) by CUIT in the AFIP registry. Returns name, tax condition, and active activities.",
  {
    cuit: z.string().describe("CUIT to look up (11 digits)")
  },
  async (args) => {
    const result = await api("GET", `/v1/taxpayers/${args.cuit}`);
    return {
      content: [{
        type: "text" as const,
        text: JSON.stringify(result, null, 2)
      }]
    };
  }
);

// 9. GET BILLING STATUS ──────────────────────────────────────────────
server.tool(
  "get_billing_status",
  "Check the current billing plan, monthly usage, and remaining invoice quota.",
  {},
  async () => {
    const result = await api("GET", "/v1/billing/status");
    return {
      content: [{
        type: "text" as const,
        text: JSON.stringify(result, null, 2)
      }]
    };
  }
);

// 10. HEALTH CHECK ───────────────────────────────────────────────────
server.tool(
  "keycae_health",
  "Check if the KeyCAE API is healthy and reachable.",
  {},
  async () => {
    const res = await fetch(`${baseUrl()}/health`, { signal: AbortSignal.timeout(5000) });
    const data = await res.json();
    return {
      content: [{
        type: "text" as const,
        text: JSON.stringify(data, null, 2)
      }]
    };
  }
);

// 11. LIST PUNTOS DE VENTA ──────────────────────────────────────────
server.tool(
  "list_puntos_de_venta",
  "List available points of sale (puntos de venta) for the authenticated CUIT. Shows which ones are enabled for electronic invoicing.",
  {},
  async () => {
    const result = await api("GET", "/v1/pos");
    return {
      content: [{
        type: "text" as const,
        text: JSON.stringify(result, null, 2)
      }]
    };
  }
);

// 12. CHECK EMISSION CAPABILITY ──────────────────────────────────────
server.tool(
  "check_emission_capability",
  "Check what types of invoices a CUIT can emit. Returns compatible invoice types based on tax condition (Monotributo, RI, Exento).",
  {
    cuit: z.string().describe("CUIT to check (11 digits)")
  },
  async (args) => {
    const taxpayer = await api("GET", `/v1/taxpayers/${args.cuit}`);
    
    const condition = taxpayer.condicion_iva || taxpayer.estado || '';
    let compatibleTypes: string[] = [];
    let recommendation = '';
    
    if (condition.toLowerCase().includes('monotributo')) {
      compatibleTypes = ['C', 'M'];
      recommendation = 'Como Monotributista, podés emitir Factura C (exenta) o Factura M (monotributo). NO podés emitir Factura A o B.';
    } else if (condition.toLowerCase().includes('responsable inscripto') || condition.toLowerCase().includes('ri')) {
      compatibleTypes = ['A', 'B'];
      recommendation = 'Como Responsable Inscripto, podés emitir Factura A (IVA discriminado) o Factura B (consumidor final).';
    } else if (condition.toLowerCase().includes('exento')) {
      compatibleTypes = ['C'];
      recommendation = 'Como Exento, solo podés emitir Factura C (exenta).';
    } else {
      compatibleTypes = ['C'];
      recommendation = 'No se pudo determinar la condición impositiva. Se recomienda Factura C por defecto.';
    }
    
    return {
      content: [{
        type: "text" as const,
        text: JSON.stringify({
          cuit: args.cuit,
          condicion_iva: condition,
          compatible_types: compatibleTypes,
          recommendation,
          tip: 'Usá estos tipos al emitir facturas con emit_invoice para evitar errores de ARCA.'
        }, null, 2)
      }]
    };
  }
);

// 14. GET CONDICIONES IVA ──────────────────────────────────────────
server.tool(
  "get_condiciones_iva",
  "Get the table of IVA conditions for invoice receivers (ARCA official codes, FEParamGetCondicionIvaReceptor). Use the code in receptor.condicion_iva when emitting invoices.",
  {},
  async () => {
    const result = await api("GET", "/v1/taxpayers/condiciones-iva");
    return {
      content: [{
        type: "text" as const,
        text: JSON.stringify(result, null, 2)
      }]
    };
  }
);

// 15. GET COTIZACION ───────────────────────────────────────────────
server.tool(
  "get_cotizacion",
  "Get the official exchange rate for a foreign currency against the Argentine Peso (ARS) via ARCA/AFIP.",
  {
    moneda: z.string().describe("Currency code (e.g. DOL, EUR, BRL)")
  },
  async (args) => {
    const result = await api("GET", `/v1/cotizacion/${args.moneda}`);
    return {
      content: [{
        type: "text" as const,
        text: JSON.stringify(result, null, 2)
      }]
    };
  }
);

// ════════════════════════════════════════════════════════════════════
//  RESOURCES (for agent context)
// ════════════════════════════════════════════════════════════════════

server.resource(
  "keycae-docs",
  "keycae://docs",
  async () => ({
    contents: [{
      uri: "keycae://docs",
      mimeType: "text/markdown",
      text: `# KeyCAE - Argentine Electronic Invoicing API

## Access Model: Sandbox vs Production
- **Sandbox Testing (No Account Needed):** Use the public sandbox API Key \`sk_test_public_sandbox_cuit_20999999999\` and issuer CUIT \`20999999999\`. No registration, CSRs, or ARCA delegation required. Testing is free and unlimited.
- **Production Mode:** Register at https://keycae.ar to get a \`sk_live_...\` key, and delegate your CUIT to KeyCAE's representative CUIT \`20254459306\` in ARCA.

## Quick Start
1. Set the \`KEYCAE_API_KEY\` environment variable (e.g. \`sk_test_public_sandbox_cuit_20999999999\` for sandbox testing).
2. Connect the MCP server.
3. Call tools like \`emit_invoice\` directly.
4. Use tools: emit_invoice, check_delegation, list_credentials

## Invoice Types
- **Factura A**: IVA discriminado (Responsable Inscripto → Responsable Inscripto)
- **Factura B**: IVA incluido (Responsable Inscripto → Consumidor Final)
- **Factura C**: Exento (no genera IVA)
- **Factura M**: Monotributo
- **Factura E**: Exportación
- **Notas de Crédito**: NCA, NCB, NCC, NCE, NCM
- **Notas de Débito**: NDA, NDB, NDC, NDE, NDM
- **FCE MiPyMEs**: FCE_A, FCE_B, FCE_C + NC/ND asociados

## Common Workflow
1. check_delegation → Ensure CUIT is delegated
2. list_credentials → Verify certificate is active
3. check_emission_capability → Know what invoice types are valid
4. get_condiciones_iva → Get receiver IVA condition code
5. emit_invoice → Issue the invoice (24 types, tributos, foreign currency)
6. get_invoice → Retrieve details

## PDF, Pricing & Issuer Data
- **Net pricing:** pass \`iva_incluido: false\` to send \`conceptos[].precio\` as NET (VAT-excluded); KeyCAE adds IVA per each item's \`alicuota_iva\`. Default is true (prices include VAT). No effect on types C/E.
- **Decimal precision:** \`precio\` accepts unlimited decimals and is never truncated. To avoid cent-level drift, send the price you already have rather than deriving the net and rounding it.
- **Issuer data on the PDF:** \`emisor_razon_social\`, \`emisor_direccion\`, \`emisor_ingresos_brutos\`, \`emisor_inicio_actividades\` can be sent per-invoice. They print on the PDF, need no account (work in sandbox), and take precedence over account-level branding.
- **Ticket 80mm:** append \`?format=ticket\` to the invoice \`url_pdf\` to get a thermal-printer version instead of A4.

## ARCA/AFIP Notes
- CUIT must delegate electronic invoicing to KeyCAE's representative CUIT
- Delegation is automatic if Hermes is enabled — no manual ARCA steps needed, typically resolved within minutes
- Certificates must be renewed annually
- Punto de venta must be registered for electronic invoicing
- Error 10016 (duplicated) is handled automatically — CAE is recovered

## Webhooks
- POST /v1/webhooks/config to receive invoice events
- Rate limit: 100 req/min per API key

## Multi-CUIT / Reselling
- Each account is bound to a single CUIT — cross-CUIT invoice emission is blocked.
- Reselling invoicing to your own end clients (multiple CUITs under one integration) is exclusive to the Partner Program — contact KeyCAE, not self-serve.

## Pricing
- Sandbox: Free & Unlimited (Testing environment, CUIT 20999999999)
- Free: 50 invoices/month (Production environment)
- Developer: 1,000 invoices/month ($9,900 ARS)
- Unlimited: no monthly cap ($59,000 ARS)
`
    }]
  })
);

// ════════════════════════════════════════════════════════════════════
//  ARMADO DEL SERVIDOR
// ════════════════════════════════════════════════════════════════════

/**
 * Construye un McpServer con las tools y los recursos de arriba.
 *
 * `alias` renombra tools sin duplicar su definición: `arca-agent-skills` lo usa
 * para exponerlas en español sobre estos mismos schemas y descripciones. Una tool
 * sin alias conserva su nombre; si se pasa un alias para un nombre que no existe
 * se tira error, porque un alias que no pega es una tool que el agente no ve.
 */
export function crearServidor(
  info: { name: string; version: string },
  alias: Record<string, string> = {}
) {
  const conocidas = new Set(TOOLS.map(t => t.name));
  for (const original of Object.keys(alias)) {
    if (!conocidas.has(original)) {
      throw new Error(`Alias para una tool inexistente: "${original}". Tools: ${[...conocidas].join(', ')}`);
    }
  }

  const server = new McpServer(info);
  for (const t of TOOLS) {
    server.tool(alias[t.name] ?? t.name, t.description, t.schema, t.handler);
  }
  for (const r of RECURSOS) {
    server.resource(r.name, r.uri, r.handler);
  }
  return server;
}
