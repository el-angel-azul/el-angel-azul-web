// El rosa de la marca tiene que leerse: acento sobre blanco y texto blanco sobre botones rosa, ambos >= 4,5:1 (WCAG AA).
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const raiz = path.join(__dirname, "..");
const styles = fs.readFileSync(path.join(raiz, "assets/css/styles.css"), "utf8");

function luminancia(hex) {
  const corto = hex.length === 4;
  const canales = [0, 1, 2].map((i) => parseInt(corto ? hex[1 + i].repeat(2) : hex.slice(1 + i * 2, 3 + i * 2), 16) / 255);
  const [r, g, b] = canales.map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
function contraste(a, b) {
  const [claro, oscuro] = [luminancia(a), luminancia(b)].sort((x, y) => y - x);
  return (claro + 0.05) / (oscuro + 0.05);
}
function variable(nombre) {
  const valor = styles.match(new RegExp(`--${nombre}:\\s*(#[0-9a-f]{3,6})\\s*;`, "i"))?.[1];
  assert.ok(valor, `falta --${nombre} en styles.css`);
  return valor.toLowerCase();
}

test("la cuenta de contraste coincide con los valores de referencia de WCAG", () => {
  assert.equal(contraste("#000000", "#ffffff").toFixed(0), "21");
  assert.equal(contraste("#0d69a1", "#fff").toFixed(2), "5.91");
});

test("el acento de la marca se lee sobre blanco y sobre el fondo de la web", () => {
  const acento = variable("color-accent");
  assert.ok(contraste(acento, "#ffffff") >= 4.5, `acento ${acento} sobre blanco: ${contraste(acento, "#ffffff").toFixed(2)}:1`);
  const fondo = variable("color-background");
  assert.ok(contraste(acento, fondo) >= 4.5, `acento ${acento} sobre ${fondo}: ${contraste(acento, fondo).toFixed(2)}:1`);
});

test("todo bloque con fondo rosa de marca usa un texto que pasa 4,5:1", () => {
  const acento = variable("color-accent");
  const fondoRosa = new RegExp(`background(?:-color)?:\\s*(?:var\\(--color-accent\\)|${acento})\\s*;`, "i");
  const bloques = styles.split("}").filter((bloque) => fondoRosa.test(bloque));
  assert.ok(bloques.length >= 5, "se esperaban los botones rosa de Estudiantil, Turismo y 404");
  for (const bloque of bloques) {
    const texto = bloque.match(/(?:^|[;{\s])color:\s*(#[0-9a-f]{3,6})\s*;/i)?.[1];
    if (!texto) continue; // hereda; los botones rosa declaran su color
    const selector = bloque.split("{")[0].trim().split("\n").pop();
    assert.ok(contraste(texto, acento) >= 4.5, `${selector}: ${texto} sobre ${acento} da ${contraste(texto, acento).toFixed(2)}:1`);
  }
});

test("no queda el rosa viejo en el árbol (hex ni rgba)", () => {
  // El patrón se arma por partes para que este archivo no se encuentre a sí mismo.
  const viejo = new RegExp(["#" + "eb3e8f", "235,\\s*62,\\s*143"].join("|"), "i");
  const extensiones = new Set([".css", ".js", ".html", ".svg", ".md", ".json"]);
  // assets/source guarda los logos originales del diseño y no se publica (ver server.js).
  const excluidos = new Set([".git", "node_modules", path.join("assets", "source")]);
  // La landing de campaña conserva el rosa del rebranding aprobado por el dueño.
  // Se usa solo sobre azul oscuro/texto oscuro y tiene su prueba de contraste abajo.
  excluidos.add(path.join('assets','campana-vsl','campana.css'));
  const hallados = [];
  (function recorrer(dir) {
    for (const entrada of fs.readdirSync(path.join(raiz, dir), { withFileTypes: true })) {
      const relativo = path.join(dir, entrada.name);
      if (excluidos.has(relativo) || entrada.isSymbolicLink()) continue;
      if (entrada.isDirectory()) recorrer(relativo);
      else if (extensiones.has(path.extname(entrada.name)) && viejo.test(fs.readFileSync(path.join(raiz, relativo), "utf8"))) hallados.push(relativo);
    }
  })("");
  assert.deepEqual(hallados, []);
});

 test("la campaña mantiene contraste con su rosa aprobado y tipografía grande",()=>{
  const css=fs.readFileSync(path.join(raiz,'assets/campana-vsl/campana.css'),'utf8');
  const pink=css.match(/--pink:(#[0-9a-f]{6})/i)?.[1];
  const background=css.match(/\.hero\{background:(#[0-9a-f]{6})/i)?.[1];
  assert.ok(pink&&background);
  assert.ok(contraste(pink,background)>=3);
  assert.ok(contraste(pink,'#031a3a')>=4.5);
  assert.match(css,/h1\{color:#fff\}h1 \.title-accent\{color:var\(--pink\)\}/);
 });
