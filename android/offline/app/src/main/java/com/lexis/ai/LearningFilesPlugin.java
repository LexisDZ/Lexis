package com.lexis.ai;

import android.app.Activity;
import android.content.ContentResolver;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.UriPermission;
import android.database.Cursor;
import android.net.Uri;
import android.provider.DocumentsContract;
import androidx.activity.result.ActivityResult;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.ActivityCallback;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.BufferedReader;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.InputStreamReader;
import java.io.OutputStream;
import java.io.OutputStreamWriter;
import java.io.Reader;
import java.io.Writer;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.regex.Pattern;

/**
 * Backups in and out. A backup may hold tens of megabytes, so it crosses the bridge in pieces and waits in the cache
 * directory: as one string it would run a small phone out of memory, and as the option of a call that opens the file
 * picker it would end up in the activity's saved state, which the system refuses above a megabyte.
 */
@CapacitorPlugin(name = "LearningFiles")
public class LearningFilesPlugin extends Plugin {
    private static final int MAX_BYTES = 100 * 1024 * 1024, PIECE = 400_000;
    /** This app's own weekly copies, also when the storage added a number to the name. Nothing else in the folder is touched. */
    private static final Pattern OWN = Pattern.compile("lexis-auto-\\d{4}-\\d{2}-\\d{2}( ?\\(\\d+\\))?\\.json");
    private Writer writer;
    private Reader reader;

    private File waiting() { return new File(getContext().getCacheDir(), "lexis-transfer.json"); }
    private synchronized void closeAll() {
        try { if (writer != null) writer.close(); } catch (IOException ignored) { }
        try { if (reader != null) reader.close(); } catch (IOException ignored) { }
        writer = null; reader = null;
    }
    /** Copies until the end, or stops with a plain message when there is more than any backup holds. */
    private static void copy(InputStream input, OutputStream output) throws IOException {
        byte[] buffer = new byte[65536]; int count; long total = 0;
        while ((count = input.read(buffer)) != -1) {
            total += count;
            if (total > MAX_BYTES) throw new IOException("文件过大");
            output.write(buffer, 0, count);
        }
        output.flush();
    }

    @PluginMethod
    public void begin(PluginCall call) {
        closeAll();
        try { synchronized (this) { writer = new OutputStreamWriter(new FileOutputStream(waiting()), StandardCharsets.UTF_8); } call.resolve(); }
        catch (IOException error) { call.reject("手机的存储空间不够，备份没有存成。"); }
    }

    @PluginMethod
    public void append(PluginCall call) {
        String data = call.getString("data", "");
        try { synchronized (this) { if (writer == null) throw new IOException("没有开始"); writer.write(data); } call.resolve(); }
        catch (IOException error) { closeAll(); call.reject("备份没有存成：" + error.getMessage()); }
    }

    /** Asks where to put what was sent, and copies it there. */
    @PluginMethod
    public void save(PluginCall call) {
        closeAll();
        if (waiting().length() == 0) { call.reject("备份内容为空。"); return; }
        Intent intent = new Intent(Intent.ACTION_CREATE_DOCUMENT);
        intent.addCategory(Intent.CATEGORY_OPENABLE);
        intent.setType("application/json");
        intent.putExtra(Intent.EXTRA_TITLE, call.getString("filename", "lexis-backup.json"));
        startActivityForResult(call, intent, "saveResult");
    }

    @ActivityCallback
    private void saveResult(PluginCall call, ActivityResult result) {
        if (call == null) return;
        Uri uri = result.getData() == null ? null : result.getData().getData();
        if (result.getResultCode() != Activity.RESULT_OK || uri == null) { waiting().delete(); call.reject("已取消导出。"); return; }
        getBridge().execute(() -> {
            try (InputStream input = new FileInputStream(waiting()); OutputStream output = getContext().getContentResolver().openOutputStream(uri, "wt")) {
                if (output == null) throw new IOException("文件无法写入");
                copy(input, output);
                JSObject response = new JSObject(); response.put("saved", true); call.resolve(response);
            } catch (Exception error) { call.reject("备份保存失败：" + error.getMessage()); }
            finally { waiting().delete(); }
        });
    }

    /** Lets the learner pick a file; its text is then fetched with `next` until there is no more. */
    @PluginMethod
    public void read(PluginCall call) {
        Intent intent = new Intent(Intent.ACTION_OPEN_DOCUMENT);
        intent.addCategory(Intent.CATEGORY_OPENABLE);
        intent.setType("*/*");
        startActivityForResult(call, intent, "readResult");
    }

    @ActivityCallback
    private void readResult(PluginCall call, ActivityResult result) {
        if (call == null) return;
        Uri uri = result.getData() == null ? null : result.getData().getData();
        if (result.getResultCode() != Activity.RESULT_OK || uri == null) { call.reject("已取消导入。"); return; }
        getBridge().execute(() -> {
            closeAll();
            try (InputStream input = getContext().getContentResolver().openInputStream(uri); OutputStream output = new FileOutputStream(waiting())) {
                if (input == null) throw new IOException("文件无法读取");
                copy(input, output);
                synchronized (this) { reader = new BufferedReader(new InputStreamReader(new FileInputStream(waiting()), StandardCharsets.UTF_8), 65536); }
                call.resolve();
            } catch (Exception error) { waiting().delete(); call.reject("备份读取失败：" + error.getMessage()); }
        });
    }

    @PluginMethod
    public void next(PluginCall call) {
        try {
            char[] piece = new char[PIECE]; int length = 0, count = 0;
            synchronized (this) {
                if (reader == null) throw new IOException("没有打开的文件");
                while (length < PIECE && (count = reader.read(piece, length, PIECE - length)) != -1) length += count;
            }
            boolean done = count == -1;
            if (done) { closeAll(); waiting().delete(); }
            JSObject response = new JSObject(); response.put("data", new String(piece, 0, length)); response.put("done", done); call.resolve(response);
        } catch (IOException error) { closeAll(); waiting().delete(); call.reject("备份读取失败：" + error.getMessage()); }
    }

    // ---- The folder for the weekly copy ----

    private SharedPreferences saved() { return getContext().getSharedPreferences("learning-files", Context.MODE_PRIVATE); }
    /** The folder the learner chose, as long as the permission for it still stands. */
    private Uri folder() {
        String text = saved().getString("folder", null);
        if (text == null) return null;
        Uri uri = Uri.parse(text);
        for (UriPermission kept : getContext().getContentResolver().getPersistedUriPermissions()) if (kept.getUri().equals(uri) && kept.isWritePermission()) return uri;
        return null;
    }
    private static Uri document(Uri tree) { return DocumentsContract.buildDocumentUriUsingTree(tree, DocumentsContract.getTreeDocumentId(tree)); }
    private String nameOf(Uri tree) {
        try (Cursor cursor = getContext().getContentResolver().query(document(tree), new String[]{DocumentsContract.Document.COLUMN_DISPLAY_NAME}, null, null, null)) {
            return cursor != null && cursor.moveToFirst() ? cursor.getString(0) : "";
        } catch (Exception gone) { return ""; }
    }

    @PluginMethod
    public void folder(PluginCall call) {
        getBridge().execute(() -> { Uri tree = folder(); JSObject result = new JSObject(); result.put("name", tree == null ? "" : nameOf(tree)); call.resolve(result); });
    }

    @PluginMethod
    public void chooseFolder(PluginCall call) {
        startActivityForResult(call, new Intent(Intent.ACTION_OPEN_DOCUMENT_TREE).addFlags(Intent.FLAG_GRANT_PERSISTABLE_URI_PERMISSION | Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_GRANT_WRITE_URI_PERMISSION), "folderResult");
    }

    @ActivityCallback
    private void folderResult(PluginCall call, ActivityResult result) {
        if (call == null) return;
        Uri uri = result.getData() == null ? null : result.getData().getData();
        if (result.getResultCode() != Activity.RESULT_OK || uri == null) { call.reject("没有选文件夹。"); return; }
        try {
            forget();
            getContext().getContentResolver().takePersistableUriPermission(uri, Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_GRANT_WRITE_URI_PERMISSION);
            saved().edit().putString("folder", uri.toString()).apply();
            JSObject response = new JSObject(); response.put("name", nameOf(uri)); call.resolve(response);
        } catch (Exception error) { call.reject("这个文件夹不能用，换一个试试。"); }
    }

    private void forget() {
        Uri old = folder();
        if (old != null) try { getContext().getContentResolver().releasePersistableUriPermission(old, Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_GRANT_WRITE_URI_PERMISSION); } catch (SecurityException ignored) { }
        saved().edit().remove("folder").apply();
    }

    @PluginMethod
    public void forgetFolder(PluginCall call) { forget(); call.resolve(); }

    /** Puts what was sent into the folder, then removes this app's own older copies beyond the newest `keep`. */
    @PluginMethod
    public void saveInFolder(PluginCall call) {
        closeAll();
        String filename = call.getString("filename", "");
        int keep = Math.max(1, call.getInt("keep", 4));
        if (!OWN.matcher(filename).matches() || waiting().length() == 0) { waiting().delete(); call.reject("备份内容或文件名无效。"); return; }
        getBridge().execute(() -> {
            ContentResolver resolver = getContext().getContentResolver();
            Uri file = null;
            try {
                Uri tree = folder();
                if (tree == null) throw new IllegalStateException("原来选的文件夹不能用了，请重新选");
                file = DocumentsContract.createDocument(resolver, document(tree), "application/json", filename);
                if (file == null) throw new IllegalStateException("文件无法创建");
                try (InputStream input = new FileInputStream(waiting()); OutputStream output = resolver.openOutputStream(file, "wt")) {
                    if (output == null) throw new IllegalStateException("文件无法写入");
                    copy(input, output);
                }
                file = null;
                removeOlder(resolver, tree, keep);
                JSObject response = new JSObject(); response.put("saved", true); call.resolve(response);
            } catch (Exception error) {
                // A cut-off copy would later count as one of the newest and push a good one out.
                if (file != null) try { DocumentsContract.deleteDocument(resolver, file); } catch (Exception ignored) { }
                call.reject("自动备份没有成功：" + error.getMessage());
            } finally { waiting().delete(); }
        });
    }

    private static void removeOlder(ContentResolver resolver, Uri tree, int keep) {
        ArrayList<String[]> own = new ArrayList<>();
        Uri children = DocumentsContract.buildChildDocumentsUriUsingTree(tree, DocumentsContract.getTreeDocumentId(tree));
        String[] columns = {DocumentsContract.Document.COLUMN_DOCUMENT_ID, DocumentsContract.Document.COLUMN_DISPLAY_NAME, DocumentsContract.Document.COLUMN_LAST_MODIFIED, DocumentsContract.Document.COLUMN_SIZE};
        try (Cursor cursor = resolver.query(children, columns, null, null, null)) {
            while (cursor != null && cursor.moveToNext()) if (cursor.getString(1) != null && OWN.matcher(cursor.getString(1)).matches() && (cursor.isNull(3) || cursor.getLong(3) > 0))
                own.add(new String[]{cursor.getString(0), String.format(java.util.Locale.US, "%020d", cursor.getLong(2)) + cursor.getString(1)});
        } catch (Exception unreadable) { return; }
        own.sort((a, b) -> b[1].compareTo(a[1]));
        for (int at = keep; at < own.size(); at++) try { DocumentsContract.deleteDocument(resolver, DocumentsContract.buildDocumentUriUsingTree(tree, own.get(at)[0])); } catch (Exception ignored) { }
    }

    @Override
    protected void handleOnDestroy() { closeAll(); }
}
