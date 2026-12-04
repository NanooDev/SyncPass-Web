package cl.syncpass.bff.web;

import java.io.OutputStream;
import java.net.InetSocketAddress;
import java.nio.charset.StandardCharsets;
import java.util.List;
import java.util.Map;

import cl.syncpass.bff.service.SupabaseGatewayService;
import com.sun.net.httpserver.HttpServer;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.MediaType;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.web.client.RestClientException;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.doNothing;
import static org.mockito.Mockito.when;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.jwt;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@SpringBootTest
@AutoConfigureMockMvc
class BffRbacControllersTest {

    @Autowired
    MockMvc mockMvc;

    @MockitoBean
    SupabaseGatewayService supabase;

    @Test
    void healthEndpointEsPublicoSinToken() throws Exception {
        mockMvc.perform(get("/api/health"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.service").value("syncpass-bff"))
                .andExpect(jsonPath("$.status").value("UP"));
    }

    @Test
    void endpointsProtegidosRechazanSinToken() throws Exception {
        mockMvc.perform(get("/api/talleres")).andExpect(status().isUnauthorized());
        mockMvc.perform(get("/api/asistencias")).andExpect(status().isUnauthorized());
        mockMvc.perform(get("/api/encuestas")).andExpect(status().isUnauthorized());
        mockMvc.perform(post("/api/notificar")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"email\":\"a@duocuc.cl\",\"message\":\"hola\"}"))
                .andExpect(status().isUnauthorized());
    }

    @Test
    void voluntarioNoPuedeCrearTalleresNiEmitirPush() throws Exception {
        mockMvc.perform(post("/api/talleres")
                        .with(jwt().authorities(new SimpleGrantedAuthority("ROLE_volunteer")))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"name\":\"Taller Test\",\"location\":\"Sede\"}"))
                .andExpect(status().isForbidden());

        mockMvc.perform(post("/api/notificar")
                        .with(jwt().authorities(new SimpleGrantedAuthority("ROLE_volunteer")))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"email\":\"a@duocuc.cl\",\"message\":\"hola\"}"))
                .andExpect(status().isForbidden());
    }

    private static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.JwtRequestPostProcessor jwtRole(String role) {
        return jwt().authorities(new SimpleGrantedAuthority("ROLE_" + role));
    }

    @Test
    void coordinatorGestionaCrudDeTalleresYValidaErrores() throws Exception {
        Map<String, Object> row = Map.of(
                "id_evento", "00000000-0000-0000-0002-000000000001",
                "nombre_actividad", "Alfabetizacion Digital",
                "recinto", "Sede El Roble",
                "cupos_maximos", 35,
                "estado", "en_curso");
        when(supabase.select(anyString())).thenReturn(List.of(row));
        when(supabase.insert(anyString(), any(), anyString())).thenReturn(List.of(row));
        when(supabase.patch(anyString(), any())).thenReturn(List.of(row));
        doNothing().when(supabase).delete(anyString());

        mockMvc.perform(get("/api/talleres").with(jwtRole("coordinator")))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.datos[0].status").value("En curso"));

        mockMvc.perform(post("/api/talleres")
                        .with(jwtRole("coordinator"))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"name\":\"Taller Nuevo\",\"location\":\"Maipu\",\"capacity\":25,\"status\":\"Finalizado\"}"))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.exito").value(true));

        mockMvc.perform(put("/api/talleres")
                        .with(jwtRole("coordinator"))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"id\":\"00000000-0000-0000-0002-000000000001\",\"name\":\"Editado\",\"status\":\"cancelado\",\"capacity\":50}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.exito").value(true));

        mockMvc.perform(put("/api/talleres")
                        .with(jwtRole("coordinator"))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"name\":\"Sin ID\"}"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.exito").value(false));

        mockMvc.perform(delete("/api/talleres")
                        .param("id", "00000000-0000-0000-0002-000000000001")
                        .with(jwtRole("coordinator")))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.exito").value(true));

        mockMvc.perform(delete("/api/talleres").param("id", " ").with(jwtRole("coordinator")))
                .andExpect(status().isBadRequest());
    }

    @Test
    void asistenciasYEncuestasSoportanListarCrearYValidaciones() throws Exception {
        when(supabase.select(anyString())).thenReturn(List.of(Map.of("id_beneficiario", "ben-123")));
        when(supabase.insert(anyString(), any(), anyString())).thenReturn(List.of(Map.of("id_registro", "r1")));

        var volJwt = jwt().authorities(new SimpleGrantedAuthority("ROLE_volunteer"));
        var coordJwt = jwt().authorities(new SimpleGrantedAuthority("ROLE_coordinator"));
        var attJwt = jwt().authorities(new SimpleGrantedAuthority("ROLE_attendee"));

        mockMvc.perform(get("/api/asistencias").with(volJwt))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.exito").value(true));

        mockMvc.perform(post("/api/asistencias/sync")
                        .with(volJwt)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"registros\":[{\"rut\":\"BEN-1\",\"nombreBeneficiario\":\"Ana\"}]}"))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.sincronizados").value(1));

        // Registro individual creando beneficiario nuevo
        when(supabase.select(anyString())).thenReturn(List.of());
        when(supabase.insert(anyString(), any(), anyString())).thenReturn(List.of(Map.of("id_beneficiario", "ben-nuevo")));
        mockMvc.perform(post("/api/asistencias")
                        .with(volJwt)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"codigoQr\":\"QR-99\",\"tallerId\":\"invalido\"}"))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.sincronizados").value(1));

        // Lote vacío o sin rut/qr -> 400
        mockMvc.perform(post("/api/asistencias/sync")
                        .with(volJwt)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"registros\":[]}"))
                .andExpect(status().isBadRequest());
        mockMvc.perform(post("/api/asistencias")
                        .with(volJwt)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"nombreBeneficiario\":\"Sin rut\"}"))
                .andExpect(status().isBadRequest());

        // Encuestas
        mockMvc.perform(get("/api/encuestas").with(coordJwt))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.exito").value(true));
        mockMvc.perform(post("/api/encuestas")
                        .with(attJwt)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"tallerId\":\"00000000-0000-0000-0002-000000000001\",\"calificacionEstrellas\":5,\"utilidad\":5}"))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.exito").value(true));
    }

    @Test
    void supabaseCaidoDevuelve503YNotificarValidaYDespachaEnLoopback() throws Exception {
        when(supabase.select(anyString())).thenThrow(new RestClientException("ENOTFOUND nxbsqkpnkawbkdksmnym.supabase.co"));
        mockMvc.perform(get("/api/talleres")
                        .with(jwt().authorities(new SimpleGrantedAuthority("ROLE_attendee"))))
                .andExpect(status().isServiceUnavailable())
                .andExpect(jsonPath("$.exito").value(false));

        var adminJwt = jwt().authorities(new SimpleGrantedAuthority("ROLE_admin"));
        mockMvc.perform(get("/api/notificar/topic/Docente@duocuc.cl").with(adminJwt))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.success").value(true));
        mockMvc.perform(post("/api/notificar")
                        .with(adminJwt)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"email\":\"docente@duocuc.cl\",\"message\":\" \"}"))
                .andExpect(status().isBadRequest());
        mockMvc.perform(post("/api/notificar")
                        .with(adminJwt)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"email\":\"\",\"message\":\"Aviso\"}"))
                .andExpect(status().isBadRequest());

        // Prueba directa de NotificarController contra servidor HTTP local real verificando método, headers y cuerpo
        var outboundMethod = new java.util.concurrent.atomic.AtomicReference<String>("");
        var outboundPath = new java.util.concurrent.atomic.AtomicReference<String>("");
        var outboundTitle = new java.util.concurrent.atomic.AtomicReference<String>("");
        var outboundPriority = new java.util.concurrent.atomic.AtomicReference<String>("");
        var outboundBody = new java.util.concurrent.atomic.AtomicReference<String>("");
        HttpServer server = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
        server.createContext("/", ex -> {
            outboundMethod.set(ex.getRequestMethod());
            outboundPath.set(ex.getRequestURI().getPath());
            outboundTitle.set(ex.getRequestHeaders().getFirst("Title"));
            outboundPriority.set(ex.getRequestHeaders().getFirst("Priority"));
            outboundBody.set(new String(ex.getRequestBody().readAllBytes(), StandardCharsets.UTF_8));
            byte[] ok = "ok".getBytes(StandardCharsets.UTF_8);
            ex.sendResponseHeaders(200, ok.length);
            try (OutputStream os = ex.getResponseBody()) {
                os.write(ok);
            }
            ex.close();
        });
        server.start();
        try {
            var controller = new NotificarController("http://127.0.0.1:" + server.getAddress().getPort());
            var resp = controller.notifyUser(Map.of(
                    "email", "docente@duocuc.cl",
                    "title", "Alerta\nLimpia",
                    "message", "M".repeat(600),
                    "priority", "urgent"));
            assertEquals(200, resp.getStatusCode().value());
            String expectedTopic = String.valueOf(resp.getBody().get("topic"));
            assertTrue(expectedTopic.startsWith("app_vibe_"));
            assertEquals("POST", outboundMethod.get());
            assertEquals("/" + expectedTopic, outboundPath.get());
            assertEquals("Alerta Limpia", outboundTitle.get());
            assertEquals("urgent", outboundPriority.get());
            assertEquals(500, outboundBody.get().length());
        } finally {
            server.stop(0);
        }
    }
}
