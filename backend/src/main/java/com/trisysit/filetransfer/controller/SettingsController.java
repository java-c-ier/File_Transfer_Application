package com.trisysit.filetransfer.controller;

import com.trisysit.filetransfer.dto.SettingsRequest;
import com.trisysit.filetransfer.service.SettingsService;
import com.trisysit.filetransfer.service.StatsService;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

import java.security.Principal;
import java.util.LinkedHashMap;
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
            Map<String, Object> body = current();
            body.put("error", e.getMessage()); // current() carries the free space so the page can show it
            return ResponseEntity.badRequest().body(body);
        }
        return ResponseEntity.ok(current());
    }

    private Map<String, Object> current() {
        long available = settings.availableBytes();
        Map<String, Object> body = new LinkedHashMap<>();
        body.put("maxFileSizeMb",        settings.maxFileSizeMb());
        body.put("minAllowedFileSizeMb", SettingsService.MIN_FILE_SIZE_MB);
        body.put("maxAllowedFileSizeMb", SettingsService.MAX_FILE_SIZE_MB);
        body.put("availableMb",          available < 0 ? -1 : available / (1024 * 1024));
        return body;
    }
}
