// Loads the reader app on mdBook's pages: theme/index.hbs links this module as /reader.js, a fixed
// name, since mdBook writes the pages before Vite names its bundles. The import is dynamic so that
// Vite loads the app's hashed stylesheet with it.
void import('./magic/main.tsx');
