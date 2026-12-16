[Setup]
AppId=Fileflip
AppName=fileflip
AppVersion={#Version}
DefaultDirName={localappdata}\Programs\fileflip
PrivilegesRequired=lowest
ArchitecturesAllowed=x64compatible
ArchitecturesInstallIn64BitMode=x64compatible
OutputDir=..\dist
OutputBaseFilename=fileflip-{#Version}-x64
Compression=lzma2
SolidCompression=yes
UninstallDisplayIcon={app}\node_modules\electron\dist\electron.exe

[Files]
Source: "{#Stage}\*"; DestDir: "{app}"; Flags: ignoreversion recursesubdirs createallsubdirs

[Icons]
Name: "{userprograms}\fileflip"; Filename: "{app}\node_modules\electron\dist\electron.exe"; Parameters: """{app}"""

[Run]
Filename: "{app}\node.exe"; Parameters: """{app}\bin\fileflip.js"" setup"; Flags: runhidden waituntilterminated

[UninstallRun]
Filename: "{app}\node.exe"; Parameters: """{app}\bin\fileflip.js"" remove"; Flags: runhidden waituntilterminated
