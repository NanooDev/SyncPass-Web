package cl.syncpass.bff.service;

import java.io.OutputStream;
import java.net.InetSocketAddress;
import java.nio.charset.StandardCharsets;
import java.util.List;
import java.util.Map;
import java.util.concurrent.atomic.AtomicReference;

import cl.syncpass.bff.config.SupabaseProperties;
import com.sun.net.httpserver.HttpServer;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.web.client.RestClientException;
import org.springframework.web.server.ResponseStatusException;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

class SupabaseGatewayServiceTest {

    private HttpServer server;
    private String baseUrl;
    private final AtomicReference<String> lastMethod = new AtomicReference<>("");
    private final AtomicReference<String> lastPrefer = new AtomicReference<>("");
    private final AtomicReference<String> lastApikey = new AtomicReference<>("");
    private final AtomicReference<String> lastAuth = new AtomicReference<>("");
    private final AtomicReference<String> lastBody = new AtomicReference<>("");
    private volatile int statusToReturn = 200;
    private volatile String responseBody = "[{\"id\":\"row-1\"}]";

    @BeforeEach
    void startServer() throws Exception {
        server = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
        server.createContext("/rest/v1/", exchange -> {
            lastMethod.set(exchange.getRequestMethod());
            lastPrefer.set(String.valueOf(exchange.getRequestHeaders().getFirst("Prefer")));
            lastApikey.set(String.valueOf(exchange.getRequestHeaders().getFirst("apikey")));
            lastAuth.set(String.valueOf(exchange.getRequestHeaders().getFirst("Authorization")));
            lastBody.set(new String(exchange.getRequestBody().readAllBytes(), StandardCharsets.UTF_8));
            byte[] bytes = responseBody.getBytes(StandardCharsets.UTF_8);
            exchange.getResponseHeaders().set("Content-Type", "application/json");
            exchange.sendResponseHeaders(statusToReturn, statusToReturn == 204 ? -1 : bytes.length);
            if (statusToReturn != 204) {
                try (OutputStream os = exchange.getResponseBody()) {
                    os.write(bytes);
                }
            }
            exchange.close();
        });
        server.start();
        baseUrl = "http://127.0.0.1:" + server.getAddress().getPort();
    }

    @AfterEach
    void stopServer() {
        if (server != null) server.stop(0);
    }

    @Test
    void ejecutaSelectInsertPatchYDeleteContraRestV1() {
        var service = new SupabaseGatewayService(new SupabaseProperties(baseUrl, null, "secret-key"));

        List<Map<String, Object>> selected = service.select("evento_taller?select=*");
        assertEquals("GET", lastMethod.get());
        assertEquals("row-1", selected.get(0).get("id"));

        List<Map<String, Object>> inserted = service.insert("evento_taller", Map.of("nombre", "Taller"), "return=representation");
        assertEquals("POST", lastMethod.get());
        assertEquals("return=representation", lastPrefer.get());
        assertEquals("row-1", inserted.get(0).get("id"));

        List<Map<String, Object>> patched = service.patch("evento_taller?id_evento=eq.1", Map.of("estado", "activo"));
        assertEquals("PATCH", lastMethod.get());
        assertEquals("secret-key", lastApikey.get());
        assertEquals("Bearer secret-key", lastAuth.get());
        assertTrue(lastBody.get().contains("\"estado\":\"activo\""));
        assertEquals(1, patched.size());

        responseBody = "";
        assertEquals(0, service.select("evento_taller?select=*").size());

        statusToReturn = 204;
        service.delete("evento_taller?id_evento=eq.1");
        assertEquals("DELETE", lastMethod.get());
    }

    @Test
    void rechazaSinSupabaseKeyYPropagaErrorDeUpstream() {
        var missingKeyService = new SupabaseGatewayService(new SupabaseProperties(baseUrl, null, ""));
        var ex = assertThrows(ResponseStatusException.class, () -> missingKeyService.select("usuario"));
        assertEquals(503, ex.getStatusCode().value());

        statusToReturn = 500;
        responseBody = "{\"message\":\"DB down\"}";
        var service = new SupabaseGatewayService(new SupabaseProperties(baseUrl, null, "secret-key"));
        var restEx = assertThrows(RestClientException.class, () -> service.select("usuario"));
        assertTrue(restEx.getMessage().contains("500"));
    }
}
