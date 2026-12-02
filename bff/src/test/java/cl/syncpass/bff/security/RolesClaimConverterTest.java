package cl.syncpass.bff.security;

import java.util.List;

import org.junit.jupiter.api.Test;
import org.springframework.security.oauth2.jwt.Jwt;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

class RolesClaimConverterTest {

    private static final String CLAIM = "https://sync-pass/roles";

    private static Jwt jwtWithRoles(Object roles) {
        return Jwt.withTokenValue("token")
                .header("alg", "none")
                .subject("user")
                .claim(CLAIM, roles)
                .build();
    }

    @Test
    void convierteRolesEnAuthoritiesYFiltraNoStrings() {
        var auth = new RolesClaimConverter(CLAIM)
                .convert(jwtWithRoles(List.of("ADMIN", "volunteer", 42, " coordinator ", "cliente", "administrador")));

        var roles = auth.getAuthorities().stream()
                .map(Object::toString)
                .toList();
        assertTrue(roles.contains("ROLE_admin"));
        assertTrue(roles.contains("ROLE_volunteer"));
        assertTrue(roles.contains("ROLE_coordinator"));
        assertTrue(roles.contains("ROLE_attendee"));
        assertEquals(4, roles.size());
    }

    @Test
    void sinClaimONoListaNoDaAuthorities() {
        var auth = new RolesClaimConverter(CLAIM)
                .convert(Jwt.withTokenValue("token")
                        .header("alg", "none")
                        .subject("user")
                        .build());
        assertEquals(0, auth.getAuthorities().size());

        var strClaimAuth = new RolesClaimConverter(CLAIM).convert(jwtWithRoles("admin"));
        assertEquals(0, strClaimAuth.getAuthorities().size());
    }
}
