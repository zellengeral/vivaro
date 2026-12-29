package __PKG__;

import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.google.mediapipe.tasks.components.containers.Embedding;
import com.google.mediapipe.tasks.core.BaseOptions;
import com.google.mediapipe.tasks.text.textembedder.TextEmbedder;

import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/** Embeddings de texto no telemóvel (MediaPipe Text Embedder). O modelo vai em assets/embedder_model.tflite. */
@CapacitorPlugin(name = "VivaroEmbed")
public class EmbedderPlugin extends Plugin {
    private final ExecutorService ex = Executors.newSingleThreadExecutor();
    private TextEmbedder embedder;
    private boolean tried = false;
    private String error = "";

    private synchronized TextEmbedder get() {
        if (embedder == null && !tried) {
            tried = true;
            try {
                BaseOptions bo = BaseOptions.builder().setModelAssetPath("embedder_model.tflite").build();
                TextEmbedder.TextEmbedderOptions o = TextEmbedder.TextEmbedderOptions.builder()
                        .setBaseOptions(bo).setL2Normalize(false).build();
                embedder = TextEmbedder.createFromOptions(getContext(), o);
            } catch (Throwable t) {
                error = String.valueOf(t.getMessage());
            }
        }
        return embedder;
    }

    @PluginMethod
    public void status(final PluginCall call) {
        ex.execute(() -> {
            JSObject r = new JSObject();
            r.put("available", get() != null);
            r.put("error", error);
            call.resolve(r);
        });
    }

    @PluginMethod
    public void embed(final PluginCall call) {
        final JSArray texts = call.getArray("texts");
        ex.execute(() -> {
            try {
                TextEmbedder e = get();
                if (e == null) { call.reject("Modelo de embeddings indisponível: " + error); return; }
                JSArray out = new JSArray();
                for (int i = 0; i < texts.length(); i++) {
                    String text = texts.getString(i);
                    Embedding emb = e.embed(text).embeddingResult().embeddings().get(0);
                    float[] f = emb.floatEmbedding();
                    JSArray v = new JSArray();
                    for (float x : f) v.put((double) x);
                    out.put(v);
                }
                JSObject r = new JSObject();
                r.put("vectors", out);
                call.resolve(r);
            } catch (Throwable t) {
                call.reject(String.valueOf(t.getMessage()));
            }
        });
    }
}
