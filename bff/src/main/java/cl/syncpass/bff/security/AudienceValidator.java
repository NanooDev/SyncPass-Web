package cl.syncpass.bff.security;

import org.springframework.security.oauth2.core.OAuth2Error;
import org.springframework.security.oauth2.core.OAuth2TokenValidator;
import org.springframework.security.oauth2.core.OAuth2TokenValidatorResult;
import org.springframework.security.oauth2.jwt.Jwt;

/** Rechaza tokens cuya audience no sea la del API registrada en Auth0. */
public class AudienceValidator implements OAuth2TokenValidator<Jwt> {

    private final String audience;

    public AudienceValidator(String audience) {
        this.audience = audience;
    }

    @Override
    public OAuth2TokenValidatorResult validate(Jwt jwt) {
        String clientId = jwt.getClaimAsString("client_id");
        boolean matchesAud = jwt.getAudience() != null && jwt.getAudience().contains(audience);
        boolean matchesCognitoClient = audience != null && audience.equals(clientId);
        if (matchesAud || matchesCognitoClient) {
            return OAuth2TokenValidatorResult.success();
        }
        return OAuth2TokenValidatorResult.failure(
                new OAuth2Error("invalid_token", "Audience o client_id inválido: " + audience, null));
    }
}
