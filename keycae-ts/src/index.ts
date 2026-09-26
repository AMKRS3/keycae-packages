import fetch from 'node-fetch';
import { randomUUID } from 'node:crypto';

// ════════════════════════════════════════════════════════════════════
//  INTERFACES
// ════════════════════════════════════════════════════════════════════

export interface DomicilioFiscal {
  direccion: string | null;
  localidad: string | null;
  cod_postal: string | null;
  provincia: string | null;
  /** Referencia adicional informada por ARCA, por ejemplo "LOCAL DE BAZAR". */
  dato_adicional?: string | null;
}

export interface TaxpayerTax {
  id: number;
  descripcion: string | null;
  estado: string | null;
}

export interface TaxpayerResponse {
  cuit: string;
  nombre: string;
  tipo_persona: string;
  categoria_monotributo?: string;
  es_iva_inscripto: boolean;
  estado: string;
  condicion_iva?: string;
  actividades?: string[];
  domicilio_fiscal?: DomicilioFiscal;
  /** Inscripciones devueltas por ARCA que permiten auditar la condición de IVA. */
  impuestos?: TaxpayerTax[];
}

export interface InvoiceReceptor {
  tipo_doc: 'DNI' | 'CUIT' | 'CUIL' | 'PASAPORTE' | 'SIN_IDENTIFICAR';
  nro_doc: string;
  razon_social?: string;
  condicion_iva?: string;
}

export interface InvoiceItem {
  descripcion: string;
  precio: number;
  /** Precio unitario de lista / original sin descuento. */
  precio_original?: number;
  /** Descuento aplicado en monto ($) o porcentaje (ej: "15%"). */
  descuento?: number | string;
  /** Monto absoluto en Pesos del descuento en el producto. */
  descuento_monto?: number;
  /** Porcentaje de descuento aplicado al producto (1 a 100). */
  descuento_porcentaje?: number;
  cantidad?: number;
  alicuota_iva?: number;
  /** Código interno / SKU del producto. Se imprime en su propia columna antes de la
   * descripción en el PDF A4, y como prefijo "[código]" en el ticket 80mm. */
  codigo?: string;
}

export interface Tributo {
  id: number;
  descripcion: string;
  base_imponible: number;
  alicuota: number;
  importe: number;
}

export interface Opcional {
  id: string;
  valor: string;
}

export interface CondicionesIvaResponse {
  condiciones: { codigo: number; nombre: string }[];
}

export interface InvoiceInput {
  cuit_emisor: string;
  /**
   * Punto de venta habilitado en ARCA para Web Services (tipo RECE).
   * Debe estar entre 1 y 9998; fuera de ese rango ARCA rechaza con el error 10004.
   */
  punto_de_venta: number;
  tipo_comprobante: 'A' | 'B' | 'C' | 'M' | 'E'
    | 'NCA' | 'NCB' | 'NCC' | 'NCE' | 'NCM'
    | 'NDA' | 'NDB' | 'NDC' | 'NDE' | 'NDM'
    | 'FCE_A' | 'FCE_B' | 'FCE_C'
    | 'FCE_NDA' | 'FCE_NDB' | 'FCE_NDC'
    | 'FCE_NCA' | 'FCE_NCB' | 'FCE_NCC';
  receptor: InvoiceReceptor;
  conceptos: InvoiceItem[];
  /**
   * Default `true`: los `conceptos[].precio` se envían con IVA incluido (precio final).
   * Con `false`, los precios se interpretan como netos (sin IVA) y KeyCAE calcula
   * y adiciona el IVA según la `alicuota_iva` de cada ítem.
   * Sin efecto en comprobantes sin discriminación de IVA (tipo C / E).
   */
  iva_incluido?: boolean;
  tributos?: Tributo[];
  moneda?: string;
  moneda_cotizacion?: number;
  /**
   * Concepto de ARCA (RG 4291). Define la ventana que el organismo acepta para
   * `fecha_emision` y si corresponde informar el período facturado:
   *
   *  - `productos`: CbteFch dentro de ±5 días corridos del pedido de
   *    autorización, sin cruzar el mes de presentación. ARCA **no** admite
   *    `fecha_servicio_desde` / `fecha_servicio_hasta` / `fecha_vto_pago`.
   *  - `servicios` y `productos_y_servicios`: ±10 días corridos, y el período
   *    facturado se informa.
   *
   * Default: `servicios`, que es lo que KeyCAE declaró en todo comprobante
   * emitido antes de que este campo existiera.
   */
  concepto?: 'productos' | 'servicios' | 'productos_y_servicios' | 1 | 2 | 3;
  /** Fecha del comprobante (CbteFch), `YYYY-MM-DD`. Default: hoy. */
  fecha_emision?: string;
  /**
   * @deprecated Usá `fecha_emision`. Se acepta como alias.
   *
   * Este nombre se declaró en el SDK antes de que la API procesara la fecha del
   * comprobante, así que hasta la versión 1.5.0 no tenía ningún efecto: el
   * servidor lo descartaba en silencio.
   */
  fecha_comprobante?: string;
  /** Inicio del período facturado, `YYYY-MM-DD`. Sólo si el concepto incluye servicios. */
  fecha_servicio_desde?: string;
  /** Fin del período facturado, `YYYY-MM-DD`. Se informa junto con `fecha_servicio_desde`. */
  fecha_servicio_hasta?: string;
  /** Vencimiento de pago, `YYYY-MM-DD`. Sólo si el concepto incluye servicios. */
  fecha_vto_pago?: string;
  condicion_iva_receptor?: number;
  opcionales?: Opcional[];
  brand_logo_url?: string;
  brand_color?: string;
  /**
   * Datos fiscales del emisor a imprimir en el PDF. Override por comprobante:
   * tienen prioridad sobre la configuración de la cuenta (Personalizar PDF) y
   * no requieren cuenta ni login, por lo que funcionan también desde sandbox.
   * Cada campo se resuelve de forma independiente.
   */
  emisor_razon_social?: string;
  emisor_direccion?: string;
  emisor_ingresos_brutos?: string;
  emisor_inicio_actividades?: string;
  /** Condición y alícuota para la leyenda ISIB CABA (Res. 169/AGIP/2026). */
  isib_caba_condicion?: 'no_aplica' | 'general' | 'simplificado' | 'exento' | 'promocion';
  isib_caba_alicuota?: number;
  /** Destinatario del PDF. Requiere enviar_email:true para disparar el envío. */
  email?: string;
  /** Encola el PDF por correo después de que ARCA autoriza el comprobante. */
  enviar_email?: boolean;
  /** Reply-To opcional por comprobante; no cambia el destinatario. */
  email_respuesta?: string;
  cbtes_asociados?: {
    tipo: string | number;
    punto_de_venta: number;
    numero: number;
    cuit?: string;
    fecha?: string;
  }[];
}

export interface SalesReport {
  cuit_emisor: string;
  razon_social: string;
  periodo: { from: string | null; to: string | null };
  resumen: {
    totales: {
      cantidad_comprobantes: number;
      neto_gravado: number;
      iva: number;
      exento_no_gravado: number;
      otros_tributos: number;
      total_facturado: number;
    };
    por_tipo: Array<{
      tipo: string;
      cantidad: number;
      neto_gravado: number;
      iva: number;
      exento_no_gravado: number;
      otros_tributos: number;
      total: number;
    }>;
    por_alicuota: Array<{ alicuota: number; neto_gravado: number; iva: number }>;
  };
  comprobantes: Array<{
    fecha: string;
    tipo: string;
    comprobante: string;
    cae: string;
    receptor: string;
    receptor_doc: string;
    receptor_condicion_iva: string;
    neto_gravado: number;
    iva: number;
    exento: number;
    otros_tributos: number;
    total: number;
  }>;
}

export interface InvoiceResponse {
  id: string;
  cuit_emisor: string;
  punto_de_venta: number;
  tipo_comprobante: string;
  numero_factura: number;
  cae: string;
  cae_vencimiento: string;
  url_pdf: string;
  url_qr: string;
  total: number;
  email_envio?: {
    solicitado: boolean;
    estado: 'encolado' | 'no_encolado';
    destinatario: string;
    mensaje?: string;
  };
}

export interface BrandingSettings {
  brand_logo_url?: string;
  brand_color?: string;
  razon_social?: string;
  domicilio_fiscal?: string;
  ingresos_brutos?: string;
  inicio_actividades?: string;
  email_respuesta?: string;
  isib_caba_condicion?: 'no_aplica' | 'general' | 'simplificado' | 'exento' | 'promocion';
  isib_caba_alicuota?: number;
  isib_caba_convenio_multilateral?: boolean;
}

export interface BillingStatusResponse {
  cuit: string;
  plan: string;
  invoicesEmitted: number;
  monthlyLimit: number;
  status: string;
  billingPeriodStart: string;
  percentageConsumed: number;
  overageCost: number;
  currency: string;
}

export interface TelegramSettingsInput {
  telegram_bot_token: string;
  telegram_chat_id: string;
}

export interface TelegramSettingsResponse {
  telegram_bot_token: string;
  telegram_chat_id: string;
  has_credentials: boolean;
}

export interface DelegationInput {
  cuit: string;
  organization: string;
}

export interface DelegationResponse {
  id: string;
  status: 'pending' | 'accepted' | 'rejected' | 'pending_auto';
  cuit: string;
  organization: string;
  representativeCuit: string;
  representativeOrg: string;
  createdAt: string;
  acceptedAt?: string;
}

export interface KmsCredentialInput {
  cuit: string;
  organization: string;
  common_name?: string;
}

export interface KmsCredentialResponse {
  id: string;
  cuit: string;
  organization: string;
  common_name: string;
  status: string;
  csr_pem?: string;
  created_at: string;
}

export interface KmsImportInput {
  cuit: string;
  organization: string;
  certificate: string;
  private_key: string;
}

export interface PuntoDeVenta {
  id: number;
  /** Número de punto de venta: es el valor que va en `punto_de_venta` al emitir. */
  number: number;
  name: string;
  /** Tipo de emisión declarado en ARCA (CAE, CAEA, …). */
  type: string;
  status: 'activo' | 'inactivo';
  /** Bloqueado en ARCA. No viene en sandbox. */
  blocked?: boolean;
  /** Fecha de baja (YYYYMMDD) o null si sigue vigente. No viene en sandbox. */
  fecha_baja?: string | null;
  cuit: string;
}

export interface EmissionCapability {
  cuit: string;
  condicion_iva: string;
  compatible_types: string[];
  recommendation: string;
  tip: string;
}

export interface HealthResponse {
  status: string;
  version?: string;
  uptime?: number;
}

// ── Partners (ERP / SaaS Integrations) ──────────────────────────────

export interface PartnerSubaccountInput {
  /** CUIT fiscal del cliente final (11 dígitos, sin guiones) */
  cuit: string;
  /** Razón social del cliente final */
  organization: string;
  /** Email de acceso del cliente final */
  email: string;
}

export interface PartnerSubaccountResponse {
  id: string;
  cuit: string;
  organization: string;
  email: string;
  /** Contraseña generada — se devuelve UNA sola vez. Entregar por canal seguro. */
  password: string;
  /** API Key live de la subcuenta — se devuelve UNA sola vez. */
  api_key: string;
  partner_id: string;
}

export interface PartnerClient {
  cuit: string;
  organization: string;
  email: string;
  plan: 'free' | 'developer' | 'platform';
  invoices_this_month: number;
  created_at: string | null;
}

export interface PartnerClientsResponse {
  partner_id: string;
  total: number;
  clients: PartnerClient[];
}

export interface PartnerPreauthResponse {
  success: boolean;
  message: string;
  partner_id: string;
  cuit: string;
}

export interface PartnerPublicConfig {
  id: string;
  name: string;
  logo_url: string;
  brand_color: string;
  billing_mode: 'decentralized' | 'consolidated';
  /** Si es `false`, no se debe aplicar el logo ni el color del partner. */
  co_branding_enabled?: boolean;
}

// ════════════════════════════════════════════════════════════════════
//  CLIENT
// ════════════════════════════════════════════════════════════════════

export class KeyCaeClient {
  private apiKey: string;
  private baseUrl: string;

  constructor(apiKey: string, baseUrl: string = 'https://keycae.ar') {
    this.apiKey = apiKey;
    this.baseUrl = baseUrl.replace(/\/$/, '');
  }

  private async request<T>(
    method: string,
    path: string,
    body?: any,
    idempotencyKey?: string
  ): Promise<T> {
    const headers: Record<string, string> = {
      'Authorization': `Bearer ${this.apiKey}`,
      'Content-Type': 'application/json'
    };

    if (idempotencyKey) {
      headers['Idempotency-Key'] = idempotencyKey;
    }

    const response = await fetch(`${this.baseUrl}${path}`, {
      method,
      headers,
      body: body ? JSON.stringify(body) : undefined
    });

    if (!response.ok) {
      let errorData: any;
      try {
        errorData = await response.json();
      } catch {
        const text = await response.text().catch(() => '');
        throw new Error(`KeyCAE API Error (${response.status}): ${text || response.statusText}`);
      }
      const message = errorData?.error?.message || JSON.stringify(errorData);
      const hint = errorData?.error?.ai_action_hint || '';
      throw new Error(`KeyCAE API Error (${response.status}): ${message}${hint ? ` [hint: ${hint}]` : ''}`);
    }

    return response.json() as Promise<T>;
  }

  // ── Taxpayers ─────────────────────────────────────────────────────

  /**
   * Consultar Contribuyente en Padrón ARCA
   */
  async getTaxpayer(cuit: string): Promise<TaxpayerResponse> {
    return this.request<TaxpayerResponse>('GET', `/v1/taxpayers/${cuit}`);
  }

  /**
   * Verificar qué tipos de factura puede emitir un CUIT según su condición fiscal
   */
  async checkEmissionCapability(cuit: string): Promise<EmissionCapability> {
    const taxpayer = await this.getTaxpayer(cuit);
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
      cuit,
      condicion_iva: condition,
      compatible_types: compatibleTypes,
      recommendation,
      tip: 'Usá estos tipos al emitir facturas con emitInvoice para evitar errores de ARCA.'
    };
  }

  // ── Delegations ───────────────────────────────────────────────────

  /**
   * Registrar / Iniciar Direct Delegation
   */
  async createDelegation(data: DelegationInput): Promise<DelegationResponse> {
    return this.request<DelegationResponse>('POST', '/v1/delegations', data);
  }

  /**
   * Consultar Estado de Delegación Directa
   */
  async checkDelegationStatus(): Promise<DelegationResponse> {
    return this.request<DelegationResponse>('GET', '/v1/delegations/status');
  }

  // ── Credentials (KMS) ────────────────────────────────────────────

  /**
   * Crear Bóveda de Claves KMS & Generar CSR
   */
  async createCredential(data: KmsCredentialInput): Promise<KmsCredentialResponse> {
    return this.request<KmsCredentialResponse>('POST', '/v1/credentials', data);
  }

  /**
   * Listar Credenciales Digitales Registradas
   */
  async listCredentials(): Promise<KmsCredentialResponse[]> {
    return this.request<KmsCredentialResponse[]>('GET', '/v1/credentials');
  }

  /**
   * Importar Credenciales de Firma Existentes (.key y .crt)
   */
  async importCredential(data: KmsImportInput): Promise<KmsCredentialResponse> {
    return this.request<KmsCredentialResponse>('POST', '/v1/credentials/import', data);
  }

  /**
   * Activar Bóveda KMS con Certificado ARCA (.crt)
   */
  async activateCredential(id: string, certificatePem: string): Promise<any> {
    return this.request<any>('POST', `/v1/credentials/${id}/certificate`, { certificate: certificatePem });
  }

  /**
   * Eliminar Bóveda de Claves KMS de forma física y segura
   */
  async deleteCredential(id: string): Promise<any> {
    return this.request<any>('DELETE', `/v1/credentials/${id}`);
  }

  // ── Invoices ──────────────────────────────────────────────────────

  /**
   * Emitir Factura Electrónica Homologada (CAE)
   *
   * `idempotencyKey` identifica ESTA factura: si el request se reintenta, la
   * API devuelve la factura original en lugar de emitir un duplicado ante
   * ARCA. Derivala de la operación que estás facturando (por ejemplo
   * `order_10482_v1`), no al azar.
   *
   * En producción el header es obligatorio. Si no la pasás se manda un UUID,
   * de modo que la llamada funciona igual, pero un reintento emitiría una
   * segunda factura: la protección real requiere una clave estable.
   */
  async emitInvoice(data: InvoiceInput, idempotencyKey?: string): Promise<InvoiceResponse> {
    return this.request<InvoiceResponse>('POST', '/v1/invoices', data, idempotencyKey || randomUUID());
  }

  /**
   * Obtener Detalles de una Factura por ID
   */
  async getInvoice(id: string): Promise<InvoiceResponse> {
    return this.request<InvoiceResponse>('GET', `/v1/invoices/${id}`);
  }

  /**
   * Listar Facturas Recientes
   */
  async listInvoices(limit: number = 10, offset: number = 0): Promise<{ invoices: InvoiceResponse[]; total: number }> {
    const params = new URLSearchParams({ limit: String(limit), offset: String(offset) });
    return this.request<any>('GET', `/v1/invoices?${params}`);
  }

  /**
   * Reporte Mensual de Ventas (para el contador).
   *
   * Devuelve el resumen del período agrupado por tipo (A/B/C, Notas de Crédito
   * y Débito) y por alícuota, más el detalle por comprobante. Las Notas de
   * Crédito restan y las de Débito suman.
   */
  async getSalesReport(from: string, to: string): Promise<SalesReport> {
    const params = new URLSearchParams({ from, to });
    return this.request<SalesReport>('GET', `/v1/invoices/report?${params}`);
  }

  /**
   * Reporte Mensual de Ventas en CSV (string listo para Excel es-AR:
   * separador ';', decimales con coma, BOM UTF-8).
   */
  async getSalesReportCsv(from: string, to: string): Promise<string> {
    const params = new URLSearchParams({ from, to, format: 'csv' });
    const response = await fetch(`${this.baseUrl}/v1/invoices/report?${params}`, {
      method: 'GET',
      headers: { 'Authorization': `Bearer ${this.apiKey}` }
    });
    if (!response.ok) {
      throw new Error(`Failed to fetch sales report CSV (${response.status})`);
    }
    return response.text();
  }

  /**
   * Descargar PDF de Factura (Retorna el Stream / ArrayBuffer)
   */
  async getInvoicePdfBuffer(id: string, options?: { format?: 'a4' | 'ticket' }): Promise<Buffer> {
    const url = new URL(`${this.baseUrl}/v1/invoices/${id}/pdf`);
    if (options?.format) {
      url.searchParams.append('format', options.format);
    }
    const response = await fetch(url.toString(), {
      method: 'GET',
      headers: {
        'Authorization': `Bearer ${this.apiKey}`
      }
    });

    if (!response.ok) {
      throw new Error(`Failed to fetch PDF (${response.status})`);
    }

    return Buffer.from(await response.arrayBuffer());
  }

  // ── Puntos de Venta ───────────────────────────────────────────────

  /**
   * Listar Puntos de Venta Habilitados para Facturación Electrónica
   */
  async listPuntosDeVenta(): Promise<PuntoDeVenta[]> {
    return this.request<PuntoDeVenta[]>('GET', '/v1/pos');
  }

  // ── Billing ───────────────────────────────────────────────────────

  /**
   * Obtener Consumos y Estado del Plan (Billing)
   */
  async getBillingStatus(): Promise<BillingStatusResponse> {
    return this.request<BillingStatusResponse>('GET', '/v1/billing/status');
  }

  // ── Telegram Settings ─────────────────────────────────────────────

  /**
   * Obtener Ajustes de Telegram por Tenant
   */
  async getTelegramSettings(): Promise<TelegramSettingsResponse> {
    return this.request<TelegramSettingsResponse>('GET', '/v1/settings/telegram');
  }

  /**
   * Guardar / Actualizar Ajustes de Telegram
   */
  async saveTelegramSettings(data: TelegramSettingsInput): Promise<any> {
    return this.request<any>('POST', '/v1/settings/telegram', data);
  }

  // ── Personalización de PDF y correo de respuesta ───────────────

  async getBrandingSettings(): Promise<BrandingSettings> {
    return this.request<BrandingSettings>('GET', '/v1/settings/branding');
  }

  async saveBrandingSettings(data: BrandingSettings): Promise<{ success: boolean; message: string }> {
    return this.request<{ success: boolean; message: string }>('POST', '/v1/settings/branding', data);
  }

  // ── Health ────────────────────────────────────────────────────────

  /**
   * Health Check de la API
   */
  async health(): Promise<HealthResponse> {
    return this.request<HealthResponse>('GET', '/health');
  }

  // ── Condición IVA Receptor ──────────────────────────────────────

  /**
   * Obtener tabla de condiciones IVA del receptor (15 códigos oficiales ARCA)
   */
  async getCondicionesIva(): Promise<CondicionesIvaResponse> {
    return this.request<CondicionesIvaResponse>('GET', '/v1/taxpayers/condiciones-iva');
  }

  // ── Cotización de Moneda ────────────────────────────────────────

  /**
   * Consultar cotización de una moneda extranjera vs peso (vía ARCA)
   */
  async getCotizacionMoneda(moneda: string): Promise<{ moneda: string; cotizacion: number }> {
    return this.request<any>('GET', `/v1/cotizacion/${moneda}`);
  }

  // ── Partners (ERP / SaaS) ────────────────────────────────────────
  // Estos métodos requieren instanciar el cliente con tu API Key de
  // Partner (sk_partner_live_...) — solo desde tu backend.

  /**
   * Crear una subcuenta completa (usuario + perfil + API Key) para un
   * cliente final de tu ERP. La password y api_key se devuelven una sola vez.
   */
  async createPartnerSubaccount(data: PartnerSubaccountInput): Promise<PartnerSubaccountResponse> {
    return this.request<PartnerSubaccountResponse>('POST', '/v1/partners/subaccounts', data);
  }

  /**
   * Listar los clientes vinculados a tu partner, con plan y consumo mensual.
   */
  async listPartnerSubaccounts(): Promise<PartnerClientsResponse> {
    return this.request<PartnerClientsResponse>('GET', '/v1/partners/subaccounts');
  }

  /**
   * Pre-autorizar el CUIT de un cliente para facturación consolidada
   * (el cliente no pasará por la pasarela de pago al registrarse).
   */
  async preauthorizeCuit(cuit: string): Promise<PartnerPreauthResponse> {
    return this.request<PartnerPreauthResponse>('POST', '/v1/partners/preauthorize', { cuit });
  }

  /**
   * Consultar la configuración pública de co-branding de un partner
   * (endpoint público — no requiere autenticación).
   */
  async getPartnerConfig(partnerId: string): Promise<PartnerPublicConfig> {
    return this.request<PartnerPublicConfig>('GET', `/v1/partners/${encodeURIComponent(partnerId)}/config`);
  }
}
