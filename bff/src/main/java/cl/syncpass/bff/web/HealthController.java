package cl.syncpass.bff.web;

import java.time.Instant;
import java.util.Map;

import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

/** Endpoint público de verificación de salud para AWS API Gateway / EC2 / Balanceadores. */
@RestController
@RequestMapping("/api/health")
public class HealthController {

    @GetMapping
    public Map<String, Object> health() {
        return Map.of(
                "service", "syncpass-bff",
                "status", "UP",
                "timestamp", Instant.now().toString());
    }
}
