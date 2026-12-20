; VTT Workshop — установщик. © 2026 Sardor Isakhodjaev
Unicode true
!include "MUI2.nsh"
!define APP "VTT Workshop"
!define EXE "VTT-Workshop.exe"
!define COMPANY "Sardor Isakhodjaev"
!ifndef VERSION
  !define VERSION "0.0.0"
!endif
!ifndef DISPLAYVER
  !define DISPLAYVER "${VERSION}"
!endif
Name "${APP} ${DISPLAYVER}"
OutFile "${OUTFILE}"
InstallDir "$LOCALAPPDATA\Programs\${APP}"
InstallDirRegKey HKCU "Software\${APP}" "InstallDir"
RequestExecutionLevel user
; четкое окно установщика на экранах с масштабом больше 100%
ManifestDPIAware true
SetCompressor /SOLID lzma
BrandingText "${APP} ${DISPLAYVER} · © ${COMPANY}"
VIProductVersion "${VERSION}.0"
VIAddVersionKey "ProductName" "${APP}"
VIAddVersionKey "CompanyName" "${COMPANY}"
VIAddVersionKey "LegalCopyright" "© 2026 ${COMPANY}"
VIAddVersionKey "FileDescription" "Установщик ${APP}"
VIAddVersionKey "FileVersion" "${VERSION}"
VIAddVersionKey "ProductVersion" "${DISPLAYVER}"
!define MUI_ICON "${ICON}"
!define MUI_UNICON "${ICON}"
!define MUI_ABORTWARNING
!define MUI_FINISHPAGE_RUN "$INSTDIR\${EXE}"
!define MUI_FINISHPAGE_RUN_TEXT "Запустить ${APP}"
!insertmacro MUI_PAGE_WELCOME
!insertmacro MUI_PAGE_DIRECTORY
!insertmacro MUI_PAGE_INSTFILES
!insertmacro MUI_PAGE_FINISH
!insertmacro MUI_UNPAGE_CONFIRM
!insertmacro MUI_UNPAGE_INSTFILES
!insertmacro MUI_LANGUAGE "Russian"

; после тихой установки (обновление из приложения, ключ /S) программа запускается снова
Function .onInstSuccess
  IfSilent 0 +2
  Exec '"$INSTDIR\${EXE}"'
FunctionEnd

Section "Install"
  ; закрыть запущенную программу перед обновлением
  ; сначала обычное закрытие (программа дописывает сохранения), принудительно — только если не закрылась
  nsExec::Exec 'taskkill /IM "${EXE}"'
  Sleep 3000
  nsExec::Exec 'taskkill /F /IM "${EXE}"'
  SetOutPath "$INSTDIR"
  RMDir /r "$INSTDIR\resources"
  RMDir /r "$INSTDIR\locales"
  ; языки Chromium: нужны только русский и английский (запасной), остальные 53 файла весят 49 МБ
  File /r /x locales "${SRC}\*.*"
  SetOutPath "$INSTDIR\locales"
  File "${SRC}\locales\ru.pak"
  File "${SRC}\locales\en-US.pak"
  SetOutPath "$INSTDIR"
  WriteUninstaller "$INSTDIR\Удалить ${APP}.exe"
  CreateDirectory "$SMPROGRAMS\${APP}"
  CreateShortcut "$SMPROGRAMS\${APP}\${APP}.lnk" "$INSTDIR\${EXE}"
  CreateShortcut "$SMPROGRAMS\${APP}\Удалить ${APP}.lnk" "$INSTDIR\Удалить ${APP}.exe"
  CreateShortcut "$DESKTOP\${APP}.lnk" "$INSTDIR\${EXE}"
  ; значок программы мог смениться: просим Windows перечитать значки ярлыков, иначе на рабочем столе остается старый
  System::Call 'shell32::SHChangeNotify(i 0x08000000, i 0, p 0, p 0)'
  nsExec::Exec 'ie4uinit.exe -show'
  WriteRegStr HKCU "Software\${APP}" "InstallDir" "$INSTDIR"
  WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\${APP}" "DisplayName" "${APP}"
  WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\${APP}" "DisplayVersion" "${DISPLAYVER}"
  WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\${APP}" "Publisher" "${COMPANY}"
  WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\${APP}" "DisplayIcon" "$INSTDIR\${EXE}"
  WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\${APP}" "UninstallString" '"$INSTDIR\Удалить ${APP}.exe"'
  WriteRegDWORD HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\${APP}" "NoModify" 1
  WriteRegDWORD HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\${APP}" "NoRepair" 1
SectionEnd

Section "Uninstall"
  ; сначала обычное закрытие (программа дописывает сохранения), принудительно — только если не закрылась
  nsExec::Exec 'taskkill /IM "${EXE}"'
  Sleep 3000
  nsExec::Exec 'taskkill /F /IM "${EXE}"'
  Delete "$DESKTOP\${APP}.lnk"
  RMDir /r "$SMPROGRAMS\${APP}"
  ; папка data (персонажи, столы, кампании, файлы) остается, если не попросить удалить ее явно;
  ; при тихом удалении — всегда остается
  RMDir /r "$INSTDIR\resources"
  RMDir /r "$INSTDIR\locales"
  Delete "$INSTDIR\*.*"
  IfFileExists "$INSTDIR\data\*.*" 0 un_nodata
  IfSilent un_nodata
  MessageBox MB_YESNO|MB_ICONQUESTION|MB_DEFBUTTON2 "Удалить и данные программы (персонажи, столы, кампании, файлы) из папки$\r$\n$INSTDIR\data ?$\r$\n$\r$\nНет — данные останутся, после новой установки в эту папку программа их увидит." IDYES 0 IDNO un_nodata
  RMDir /r "$INSTDIR\data"
  un_nodata:
  RMDir "$INSTDIR"
  DeleteRegKey HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\${APP}"
  DeleteRegKey HKCU "Software\${APP}"
  ; прежняя папка данных AppData\Roaming\VTT Workshop не удаляется
SectionEnd
