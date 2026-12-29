; Ward's passkey provider in the Windows installer: signs and registers the identity package, then registers the
; provider with Windows. Include from src-tauri/windows/installer-hooks.nsh, after nsis-app-hooks.nsh.
!include "$%RIGHT_PACKAGE_TEMPLATES%\nsis-sparse-identity.nsh"

; The package right-stage made (right-stage.root.json), signed before the installer packs it.
; BLOCKED: `right-package sign` refuses a file that is not a program ("not a Windows executable"), and an MSIX is a zip,
; so this line stops the installer build until RightKit can sign one. It stays: an unsigned package cannot be installed.
!system '"$%RIGHT_RELEASE_NODE%" sign "${__FILEDIR__}\out\WardIdentity.msix"' = 0

!macro NSIS_HOOK_POSTINSTALL
  !insertmacro RK_REGISTER_SPARSE_IDENTITY "Ward" "WardIdentity.msix" "OrthicLabs.Ward" "ward,ward-engine,ward-passkey-provider" \
    "Ward could not register its Windows identity; passkeys through Windows will not be available." \
    "Ward is installed, but Windows did not register it for passkeys. Install Ward again to retry."
  ; Safe to repeat: Windows refuses a second registration (exit 1), and a build without the passkey API exits 3.
  IfFileExists "$INSTDIR\ward-passkey-provider.exe" 0 ward_passkey_registered
  nsExec::Exec '"$INSTDIR\ward-passkey-provider.exe" --register --quiet'
  Pop $0
  DetailPrint "Passkey provider registration: $0"
ward_passkey_registered:
!macroend

; An update runs the old uninstaller: the identity stays then, so the person's Settings switch is kept.
!macro NSIS_HOOK_POSTUNINSTALL
  ${If} $UpdateMode <> 1
    !insertmacro RK_REMOVE_SPARSE_IDENTITY "Ward" "OrthicLabs.Ward"
  ${EndIf}
!macroend
