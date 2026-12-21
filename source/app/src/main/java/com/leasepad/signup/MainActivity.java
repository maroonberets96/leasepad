package com.leasepad.signup;

import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.ClipData;
import android.content.Intent;
import android.content.SharedPreferences;
import android.graphics.Bitmap;
import android.graphics.Color;
import android.graphics.pdf.PdfRenderer;
import android.net.Uri;
import android.os.Bundle;
import android.os.ParcelFileDescriptor;
import android.util.Base64;
import android.view.HapticFeedbackConstants;
import android.view.View;
import android.view.WindowManager;
import android.webkit.JavascriptInterface;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Toast;

import androidx.core.content.FileProvider;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.StandardCopyOption;
import java.util.Arrays;

/** Thin shell: the screens live in assets/, this class provides storage, the PDF picker and sharing. */
public class MainActivity extends Activity {
    private static final int REQ_PDF = 2;
    private static final long MAX_PDF_BYTES = 25L * 1024 * 1024;
    private static final String AUTHORITY = "com.leasepad.signup.files";

    private WebView web;
    private SharedPreferences prefs;

    @Override
    protected void onCreate(Bundle state) {
        super.onCreate(state);
        // Tenants' personal details are on screen: no screenshots, and a blank preview in the recent apps list.
        getWindow().setFlags(WindowManager.LayoutParams.FLAG_SECURE, WindowManager.LayoutParams.FLAG_SECURE);
        prefs = getSharedPreferences("pick", MODE_PRIVATE);
        web = new WebView(this);
        web.setBackgroundColor(0xFF0B1B33); // matches the launch screen, so there's no white flash
        web.setOverScrollMode(View.OVER_SCROLL_NEVER);
        setContentView(web);
        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(false);
        s.setAllowFileAccess(false);   // assets are still readable; the private data folder is not
        s.setAllowContentAccess(false);
        s.setTextZoom(100);
        web.setWebViewClient(new WebViewClient() {
            @Override
            public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest r) {
                return !r.getUrl().toString().startsWith("file:///android_asset/");
            }
        });
        web.addJavascriptInterface(new Bridge(), "Android");
        web.loadUrl("file:///android_asset/index.html");
    }

    @Override
    public void onBackPressed() {
        web.evaluateJavascript("window.onBack&&window.onBack()", null);
    }

    private File dataRoot() {
        return new File(getFilesDir(), "data");
    }

    /** Resolves a relative path inside the data folder and refuses anything that escapes it. */
    private File resolve(String rel) throws IOException {
        File root = dataRoot().getCanonicalFile();
        File f = new File(root, rel).getCanonicalFile();
        if (!f.getPath().startsWith(root.getPath() + File.separator)) {
            throw new IOException("Bad path: " + rel);
        }
        return f;
    }

    private void toast(String msg) {
        runOnUiThread(() -> Toast.makeText(this, msg, Toast.LENGTH_LONG).show());
    }

    private void notifyPage() {
        runOnUiThread(() -> web.evaluateJavascript("window.onNative&&window.onNative()", null));
    }

    /** The agreement PDF chosen in Android's file picker is copied into the app, so it can't change afterwards. */
    @Override
    protected void onActivityResult(int req, int result, Intent data) {
        super.onActivityResult(req, result, data);
        if (req != REQ_PDF) return;
        final String file = prefs.getString("file", null);
        if (file == null) return;
        if (result != RESULT_OK || data == null || data.getData() == null) {
            prefs.edit().clear().apply();
            return;
        }
        final Uri uri = data.getData();
        new Thread(() -> {
            try {
                File dest = resolve(file);
                dest.getParentFile().mkdirs();
                long total = 0;
                try (InputStream in = getContentResolver().openInputStream(uri);
                     OutputStream out = new FileOutputStream(dest)) {
                    if (in == null) throw new IOException("Could not open the file");
                    byte[] buf = new byte[65536];
                    int n;
                    while ((n = in.read(buf)) > 0) {
                        total += n;
                        if (total > MAX_PDF_BYTES) throw new IOException("The file is over 25 MB");
                        out.write(buf, 0, n);
                    }
                }
                String name = uri.getLastPathSegment();
                try (android.database.Cursor c = getContentResolver().query(uri, new String[] { android.provider.OpenableColumns.DISPLAY_NAME }, null, null, null)) {
                    if (c != null && c.moveToFirst()) name = c.getString(0);
                } catch (Exception ignored) {
                }
                prefs.edit().putString("name", name == null ? "Agreement.pdf" : name).putBoolean("ready", true).commit();
                notifyPage();
            } catch (Exception e) {
                try {
                    resolve(file).delete();
                } catch (IOException ignored) {
                }
                prefs.edit().clear().apply();
                toast("The PDF could not be added: " + e.getMessage());
            }
        }).start();
    }

    private class Bridge {
        @JavascriptInterface
        public String readText(String path) {
            try {
                File f = resolve(path);
                if (!f.exists()) return null;
                return new String(Files.readAllBytes(f.toPath()), StandardCharsets.UTF_8);
            } catch (IOException e) {
                return null;
            }
        }

        /** Writes via a temp file so a crash mid-save can't corrupt a sign-up. */
        @JavascriptInterface
        public boolean writeText(String path, String text) {
            try {
                File f = resolve(path);
                f.getParentFile().mkdirs();
                File tmp = new File(f.getPath() + ".tmp");
                Files.write(tmp.toPath(), text.getBytes(StandardCharsets.UTF_8));
                Files.move(tmp.toPath(), f.toPath(), StandardCopyOption.REPLACE_EXISTING);
                return true;
            } catch (IOException e) {
                toast("Could not save: " + e.getMessage());
                return false;
            }
        }

        @JavascriptInterface
        public String list(String dir) {
            JSONArray a = new JSONArray();
            try {
                String[] names = resolve(dir).list();
                if (names != null) {
                    Arrays.sort(names);
                    for (String n : names) if (!n.endsWith(".tmp")) a.put(n);
                }
            } catch (IOException ignored) {
            }
            return a.toString();
        }

        @JavascriptInterface
        public void remove(String path) {
            try {
                resolve(path).delete();
            } catch (IOException ignored) {
            }
        }

        @JavascriptInterface
        public String readBase64(String path) {
            try {
                return Base64.encodeToString(Files.readAllBytes(resolve(path).toPath()), Base64.NO_WRAP);
            } catch (IOException e) {
                return null;
            }
        }

        /** Large files arrive in chunks; append=false starts a new file. */
        @JavascriptInterface
        public boolean writeBase64(String path, String chunk, boolean append) {
            try {
                File f = resolve(path);
                f.getParentFile().mkdirs();
                try (FileOutputStream os = new FileOutputStream(f, append)) {
                    os.write(Base64.decode(chunk, Base64.NO_WRAP));
                }
                return true;
            } catch (IOException | IllegalArgumentException e) {
                toast("Could not save the file: " + e.getMessage());
                return false;
            }
        }

        /** Opens Android's file picker for a PDF (OneDrive, Downloads, email attachments...). */
        @JavascriptInterface
        public void pickPdf(String rel) {
            runOnUiThread(() -> {
                try {
                    resolve(rel); // refuse bad paths before opening the picker
                    Intent i = new Intent(Intent.ACTION_OPEN_DOCUMENT);
                    i.addCategory(Intent.CATEGORY_OPENABLE);
                    i.setType("application/pdf");
                    // Kept on disk because Android may close this app while the picker is open.
                    prefs.edit().clear().putString("file", rel).commit();
                    startActivityForResult(i, REQ_PDF);
                } catch (ActivityNotFoundException e) {
                    prefs.edit().clear().apply();
                    toast("No file picker was found on this device.");
                } catch (IOException e) {
                    prefs.edit().clear().apply();
                    toast("Could not open the file picker: " + e.getMessage());
                }
            });
        }

        /** Returns {file,name} once for each PDF that has been copied in, otherwise an empty string. */
        @JavascriptInterface
        public String consumePick() {
            if (!prefs.getBoolean("ready", false)) return "";
            try {
                JSONObject o = new JSONObject();
                o.put("file", prefs.getString("file", ""));
                o.put("name", prefs.getString("name", "Agreement.pdf"));
                prefs.edit().clear().commit();
                return o.toString();
            } catch (Exception e) {
                return "";
            }
        }

        @JavascriptInterface
        public void shareFile(String path, String displayName, String mime) {
            send(path, displayName, mime, null, null, null, null);
        }

        /** Same share menu, with the email fields filled in. Apps other than email ignore them. */
        @JavascriptInterface
        public void emailFile(String path, String displayName, String mime, String to, String cc, String subject, String body) {
            send(path, displayName, mime, to, cc, subject, body);
        }

        /** Returns 0 if the PDF is missing, can't be read or is password protected. */
        @JavascriptInterface
        public int pdfPageCount(String path) {
            try (ParcelFileDescriptor fd = ParcelFileDescriptor.open(resolve(path), ParcelFileDescriptor.MODE_READ_ONLY);
                 PdfRenderer pdf = new PdfRenderer(fd)) {
                return pdf.getPageCount();
            } catch (Exception e) {
                return 0;
            }
        }

        /** One PDF page as a base64 JPEG, or null if it can't be drawn. */
        @JavascriptInterface
        public String pdfPage(String path, int index, int width) {
            try (ParcelFileDescriptor fd = ParcelFileDescriptor.open(resolve(path), ParcelFileDescriptor.MODE_READ_ONLY);
                 PdfRenderer pdf = new PdfRenderer(fd);
                 PdfRenderer.Page page = pdf.openPage(index)) {
                int height = Math.round(width * (float) page.getHeight() / page.getWidth());
                Bitmap b = Bitmap.createBitmap(width, height, Bitmap.Config.ARGB_8888);
                b.eraseColor(Color.WHITE);
                page.render(b, null, null, PdfRenderer.Page.RENDER_MODE_FOR_DISPLAY);
                ByteArrayOutputStream out = new ByteArrayOutputStream();
                b.compress(Bitmap.CompressFormat.JPEG, 82, out);
                b.recycle();
                return Base64.encodeToString(out.toByteArray(), Base64.NO_WRAP);
            } catch (Exception | OutOfMemoryError e) {
                return null;
            }
        }

        private void send(String path, String displayName, String mime, String to, String cc, String subject, String body) {
            runOnUiThread(() -> {
                try {
                    File dir = new File(getCacheDir(), "share");
                    dir.mkdirs();
                    File[] old = dir.listFiles();
                    if (old != null) for (File x : old) x.delete();
                    String safe = displayName.replaceAll("[\\\\/:*?\"<>|]", "-");
                    File copy = new File(dir, safe);
                    Files.copy(resolve(path).toPath(), copy.toPath(), StandardCopyOption.REPLACE_EXISTING);
                    Uri uri = FileProvider.getUriForFile(MainActivity.this, AUTHORITY, copy);
                    Intent i = new Intent(Intent.ACTION_SEND);
                    i.setType(mime);
                    i.putExtra(Intent.EXTRA_STREAM, uri);
                    i.putExtra(Intent.EXTRA_SUBJECT, subject != null ? subject : safe);
                    if (to != null && !to.isEmpty()) i.putExtra(Intent.EXTRA_EMAIL, to.split("\\s*,\\s*"));
                    if (cc != null && !cc.isEmpty()) i.putExtra(Intent.EXTRA_CC, new String[] { cc });
                    if (body != null) i.putExtra(Intent.EXTRA_TEXT, body);
                    i.setClipData(ClipData.newRawUri(safe, uri));
                    i.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
                    startActivity(Intent.createChooser(i, "Send " + safe));
                } catch (Exception e) {
                    toast("Could not share the file: " + e.getMessage());
                }
            });
        }

        /** A light tap on a button press. Needs no permission and respects the device's touch settings. */
        @JavascriptInterface
        public void haptic() {
            runOnUiThread(() -> web.performHapticFeedback(HapticFeedbackConstants.VIRTUAL_KEY));
        }

        @JavascriptInterface
        public void exit() {
            runOnUiThread(() -> moveTaskToBack(true));
        }

        @JavascriptInterface
        public String version() {
            return BuildConfig.VERSION_NAME;
        }
    }
}
