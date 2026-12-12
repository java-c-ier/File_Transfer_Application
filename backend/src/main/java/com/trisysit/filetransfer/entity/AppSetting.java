package com.trisysit.filetransfer.entity;

import jakarta.persistence.*;

/** A runtime setting an admin can change without touching the server. */
@Entity
@Table(name = "app_setting")
public class AppSetting extends BaseEntity {

    // "key" is reserved in MySQL, hence the prefix.
    @Column(name = "setting_key", nullable = false, unique = true, length = 100)
    private String settingKey;

    @Column(name = "setting_value", nullable = false, length = 255)
    private String settingValue;

    public AppSetting() {}

    public String getSettingKey()            { return settingKey; }
    public void setSettingKey(String v)      { this.settingKey = v; }
    public String getSettingValue()          { return settingValue; }
    public void setSettingValue(String v)    { this.settingValue = v; }
}
