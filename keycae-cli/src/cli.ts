import { Command } from 'commander';
import fetch from 'node-fetch';
import { randomUUID } from 'node:crypto';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import {
  CLAVE_DE_PRUEBA,
  CUIT_DE_PRUEBA,
  esClaveDePrueba,
  esClaveValida,
  esCuitValido,
  formatearNumero,
  leerComprobantesAsociados,
  leerMonto,
  leerPuntoDeVenta,
  limpiarDocumento,
} from './datos';

const { version } = require('../package.json') as { version: string };

const program = new Command();
const CONFIG_FILE = path.join(os.homedir(), '.keycae-cli-config.json');

// inquirer 9 es un módulo ES: con require() la CLI entera falla en Node 18 y en
// los Node 20 y 22 que todavía no lo permiten. Con import() anda en todos.
async function preguntar(preguntas: any[]): Promise<any> {
  const { default: inquirer } = await import('inquirer');
  return inquirer.prompt(preguntas);
}

interface CliConfig {
  apiKey: string;
  baseUrl: string;
}

function loadConfig(): CliConfig {
  if (fs.existsSync(CONFIG_FILE)) {
    try {
      return JSON.parse(fs.readFileSync(CONFIG_FILE, 'utf-8'));
    } catch (e) {}
  }
  return {
    apiKey: '',
    baseUrl: 'https://keycae.ar',
  };
}

function saveConfig(config: CliConfig) {
  // La API Key permite emitir: sólo la lee el usuario dueño del archivo. `mode`
  // vale al crearlo; chmod corrige el que dejó una versión anterior.
  fs.writeFileSync(CONFIG_FILE, JSON.stringify(config, null, 2), { encoding: 'utf-8', mode: 0o600 });
  fs.chmodSync(CONFIG_FILE, 0o600);
}

async function apiRequest(method: string, path: string, body?: any, idempotencyKey?: string): Promise<any> {
  const config = loadConfig();
  if (!config.apiKey) {
    console.error('❌ API Key no configurada. Ejecutá primero `npx keycae-cli init`.');
    process.exit(1);
  }

  const headers: Record<string, string> = {
    'Authorization': `Bearer ${config.apiKey}`,
    'Content-Type': 'application/json',
  };

  if (idempotencyKey) {
    headers['Idempotency-Key'] = idempotencyKey;
  }

  const res = await fetch(`${config.baseUrl}${path}`, {
    method,
    headers,
    body: body ? JSON.stringify(body) : undefined,
  });

  if (!res.ok) {
    let errorData: any;
    try {
      errorData = await res.json();
    } catch {
      throw new Error(`HTTP ${res.status}: ${res.statusText}`);
    }
    const msg = errorData?.error?.message || JSON.stringify(errorData);
    const hint = errorData?.error?.ai_action_hint || '';
    throw new Error(`${msg}${hint ? `\n💡 Hint: ${hint}` : ''}`);
  }

  return res.json();
}

program
  .name('keycae')
  .description('KeyCAE.ar — CLI para facturación electrónica ARCA (ex AFIP)')
  .version(version);

// ── INIT ────────────────────────────────────────────────────────────
program
  .command('init [apiKey]')
  .description('Configurar la conexión con KeyCAE.ar')
  .option('--url <url>', 'Base URL de la API')
  .action(async (apiKeyArg: string | undefined, options: { url?: string }) => {
    const config = loadConfig();
    let apiKey = apiKeyArg;
    let baseUrl = options.url || config.baseUrl || 'https://keycae.ar';

    if (!apiKey) {
      const answers = await preguntar([
        {
          type: 'input',
          name: 'apiKey',
          message: 'API Key de KeyCAE.ar:',
          default: esClaveValida(config.apiKey) ? config.apiKey : CLAVE_DE_PRUEBA,
        },
        {
          type: 'input',
          name: 'baseUrl',
          message: 'Base URL de la API:',
          default: baseUrl,
        },
      ]);
      apiKey = answers.apiKey as string;
      baseUrl = answers.baseUrl;
    }

    apiKey = apiKey.trim();
    if (!esClaveValida(apiKey)) {
      console.error(`❌ Esa API Key no es válida: empieza con sk_live_ o sk_test_. Para probar sin cuenta: ${CLAVE_DE_PRUEBA}`);
      process.exitCode = 1;
      return;
    }
    saveConfig({ apiKey, baseUrl: baseUrl.trim().replace(/\/+$/, '') });
    console.log('\n✅ Configuración guardada en ~/.keycae-cli-config.json');
    console.log(esClaveDePrueba(apiKey)
      ? '🧪 Modo prueba: las facturas se simulan, no llegan a ARCA.'
      : '⚠️  Modo producción: las facturas que emitas son reales.');
  });

// ── TAXPAYERS ───────────────────────────────────────────────────────
program
  .command('taxpayers <cuit>')
  .description('Consultar un CUIT en el padrón de ARCA')
  .action(async (cuit: string) => {
    console.log(`🔍 Consultando CUIT ${cuit}...`);
    try {
      const data = await apiRequest('GET', `/v1/taxpayers/${cuit}`);
      console.log('\n📋 --- Datos Impositivos ---');
      console.log(`👤 Razón Social: ${data.nombre}`);
      console.log(`🆔 CUIT: ${data.cuit}`);
      console.log(`🏢 Tipo Persona: ${data.tipo_persona}`);
      console.log(`📊 Monotributo Cat: ${data.categoria_monotributo || 'No Monotributista'}`);
      console.log(`⚖️  IVA Inscripto: ${data.es_iva_inscripto ? 'SÍ' : 'NO'}`);
      console.log(`📊 Condición IVA: ${data.condicion_iva || 'N/A'}`);
      if (data.domicilio_fiscal) {
        const dom = data.domicilio_fiscal;
        const dir = [dom.direccion, dom.localidad, dom.provincia].filter(Boolean).join(', ');
        console.log(`🏠 Domicilio Fiscal: ${dir || 'N/A'} (CP: ${dom.cod_postal || 'N/A'})`);
      }
      console.log(`📌 Estado Fiscal: ${data.estado}`);
      console.log('----------------------------\n');
    } catch (error: any) {
      console.error(`❌ Error: ${error.message}`);
    }
  });

// ── INVOICE EMIT ────────────────────────────────────────────────────
/** Puntos de venta activos del CUIT. Si no se pueden consultar, se pregunta igual. */
async function puntosDeVentaActivos(): Promise<number[]> {
  try {
    const data = await apiRequest('GET', '/v1/pos');
    return (data as any[]).filter((p) => p.status === 'activo').map((p) => Number(p.number));
  } catch {
    return [];
  }
}

program
  .command('invoice-emit')
  .description('Emitir factura electrónica (muestra un resumen y pide confirmación)')
  .option('--pos <numero>', 'Punto de venta (si no se indica, lo pregunta)')
  .option('--cbtes <comprobantes>', 'Comprobantes asociados (formato: TIPO-POS-NUMERO, separados por comas, ej: C-1-421)')
  .option('--email <correo>', 'Enviar automáticamente el PDF a este correo')
  .option('--reply-to <correo>', 'Correo que recibirá la respuesta del destinatario')
  .action(async (options) => {
    const config = loadConfig();
    if (!config.apiKey) {
      console.error('❌ API Key no configurada. Ejecutá primero `npx keycae-cli init`.');
      process.exitCode = 1;
      return;
    }

    let puntoDeVenta: number | undefined;
    if (options.pos !== undefined) {
      puntoDeVenta = leerPuntoDeVenta(options.pos);
      if (!puntoDeVenta) {
        console.error('❌ --pos tiene que ser un número del 1 al 9998.');
        process.exitCode = 1;
        return;
      }
    }

    // Los datos de ejemplo se proponen sólo con la clave de prueba: con una de
    // producción, un Enter de más emitiría una factura real con datos inventados.
    const enPrueba = esClaveDePrueba(config.apiKey);
    const ejemplo = (valor: string) => (enPrueba ? { default: valor } : {});

    if (!puntoDeVenta) {
      const activos = await puntosDeVentaActivos();
      if (activos.length) console.log(`📍 Puntos de venta activos: ${activos.join(', ')}`);
      const respuesta = await preguntar([
        {
          type: 'input',
          name: 'pos',
          message: 'Punto de venta:',
          ...(activos.length === 1 ? { default: String(activos[0]) } : {}),
          validate: (val: string) => leerPuntoDeVenta(val) ? true : 'Tiene que ser un número del 1 al 9998.',
        },
      ]);
      puntoDeVenta = leerPuntoDeVenta(respuesta.pos)!;
    }

    const answers = await preguntar([
      {
        type: 'input',
        name: 'cuitEmisor',
        message: 'CUIT Emisor (el de tu cuenta):',
        ...ejemplo(CUIT_DE_PRUEBA),
        validate: (val: string) => esCuitValido(limpiarDocumento(val)) ? true : 'Ese CUIT no es válido: revisá los 11 dígitos.',
      },
      {
        type: 'input',
        name: 'cuitReceptor',
        message: 'DNI/CUIT Receptor:',
        ...ejemplo('35123456'),
        validate: (val: string) => limpiarDocumento(val) ? true : 'Ingresá el DNI o CUIT de quien recibe la factura.',
      },
      {
        type: 'list',
        name: 'tipo',
        message: 'Tipo de comprobante:',
        choices: [
          { name: 'C — Factura C (Monotributo/Exento)', value: 'C' },
          { name: 'A — Factura A (RI → RI)', value: 'A' },
          { name: 'B — Factura B (RI → CF)', value: 'B' },
          { name: 'M — Factura M', value: 'M' },
          { name: 'E — Factura E (Exportación)', value: 'E' },
          { name: 'NCA — Nota de Crédito A', value: 'NCA' },
          { name: 'NCB — Nota de Crédito B', value: 'NCB' },
          { name: 'NCC — Nota de Crédito C', value: 'NCC' },
          { name: 'NCE — Nota de Crédito E', value: 'NCE' },
          { name: 'NCM — Nota de Crédito M', value: 'NCM' },
          { name: 'NDA — Nota de Débito A', value: 'NDA' },
          { name: 'NDB — Nota de Débito B', value: 'NDB' },
          { name: 'NDC — Nota de Débito C', value: 'NDC' },
          { name: 'NDE — Nota de Débito E', value: 'NDE' },
          { name: 'NDM — Nota de Débito M', value: 'NDM' },
        ],
      },
      {
        type: 'input',
        name: 'precio',
        message: 'Monto en pesos (sin separador de miles):',
        ...ejemplo('150000'),
        validate: (val: string) => leerMonto(val) ? true : 'Escribí el monto sin separador de miles, por ejemplo 150000 o 1500,50.',
      },
      {
        type: 'input',
        name: 'descripcion',
        message: 'Descripción:',
        ...ejemplo('Servicios profesionales'),
        validate: (val: string) => val.trim() ? true : 'Ingresá una descripción.',
      },
    ]);
    const cuitEmisor = limpiarDocumento(answers.cuitEmisor);
    const docReceptor = limpiarDocumento(answers.cuitReceptor);
    const monto = leerMonto(answers.precio)!;

    const isNote = ['NCA', 'NCB', 'NCC', 'NCE', 'NCM', 'NDA', 'NDB', 'NDC', 'NDE', 'NDM'].includes(answers.tipo);
    let cbtesFlag = options.cbtes;

    if (isNote && !cbtesFlag) {
      const answersNote = await preguntar([
        {
          type: 'input',
          name: 'cbtesInput',
          message: 'Comprobantes asociados (requerido para NC/ND, formato: TIPO-POS-NUMERO, ej: C-1-1234):',
          validate: (val: string) => leerComprobantesAsociados(val) ? true : 'Usá el formato TIPO-POS-NUMERO, por ejemplo C-1-1234.',
        }
      ]);
      cbtesFlag = answersNote.cbtesInput;
    }

    const cbtes_asociados = cbtesFlag ? leerComprobantesAsociados(cbtesFlag) : undefined;
    if (cbtesFlag && !cbtes_asociados) {
      console.error('❌ --cbtes tiene que tener el formato TIPO-POS-NUMERO, por ejemplo C-1-421. No se emitió nada.');
      process.exitCode = 1;
      return;
    }

    console.log('\n📋 --- Revisá antes de emitir ---');
    console.log(`📄 Comprobante: ${answers.tipo}, punto de venta ${puntoDeVenta}`);
    console.log(`🏢 Emisor: ${cuitEmisor}`);
    console.log(`👤 Receptor: ${docReceptor}`);
    console.log(`💰 Monto: ${monto.toFixed(2).replace('.', ',')} pesos`);
    console.log(`📝 Descripción: ${answers.descripcion}`);
    if (cbtes_asociados) {
      console.log(`🔗 Asociados: ${cbtes_asociados.map((c) => formatearNumero(c.tipo, c.punto_de_venta, c.numero)).join(', ')}`);
    }
    if (options.email) console.log(`✉️  El PDF se envía a: ${options.email}`);
    console.log(enPrueba
      ? '🧪 Es una prueba: se simula y no llega a ARCA.'
      : '⚠️  Es un comprobante real de ARCA: no se borra, sólo se anula con una nota de crédito.');
    const { confirmar } = await preguntar([
      { type: 'confirm', name: 'confirmar', message: '¿Emitir?', default: false },
    ]);
    if (!confirmar) {
      console.log('No se emitió nada.');
      return;
    }

    console.log('🚀 Emitiendo factura...');
    try {
      const data = await apiRequest('POST', '/v1/invoices', {
        cuit_emisor: cuitEmisor,
        punto_de_venta: puntoDeVenta,
        tipo_comprobante: answers.tipo,
        receptor: { 
          tipo_doc: docReceptor.length === 11 ? 'CUIT' : 'DNI', 
          nro_doc: docReceptor 
        },
        conceptos: [{ descripcion: answers.descripcion, precio: monto }],
        ...(cbtes_asociados ? { cbtes_asociados } : {}),
        ...(options.email ? {
          email: options.email,
          enviar_email: true,
          ...(options.replyTo ? { email_respuesta: options.replyTo } : {})
        } : {})
      }, randomUUID()); // Obligatorio en producción: sin este header la emisión falla con 400

      // 202: ARCA no respondió y KeyCAE la dejó en cola. Todavía no hay número ni CAE.
      if (!data.cae) {
        console.log('\n⏳ La factura quedó en cola: KeyCAE la autoriza sola cuando ARCA responda.');
        console.log('   No la emitas de nuevo: saldría dos veces. Mirala después con `npx keycae-cli invoices`.\n');
        return;
      }

      console.log('\n✅ --- COMPROBANTE AUTORIZADO ---');
      console.log(`📄 Nro: ${formatearNumero(answers.tipo, puntoDeVenta, data.numero_factura)}`);
      console.log(`🔐 CAE: ${data.cae}`);
      console.log(`📅 Vencimiento: ${data.cae_vencimiento}`);
      console.log(`🔗 PDF: ${data.url_pdf}`);
      console.log(`🔍 QR: ${data.url_qr}`);
      console.log('----------------------------------\n');
    } catch (error: any) {
      console.error(`❌ Error: ${error.message}`);
    }
  });

// ── INVOICES LIST ───────────────────────────────────────────────────
program
  .command('invoices')
  .description('Listar facturas recientes')
  .option('-l, --limit <n>', 'Cantidad de facturas', '10')
  .option('-o, --offset <n>', 'Offset para paginación', '0')
  .action(async (opts) => {
    console.log('📄 Listando facturas...');
    try {
      const data = await apiRequest('GET', `/v1/invoices?limit=${opts.limit}&offset=${opts.offset}`);
      const invoices = data.invoices || data;
      if (!invoices.length) {
        console.log('No hay facturas.');
        return;
      }
      console.log(`\n📋 ${invoices.length} factura(s):\n`);
      for (const inv of invoices) {
        console.log(`  ${inv.tipo_comprobante}-${String(inv.punto_de_venta).padStart(4, '0')}-${String(inv.numero_factura).padStart(8, '0')}  |  CAE: ${inv.cae}  |  $${inv.total}  |  ${inv.id}`);
      }
      console.log();
    } catch (error: any) {
      console.error(`❌ Error: ${error.message}`);
    }
  });

// ── INVOICE GET ─────────────────────────────────────────────────────
program
  .command('invoice <id>')
  .description('Ver detalles de una factura por ID')
  .action(async (id: string) => {
    try {
      const data = await apiRequest('GET', `/v1/invoices/${id}`);
      console.log('\n📋 --- Detalle de Factura ---');
      console.log(JSON.stringify(data, null, 2));
      console.log('-----------------------------\n');
    } catch (error: any) {
      console.error(`❌ Error: ${error.message}`);
    }
  });

// ── CREDENTIALS ─────────────────────────────────────────────────────
const credsCmd = program
  .command('credentials')
  .description('Gestionar credenciales digitales (KMS)');

credsCmd
  .command('list')
  .description('Listar credenciales registradas')
  .action(async () => {
    try {
      const data = await apiRequest('GET', '/v1/credentials');
      if (!data.length) {
        console.log('No hay credenciales registradas.');
        return;
      }
      console.log(`\n🔑 ${data.length} credencial(es):\n`);
      for (const c of data) {
        console.log(`  ${c.id}  |  ${c.cuit}  |  ${c.organization}  |  ${c.status}`);
      }
      console.log();
    } catch (error: any) {
      console.error(`❌ Error: ${error.message}`);
    }
  });

credsCmd
  .command('create')
  .description('Generar nuevo par de claves RSA + CSR')
  .action(async () => {
    const answers = await preguntar([
      { type: 'input', name: 'cuit', message: 'CUIT (11 dígitos):' },
      { type: 'input', name: 'organization', message: 'Organización:' },
    ]);
    try {
      const data = await apiRequest('POST', '/v1/credentials', answers);
      console.log('\n✅ Credencial creada');
      console.log(`ID: ${data.id}`);
      if (data.csr) console.log(`CSR:\n${data.csr}`);
      console.log();
    } catch (error: any) {
      console.error(`❌ Error: ${error.message}`);
    }
  });

// ── DELEGATION ──────────────────────────────────────────────────────
program
  .command('delegation')
  .description('Consultar estado de delegación ARCA')
  .action(async () => {
    try {
      const data = await apiRequest('GET', '/v1/delegations/status');
      console.log('\n📋 --- Estado de Delegación ---');
      console.log(`📌 Estado: ${data.status}`);
      console.log(`🆔 CUIT: ${data.cuit}`);
      console.log(`🏢 Org: ${data.organization}`);
      console.log(`👤 Representante: ${data.representativeCuit} (${data.representativeOrg})`);
      console.log('-------------------------------\n');
    } catch (error: any) {
      console.error(`❌ Error: ${error.message}`);
    }
  });

// ── DELEGATION REQUEST ──────────────────────────────────────────────
program
  .command('delegation-request')
  .description('Solicitar delegación ARCA para facturación electrónica')
  .action(async () => {
    const answers = await preguntar([
      { type: 'input', name: 'cuit', message: 'CUIT (11 dígitos):' },
      { type: 'input', name: 'organization', message: 'Organización:' },
    ]);
    try {
      const data = await apiRequest('POST', '/v1/delegations', answers);
      console.log(`\n✅ Delegación solicitada. Estado: ${data.status}`);
      console.log(`ID: ${data.delegation_id || data.id}\n`);
    } catch (error: any) {
      console.error(`❌ Error: ${error.message}`);
    }
  });

// ── BILLING ─────────────────────────────────────────────────────────
program
  .command('billing')
  .description('Consultar estado del plan y consumo')
  .action(async () => {
    try {
      const data = await apiRequest('GET', '/v1/billing/status');
      console.log('\n💳 --- Plan de Facturación ---');
      console.log(`📋 Plan: ${data.plan}`);
      console.log(`📊 Emitidas: ${data.invoicesEmitted} / ${data.monthlyLimit}`);
      console.log(`📈 Consumo: ${data.percentageConsumed}%`);
      console.log(`💰 Estado: ${data.status}`);
      console.log('-------------------------------\n');
    } catch (error: any) {
      console.error(`❌ Error: ${error.message}`);
    }
  });

// ── POS (Puntos de Venta) ──────────────────────────────────────────
program
  .command('pos')
  .description('Listar puntos de venta habilitados')
  .action(async () => {
    try {
      const data = await apiRequest('GET', '/v1/pos');
      if (!data.length) {
        console.log('No hay puntos de venta configurados.');
        return;
      }
      console.log(`\n📍 ${data.length} punto(s) de venta:\n`);
      for (const p of data) {
        console.log(`  #${p.number}  |  ${p.type}  |  ${p.status}`);
      }
      console.log();
    } catch (error: any) {
      console.error(`❌ Error: ${error.message}`);
    }
  });

// ── HEALTH ──────────────────────────────────────────────────────────
program
  .command('health')
  .description('Health check de la API')
  .action(async () => {
    const config = loadConfig();
    try {
      const res = await fetch(`${config.baseUrl}/health`, { signal: AbortSignal.timeout(5000) });
      const data = await res.json();
      console.log(`\n✅ API Status: ${JSON.stringify(data)}\n`);
    } catch (error: any) {
      console.error(`❌ API no disponible: ${error.message}`);
    }
  });

program.parse(process.argv);
