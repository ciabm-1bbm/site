/* Gera apps-script/MotorV2.gs a partir de motor.js — o mesmo motor roda no
   GitHub Actions (Node) e no sistema do Apps Script.  Uso: node gerar-gs.js   */
const fs = require('fs');
const src = fs.readFileSync(__dirname + '/motor.js', 'utf8');
const regras = JSON.parse(fs.readFileSync(__dirname + '/regras.json', 'utf8'));
const out = `/* ============================================================================
   MOTOR V2 — cruzamentos Mapa × E-193 × Escala Única (GERADO por auditoria/gerar-gs.js)
   NÃO edite aqui: altere auditoria/motor.js no GitHub e gere de novo.
   Isolado numa função para não colidir com os nomes do motor antigo (Código.gs).
   ============================================================================ */
var MotorV2 = (function () {
${src}
  return { auditar: auditar, versao: '${new Date().toISOString().slice(0, 10)}' };
})();
`;
fs.mkdirSync(__dirname + '/apps-script', { recursive: true });
fs.writeFileSync(__dirname + '/apps-script/MotorV2.gs', out);
console.log('apps-script/MotorV2.gs gerado:', out.length, 'bytes');
