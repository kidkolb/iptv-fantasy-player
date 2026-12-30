; Additions to electron-builder's NSIS template.

; Install for the current Windows user only: no administrator prompt.
!macro customInstallMode
  StrCpy $isForceCurrentInstall "1"
!macroend

; The template keeps a copy of the installer for electron-updater, which this app does not use.
!macro removeInstallerCopy
  RMDir /r "$LOCALAPPDATA\${APP_PACKAGE_NAME}-updater"
!macroend

!macro customInstall
  !insertmacro removeInstallerCopy
!macroend

; First uninstaller page: keep or remove settings and data. Keeping is the default.
!macro customUnWelcomePage
  !include nsDialogs.nsh
  Var removeData
  Var keepRadio
  Var removeRadio

  UninstPage custom un.dataPage un.dataPageLeave

  Function un.dataPage
    !insertmacro MUI_HEADER_TEXT "Uninstall ${PRODUCT_NAME}" "Choose what to do with your settings and data."
    nsDialogs::Create 1018
    Pop $0
    ${If} $0 == error
      Abort
    ${EndIf}

    ${NSD_CreateRadioButton} 0 4u 100% 12u "&Keep my settings and data"
    Pop $keepRadio
    ${NSD_CreateLabel} 12u 18u 95% 20u "Removes the app only. Your saved accounts will be there if you install it again."
    Pop $0
    ${NSD_CreateRadioButton} 0 46u 100% 12u "&Remove my settings and data too"
    Pop $removeRadio
    ${NSD_CreateLabel} 12u 60u 95% 28u "Permanently deletes your saved accounts, logins and cached artwork from this PC. Your subscription with your provider is not affected."
    Pop $0

    ${If} $removeData == "1"
      ${NSD_Check} $removeRadio
    ${Else}
      ${NSD_Check} $keepRadio
    ${EndIf}
    GetDlgItem $0 $HWNDPARENT 1 ; The next page starts removing files, so say so.
    SendMessage $0 ${WM_SETTEXT} 0 "STR:&Uninstall"
    nsDialogs::Show
  FunctionEnd

  Function un.dataPageLeave
    ${NSD_GetState} $removeRadio $0
    ${If} $0 == ${BST_CHECKED}
      StrCpy $removeData "1"
    ${Else}
      StrCpy $removeData "0"
    ${EndIf}
  FunctionEnd
!macroend

; Runs after the app has been closed. Never deletes data when an update replaces the old version.
; Silent uninstall keeps data unless --delete-app-data is given, which the template handles.
!macro customUnInstall
  !insertmacro removeInstallerCopy
  ${IfNot} ${isUpdated}
  ${AndIf} $removeData == "1"
    DetailPrint "Removing settings and data"
    RMDir /r "$APPDATA\${PRODUCT_FILENAME}"
  ${EndIf}
!macroend
