package com.cpt202.appointment_system.Services;

import java.net.URI;
import java.net.http.*;
import java.time.Duration;
import java.util.*;
import javax.annotation.PreDestroy;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;
import com.fasterxml.jackson.databind.*;
import com.google.auth.oauth2.*;
import com.google.firebase.*;
import com.google.firebase.auth.*;
import com.cpt202.appointment_system.Common.ApiException;

/** Trusted Firebase I/O. Credentials belong to the server, never to the mobile app. */
@Service
public class FirebaseService {
    private final String project, database;
    private final boolean enabled;
    private final ObjectMapper json;
    private final HttpClient http = HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(5)).build();
    private FirebaseApp app;
    private GoogleCredentials credentials;
    @Value("${pawpal.firebase.credentials-file:}") private String credentialsFile;
    public FirebaseService(@Value("${pawpal.firebase.enabled:false}") boolean enabled,
            @Value("${pawpal.firebase.project-id:}") String project,
            @Value("${pawpal.firebase.database-url:}") String database, ObjectMapper json) {
        this.enabled = enabled; this.project = project; this.database = database.replaceAll("/+$", ""); this.json = json;
    }
    private boolean emulator() { return System.getenv("FIREBASE_AUTH_EMULATOR_HOST") != null; }
    private synchronized FirebaseApp app() {
        if (!enabled) throw new ApiException(503, "Backend chưa bật kết nối Firebase.");
        if (app != null) return app;
        try {
            if (project.isBlank() || database.isBlank()) throw new IllegalStateException();
            if (emulator()) {
                // Unsigned emulator tokens must never grant access to a production database.
                String authHost = System.getenv("FIREBASE_AUTH_EMULATOR_HOST");
                if (!project.startsWith("demo-") || !authHost.matches("(127\\.0\\.0\\.1|localhost):[0-9]+")
                        || !database.matches("http://(127\\.0\\.0\\.1|localhost):[0-9]+")) throw new IllegalStateException();
                credentials = GoogleCredentials.create(new AccessToken("owner", new Date(Long.MAX_VALUE)));
            } else {
                if (!database.startsWith("https://") || System.getenv("FIREBASE_DATABASE_EMULATOR_HOST") != null) throw new IllegalStateException();
                GoogleCredentials source;
                if (credentialsFile == null || credentialsFile.isBlank()) source = GoogleCredentials.getApplicationDefault();
                else try (java.io.InputStream input = java.nio.file.Files.newInputStream(java.nio.file.Path.of(credentialsFile))) {
                    source = GoogleCredentials.fromStream(input);
                }
                if (source instanceof ServiceAccountCredentials && !project.equals(((ServiceAccountCredentials) source).getProjectId())) throw new IllegalStateException();
                credentials = source.createScoped(List.of(
                        "https://www.googleapis.com/auth/firebase.database", "https://www.googleapis.com/auth/userinfo.email"));
            }
            app = FirebaseApp.initializeApp(FirebaseOptions.builder().setProjectId(project).setCredentials(credentials)
                    // Spring Boot 2 manages an older Apache client. Auth needs no HTTP/2 transport.
                    .setHttpTransport(new com.google.api.client.http.javanet.NetHttpTransport())
                    .setConnectTimeout(5000).setReadTimeout(10000).build(), "pawpal-backend");
            return app;
        } catch (Exception e) { throw new ApiException(503, "Chưa cấu hình Firebase Admin hợp lệ trên backend."); }
    }
    @Value("${pawpal.firebase.preconnect:false}") private boolean preconnect;
    @Value("${pawpal.firebase.booking-scope:legacy}") private String bookingScope;

    // Initialize Admin and its OAuth/TLS connections while Spring builds the other beans.
    // Only read the existing lease timestamp. Never acquire a lease or cache an identity.
    @javax.annotation.PostConstruct
    void prepareConnections() {
        if (!preconnect || !enabled || emulator()) return;
        // Token verification and revocation use separate HTTPS hosts.
        for (String endpoint : List.of(
                "https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com",
                "https://identitytoolkit.googleapis.com/")) readers.execute(() -> {
            try {
                // Open the SDK transport to Google's public certificate host. No ID token
                // or credentials are sent. The SDK still owns key fetching and verification.
                var url = new com.google.api.client.http.GenericUrl(endpoint);
                var request = app().getOptions().getHttpTransport().createRequestFactory().buildHeadRequest(url);
                request.setConnectTimeout(2500).setReadTimeout(2500).setNumberOfRetries(0);
                request.setFollowRedirects(false).setThrowExceptionOnExecuteError(false);
                request.execute().ignore();
            } catch (java.io.IOException | RuntimeException unavailable) {
                org.slf4j.LoggerFactory.getLogger(FirebaseService.class)
                        .debug("Firebase host will be contacted during token verification.");
            }
        });
        readers.execute(() -> {
            try {
                FirebaseAuth.getInstance(app());
                read("backendLeases/booking/" + key(bookingScope));
            } catch (RuntimeException unavailable) {
                org.slf4j.LoggerFactory.getLogger(FirebaseService.class)
                        .warn("Firebase preconnect unavailable. Requests will retry normally.");
            }
        });
    }
    public record Identity(String uid, String email) {}
    public Identity verify(String token) {
        return verify(token, true);
    }
    public Identity verify(String token, boolean checkRevoked) {
        FirebaseApp current = app();
        try {
            FirebaseToken decoded = FirebaseAuth.getInstance(current).verifyIdToken(token, checkRevoked);
            if (decoded.getEmail() == null) throw new ApiException(401, "Tài khoản cần có email.");
            return new Identity(decoded.getUid(), decoded.getEmail());
        } catch (FirebaseAuthException | IllegalArgumentException e) {
            throw new ApiException(401, "Token Firebase không hợp lệ hoặc đã hết hạn. Vui lòng đăng nhập lại.");
        }
    }
    public record AuthenticatedAccount(Identity identity, Map<String, JsonNode> data) {}
    public AuthenticatedAccount authenticate(String token) {
        return authenticate(token, uid -> {});
    }
    // The lookup may only read. No authorization or writes until revocation has passed.
    public AuthenticatedAccount authenticate(String token, java.util.function.Consumer<String> lookup) {
        // Signature, issuer, audience and expiry must pass before trusting a path/UID.
        long started = System.nanoTime();
        Identity claims = verify(token, false);
        long verified = System.nanoTime();
        String uid = key(claims.uid());
        java.util.concurrent.Future<Identity> revocation = null;
        boolean complete = false;
        long deadline = System.nanoTime() + java.util.concurrent.TimeUnit.MILLISECONDS.toNanos(readTimeoutMs);
        try {
            // Revocation remains mandatory. Its network lookup can overlap the profile reads.
            revocation = readers.submit(() -> verify(token));
            Map<String, JsonNode> data = readMany(List.of("roles/" + uid, "users/" + uid), () -> lookup.accept(uid));
            long remaining = deadline - System.nanoTime();
            if (remaining <= 0) throw new java.util.concurrent.TimeoutException();
            long loaded = System.nanoTime();
            Identity trusted = revocation.get(remaining, java.util.concurrent.TimeUnit.NANOSECONDS);
            org.slf4j.LoggerFactory.getLogger(FirebaseService.class).debug(
                    "Auth timings ms verify={} profileAndSql={} revocationWait={}",
                    (verified-started)/1000000, (loaded-verified)/1000000, (System.nanoTime()-loaded)/1000000);
            if (!claims.equals(trusted)) throw new ApiException(401, "Token Firebase không nhất quán.");
            complete = true;
            return new AuthenticatedAccount(trusted, data);
        } catch (java.util.concurrent.RejectedExecutionException | java.util.concurrent.TimeoutException e) {
            throw new ApiException(503, "Xác thực Firebase quá thời gian hoặc đang quá tải. Hãy thử lại.");
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt(); throw new ApiException(503, "Xác thực Firebase bị gián đoạn.");
        } catch (java.util.concurrent.ExecutionException e) {
            if (e.getCause() instanceof ApiException) throw (ApiException) e.getCause();
            throw new ApiException(503, "Không xác thực được Firebase. Hãy thử lại.");
        } finally {
            if (!complete && revocation != null) { revocation.cancel(true); readers.purge(); }
        }
    }
    @Value("${pawpal.firebase.read-timeout-ms:8000}") private long readTimeoutMs = 8000;
    private final java.util.concurrent.ThreadPoolExecutor readers = new java.util.concurrent.ThreadPoolExecutor(
            8, 8, 0L, java.util.concurrent.TimeUnit.MILLISECONDS, new java.util.concurrent.ArrayBlockingQueue<>(128),
            new java.util.concurrent.ThreadPoolExecutor.AbortPolicy());
    public Map<String, JsonNode> readMany(Collection<String> paths) {
        return readMany(paths, () -> {});
    }
    public Map<String, JsonNode> readMany(Collection<String> paths, Runnable whileReading) {
        long deadline = System.nanoTime() + java.util.concurrent.TimeUnit.MILLISECONDS.toNanos(readTimeoutMs);
        return readMany(paths, whileReading, deadline);
    }
    public Map<String, JsonNode> readInBatches(Collection<String> paths) {
        long deadline = System.nanoTime() + java.util.concurrent.TimeUnit.MILLISECONDS.toNanos(readTimeoutMs);
        List<String> names = new ArrayList<>(new LinkedHashSet<>(paths));
        Map<String, JsonNode> result = new LinkedHashMap<>();
        int batchSize = 16;
        for (int start = 0; start < names.size(); start += batchSize) {
            result.putAll(readMany(names.subList(start, Math.min(start + batchSize, names.size())), () -> {}, deadline));
        }
        return result;
    }
    private Map<String, JsonNode> readMany(Collection<String> paths, Runnable whileReading, long deadline) {
        Map<String, java.util.concurrent.Future<JsonNode>> pending = new LinkedHashMap<>();
        boolean complete = false;
        try {
            for (String path : new LinkedHashSet<>(paths)) pending.put(path, readers.submit(() -> read(path)));
            whileReading.run();
            Map<String, JsonNode> values = new LinkedHashMap<>();
            for (var entry : pending.entrySet()) {
                long remaining = deadline - System.nanoTime();
                if (remaining <= 0) throw new java.util.concurrent.TimeoutException();
                values.put(entry.getKey(), entry.getValue().get(remaining, java.util.concurrent.TimeUnit.NANOSECONDS));
            }
            complete = true; return values;
        } catch (java.util.concurrent.RejectedExecutionException e) {
            throw new ApiException(503, "Firebase đang quá tải. Hãy thử lại sau.");
        } catch (java.util.concurrent.TimeoutException e) {
            throw new ApiException(503, "Đọc Firebase quá thời gian. Hãy thử lại.");
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt(); throw new ApiException(503, "Yêu cầu Firebase bị gián đoạn.");
        } catch (java.util.concurrent.ExecutionException e) {
            if (e.getCause() instanceof ApiException) throw (ApiException) e.getCause();
            throw new ApiException(503, "Không đọc được Firebase. Hãy thử lại.");
        } finally {
            if (!complete) { pending.values().forEach(task -> task.cancel(true)); readers.purge(); }
        }
    }
    public JsonNode read(String path) { return exchange("GET", path, null); }
    public void write(String path, Object value) { exchange("PUT", path, value); }
    public void remove(String path) { exchange("DELETE", path, null); }
    private static final java.util.regex.Pattern KEY = java.util.regex.Pattern.compile("[A-Za-z0-9_-]{1,128}");
    static boolean validKey(String value) { return value != null && KEY.matcher(value).matches(); }
    public static String key(String value) {
        if (!validKey(value)) throw new ApiException(400, "Mã Firebase không hợp lệ.");
        return value;
    }
    public record VersionedValue(JsonNode data, String etag) {}
    public VersionedValue readVersioned(String path) {
        HttpResponse<String> response = send("GET", path, null, "X-Firebase-ETag", "true");
        JsonNode data = parse(response);
        if (data == null || data.isNull()) return new VersionedValue(data, null);
        String etag = response.headers().firstValue("ETag")
                .orElseThrow(() -> new ApiException(503, "Chưa lấy được phiên bản hồ sơ Firebase."));
        return new VersionedValue(data, etag);
    }
    public boolean writeIfCurrent(String path, Object value, String etag) {
        return send("PUT", path, value, "if-match", etag).statusCode() == 200;
    }
    // Compare-and-set on a single server-only key, shared by all machines using this SQL scope.
    public boolean claimReconciliation(String scope, long intervalMs) {
        String path = "backendLeases/booking/" + key(scope);
        HttpResponse<String> current = send("GET", path, null, "X-Firebase-ETag", "true");
        long now = current.headers().firstValue("Date")
                .map(date -> java.time.ZonedDateTime.parse(date, java.time.format.DateTimeFormatter.RFC_1123_DATE_TIME)
                        .toInstant().toEpochMilli()).orElseGet(System::currentTimeMillis);
        if (parse(current).asLong(0) > now) return false;
        String etag = current.headers().firstValue("ETag").orElseThrow();
        return send("PUT", path, now + intervalMs, "if-match", etag).statusCode() == 200;
    }
    private JsonNode exchange(String method, String path, Object value) {
        return parse(send(method, path, value, null, null));
    }
    private JsonNode parse(HttpResponse<String> response) {
        try { return json.readTree(response.body()); }
        catch (com.fasterxml.jackson.core.JsonProcessingException e) {
            throw new ApiException(503, "Phản hồi Firebase không hợp lệ.");
        }
    }
    private HttpResponse<String> send(String method, String path, Object value, String header, String headerValue) {
        app();
        try {
            credentials.refreshIfExpired();
            String suffix = emulator() ? "?ns=" + project + "-default-rtdb" : "";
            HttpRequest.Builder builder = HttpRequest.newBuilder(URI.create(database + "/" + path + ".json" + suffix))
                    .timeout(Duration.ofSeconds(10)).header("Authorization", "Bearer " + credentials.getAccessToken().getTokenValue())
                    .header("Content-Type", "application/json");
            if (header != null) builder.header(header, headerValue);
            HttpRequest request = builder.method(method, value == null ? HttpRequest.BodyPublishers.noBody() : HttpRequest.BodyPublishers.ofString(json.writeValueAsString(value))).build();
            HttpResponse<String> response = http.send(request, HttpResponse.BodyHandlers.ofString());
            if (response.statusCode() == 412 && "if-match".equals(header)) return response;
            if (response.statusCode() != 200) throw new IllegalStateException();
            return response;
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt(); throw new ApiException(503, "Yêu cầu Firebase bị gián đoạn. Hãy thử lại.");
        } catch (Exception e) { throw new ApiException(503, "Không đọc/ghi được Firebase. Chưa thể xác nhận thao tác."); }
    }
    @PreDestroy public synchronized void close() { readers.shutdownNow(); if (app != null) app.delete(); }
}
