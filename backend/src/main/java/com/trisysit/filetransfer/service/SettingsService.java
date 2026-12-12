package com.trisysit.filetransfer.service;

import com.trisysit.filetransfer.entity.AppSetting;
import com.trisysit.filetransfer.repository.AppSettingRepository;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.Locale;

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
    private final Path uploadDir;
    private final long defaultMaxFileSizeMb;

    // Uploads read this on every request, so keep it out of the database's way.
    private volatile Long cachedMaxFileSizeMb;

    public SettingsService(AppSettingRepository repo, Path uploadDir,
                           @Value("${app.max-file-size-mb:10240}") long defaultMaxFileSizeMb) {
        this.repo = repo;
        this.uploadDir = uploadDir;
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

    /** Free space on the disk uploads are written to, in bytes, or -1 if it cannot be read. */
    public long availableBytes() {
        try {
            return Files.getFileStore(uploadDir).getUsableSpace();
        } catch (IOException e) {
            return -1;
        }
    }

    @Transactional
    public long setMaxFileSizeMb(long mb) {
        if (mb < MIN_FILE_SIZE_MB || mb > MAX_FILE_SIZE_MB) {
            throw new IllegalArgumentException(
                    "Maximum file size must be between " + MIN_FILE_SIZE_MB + " MB and " + MAX_FILE_SIZE_MB + " MB");
        }
        // A limit above the free space would let an upload start and then fail partway through.
        long available = availableBytes();
        if (available < 0) {
            throw new IllegalArgumentException("Could not check the free disk space on the server, so the limit was not changed");
        }
        if (mb * 1024 * 1024 > available) {
            String freeMb = String.format(Locale.ROOT, "%,d MB", available / (1024 * 1024));
            throw new IllegalArgumentException("Only " + describe(available) + " (" + freeMb + ") is free on the server, so the limit cannot be "
                    + describe(mb * 1024 * 1024) + ". Choose " + freeMb + " or less, or free up space first");
        }
        AppSetting setting = repo.findBySettingKey(MAX_FILE_SIZE_KEY).orElseGet(AppSetting::new);
        setting.setSettingKey(MAX_FILE_SIZE_KEY);
        setting.setSettingValue(String.valueOf(mb));
        repo.save(setting);
        cachedMaxFileSizeMb = mb;
        return mb;
    }

    private static String describe(long bytes) {
        double gb = bytes / (1024.0 * 1024 * 1024);
        return gb >= 1 ? String.format(Locale.ROOT, "%.1f GB", gb)
                       : String.format(Locale.ROOT, "%d MB", bytes / (1024 * 1024));
    }

    private long parseOrDefault(String value) {
        try {
            return Long.parseLong(value.trim());
        } catch (NumberFormatException e) {
            return defaultMaxFileSizeMb;
        }
    }
}
