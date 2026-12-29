# keycae-cli 💻

[![npm version](https://img.shields.io/npm/v/keycae-cli.svg)](https://www.npmjs.com/package/keycae-cli)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](https://opensource.org/licenses/MIT)

CLI interactiva para configurar, testear y diagnosticar facturación electrónica de **ARCA (ex AFIP)** a través de **KeyCAE.ar**.

## Uso rápido, sin instalar

Necesita Node 18 o más nuevo.

```bash
npx keycae-cli init sk_test_public_sandbox_cuit_20999999999
npx keycae-cli taxpayers 20999999999
```

Esa clave de prueba es pública: no hace falta cuenta y las facturas se simulan. El paquete se llama **`keycae-cli`**, con `-cli`.

## Instalación Global

```bash
npm install -g keycae-cli
```

Con la instalación global, el comando queda como `keycae`.

O compilar localmente:

```bash
npm install && npm run build && npm link
```

## Comandos Disponibles

| Comando | Descripción |
|---------|-------------|
| `keycae init [apiKey]` | Configurar API Key y servidor (`--url`). Sin la clave, la pregunta |
| `keycae taxpayers <cuit>` | Consultar CUIT en padrón ARCA |
| `keycae invoice-emit` | Emitir factura electrónica, con resumen y confirmación; acepta `--pos`, `--cbtes`, `--email` y `--reply-to` |
| `keycae invoices` | Listar facturas recientes |
| `keycae invoice <id>` | Ver detalles de una factura |
| `keycae credentials list` | Listar certificados digitales |
| `keycae credentials create` | Generar RSA keypair + CSR |
| `keycae delegation` | Consultar estado de delegación ARCA |
| `keycae delegation-request` | Solicitar delegación ARCA |
| `keycae billing` | Ver estado del plan y consumo |
| `keycae pos` | Listar puntos de venta habilitados |
| `keycae health` | Health check de la API |

## Ejemplos

### Configuración inicial
```bash
$ keycae init
? API Key de KeyCAE.ar: sk_test_public_sandbox_cuit_20999999999
? Base URL de la API: https://keycae.ar

✅ Configuración guardada en ~/.keycae-cli-config.json
🧪 Modo prueba: las facturas se simulan, no llegan a ARCA.
```

Con una clave de producción (`sk_live_...`) conviene correr `keycae init` sin argumentos y pegarla cuando la pide: lo que se escribe en el comando queda en el historial de la terminal. El archivo de configuración sólo lo puede leer tu usuario.

### Consultar un contribuyente
```bash
$ keycae taxpayers 20999999999
📋 --- Datos Impositivos ---
👤 Razón Social: Empresa de Pruebas S.A.
🆔 CUIT: 20999999999
🏢 Tipo Persona: Juridica
📊 Monotributo Cat: H
⚖️  IVA Inscripto: NO
📌 Estado Fiscal: ACTIVO
```

### Listar facturas
```bash
$ keycae invoices --limit 5
📋 5 factura(s):
  C-0001-00000142  |  CAE: 76142098471253  |  $120000  |  inv_abc123
  C-0001-00000143  |  CAE: 76294018274615  |  $85000   |  inv_xyz789
```

### Emitir una factura

```bash
$ keycae invoice-emit --pos 5
...
📋 --- Revisá antes de emitir ---
📄 Comprobante: C, punto de venta 5
🏢 Emisor: 20999999999
👤 Receptor: 35123456
💰 Monto: 150000,00 pesos
📝 Descripción: Servicios profesionales
🧪 Es una prueba: se simula y no llega a ARCA.
? ¿Emitir? (y/N)
```

Sin `--pos`, muestra los puntos de venta activos del CUIT y pregunta cuál usar. No emite nada hasta que confirmás.

### Emitir y enviar el PDF por correo

```bash
$ keycae invoice-emit --email cliente@correo.com --reply-to facturacion@emisor.com
```

`--email` activa el envío del PDF autorizado. `--reply-to` indica dónde llegará una eventual respuesta del destinatario.

### Ver plan de facturación
```bash
$ keycae billing
💳 --- Plan de Facturación ---
📋 Plan: Developer
📊 Emitidas: 23 / 1000
📈 Consumo: 2.3%
💰 Estado: active
```

## Licencia

MIT
