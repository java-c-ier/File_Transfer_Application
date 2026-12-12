package com.trisysit.filetransfer.controller;

import com.trisysit.filetransfer.dto.SettingsRequest;
import com.trisysit.filetransfer.service.SettingsService;
import com.trisysit.filetransfer.service.StatsService;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

import java.security.Principal;
import java.util.Map;

/** Lives under /api/admin, so SecurityConfig already limits it to admins. */
@RestController
@RequestMapping("/api/admin/settings")
public class SettingsController {

    private static final Logger log = LoggerFactory.getLogger(SettingsController.class);

    private final SettingsService settings;
    private final StatsService statsService;

    public SettingsController(SettingsService settings, StatsService statsService) {
        this.settings     = settings;
        this.statsService = statsService;
    }

    @GetMapping
    public Map<String, Object> get() {
        return current();
    }

    @PutMapping
    public ResponseEntity<Map<String, Object>> update(@RequestBody SettingsRequest req, Principal principal) {
        if (req.maxFileSizeMb() == null) {
            return ResponseEntity.badRequest().body(Map.of("error", "maxFileSizeMb is required"));
        }
        try {
            long before = settings.maxFileSizeMb();
            settings.setMaxFileSizeMb(req.maxFileSizeMb());
            statsService.invalidateAll(); // cached stats carry the old limit
            log.info("[ADMIN] set_max_file_size from={}MB to={}MB by={}", before, req.maxFileSizeMb(), principal.getName());
        } catch (IllegalArgumentException e) {
            return ResponseEntity.badRequest().body(Map.of("error", e.getMessage()));
        }
        return ResponseEntity.ok(current());
    }

    private Map<String, Object> current() {
        return Map.of(
                "maxFileSizeMb",        settings.maxFileSizeMb(),
                "minAllowedFileSizeMb", SettingsService.MIN_FILE_SIZE_MB,
                "maxAllowedFileSizeMb", SettingsService.MAX_FILE_SIZE_MB);
    }
}
