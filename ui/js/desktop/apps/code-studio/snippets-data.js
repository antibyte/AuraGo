// Pieces of code with places to fill in, by language: [label, text] or [label, text, where].
//
// Text: a tab is one step of indentation, ${name} a place to fill in, ${} an empty one. Places with the same name are filled in
// together. The last place is where the caret ends.
// Where: without it at the beginning of a statement, 'inside' also in the middle of one, 'rule' and 'value' in a style sheet
// around and in the braces.
//
// What CodeMirror brings itself for Go, JavaScript and Python (if, for, func, class ...) is not repeated here.
(function (root, factory) {
    const data = factory();
    if (typeof module === 'object' && module.exports) module.exports = data;
    else root.CodeStudioSnippets = data;
})(typeof self !== 'undefined' ? self : this, function () {
    const go = [
        ['iferr', 'if err != nil {\n\treturn ${err}\n}'],
        ['ifwrap', 'if err != nil {\n\treturn fmt.Errorf("${context}: %w", err)\n}'],
        ['ifok', 'if ${value}, ok := ${items}[${key}]; ok {\n\t${}\n}'],
        ['main', 'package main\n\nfunc main() {\n\t${}\n}'],
        ['struct', 'type ${Name} struct {\n\t${}\n}'],
        ['interface', 'type ${Name} interface {\n\t${}\n}'],
        ['gofunc', 'go func() {\n\t${}\n}()'],
        ['deferfunc', 'defer func() {\n\t${}\n}()'],
        ['handler', 'func ${handle}(w http.ResponseWriter, r *http.Request) {\n\t${}\n}'],
        ['test', 'func Test${Name}(t *testing.T) {\n\t${}\n}'],
        ['tabletest', 'func Test${Name}(t *testing.T) {\n\ttests := []struct {\n\t\tname string\n\t\t${in}   string\n\t\twant string\n\t}{\n\t\t{"${case}", "${}", "${}"},\n\t}\n\tfor _, tt := range tests {\n\t\tt.Run(tt.name, func(t *testing.T) {\n\t\t\tif got := ${call}(tt.${in}); got != tt.want {\n\t\t\t\tt.Errorf("got %q, want %q", got, tt.want)\n\t\t\t}\n\t\t})\n\t}\n}'],
        ['benchmark', 'func Benchmark${Name}(b *testing.B) {\n\tfor b.Loop() {\n\t\t${}\n\t}\n}']
    ];

    const javascript = [
        ['log', 'console.log(${value});'],
        ['arrow', '(${params}) => {\n\t${}\n}', 'inside'],
        ['constfn', 'const ${name} = (${params}) => {\n\t${}\n};'],
        ['asyncfn', 'async function ${name}(${params}) {\n\t${}\n}'],
        ['switch', 'switch (${value}) {\n\tcase ${match}:\n\t\t${}\n\t\tbreak;\n\tdefault:\n}'],
        ['foreach', '${items}.forEach(${item} => {\n\t${}\n});'],
        ['forin', 'for (const [${key}, ${value}] of Object.entries(${object})) {\n\t${}\n}'],
        ['fetchjson', 'const ${response} = await fetch(${url});\nif (!${response}.ok) throw new Error(\'HTTP \' + ${response}.status);\nconst ${data} = await ${response}.json();\n${}'],
        ['promise', 'new Promise((resolve, reject) => {\n\t${}\n})', 'inside'],
        ['timeout', 'setTimeout(() => {\n\t${}\n}, ${ms});'],
        ['listen', "${element}.addEventListener('${click}', ${event} => {\n\t${}\n});"],
        ['exportfn', 'export function ${name}(${params}) {\n\t${}\n}'],
        ['test', "test('${name}', () => {\n\t${}\n});"]
    ];

    const typescript = [
        ['typedfn', 'function ${name}(${param}: ${string}): ${void} {\n\t${}\n}'],
        ['typeguard', "function is${Name}(value: unknown): value is ${Name} {\n\treturn ${typeof value === 'string'};\n}"]
    ];

    const jsx = [
        ['component', 'export function ${Name}({ ${props} }) {\n\treturn (\n\t\t<${div}>\n\t\t\t${}\n\t\t</${div}>\n\t);\n}'],
        ['usestate', 'const [${value}, set${Value}] = useState(${initial});'],
        ['useeffect', 'useEffect(() => {\n\t${}\n}, [${deps}]);'],
        ['maplist', '{${items}.map(${item} => (\n\t<${li} key={${item}.${id}}>${}</${li}>\n))}', 'inside']
    ];

    const python = [
        ['main', 'def main():\n\t${pass}\n\n\nif __name__ == "__main__":\n\tmain()\n'],
        ['asyncdef', 'async def ${name}(${params}):\n\t${}'],
        ['method', 'def ${name}(self, ${params}):\n\t${}'],
        ['dataclass', '@dataclass\nclass ${Name}:\n\t${field}: ${str}\n'],
        ['property', '@property\ndef ${name}(self):\n\treturn self._${name}'],
        ['withopen', 'with open(${path}, encoding="utf-8") as ${file}:\n\t${}'],
        ['forenumerate', 'for ${index}, ${item} in enumerate(${items}):\n\t${}'],
        ['foritems', 'for ${key}, ${value} in ${mapping}.items():\n\t${}'],
        ['match', 'match ${value}:\n\tcase ${pattern}:\n\t\t${}\n\tcase _:\n\t\t${}'],
        ['tryfinally', 'try:\n\t${}\nfinally:\n\t${}'],
        ['listcomp', '[${item} for ${item} in ${items}]', 'inside'],
        ['dictcomp', '{${key}: ${value} for ${key}, ${value} in ${items}}', 'inside'],
        ['lambda', 'lambda ${x}: ${}', 'inside'],
        ['test', 'def test_${name}():\n\tassert ${}']
    ];

    const c = [
        ['main', 'int main() {\n\t${}\n\treturn 0;\n}'],
        ['mainargs', 'int main(int argc, char *argv[]) {\n\t${}\n\treturn 0;\n}'],
        ['include', '#include <${stdio.h}>'],
        ['guard', '#ifndef ${NAME_H}\n#define ${NAME_H}\n\n${}\n\n#endif'],
        ['function', '${void} ${name}(${params}) {\n\t${}\n}'],
        ['if', 'if (${condition}) {\n\t${}\n}'],
        ['ifelse', 'if (${condition}) {\n\t${}\n} else {\n\t${}\n}'],
        ['for', 'for (int ${i} = 0; ${i} < ${count}; ++${i}) {\n\t${}\n}'],
        ['while', 'while (${condition}) {\n\t${}\n}'],
        ['dowhile', 'do {\n\t${}\n} while (${condition});'],
        ['switch', 'switch (${value}) {\n\tcase ${match}:\n\t\t${}\n\t\tbreak;\n\tdefault:\n\t\tbreak;\n}'],
        ['struct', 'struct ${Name} {\n\t${}\n};'],
        ['enum', 'enum ${Name} {\n\t${}\n};'],
        ['typedef', 'typedef struct {\n\t${}\n} ${Name};'],
        ['printf', 'printf("${%d}\\n", ${value});']
    ];

    const cpp = [
        ['class', 'class ${Name} {\npublic:\n\t${Name}();\n\t${}\n\nprivate:\n};'],
        ['foreach', 'for (const auto& ${item} : ${items}) {\n\t${}\n}'],
        ['namespace', 'namespace ${name} {\n\n${}\n\n}  // namespace ${name}'],
        ['template', 'template <typename ${T}>\n${}'],
        ['trycatch', 'try {\n\t${}\n} catch (const std::exception& ${error}) {\n\t${}\n}'],
        ['cout', 'std::cout << ${value} << \'\\n\';'],
        ['lambda', '[${&}](${params}) {\n\t${}\n}', 'inside'],
        ['unique', 'std::make_unique<${Type}>(${args})', 'inside'],
        ['sketch', 'void setup() {\n\t${}\n}\n\nvoid loop() {\n\t${}\n}']
    ];

    const html = [
        ['html', '<!doctype html>\n<html lang="${en}">\n<head>\n\t<meta charset="utf-8">\n\t<meta name="viewport" content="width=device-width, initial-scale=1">\n\t<title>${Title}</title>\n</head>\n<body>\n\t${}\n</body>\n</html>'],
        ['stylesheet', '<link rel="stylesheet" href="${style.css}">'],
        ['module', '<script type="module" src="${main.js}"></script>'],
        ['image', '<img src="${picture.webp}" alt="${}" width="${640}" height="${360}" loading="lazy">'],
        ['picture', '<picture>\n\t<source srcset="${wide.webp}" media="(min-width: ${800}px)">\n\t<img src="${narrow.webp}" alt="${}">\n</picture>'],
        ['form', '<form method="${post}" action="${/}">\n\t${}\n\t<button type="submit">${Send}</button>\n</form>'],
        ['field', '<label for="${name}">${Label}</label>\n<input id="${name}" name="${name}" type="${text}">'],
        ['list', '<ul>\n\t<li>${}</li>\n\t<li>${}</li>\n</ul>'],
        ['table', '<table>\n\t<thead>\n\t\t<tr><th scope="col">${}</th></tr>\n\t</thead>\n\t<tbody>\n\t\t<tr><td>${}</td></tr>\n\t</tbody>\n</table>'],
        ['details', '<details>\n\t<summary>${Title}</summary>\n\t${}\n</details>'],
        ['dialog', '<dialog id="${dialog}">\n\t${}\n\t<form method="dialog"><button>${Close}</button></form>\n</dialog>'],
        ['video', '<video src="${film.mp4}" controls preload="metadata"></video>']
    ];

    const css = [
        ['root', ':root {\n\t--${name}: ${};\n}', 'rule'],
        ['media', '@media (max-width: ${600px}) {\n\t${}\n}', 'rule'],
        ['reducedmotion', '@media (prefers-reduced-motion: reduce) {\n\t${}\n}', 'rule'],
        ['darkmode', '@media (prefers-color-scheme: dark) {\n\t${}\n}', 'rule'],
        ['container', '@container (min-width: ${400px}) {\n\t${}\n}', 'rule'],
        ['supports', '@supports (${display}: ${grid}) {\n\t${}\n}', 'rule'],
        ['keyframes', '@keyframes ${name} {\n\tfrom { ${opacity: 0}; }\n\tto { ${opacity: 1}; }\n}', 'rule'],
        ['fontface', '@font-face {\n\tfont-family: "${Name}";\n\tsrc: url("${name.woff2}") format("woff2");\n\tfont-display: swap;\n}', 'rule'],
        ['flexrow', 'display: flex;\nalign-items: ${center};\ngap: ${8px};\n${}', 'value'],
        ['gridcolumns', 'display: grid;\ngrid-template-columns: repeat(auto-fit, minmax(${240px}, 1fr));\ngap: ${16px};\n${}', 'value'],
        ['centered', 'display: grid;\nplace-items: center;\n${}', 'value'],
        ['cutoff', 'overflow: hidden;\ntext-overflow: ellipsis;\nwhite-space: nowrap;\n${}', 'value'],
        ['cover', 'position: absolute;\ninset: 0;\n${}', 'value']
    ];

    const wasbas = [
        ['If', 'If ${condition} Then\n\t${}\nEnd If'],
        ['IfElse', 'If ${condition} Then\n\t${}\nElse\n\t${}\nEnd If'],
        ['For', 'For ${i} = ${1} To ${10}\n\t${}\nNext'],
        ['ForEach', 'For Each ${item} In ${items}\n\t${}\nNext'],
        ['DoWhile', 'Do While ${condition}\n\t${}\nLoop'],
        ['DoUntil', 'Do\n\t${}\nLoop Until ${condition}'],
        ['Select', 'Select Case ${value}\n\tCase ${1}\n\t\t${}\n\tCase Else\n\t\t${}\nEnd Select'],
        ['Sub', 'Sub ${Name}(${})\n\t${}\nEnd Sub'],
        ['Function', 'Function ${Name}(${value} As ${Integer}) As ${Integer}\n\tReturn ${value}\nEnd Function'],
        ['Type', 'Type ${Name}\n\t${field} As ${Integer}\nEnd Type'],
        ['Class', 'Class ${Name}\n\tPublic ${field} As ${Integer}\n\n\tSub New()\n\t\t${}\n\tEnd Sub\nEnd Class'],
        ['TryCatch', 'Try\n\t${}\nCatch ${problem} As Exception\n\tPrint ${problem}.Message\nEnd Try'],
        ['Dim', 'Dim ${name} As ${Integer} = ${0}'],
        ['GameLoop', 'Screen ${640}, ${360}\nDo\n\tIf KeyHit(KEY_ESCAPE) Then End\n\tCls\n\t${}\n\tFlip\nLoop']
    ];

    const script = { javascript, jsx: [...javascript, ...jsx], typescript: [...javascript, ...typescript], tsx: [...javascript, ...typescript, ...jsx] };
    return { go, python, c, cpp: [...c.filter(([label]) => label !== 'typedef'), ...cpp], html, css, wasbas, ...script };
});
