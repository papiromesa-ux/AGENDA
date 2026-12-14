package com.papiromesa.codeagenda;

import android.content.Intent;
import android.database.Cursor;
import android.net.Uri;
import android.provider.OpenableColumns;
import android.util.Base64;

import androidx.annotation.NonNull;
import androidx.biometric.BiometricManager;
import androidx.biometric.BiometricPrompt;
import androidx.core.content.ContextCompat;

import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.concurrent.Executor;

/**
 * Puente nativo mínimo de CodeAgenda.
 *
 * - Recibe ACTION_SEND / ACTION_VIEW (texto y archivos de código).
 * - Expone el desbloqueo con huella/rostro (AndroidX Biometric).
 *
 * No usa red, no pide permisos de almacenamiento y no escribe fuera de la app.
 */
@CapacitorPlugin(name = "CodeAgendaNative")
public class CodeAgendaNativePlugin extends Plugin {

    private static final int MAX_BYTES = 2 * 1024 * 1024; // 2 MB por archivo

    private final ArrayList<JSObject> queue = new ArrayList<>();
    private BiometricPrompt prompt;
    private PluginCall authCall;
    private Intent lastIntent;

    @Override
    public void load() {
        readIntent(getActivity() != null ? getActivity().getIntent() : null);
    }

    @Override
    protected void handleOnNewIntent(Intent intent) {
        // BridgeActivity.load() ya entrega el intent inicial; evitamos duplicarlo.
        if (readIntent(intent)) {
            // Solo avisamos; el JS llama a consumeShared() para retirar la cola.
            notifyListeners("shared", new JSObject(), false);
        }
    }

    @PluginMethod
    public void consumeShared(PluginCall call) {
        JSArray items = new JSArray();
        synchronized (queue) {
            for (JSObject item : queue) items.put(item);
            queue.clear();
        }
        JSObject ret = new JSObject();
        ret.put("items", items);
        call.resolve(ret);
    }

    @PluginMethod
    public void openUrl(PluginCall call) {
        final String url = call.getString("url");
        if (url == null || !url.startsWith("https://")) {
            call.reject("URL inválida");
            return;
        }
        if (getActivity() == null) {
            call.reject("La app todavía no está lista.");
            return;
        }
        getActivity().runOnUiThread(() -> {
            try {
                Intent intent = new Intent(Intent.ACTION_VIEW, Uri.parse(url));
                intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                getActivity().startActivity(intent);
                call.resolve();
            } catch (Exception err) {
                call.reject(err.getMessage() != null ? err.getMessage() : "No pude abrir el navegador.");
            }
        });
    }

    @PluginMethod
    public void biometricAvailable(PluginCall call) {
        BiometricManager manager = BiometricManager.from(getContext());
        int result = manager.canAuthenticate(BiometricManager.Authenticators.BIOMETRIC_WEAK);
        JSObject ret = new JSObject();
        ret.put("available", result == BiometricManager.BIOMETRIC_SUCCESS);
        ret.put("code", result);
        call.resolve(ret);
    }

    @PluginMethod
    public void authenticate(PluginCall call) {
        BiometricManager manager = BiometricManager.from(getContext());
        int result = manager.canAuthenticate(BiometricManager.Authenticators.BIOMETRIC_WEAK);
        if (result != BiometricManager.BIOMETRIC_SUCCESS) {
            call.reject("La biometría no está disponible en este dispositivo.", String.valueOf(result));
            return;
        }
        if (authCall != null) {
            call.reject("Ya hay una autenticación en curso.");
            return;
        }

        final String title = call.getString("title", "CodeAgenda");
        final String subtitle = call.getString("subtitle", "Desbloqueá para entrar");
        final String cancel = call.getString("cancel", "Cancelar");

        getActivity().runOnUiThread(() -> {
            Executor executor = ContextCompat.getMainExecutor(getContext());
            prompt = new BiometricPrompt(getActivity(), executor, new BiometricPrompt.AuthenticationCallback() {
                @Override
                public void onAuthenticationSucceeded(@NonNull BiometricPrompt.AuthenticationResult res) {
                    if (authCall != null) {
                        authCall.resolve();
                        authCall = null;
                    }
                    prompt = null;
                }

                @Override
                public void onAuthenticationError(int errorCode, @NonNull CharSequence errString) {
                    if (authCall != null) {
                        authCall.reject(String.valueOf(errString), String.valueOf(errorCode));
                        authCall = null;
                    }
                    prompt = null;
                }
            });

            BiometricPrompt.PromptInfo info = new BiometricPrompt.PromptInfo.Builder()
                .setTitle(title)
                .setSubtitle(subtitle)
                .setNegativeButtonText(cancel)
                .setAllowedAuthenticators(BiometricManager.Authenticators.BIOMETRIC_WEAK)
                .build();

            authCall = call;
            prompt.authenticate(info);
        });
    }

    /* ------------------------------ intents ------------------------------ */

    private boolean readIntent(Intent intent) {
        if (intent == null || intent == lastIntent) return false;
        lastIntent = intent;
        String action = intent.getAction();
        if (action == null) return false;

        boolean queued = false;
        if (Intent.ACTION_SEND.equals(action)) {
            String type = intent.getType();
            String subject = intent.getStringExtra(Intent.EXTRA_SUBJECT);
            String text = intent.getStringExtra(Intent.EXTRA_TEXT);
            Uri stream = getStream(intent);

            if (text != null && !text.isEmpty()) {
                addText(subject, text, type);
                queued = true;
            }
            if (stream != null) {
                addUri(stream, subject, type);
                queued = true;
            }
        } else if (Intent.ACTION_SEND_MULTIPLE.equals(action)) {
            String type = intent.getType();
            String subject = intent.getStringExtra(Intent.EXTRA_SUBJECT);
            ArrayList<Uri> streams = intent.getParcelableArrayListExtra(Intent.EXTRA_STREAM);
            if (streams != null) {
                for (Uri uri : streams) addUri(uri, subject, type);
                queued = !streams.isEmpty();
            }
        } else if (Intent.ACTION_VIEW.equals(action)) {
            Uri data = intent.getData();
            if (data != null) {
                addUri(data, null, intent.getType());
                queued = true;
            }
        }
        return queued;
    }

    @SuppressWarnings("deprecation")
    private Uri getStream(Intent intent) {
        Object extra = intent.getParcelableExtra(Intent.EXTRA_STREAM);
        return extra instanceof Uri ? (Uri) extra : null;
    }

    private void addText(String subject, String text, String mime) {
        JSObject item = new JSObject();
        item.put("type", "text");
        item.put("name", cleanName(subject, "compartido.txt"));
        item.put("mime", mime != null ? mime : "text/plain");
        item.put("text", text);
        synchronized (queue) { queue.add(item); }
    }

    private void addUri(Uri uri, String subject, String mime) {
        String name = displayName(uri);
        if (name == null || name.isEmpty()) name = subject;
        if (name == null || name.isEmpty()) name = "compartido.txt";
        String type = mime != null ? mime : safeMime(uri);
        boolean textLike = isTextLike(type, name);

        JSObject item = new JSObject();
        item.put("type", textLike ? "text" : "file");
        item.put("name", cleanName(name, "compartido.txt"));
        item.put("mime", type != null ? type : "application/octet-stream");

        try (InputStream in = getContext().getContentResolver().openInputStream(uri)) {
            if (in == null) throw new IllegalStateException("sin acceso al archivo");
            ByteArrayOutputStream out = new ByteArrayOutputStream();
            byte[] buffer = new byte[8192];
            int read;
            int total = 0;
            boolean truncated = false;
            while ((read = in.read(buffer)) != -1) {
                if (total + read > MAX_BYTES) {
                    out.write(buffer, 0, Math.max(0, MAX_BYTES - total));
                    truncated = true;
                    break;
                }
                out.write(buffer, 0, read);
                total += read;
            }
            byte[] bytes = out.toByteArray();
            if (textLike) {
                item.put("text", new String(bytes, StandardCharsets.UTF_8));
            } else {
                item.put("base64", Base64.encodeToString(bytes, Base64.NO_WRAP));
            }
            if (truncated) item.put("truncated", true);
        } catch (Exception err) {
            item.put("error", err.getMessage() != null ? err.getMessage() : "no se pudo leer");
        }

        synchronized (queue) { queue.add(item); }
    }

    private String safeMime(Uri uri) {
        try {
            return getContext().getContentResolver().getType(uri);
        } catch (Exception ignored) {
            return null;
        }
    }

    private String displayName(Uri uri) {
        String name = null;
        try (Cursor cursor = getContext().getContentResolver().query(uri, null, null, null, null)) {
            if (cursor != null && cursor.moveToFirst()) {
                int index = cursor.getColumnIndex(OpenableColumns.DISPLAY_NAME);
                if (index >= 0) name = cursor.getString(index);
            }
        } catch (Exception ignored) { /* content provider sin columnas */ }
        if (name == null || name.isEmpty()) name = uri.getLastPathSegment();
        return name;
    }

    private String cleanName(String value, String fallback) {
        if (value == null) return fallback;
        String name = value
            .replaceAll("[\\\\/:*?\"<>|\\p{Cntrl}\\u202A-\\u202E\\u2066-\\u2069\\u200B-\\u200F\\uFEFF]", " ")
            .trim();
        if (name.isEmpty()) return fallback;
        if (name.length() > 120) name = name.substring(0, 120);
        return name;
    }

    private boolean isTextLike(String mime, String name) {
        if (mime != null) {
            if (mime.startsWith("text/")) return true;
            if (mime.contains("json") || mime.contains("javascript") || mime.contains("xml") || mime.contains("x-sh")) return true;
        }
        String lower = name == null ? "" : name.toLowerCase();
        return lower.matches(".*\\.(txt|md|markdown|js|mjs|cjs|ts|tsx|jsx|json|jsonc|css|scss|html|htm|xml|svg|py|sh|bash|zsh|rs|go|c|h|cpp|hpp|java|kt|cs|php|swift|sql|rb|yml|yaml|toml|ini|cfg|conf|env|log)$");
    }
}
