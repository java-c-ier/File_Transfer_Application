package com.trisysit.filetransfer.service;

import com.trisysit.filetransfer.entity.AppSetting;
import com.trisysit.filetransfer.repository.AppSettingRepository;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * Settings an admin changes from the panel. Until one is saved, the value comes from
 * application.properties; after that, the saved value wins and survives restarts.
 */
@Service
public class SettingsService {

    public static final long MIN_FILE_SIZE_MB = 1;
    public static final long MAX_FILE_SIZE_MB = 1_048_576; // 1 TB

    private static final String MAX_FILE_SIZE_KEY = "max_file_size_mb";

    private final AppSettingRepository repo;
    private final long defaultMaxFileSizeMb;

    // Uploads read this on every request, so keep it out of the database's way.
    private volatile Long cachedMaxFileSizeMb;

    public SettingsService(AppSettingRepository repo,
                           @Value("${app.max-file-size-mb:10240}") long defaultMaxFileSizeMb) {
        this.repo = repo;
        this.defaultMaxFileSizeMb = defaultMaxFileSizeMb;
    }

    public long maxFileSizeMb() {
        Long cached = cachedMaxFileSizeMb;
        if (cached != null) return cached;
        long loaded = repo.findBySettingKey(MAX_FILE_SIZE_KEY)
                .map(s -> parseOrDefault(s.getSettingValue()))
                .orElse(defaultMaxFileSizeMb);
        cachedMaxFileSizeMb = loaded;
        return loaded;
    }

    public long maxFileSizeBytes() {
        return maxFileSizeMb() * 1024 * 1024;
    }

    @Transactional
    public long setMaxFileSizeMb(long mb) {
        if (mb < MIN_FILE_SIZE_MB || mb > MAX_FILE_SIZE_MB) {
            throw new IllegalArgumentException(
                    "Maximum file size must be between " + MIN_FILE_SIZE_MB + " MB and " + MAX_FILE_SIZE_MB + " MB");
        }
        AppSetting setting = repo.findBySettingKey(MAX_FILE_SIZE_KEY).orElseGet(AppSetting::new);
        setting.setSettingKey(MAX_FILE_SIZE_KEY);
        setting.setSettingValue(String.valueOf(mb));
        repo.save(setting);
        cachedMaxFileSizeMb = mb;
        return mb;
    }

    private long parseOrDefault(String value) {
        try {
            return Long.parseLong(value.trim());
        } catch (NumberFormatException e) {
            return defaultMaxFileSizeMb;
        }
    }
}
