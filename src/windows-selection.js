// Windows only: the files selected in the Explorer window that is in front.
import { execFile } from "node:child_process";

const SCRIPT = `
Add-Type -Namespace FF -Name W -MemberDefinition '[DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();'
$h = [int64][FF.W]::GetForegroundWindow()
$sh = New-Object -ComObject Shell.Application
foreach ($w in $sh.Windows()) {
  try { if ([int64]$w.HWND -eq $h) { foreach ($i in $w.Document.SelectedItems()) { $i.Path } ; break } } catch {}
}
`;

export function explorerSelection() {
  if (process.platform !== "win32") return Promise.resolve([]);
  return new Promise((resolve) => {
    execFile(
      "powershell.exe",
      ["-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-Command", SCRIPT],
      { windowsHide: true, timeout: 5000 },
      (err, stdout) => resolve(err ? [] : stdout.split(/\r?\n/).map((s) => s.trim()).filter(Boolean))
    );
  });
}
