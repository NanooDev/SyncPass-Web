package cl.syncpass.bff.security;

import java.util.List;
import java.util.Map;

import cl.syncpass.bff.service.SupabaseGatewayService;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;

import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.when;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.jwt;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.options;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@SpringBootTest(properties = "gateway.secret=gw-secret-test")
@AutoConfigureMockMvc
class ApiGatewaySecretFilterTest {

    @Autowired
    MockMvc mockMvc;

    @MockitoBean
    SupabaseGatewayService supabase;

    @Test
    void rechazaSinHeaderDeApiGatewayAunqueExistaJwtValido() throws Exception {
        mockMvc.perform(get("/api/talleres")
                        .with(jwt().authorities(new SimpleGrantedAuthority("ROLE_volunteer"))))
                .andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.exito").value(false))
                .andExpect(jsonPath("$.mensaje").value("Acceso denegado: header X-Api-Token de API Gateway inválido o faltante"));

        mockMvc.perform(get("/api/talleres")
                        .header("X-Api-Token", "secreto-incorrecto")
                        .with(jwt().authorities(new SimpleGrantedAuthority("ROLE_volunteer"))))
                .andExpect(status().isUnauthorized());
    }

    @Test
    void permiteAccesoConHeaderValidoYOptionsCors() throws Exception {
        when(supabase.select(anyString())).thenReturn(List.of(Map.of("id_evento", "e1", "nombre_actividad", "Taller GW")));

        mockMvc.perform(get("/api/talleres")
                        .header("X-Api-Token", "gw-secret-test")
                        .with(jwt().authorities(new SimpleGrantedAuthority("ROLE_volunteer"))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.exito").value(true))
                .andExpect(jsonPath("$.datos[0].id").value("e1"))
                .andExpect(jsonPath("$.datos[0].name").value("Taller GW"));

        mockMvc.perform(get("/api/talleres")
                        .header("X-Gateway-Secret", "gw-secret-test")
                        .with(jwt().authorities(new SimpleGrantedAuthority("ROLE_admin"))))
                .andExpect(status().isOk());

        mockMvc.perform(options("/api/talleres")
                        .header("Origin", "http://localhost:5173")
                        .header("Access-Control-Request-Method", "GET"))
                .andExpect(status().isOk());
    }
}
