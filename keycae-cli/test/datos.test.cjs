// Corre con `npm test` (compila y usa el corredor de pruebas que trae Node).
const { test } = require('node:test');
const assert = require('node:assert/strict');
const d = require('../dist/datos.js');

test('distingue la clave de prueba de la de producción', () => {
  assert.equal(d.esClaveDePrueba(d.CLAVE_DE_PRUEBA), true);
  assert.equal(d.esClaveDePrueba('sk_live_abcd1234'), false);
  for (const buena of [d.CLAVE_DE_PRUEBA, 'sk_live_abcd1234', 'sk_partner_live_erp_abcd1234']) assert.equal(d.esClaveValida(buena), true, buena);
  for (const mala of ['', 'sk_test_...', 'hola', 'sk_live_']) assert.equal(d.esClaveValida(mala), false, mala);
});

test('valida el CUIT y acepta el de prueba', () => {
  assert.equal(d.esCuitValido('20999999999'), true);
  assert.equal(d.esCuitValido('30500010912'), true); // Banco Nación
  for (const malo of ['', '30500010913', '3050001091', '20-99999999-9']) assert.equal(d.esCuitValido(malo), false, malo);
  assert.equal(d.limpiarDocumento('30-50001091-2'), '30500010912');
});

test('el punto de venta va del 1 al 9998', () => {
  assert.equal(d.leerPuntoDeVenta('5'), 5);
  assert.equal(d.leerPuntoDeVenta('0010'), 10);
  for (const malo of ['', '0', '9999', '-1', '1.5', 'uno']) assert.equal(d.leerPuntoDeVenta(malo), undefined, malo);
});

test('el monto no adivina los separadores de miles', () => {
  assert.equal(d.leerMonto('150000'), 150000);
  assert.equal(d.leerMonto('1500,50'), 1500.5);
  assert.equal(d.leerMonto('1500.5'), 1500.5);
  for (const malo of ['', '0', '1.500', '1.500,50', '-3', 'mil']) assert.equal(d.leerMonto(malo), undefined, malo);
});

test('los comprobantes asociados mal escritos se rechazan en vez de completarse', () => {
  assert.deepEqual(d.leerComprobantesAsociados('C-5-421, c-1-7'), [
    { tipo: 'C', punto_de_venta: 5, numero: 421 },
    { tipo: 'C', punto_de_venta: 1, numero: 7 },
  ]);
  for (const malo of ['', 'C', 'C-421', 'C-0-421', 'C-1-0', 'C-1-421,']) assert.equal(d.leerComprobantesAsociados(malo), undefined, malo);
});

test('el número muestra el punto de venta usado', () => {
  assert.equal(d.formatearNumero('C', 5, 421), 'C-0005-00000421');
});
