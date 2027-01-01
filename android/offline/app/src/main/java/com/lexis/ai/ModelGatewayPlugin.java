package com.lexis.ai;

import android.content.Context;
import android.content.SharedPreferences;
import android.security.keystore.KeyGenParameterSpec;
import android.security.keystore.KeyProperties;
import android.util.Base64;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URI;
import java.net.URL;
import java.net.URLEncoder;
import java.nio.charset.StandardCharsets;
import java.security.KeyStore;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import javax.crypto.Cipher;
import javax.crypto.KeyGenerator;
import javax.crypto.SecretKey;
import javax.crypto.spec.GCMParameterSpec;
import org.json.JSONArray;
import org.json.JSONObject;

@CapacitorPlugin(name = "ModelGateway")
public class ModelGatewayPlugin extends Plugin {
    private static final String ALIAS = "lexis-model-config-v1";
    private static final int LIMIT = 2 * 1024 * 1024;
    /** Room for one photo, made small by the page before it is sent. */
    private static final int PICTURE_LIMIT = 4 * 1024 * 1024;
    /** Not the bridge's own thread: all plugins share that one, so a model thinking for a minute would hold up speech and reminders. */
    private final ExecutorService requests = Executors.newCachedThreadPool();
    @Override protected void handleOnDestroy() { requests.shutdownNow(); super.handleOnDestroy(); }
    private SharedPreferences prefs() { return getContext().getSharedPreferences("model-routing", Context.MODE_PRIVATE); }
    private SecretKey key() throws Exception {
        KeyStore store = KeyStore.getInstance("AndroidKeyStore"); store.load(null);
        if (!store.containsAlias(ALIAS)) {
            KeyGenerator generator = KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, "AndroidKeyStore");
            generator.init(new KeyGenParameterSpec.Builder(ALIAS, KeyProperties.PURPOSE_ENCRYPT | KeyProperties.PURPOSE_DECRYPT)
                .setBlockModes(KeyProperties.BLOCK_MODE_GCM).setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE).build());
            generator.generateKey();
        }
        return (SecretKey) store.getKey(ALIAS, null);
    }
    private synchronized JSONObject read() throws Exception {
        String sealed = prefs().getString("sealed", null);
        if (sealed == null) return null;
        String[] parts = sealed.split(":");
        Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
        cipher.init(Cipher.DECRYPT_MODE, key(), new GCMParameterSpec(128, Base64.decode(parts[0], Base64.NO_WRAP)));
        return new JSONObject(new String(cipher.doFinal(Base64.decode(parts[1], Base64.NO_WRAP)), StandardCharsets.UTF_8));
    }
    private synchronized void write(JSONObject config) throws Exception {
        Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding"); cipher.init(Cipher.ENCRYPT_MODE, key());
        String sealed = Base64.encodeToString(cipher.getIV(), Base64.NO_WRAP) + ":" +
            Base64.encodeToString(cipher.doFinal(config.toString().getBytes(StandardCharsets.UTF_8)), Base64.NO_WRAP);
        if (!prefs().edit().putString("sealed", sealed).commit()) throw new Exception("Storage failure");
    }
    private JSONObject find(JSONObject config, String id) throws Exception {
        JSONArray models = config.getJSONArray("models");
        for (int i = 0; i < models.length(); i++) if (models.getJSONObject(i).getString("id").equals(id)) return models.getJSONObject(i);
        throw new Exception("Unknown model");
    }
    @PluginMethod public void load(PluginCall call) {
        getBridge().execute(() -> {
            try {
                JSONObject config = read();
                if (config != null) {
                    JSONArray models = config.getJSONArray("models");
                    for (int i = 0; i < models.length(); i++) {
                        JSONObject model = models.getJSONObject(i);
                        model.put("hasKey", !model.optString("apiKey").isEmpty()); model.remove("apiKey");
                    }
                }
                JSObject result = new JSObject(); result.put("config", config == null ? JSONObject.NULL : config); call.resolve(result);
            } catch (Exception error) { call.reject("模型配置无法读取，请清除配置后重设。"); }
        });
    }
    @PluginMethod public void save(PluginCall call) {
        JSObject supplied = call.getObject("config");
        if (supplied == null || supplied.toString().length() > 80000) { call.reject("模型配置无效。"); return; }
        getBridge().execute(() -> {
            try {
                JSONObject config = new JSONObject(supplied.toString());
                synchronized (this) {
                    JSONObject old = read();
                    JSONArray models = config.getJSONArray("models");
                    if (config.getInt("schema") != 1 || models.length() < 1 || models.length() > 10) throw new Exception();
                    java.util.Set<String> ids = new java.util.HashSet<>();
                    for (int i = 0; i < models.length(); i++) {
                        JSONObject model = models.getJSONObject(i);
                        String id = model.getString("id");
                        if (!id.matches("[a-zA-Z0-9_-]{1,60}") || !ids.add(id)) throw new Exception();
                        if (model.optString("apiKey").isEmpty() && old != null) {
                            try {
                                JSONObject previous = find(old, id);
                                if (previous.optString("baseUrl").equals(model.optString("baseUrl"))) model.put("apiKey", previous.optString("apiKey"));
                            } catch (Exception ignored) { }
                        }
                        model.remove("hasKey");
                        if (model.optString("apiKey").length() > 4096 || model.optString("apiKey").matches("(?s).*[\\r\\n].*")) throw new Exception();
                        if (!model.optString("baseUrl").isEmpty()) endpoint(model);
                    }
                    find(config, config.getString("mainModelId"));
                    JSONObject routes = config.getJSONObject("routes");
                    for (java.util.Iterator<String> names = routes.keys(); names.hasNext();) find(config, routes.getString(names.next()));
                    write(config);
                }
                call.resolve();
            } catch (Exception error) { call.reject("模型配置保存失败，请检查地址、API 格式和密钥。"); }
        });
    }
    @PluginMethod public void reset(PluginCall call) {
        synchronized (this) {
            if (prefs().edit().clear().commit()) call.resolve(); else call.reject("配置清除失败。");
        }
    }
    private URL endpoint(JSONObject model) throws Exception {
        String base = model.getString("baseUrl").replaceAll("/+$", "");
        URI parsed = new URI(base);
        String scheme = parsed.getScheme();
        if (parsed.getHost() == null || parsed.getUserInfo() != null || parsed.getQuery() != null || parsed.getFragment() != null ||
            !("https".equals(scheme) || ("http".equals(scheme) && model.optBoolean("allowInsecure") && model.optString("apiKey").isEmpty()))) throw new Exception();
        switch (model.getString("format")) {
            case "openai_chat": if (!base.endsWith("/chat/completions")) base += "/chat/completions"; break;
            case "openai_responses": if (!base.endsWith("/responses")) base += "/responses"; break;
            case "anthropic": if (!base.endsWith("/messages")) base += base.endsWith("/v1") ? "/messages" : "/v1/messages"; break;
            case "ollama": if (!base.endsWith("/api/chat")) base += base.endsWith("/api") ? "/chat" : "/api/chat"; break;
            case "gemini":
                if (!base.matches(".*/v1(beta)?$")) base += "/v1beta";
                base += "/models/" + URLEncoder.encode(model.getString("model").replaceFirst("^models/", ""), "UTF-8").replace("+", "%20") + ":generateContent"; break;
            default: throw new Exception();
        }
        return new URL(base);
    }
    private static void authorize(HttpURLConnection connection, String format, String secret) {
        if (format.equals("anthropic")) { connection.setRequestProperty("anthropic-version", "2023-06-01"); if (!secret.isEmpty()) connection.setRequestProperty("x-api-key", secret); }
        else if (!secret.isEmpty()) connection.setRequestProperty(format.equals("gemini") ? "x-goog-api-key" : "Authorization", format.equals("gemini") ? secret : "Bearer " + secret);
    }
    /** The names a key can use, asked from the service itself before anything is saved. An empty key means the stored one for the same address. */
    @PluginMethod public void models(PluginCall call) {
        JSObject supplied = call.getObject("model");
        if (supplied == null || supplied.toString().length() > 10000) { call.reject("模型配置无效。"); return; }
        requests.execute(() -> {
            HttpURLConnection connection = null;
            try {
                JSONObject model = new JSONObject(supplied.toString());
                String secret = model.optString("apiKey");
                if (secret.isEmpty()) {
                    JSONObject config = read();
                    try { JSONObject previous = find(config, model.getString("id")); if (previous.optString("baseUrl").equals(model.optString("baseUrl"))) secret = previous.optString("apiKey"); } catch (Exception ignored) { }
                }
                if (secret.length() > 4096 || secret.matches("(?s).*[\\r\\n].*")) throw new Exception();
                model.put("apiKey", secret);
                // The same checks as for a request: https, or plain http without a key.
                String format = model.getString("format"), address = endpoint(model.optString("model").isEmpty() ? model.put("model", "x") : model).toString();
                switch (format) {
                    case "anthropic": address = address.replaceFirst("/messages$", "/models"); break;
                    case "ollama": address = address.replaceFirst("/chat$", "/tags"); break;
                    case "gemini": address = address.replaceFirst("/models/[^/]*$", "/models"); break;
                    case "openai_responses": address = address.replaceFirst("/responses$", "/models"); break;
                    default: address = address.replaceFirst("/chat/completions$", "/models");
                }
                connection = (HttpURLConnection) new URL(address).openConnection();
                connection.setConnectTimeout(10000); connection.setReadTimeout(15000); connection.setInstanceFollowRedirects(false);
                authorize(connection, format, secret);
                int status = connection.getResponseCode();
                if (status < 200 || status >= 300) { call.reject("模型 HTTP 错误：" + status); return; }
                try (InputStream input = connection.getInputStream(); ByteArrayOutputStream output = new ByteArrayOutputStream()) {
                    byte[] buffer = new byte[8192]; int count;
                    while ((count = input.read(buffer)) != -1) { if (output.size() + count > LIMIT) throw new Exception(); output.write(buffer, 0, count); }
                    JSObject result = new JSObject(); result.put("data", new String(output.toByteArray(), StandardCharsets.UTF_8)); call.resolve(result);
                }
            } catch (Exception error) { call.reject("没有拿到模型列表，请检查地址和密钥。"); }
            finally { if (connection != null) connection.disconnect(); }
        });
    }
    @PluginMethod public void post(PluginCall call) {
        String id = call.getString("profileId"), body = call.getString("body");
        if (id == null || body == null || body.length() > PICTURE_LIMIT) { call.reject("模型请求无效。"); return; }
        // The caller gives up at timeoutMs, so this side stops a little earlier and leaves nothing running.
        final int limit = Math.max(15000, Math.min(90000, call.getInt("timeoutMs", 40000))) - 5000;
        requests.execute(() -> {
            final long begun = System.nanoTime();
            HttpURLConnection connection = null;
            java.util.Timer deadline = new java.util.Timer(true);
            try {
                JSONObject config = read();
                if (config == null || !config.getBoolean("enabled")) throw new Exception();
                JSONObject model = find(config, id);
                JSONObject payload = new JSONObject(body);
                if (model.optString("model").isEmpty()) throw new Exception();
                if (!model.getString("format").equals("gemini") && !payload.optString("model").equals(model.getString("model"))) throw new Exception();
                connection = (HttpURLConnection) endpoint(model).openConnection();
                final HttpURLConnection activeConnection = connection;
                deadline.schedule(new java.util.TimerTask() { @Override public void run() { activeConnection.disconnect(); } }, limit);
                connection.setConnectTimeout(10000); connection.setReadTimeout(Math.max(5000, limit - 10000)); connection.setInstanceFollowRedirects(false);
                connection.setRequestMethod("POST"); connection.setDoOutput(true); connection.setRequestProperty("Content-Type", "application/json");
                String secret = model.optString("apiKey"), format = model.getString("format");
                authorize(connection, format, secret);
                byte[] bytes = body.getBytes(StandardCharsets.UTF_8); connection.setFixedLengthStreamingMode(bytes.length);
                try (OutputStream out = connection.getOutputStream()) { out.write(bytes); }
                int status = connection.getResponseCode();
                if (status < 200 || status >= 300) { call.reject("模型 HTTP 错误：" + status); return; }
                long started = System.nanoTime();
                try (InputStream input = connection.getInputStream(); ByteArrayOutputStream output = new ByteArrayOutputStream()) {
                    byte[] buffer = new byte[8192]; int count;
                    while ((count = input.read(buffer)) != -1) {
                        if (output.size() + count > LIMIT || System.nanoTime() - started > limit * 1_000_000L) throw new Exception();
                        output.write(buffer, 0, count);
                    }
                    JSObject result = new JSObject(); result.put("data", new String(output.toByteArray(), StandardCharsets.UTF_8)); call.resolve(result);
                }
            } catch (java.net.SocketTimeoutException slow) { call.reject("模型超时。"); }
            catch (Exception error) { call.reject(System.nanoTime() - begun > (limit - 500) * 1_000_000L ? "模型超时。" : "模型连接失败，请检查网络或配置。"); }
            finally { deadline.cancel(); if (connection != null) connection.disconnect(); }
        });
    }
}
