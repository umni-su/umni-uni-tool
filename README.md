# UMNI UNI Tool - управление контроллерами UMNI из приложения (Android, Windows)

Экосистема содержит в себе программное обеспечение для централизованного управления контроллерами. Так как контроллер UMNI создан на базе ESP32, данное программное обеспечение подойдет для управления любым совместимым контроллером ESP32. Важно помнить, что контроллер должен быть прошит оригинальным [ПО UMNI UNI](https://github.com/umni-su/umni-uni) и подключен к необходимой периферии согласно открытой документации.

[![UMNI UNI TOOL](https://docs.umni.su/img/brand/header.webp)](https://docs.umni.su/img/brand/header.webp)

UMNI UNI TOOL - это по сути обвертка надо открытым REST HTTP API, о котором вы можете почитать [тут](https://docs.umni.su/docs/umni-uni/rest-api/).

С помощью этого приложения, вы можете централизованно управлять контроллерами UMNI:

- Настраивать порты ввода-вывода
- Управлять газовыми котлами (UMNI C1, например, содержит на борту адаптер, совместимый с Opentherm)
- Подключать и получать статус с аналоговых датчиков, встроенных NTC термисторов, ONEWIRE датчиков температуры
- Использовать OTA для обновления ПО устройства без проводов ([а можно и с проводами](https://docs.umni.su/docs/umni-uni/flashing/)).
- Настраивать автоматизации (не такие вложенные и сложные, но все же).

Релиз можно скачать с официального репозитория на Github.

### Разработка и поддержка

Каждый из вас может вложить вклад в проект. [Поддержим ](https://github.com/umni-su/umni-uni-tool/blob/main/CONTRIBUTING.md)развитие отечественного опенсорса, да и опенсорса в целом!

Запуск проекта

```
npm run tauri dev

npm run tauri android dev
```

Сборка проекта

```powershell
# Windows: MSI/NSIS
npm run tauri build

# Android: отдельные APK под arm64-v8a и armeabi-v7a
npm run android:apk

# Android: один universal APK (arm64-v8a + armeabi-v7a)
npm run android:apk:universal

# Android: AAB для магазинов приложений
npm run android:aab
```

Готовые Android-файлы копируются в
`src-tauri/target/release/bundle/android/` и получают стабильные имена:

```
umni-uni-tool_<version>_android_arm64-v8a.apk
umni-uni-tool_<version>_android_armeabi-v7a.apk
umni-uni-tool_<version>_android_universal.apk
umni-uni-tool_<version>_android_universal.aab
```

Для современных телефонов используйте `arm64-v8a`, для старых 32-битных —
`armeabi-v7a`; universal APK подходит для обоих случаев, но весит больше. AAB
нужен только магазинам приложений.

Версия приложения задаётся в одном месте — `package.json`. Конфиг Tauri
читает её оттуда (`"version": "../package.json"`), поэтому менять версию нужно
только в `package.json`. Для магазинов и для обновления APK поверх старой
версии поднимайте версию перед каждым релизом: Android `versionCode` выводится
из этой же версии.

Android-релиз собирается для `arm64-v8a` и `armeabi-v7a`; `x86`/`x86_64` в
релиз не входят. Для release включены LTO, strip и `opt-level = "s"`. HTTPS в
`reqwest` намеренно оставлен включённым.

### Syslog UDP-события

Приложение слушает один UDP-порт и принимает события от всех устройств. Порт по
умолчанию `514`, хранится в `syslog.json` через `src/store/modules/syslog.js` и
восстанавливается при перезапуске. Из UI его меняют экшеном `syslog/setPort` —
листенер сразу перезапускается на новом порту.

Пакеты разбираются в формате `<PRI>hostname tag: {...}`, фильтруются по
сохранённым устройствам и попадают в Tauri-события `syslog-data` /
`syslog-status`. Через syslog приходят события датчиков, `rf433_scan`,
`fw_update` и другие события прошивки.

mDNS `_umni_srv._udp` не публикуется: контроллеры отправляют UDP на
настроенный вручную порт. В `src-tauri/src/lib.rs` есть закомментированное место
под уведомления.
Порт <1024 привилегирован на Linux/macOS/Android — для этих платформ задайте
порт больше 1024 и соответственно настройте контроллеры.

### Скриншоты

[![Окно UMNI UNI TOOL](https://docs.umni.su/img/umni-uni-tool/index/app-window.png)](https://docs.umni.su/img/umni-uni-tool/index/app-window.png)

[![Главный экран](https://docs.umni.su/img/umni-uni-tool/index/home.png)](https://docs.umni.su/img/umni-uni-tool/index/home.png)

[![Климат и OpenTherm](https://docs.umni.su/img/umni-uni-tool/index/climate.png)](https://docs.umni.su/img/umni-uni-tool/index/climate.png)

[![Дискретные входы и выходы](https://docs.umni.su/img/umni-uni-tool/index/dio.png)](https://docs.umni.su/img/umni-uni-tool/index/dio.png)

[![Датчики 1-Wire](https://docs.umni.su/img/umni-uni-tool/index/onewire.png)](https://docs.umni.su/img/umni-uni-tool/index/onewire.png)

[![RF433](https://docs.umni.su/img/umni-uni-tool/index/rf433.png)](https://docs.umni.su/img/umni-uni-tool/index/rf433.png)