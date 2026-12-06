#define ProductName "Price Change Explainer Extended"
#ifndef ReleaseVersion
#define ReleaseVersion "0.1.0"
#endif
[Setup]
AppId=PriceChangeExplainerExtended.Capstone1
AppName={#ProductName}
AppVersion={#ReleaseVersion}
DefaultDirName={localappdata}\Programs\{#ProductName}
DefaultGroupName={#ProductName}
PrivilegesRequired=lowest
ArchitecturesAllowed=x64compatible
ArchitecturesInstallIn64BitMode=x64compatible
OutputDir=..\dist
OutputBaseFilename=PriceChangeExplainerExtended-Setup-{#ReleaseVersion}
WizardStyle=modern
Compression=lzma2
SolidCompression=yes

[Files]
Source: "..\dist\Launcher\*"; DestDir: "{app}"; Flags: recursesubdirs createallsubdirs ignoreversion

[Icons]
Name: "{userprograms}\{#ProductName}"; Filename: "{app}\Launcher.exe"
Name: "{userdesktop}\{#ProductName}"; Filename: "{app}\Launcher.exe"

[Run]
Filename: "{app}\Launcher.exe"; Description: "Open {#ProductName}"; Flags: nowait postinstall skipifsilent

[Code]
procedure CurUninstallStepChanged(CurUninstallStep: TUninstallStep);
begin
  if (CurUninstallStep = usPostUninstall) and (not UninstallSilent) then
    if MsgBox('Also remove my data?', mbConfirmation, MB_YESNO or MB_DEFBUTTON2) = IDYES then
      DelTree(ExpandConstant('{userappdata}\{#ProductName}'), True, True, True);
end;
