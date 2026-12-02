package cl.syncpass.bff.security;

import java.util.Collection;
import java.util.List;
import java.util.Map;

import org.springframework.core.convert.converter.Converter;
import org.springframework.security.authentication.AbstractAuthenticationToken;
import org.springframework.security.core.GrantedAuthority;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.security.oauth2.server.resource.authentication.JwtAuthenticationToken;

/**
 * Convierte el custom claim de roles en authorities {@code ROLE_<slug>} normalizadas
 * (admin/administrador -> ROLE_admin, cliente/beneficiario/attendee -> ROLE_attendee, etc.).
 */
public class RolesClaimConverter implements Converter<Jwt, AbstractAuthenticationToken> {

    private static final Map<String, String> ROLE_ALIASES = Map.of(
            "administrador", "admin",
            "docente", "coordinator",
            "cliente", "attendee",
            "beneficiario", "attendee",
            "vecino", "attendee",
            "voluntario", "volunteer",
            "estudiante_voluntario", "volunteer");

    private final String rolesClaim;

    public RolesClaimConverter(String rolesClaim) {
        this.rolesClaim = rolesClaim;
    }

    @Override
    @SuppressWarnings("unchecked")
    public AbstractAuthenticationToken convert(Jwt jwt) {
        Object claim = jwt.getClaim(rolesClaim);
        Collection<GrantedAuthority> authorities = List.of();
        if (claim instanceof List<?> roles) {
            authorities = roles.stream()
                    .filter(String.class::isInstance)
                    .map(String.class::cast)
                    .map(String::trim)
                    .map(String::toLowerCase)
                    .filter(role -> !role.isEmpty())
                    .map(role -> ROLE_ALIASES.getOrDefault(role, role))
                    .distinct()
                    .map(role -> new SimpleGrantedAuthority("ROLE_" + role))
                    .map(GrantedAuthority.class::cast)
                    .toList();
        }
        return new JwtAuthenticationToken(jwt, authorities);
    }
}
