package cl.syncpass.bff.security;

import java.util.List;

import org.junit.jupiter.api.Test;
import org.springframework.security.oauth2.jwt.Jwt;

import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

class AudienceValidatorTest {

    @Test
    void aceptaAudienciaEnClaimAudOCognitoClientId() {
        var validator = new AudienceValidator("https://sync-pass-api");

        Jwt auth0Jwt = Jwt.withTokenValue("t1")
                .header("alg", "none")
                .subject("u1")
                .audience(List.of("https://sync-pass-api"))
                .build();
        assertFalse(validator.validate(auth0Jwt).hasErrors());

        var cognitoValidator = new AudienceValidator("client-123");
        Jwt cognitoJwt = Jwt.withTokenValue("t2")
                .header("alg", "none")
                .subject("u2")
                .claim("client_id", "client-123")
                .build();
        assertFalse(cognitoValidator.validate(cognitoJwt).hasErrors());
    }

    @Test
    void rechazaAudienciaYClientIdInvalidos() {
        var validator = new AudienceValidator("https://sync-pass-api");
        Jwt wrongJwt = Jwt.withTokenValue("t3")
                .header("alg", "none")
                .subject("u3")
                .audience(List.of("https://other-api"))
                .claim("client_id", "wrong-client")
                .build();

        var result = validator.validate(wrongJwt);
        assertTrue(result.hasErrors());
        assertTrue(result.getErrors().stream().anyMatch(e -> "invalid_token".equals(e.getErrorCode())));

        Jwt missingBothJwt = Jwt.withTokenValue("t4")
                .header("alg", "none")
                .subject("u4")
                .build();
        assertTrue(validator.validate(missingBothJwt).hasErrors());
    }
}
