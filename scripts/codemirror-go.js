import { go as goSupport, goLanguage } from '@codemirror/lang-go';
import { LanguageSupport } from '@codemirror/language';
import { styleTags, tags as t } from '@lezer/highlight';

// The Go grammar names only plain functions, so methods such as s.mu.Lock() and the built-in make and new would look like
// variables. JavaScript, Python, Rust, Java and C++ name them in their own grammars.
const goWithMethods = goLanguage.configure({
  props: [
    styleTags({
      'MethodDecl/FieldName': t.function(t.definition(t.propertyName)),
      'CallExpr/SelectorExpr/FieldName': t.function(t.propertyName),
      'make new': t.function(t.variableName),
    }),
  ],
});

export function go() {
  return new LanguageSupport(goWithMethods, goSupport().support);
}
