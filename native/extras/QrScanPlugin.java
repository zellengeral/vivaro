package __PKG__;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.google.mlkit.vision.barcode.common.Barcode;
import com.google.mlkit.vision.codescanner.GmsBarcodeScanner;
import com.google.mlkit.vision.codescanner.GmsBarcodeScannerOptions;
import com.google.mlkit.vision.codescanner.GmsBarcodeScanning;

/** Leitor de QR do Google (Play Services): abre o seu próprio ecrã de câmara, sem pedir permissão de câmara à app. */
@CapacitorPlugin(name = "VivaroQr")
public class QrScanPlugin extends Plugin {
    @PluginMethod
    public void scan(final PluginCall call) {
        try {
            GmsBarcodeScannerOptions opts = new GmsBarcodeScannerOptions.Builder()
                    .setBarcodeFormats(Barcode.FORMAT_QR_CODE).build();
            GmsBarcodeScanner scanner = GmsBarcodeScanning.getClient(getActivity(), opts);
            scanner.startScan()
                    .addOnSuccessListener(b -> { JSObject r = new JSObject(); r.put("value", b.getRawValue()); call.resolve(r); })
                    .addOnCanceledListener(() -> call.reject("cancelado"))
                    .addOnFailureListener(e -> call.reject(String.valueOf(e.getMessage())));
        } catch (Throwable t) {
            call.reject(String.valueOf(t.getMessage()));
        }
    }
}
