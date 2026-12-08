#define AppName "TikTok Linker Studio"
#define AppVersion "4.2.6"
#define AppExe "TikTok Linker Studio.exe"

[Setup]
AppId={{298A3628-22CC-4B31-9A47-6DEE4AA8CD66}
AppName={#AppName}
AppVersion={#AppVersion}
AppPublisher=NirvanaRuns
AppCopyright=NirvanaRuns
VersionInfoVersion={#AppVersion}
DefaultDirName={src}
UsePreviousAppDir=no
DisableDirPage=yes
DisableProgramGroupPage=yes
PrivilegesRequired=lowest
ArchitecturesAllowed=x64compatible
ArchitecturesInstallIn64BitMode=x64compatible
MinVersion=10.0
#ifdef PublicRelease
OutputDir=..\Releases\Public
#else
OutputDir=..\Releases\Studio
#endif
OutputBaseFilename=TikTok-Linker-Studio-{#AppVersion}-Windows-x64
SetupIconFile=icon.ico
UninstallDisplayIcon={app}\icon.ico
Compression=lzma2/fast
SolidCompression=yes
WizardStyle=modern
Uninstallable=yes
CloseApplications=yes
RestartApplications=no

[Languages]
Name: "spanish"; MessagesFile: "compiler:Languages\Spanish.isl"

[Files]
#ifndef PublicRelease
Source: "windows-voices\Microsoft-Windows-LanguageFeatures-*.cab"; Flags: dontcopy noencryption
#endif
Source: "studio-stage\*"; DestDir: "{app}"; Flags: ignoreversion recursesubdirs createallsubdirs

[Dirs]
Name: "{app}\SammiComandos"; Flags: uninsneveruninstall

[Icons]
Name: "{userdesktop}\{#AppName}"; Filename: "{app}\{#AppExe}"; IconFilename: "{app}\icon.ico"

#ifndef PublicRelease
[Tasks]
Name: "spanishvoices"; Description: "Instalar voces de Microsoft en español (España y México) sin Internet"; GroupDescription: "Voces de Windows (requiere permiso de administrador)"; Check: SupportsBundledVoices
#endif

[InstallDelete]
Type: files; Name: "{userprograms}\{#AppName}\{#AppName}.lnk"
Type: files; Name: "{userprograms}\{#AppName}\Desinstalar {#AppName}.lnk"
Type: dirifempty; Name: "{userprograms}\{#AppName}"
Type: filesandordirs; Name: "{app}\Studio"; Check: IsPreviousStudioLayout

[Code]
function IsPreviousStudioLayout: Boolean;
var
  Manifest: AnsiString;
begin
  Result := FileExists(ExpandConstant('{app}\Studio\{#AppExe}')) and
    LoadStringFromFile(ExpandConstant('{app}\Studio\resources\app\package.json'), Manifest) and
    (Pos('"studioDataInParent": true', Manifest) > 0);
end;

#ifndef PublicRelease
function SupportsBundledVoices: Boolean;
var
  WindowsVersion: TWindowsVersion;
begin
  GetWindowsVersionEx(WindowsVersion);
  Result := IsX64OS and (WindowsVersion.Major = 10) and
    ((WindowsVersion.Build = 26100) or (WindowsVersion.Build = 26200));
end;
procedure CurStepChanged(CurStep: TSetupStep);
var
  Status: Integer;
  Command, VoiceSource: String;
begin
  if (CurStep <> ssPostInstall) or WizardSilent or
    not SupportsBundledVoices or not WizardIsTaskSelected('spanishvoices') then
    Exit;

  WizardForm.StatusLabel.Caption := 'Instalando las voces de Microsoft desde el instalador…';
  try
    ExtractTemporaryFile('Microsoft-Windows-LanguageFeatures-Basic-es-es-Package~31bf3856ad364e35~amd64~~.cab');
    ExtractTemporaryFile('Microsoft-Windows-LanguageFeatures-TextToSpeech-es-es-Package~31bf3856ad364e35~amd64~~.cab');
    ExtractTemporaryFile('Microsoft-Windows-LanguageFeatures-Basic-es-mx-Package~31bf3856ad364e35~amd64~~.cab');
    ExtractTemporaryFile('Microsoft-Windows-LanguageFeatures-TextToSpeech-es-mx-Package~31bf3856ad364e35~amd64~~.cab');
  except
    Log('No se pudieron extraer los paquetes de voz: ' + GetExceptionMessage);
    MsgBox('Studio se instaló. No se pudieron extraer los paquetes de voz de Microsoft.', mbInformation, MB_OK);
    Exit;
  end;

  VoiceSource := ExpandConstant('{tmp}');
  StringChangeEx(VoiceSource, '''', '''''', True);
  Command := '-NoLogo -NoProfile -NonInteractive -Command "' +
    '$ErrorActionPreference = ''Stop''; ' +
    '$source = ''' + VoiceSource + '''; ' +
    'Import-Module (Join-Path $PSHOME ''Modules\Dism\Dism.psd1''); ' +
    '$failed = $false; $restart = $false; ' +
    'foreach ($locale in @(''es-ES'', ''es-MX'')) { ' +
      'try { foreach ($feature in @(''Basic'', ''TextToSpeech'')) { ' +
        '$name = ''Language.'' + $feature + ''~~~'' + $locale + ''~0.0.1.0''; ' +
        'if ((Get-WindowsCapability -Online -Name $name).State -ne ''Installed'') { ' +
          '$result = Add-WindowsCapability -Online -Name $name -Source $source -LimitAccess; ' +
          '$restart = $restart -or $result.RestartNeeded } } ' +
      '} catch { $failed = $true; Write-Warning $_.Exception.Message } }; ' +
    'if ($failed) { exit 1 }; if ($restart) { exit 3010 }; exit 0"';

  if not ShellExec('runas', ExpandConstant('{sys}\WindowsPowerShell\v1.0\powershell.exe'),
    Command, ExpandConstant('{sys}'), SW_HIDE, ewWaitUntilTerminated, Status) then
    Status := -1;

  Log('Instalación local de voces de Microsoft, código: ' + IntToStr(Status));
  if Status = 3010 then
    MsgBox('Reinicia Windows para terminar de habilitar las nuevas voces.', mbInformation, MB_OK)
  else if Status <> 0 then
    MsgBox('Studio se instaló. Windows no terminó de agregar todas las voces desde los paquetes incluidos. ' +
      'Puedes volver a intentarlo desde «Agregar voces en Windows» en Studio.', mbInformation, MB_OK);
end;
#endif
