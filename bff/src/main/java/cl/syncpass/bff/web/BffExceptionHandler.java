package cl.syncpass.bff.web;

import java.util.Map;

import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.RestControllerAdvice;
import org.springframework.web.client.RestClientException;
import org.springframework.web.server.ResponseStatusException;

/** Manejador global de errores del BFF para respuestas uniformes ante indisponibilidad de Supabase. */
@RestControllerAdvice
public class BffExceptionHandler {

    @ExceptionHandler(ResponseStatusException.class)
    public ResponseEntity<Map<String, Object>> handleStatus(ResponseStatusException ex) {
        return ResponseEntity.status(ex.getStatusCode()).body(Map.of(
                "exito", false,
                "mensaje", ex.getReason() != null ? ex.getReason() : "Error en solicitud"));
    }

    @ExceptionHandler(RestClientException.class)
    public ResponseEntity<Map<String, Object>> handleUpstream(RestClientException ex) {
        return ResponseEntity.status(HttpStatus.SERVICE_UNAVAILABLE).body(Map.of(
                "exito", false,
                "mensaje", "Servicio de base de datos Supabase temporalmente no disponible: " + ex.getMessage()));
    }
}
