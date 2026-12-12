package com.trisysit.filetransfer.repository;

import com.trisysit.filetransfer.entity.AppSetting;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.Optional;

public interface AppSettingRepository extends JpaRepository<AppSetting, String> {
    Optional<AppSetting> findBySettingKey(String settingKey);
}
