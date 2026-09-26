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
    condiciones: {
        codigo: number;
        nombre: string;
    }[];
}
export interface InvoiceInput {
    cuit_emisor: string;
    /**
     * Punto de venta habilitado en ARCA para Web Services (tipo RECE).
     * Debe estar entre 1 y 9998; fuera de ese rango ARCA rechaza con el error 10004.
     */
    punto_de_venta: number;
    tipo_comprobante: 'A' | 'B' | 'C' | 'M' | 'E' | 'NCA' | 'NCB' | 'NCC' | 'NCE' | 'NCM' | 'NDA' | 'NDB' | 'NDC' | 'NDE' | 'NDM' | 'FCE_A' | 'FCE_B' | 'FCE_C' | 'FCE_NDA' | 'FCE_NDB' | 'FCE_NDC' | 'FCE_NCA' | 'FCE_NCB' | 'FCE_NCC';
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
    periodo: {
        from: string | null;
        to: string | null;
    };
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
        por_alicuota: Array<{
            alicuota: number;
            neto_gravado: number;
            iva: number;
        }>;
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
export declare class KeyCaeClient {
    private apiKey;
    private baseUrl;
    constructor(apiKey: string, baseUrl?: string);
    private request;
    /**
     * Consultar Contribuyente en Padrón ARCA
     */
    getTaxpayer(cuit: string): Promise<TaxpayerResponse>;
    /**
     * Verificar qué tipos de factura puede emitir un CUIT según su condición fiscal
     */
    checkEmissionCapability(cuit: string): Promise<EmissionCapability>;
    /**
     * Registrar / Iniciar Direct Delegation
     */
    createDelegation(data: DelegationInput): Promise<DelegationResponse>;
    /**
     * Consultar Estado de Delegación Directa
     */
    checkDelegationStatus(): Promise<DelegationResponse>;
    /**
     * Crear Bóveda de Claves KMS & Generar CSR
     */
    createCredential(data: KmsCredentialInput): Promise<KmsCredentialResponse>;
    /**
     * Listar Credenciales Digitales Registradas
     */
    listCredentials(): Promise<KmsCredentialResponse[]>;
    /**
     * Importar Credenciales de Firma Existentes (.key y .crt)
     */
    importCredential(data: KmsImportInput): Promise<KmsCredentialResponse>;
    /**
     * Activar Bóveda KMS con Certificado ARCA (.crt)
     */
    activateCredential(id: string, certificatePem: string): Promise<any>;
    /**
     * Eliminar Bóveda de Claves KMS de forma física y segura
     */
    deleteCredential(id: string): Promise<any>;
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
    emitInvoice(data: InvoiceInput, idempotencyKey?: string): Promise<InvoiceResponse>;
    /**
     * Obtener Detalles de una Factura por ID
     */
    getInvoice(id: string): Promise<InvoiceResponse>;
    /**
     * Listar Facturas Recientes
     */
    listInvoices(limit?: number, offset?: number): Promise<{
        invoices: InvoiceResponse[];
        total: number;
    }>;
    /**
     * Reporte Mensual de Ventas (para el contador).
     *
     * Devuelve el resumen del período agrupado por tipo (A/B/C, Notas de Crédito
     * y Débito) y por alícuota, más el detalle por comprobante. Las Notas de
     * Crédito restan y las de Débito suman.
     */
    getSalesReport(from: string, to: string): Promise<SalesReport>;
    /**
     * Reporte Mensual de Ventas en CSV (string listo para Excel es-AR:
     * separador ';', decimales con coma, BOM UTF-8).
     */
    getSalesReportCsv(from: string, to: string): Promise<string>;
    /**
     * Descargar PDF de Factura (Retorna el Stream / ArrayBuffer)
     */
    getInvoicePdfBuffer(id: string, options?: {
        format?: 'a4' | 'ticket';
    }): Promise<Buffer>;
    /**
     * Listar Puntos de Venta Habilitados para Facturación Electrónica
     */
    listPuntosDeVenta(): Promise<PuntoDeVenta[]>;
    /**
     * Obtener Consumos y Estado del Plan (Billing)
     */
    getBillingStatus(): Promise<BillingStatusResponse>;
    /**
     * Obtener Ajustes de Telegram por Tenant
     */
    getTelegramSettings(): Promise<TelegramSettingsResponse>;
    /**
     * Guardar / Actualizar Ajustes de Telegram
     */
    saveTelegramSettings(data: TelegramSettingsInput): Promise<any>;
    getBrandingSettings(): Promise<BrandingSettings>;
    saveBrandingSettings(data: BrandingSettings): Promise<{
        success: boolean;
        message: string;
    }>;
    /**
     * Health Check de la API
     */
    health(): Promise<HealthResponse>;
    /**
     * Obtener tabla de condiciones IVA del receptor (15 códigos oficiales ARCA)
     */
    getCondicionesIva(): Promise<CondicionesIvaResponse>;
    /**
     * Consultar cotización de una moneda extranjera vs peso (vía ARCA)
     */
    getCotizacionMoneda(moneda: string): Promise<{
        moneda: string;
        cotizacion: number;
    }>;
    /**
     * Crear una subcuenta completa (usuario + perfil + API Key) para un
     * cliente final de tu ERP. La password y api_key se devuelven una sola vez.
     */
    createPartnerSubaccount(data: PartnerSubaccountInput): Promise<PartnerSubaccountResponse>;
    /**
     * Listar los clientes vinculados a tu partner, con plan y consumo mensual.
     */
    listPartnerSubaccounts(): Promise<PartnerClientsResponse>;
    /**
     * Pre-autorizar el CUIT de un cliente para facturación consolidada
     * (el cliente no pasará por la pasarela de pago al registrarse).
     */
    preauthorizeCuit(cuit: string): Promise<PartnerPreauthResponse>;
    /**
     * Consultar la configuración pública de co-branding de un partner
     * (endpoint público — no requiere autenticación).
     */
    getPartnerConfig(partnerId: string): Promise<PartnerPublicConfig>;
}
