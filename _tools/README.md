# Spanish site generator

English is the source of truth. The Spanish pages in `/es/`, `sitemap.xml` and `robots.txt` are generated.

```
node _tools/build-es.mjs
```

- Edit the **English** pages as usual.
- If you add or change a sentence, add or change the same English text in `es-dictionary.mjs` and give its Spanish.
- Run the command. It prints every English text it could not translate (and exits with an error), so nothing goes live half-translated.
- Never edit files inside `/es/` by hand: the next build overwrites them.

Language choice: the EN | ES switch saves the visitor's choice in the browser (`vz_lang`). A visitor who chose Spanish
is sent to the Spanish version of any English page they open next (ad parameters such as `utm_*` and `gclid` are kept).
Search engines never get redirected: every language has its own URL with `hreflang` tags.
