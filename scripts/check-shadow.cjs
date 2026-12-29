// Deteta chamadas t("...") dentro de funções onde `t` é um parâmetro/variável local (sombra o tradutor).
const ts = require("/opt/npm-tools/node_modules/typescript"); const fs = require("fs"); const path = require("path");
const dir = path.join(__dirname, "../src"); let bad = 0;
for (const f of fs.readdirSync(dir).filter((x) => /\.(jsx|js)$/.test(x))) {
  const sf = ts.createSourceFile(f, fs.readFileSync(path.join(dir, f), "utf8"), ts.ScriptTarget.Latest, true, f.endsWith("x") ? ts.ScriptKind.JSX : ts.ScriptKind.JS);
  const declares = (fn) => {
    let found = false;
    const names = (n) => { if (ts.isIdentifier(n)) { if (n.text === "t") found = true; } else if (ts.isObjectBindingPattern(n) || ts.isArrayBindingPattern(n)) n.elements.forEach((e) => { if (!ts.isOmittedExpression(e)) names(e.name); }); };
    fn.parameters.forEach((p) => names(p.name));
    const walk = (n) => { if (n !== fn && ts.isFunctionLike(n)) return; if (ts.isVariableDeclaration(n)) names(n.name); ts.forEachChild(n, walk); };
    if (fn.body) walk(fn.body);
    return found;
  };
  const visit = (n, shadow) => {
    if (ts.isFunctionLike(n) && n.body !== undefined) shadow = shadow || declares(n);
    if (shadow && ts.isCallExpression(n) && ts.isIdentifier(n.expression) && n.expression.text === "t" && n.arguments[0] && ts.isStringLiteralLike(n.arguments[0])) {
      const { line } = sf.getLineAndCharacterOfPosition(n.getStart()); console.log(`${f}:${line + 1}: t(${n.arguments[0].text.slice(0, 40)}) usa um 't' local`); bad++;
    }
    ts.forEachChild(n, (c) => visit(c, shadow));
  };
  visit(sf, false);
}
console.log(bad ? `${bad} problema(s)` : "sem sombras de t"); process.exit(bad ? 1 : 0);
