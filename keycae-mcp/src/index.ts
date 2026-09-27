#!/usr/bin/env node
/**
 * KeyCAE MCP Server
 *
 * Model Context Protocol server for KeyCAE - Argentine electronic invoicing
 * with ARCA/AFIP. Allows AI agents to emit invoices, manage credentials,
 * and handle delegations directly.
 *
 * Las tools viven en ./definiciones.ts, que es la única fuente de verdad de los
 * schemas y las descripciones. Acá sólo se valida el entorno y se las registra.
 *
 * Usage:
 *   npx keycae-mcp                    # stdio mode (for Claude, Cursor, etc.)
 *   KEYCAE_API_KEY=sk_test_public_sandbox_cuit_20999999999 npx keycae-mcp
 *   KEYCAE_API_KEY=sk_live_xxx npx keycae-mcp
 *
 * Environment:
 *   KEYCAE_API_KEY     - Your KeyCAE API key (required). Use 'sk_test_public_sandbox_cuit_20999999999' for public sandbox.
 *   KEYCAE_API_URL     - API base URL (default: https://keycae.ar)
 */

import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { apiKey, crearServidor } from "./definiciones.js";

if (!apiKey()) {
  console.error("❌ KEYCAE_API_KEY is required. Get one at https://keycae.ar/dashboard or use the public sandbox key: sk_test_public_sandbox_cuit_20999999999");
  process.exit(1);
}

async function main() {
  const server = crearServidor({ name: "keycae", version: "1.4.0" });
  const transport = new StdioServerTransport();
  await server.connect(transport);
  console.error("🚀 KeyCAE MCP Server running (stdio)");
}

main().catch((err) => {
  console.error("Fatal error:", err);
  process.exit(1);
});
