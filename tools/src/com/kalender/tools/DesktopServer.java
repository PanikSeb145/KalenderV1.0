package com.kalender.tools;

import com.kalender.core.Backend;
import com.kalender.core.Json;

import com.sun.net.httpserver.Headers;
import com.sun.net.httpserver.HttpExchange;
import com.sun.net.httpserver.HttpHandler;
import com.sun.net.httpserver.HttpServer;

import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.InetSocketAddress;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.concurrent.Executors;

/**
 * Lokaler Testserver NUR fuer Entwicklung, UI-Tests und Screenshots.
 *
 * Serviert die Web-Oberflaeche aus app/assets/www und stellt /rpc bereit,
 * das exakt dieselbe Backend-Logik (Java + SQLite) verwendet wie die APK.
 * So lassen sich UI-Ablaueufe im Browser gegen das echte Backend testen,
 * ohne dass ein Android-Geraet/Emulator noetig ist.
 *
 * Aufruf: DesktopServer <port> <dbFile> <webDir>
 * Gibt "LISTENING <port>" auf stdout aus.
 */
public final class DesktopServer {

    private DesktopServer() {
    }

    public static void main(String[] args) throws Exception {
        if (args.length < 3) {
            System.err.println("Aufruf: DesktopServer <port> <dbFile> <webDir>");
            System.exit(2);
        }
        int port = Integer.parseInt(args[0]);
        String dbFile = args[1];
        File webDir = new File(args[2]).getCanonicalFile();
        String version = args.length > 3 ? args[3] : "1.1.0";

        Backend backend = new Backend(new JdbcSqlDb(dbFile), version);
        HttpServer server = HttpServer.create(new InetSocketAddress("127.0.0.1", port), 0);
        server.createContext("/rpc", new RpcHandler(backend));
        server.createContext("/health", new HealthHandler());
        server.createContext("/", new StaticHandler(webDir));
        server.setExecutor(Executors.newFixedThreadPool(4));
        server.start();
        System.out.println("LISTENING " + server.getAddress().getPort());
        System.out.flush();
    }

    private static final class RpcHandler implements HttpHandler {
        private final Backend backend;

        RpcHandler(Backend backend) {
            this.backend = backend;
        }

        @Override
        public void handle(HttpExchange ex) throws IOException {
            try {
                if (!"POST".equalsIgnoreCase(ex.getRequestMethod())) {
                    respond(ex, 405, "application/json", "{\"ok\":false,\"error\":\"Nur POST erlaubt.\"}");
                    return;
                }
                byte[] body = readLimited(ex.getRequestBody(), 8 * 1024 * 1024);
                String text = new String(body, StandardCharsets.UTF_8);
                String action = "";
                String payload = "{}";
                try {
                    Map<String, Object> req = Json.parseObject(text);
                    action = Json.str(req, "action");
                    Object p = req.get("payload");
                    payload = p == null ? "{}" : (p instanceof String ? (String) p : Json.stringify(p));
                } catch (RuntimeException parseEx) {
                    respond(ex, 200, "application/json", "{\"ok\":false,\"error\":\"Ungueltige Anfrage.\"}");
                    return;
                }
                String result = backend.handle(action, payload);
                respond(ex, 200, "application/json", result);
            } catch (Throwable t) {
                System.err.println("[DesktopServer] RPC-Fehler: " + t);
                respond(ex, 200, "application/json", "{\"ok\":false,\"error\":\"Interner Fehler. Bitte versuche es erneut.\"}");
            }
        }
    }

    private static final class HealthHandler implements HttpHandler {
        @Override
        public void handle(HttpExchange ex) throws IOException {
            respond(ex, 200, "application/json", "{\"ok\":true}");
        }
    }

    private static final class StaticHandler implements HttpHandler {
        private final File root;

        StaticHandler(File root) {
            this.root = root;
        }

        @Override
        public void handle(HttpExchange ex) throws IOException {
            String path = ex.getRequestURI().getPath();
            if (path == null || path.isEmpty() || "/".equals(path)) {
                path = "/index.html";
            }
            if (path.contains("..")) {
                respond(ex, 400, "text/plain; charset=utf-8", "Ungueltiger Pfad");
                return;
            }
            File file = new File(root, path.substring(1)).getCanonicalFile();
            if (!file.getPath().startsWith(root.getPath()) || !file.isFile()) {
                respond(ex, 404, "text/plain; charset=utf-8", "Nicht gefunden");
                return;
            }
            byte[] data = Files.readAllBytes(file.toPath());
            Headers h = ex.getResponseHeaders();
            h.set("Cache-Control", "no-store");
            respond(ex, 200, mime(file.getName()), data);
        }
    }

    private static String mime(String name) {
        String n = name.toLowerCase();
        if (n.endsWith(".html")) return "text/html; charset=utf-8";
        if (n.endsWith(".css")) return "text/css; charset=utf-8";
        if (n.endsWith(".js")) return "application/javascript; charset=utf-8";
        if (n.endsWith(".svg")) return "image/svg+xml";
        if (n.endsWith(".png")) return "image/png";
        if (n.endsWith(".json")) return "application/json; charset=utf-8";
        if (n.endsWith(".ico")) return "image/x-icon";
        return "application/octet-stream";
    }

    private static byte[] readLimited(InputStream in, int max) throws IOException {
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        byte[] buf = new byte[8192];
        int total = 0;
        int n;
        while ((n = in.read(buf)) > 0) {
            total += n;
            if (total > max) {
                throw new IOException("Anfrage zu gross");
            }
            out.write(buf, 0, n);
        }
        return out.toByteArray();
    }

    private static void respond(HttpExchange ex, int status, String mime, String body) throws IOException {
        respond(ex, status, mime, body.getBytes(StandardCharsets.UTF_8));
    }

    private static void respond(HttpExchange ex, int status, String mime, byte[] body) throws IOException {
        ex.getResponseHeaders().set("Content-Type", mime);
        ex.sendResponseHeaders(status, body.length);
        try (OutputStream os = ex.getResponseBody()) {
            os.write(body);
        }
    }
}
