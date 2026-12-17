// Android 11+ exige declarar qué otras apps puede ver la nuestra.
// Sin esto, la app no encuentra el servicio de impresión de SUNMI y no imprime.
const { withAndroidManifest } = require("expo/config-plugins");

const SUNMI_PRINTER_SERVICE = "woyou.aidlservice.jiuiv5";

module.exports = function withSunmiQueries(config) {
  return withAndroidManifest(config, (c) => {
    const manifest = c.modResults.manifest;
    manifest.queries = manifest.queries ?? [];
    const already = manifest.queries.some((q) =>
      (q.package ?? []).some((p) => p.$?.["android:name"] === SUNMI_PRINTER_SERVICE),
    );
    if (!already) {
      manifest.queries.push({ package: [{ $: { "android:name": SUNMI_PRINTER_SERVICE } }] });
    }
    return c;
  });
};
