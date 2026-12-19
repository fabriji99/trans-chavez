// Android 11+ exige declarar qué otras apps puede ver la nuestra.
// Sin esto, la app no encuentra el servicio de impresión integrado (iPos) y no imprime.
const { withAndroidManifest } = require("expo/config-plugins");

const IPOS_PRINTER_SERVICE = "com.iposprinter.iposprinterservice";

module.exports = function withIposQueries(config) {
  return withAndroidManifest(config, (c) => {
    const manifest = c.modResults.manifest;
    manifest.queries = manifest.queries ?? [];
    const already = manifest.queries.some((q) =>
      (q.package ?? []).some((p) => p.$?.["android:name"] === IPOS_PRINTER_SERVICE),
    );
    if (!already) {
      manifest.queries.push({ package: [{ $: { "android:name": IPOS_PRINTER_SERVICE } }] });
    }
    return c;
  });
};
