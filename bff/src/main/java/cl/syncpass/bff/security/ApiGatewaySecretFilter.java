package cl.syncpass.bff.security;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;

import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import org.springframework.web.filter.OncePerRequestFilter;

/**
 * Filtro opcional para validar el secreto compartido inyectado por AWS API Gateway
 * (headers X-Api-Token o X-Gateway-Secret) antes de delegar en Spring Security OAuth2.
 */
public class ApiGatewaySecretFilter extends OncePerRequestFilter {

    private final String expectedSecret;

    public ApiGatewaySecretFilter(String expectedSecret) {
        this.expectedSecret = expectedSecret == null ? "" : expectedSecret.trim();
    }

    @Override
    protected void doFilterInternal(
            HttpServletRequest request,
            HttpServletResponse response,
            FilterChain filterChain)
            throws ServletException, IOException {
        if (expectedSecret.isEmpty() || "OPTIONS".equalsIgnoreCase(request.getMethod())) {
            filterChain.doFilter(request, response);
            return;
        }

        String provided = request.getHeader("X-Api-Token");
        if (provided == null || provided.isBlank()) {
            provided = request.getHeader("X-Gateway-Secret");
        }

        boolean valid = provided != null && MessageDigest.isEqual(
                expectedSecret.getBytes(StandardCharsets.UTF_8),
                provided.trim().getBytes(StandardCharsets.UTF_8));
        if (!valid) {
            response.setStatus(HttpServletResponse.SC_UNAUTHORIZED);
            response.setContentType("application/json;charset=UTF-8");
            response.getWriter().write(
                    "{\"exito\":false,\"mensaje\":\"Acceso denegado: header X-Api-Token de API Gateway inválido o faltante\"}");
            return;
        }

        filterChain.doFilter(request, response);
    }
}
