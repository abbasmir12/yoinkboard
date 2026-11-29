// Sends the OS paste keystroke from one long-lived helper process (ADR-012, desktop-hub Req 4.4–4.6).
// The helper is started once at launch, so the hotkey never pays PowerShell's ~1 s startup.
import { spawn, type ChildProcessWithoutNullStreams } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { createInterface } from 'node:readline';

export type HelperStatus = 'starting' | 'ready' | 'unavailable';

// Windows: wait (max 600 ms) for the user to physically release Alt/Shift/Win from the hotkey,
// force-release anything still down, then Ctrl+V. keybd_event avoids SendInput struct-size pitfalls.
const WINDOWS_SCRIPT = String.raw`
$ErrorActionPreference = 'Stop'
Add-Type -TypeDefinition @"
using System;
using System.Runtime.InteropServices;
using System.Threading;
public static class CbPaste {
  [DllImport("user32.dll")] static extern void keybd_event(byte vk, byte scan, uint flags, UIntPtr extra);
  [DllImport("user32.dll")] static extern short GetAsyncKeyState(int vk);
  const uint UP = 2;
  static bool Down(int vk) { return (GetAsyncKeyState(vk) & 0x8000) != 0; }
  public static int Paste() {
    int[] mods = { 0x12, 0x10, 0x5B, 0x5C, 0x11 }; // Alt, Shift, LWin, RWin, Ctrl
    int waited = 0;
    while (waited < 600) {
      bool any = false;
      foreach (int m in mods) if (Down(m)) any = true;
      if (!any) break;
      Thread.Sleep(10); waited += 10;
    }
    foreach (int m in mods) if (Down(m)) keybd_event((byte)m, 0, UP, UIntPtr.Zero);
    keybd_event(0x11, 0, 0, UIntPtr.Zero);
    keybd_event(0x56, 0, 0, UIntPtr.Zero);
    keybd_event(0x56, 0, UP, UIntPtr.Zero);
    keybd_event(0x11, 0, UP, UIntPtr.Zero);
    return waited;
  }
}
"@
[Console]::Out.WriteLine('ready'); [Console]::Out.Flush()
while ($null -ne ($line = [Console]::In.ReadLine())) {
  if ($line -match '^paste (\d+)$') { $w = [CbPaste]::Paste(); [Console]::Out.WriteLine("ok $($Matches[1]) $w"); [Console]::Out.Flush() }
}
`;

export class PasteHelper {
  private proc: ChildProcessWithoutNullStreams | null = null;
  private seq = 0;
  private pending = new Map<number, (r: { ok: boolean; waitedMs: number }) => void>();
  private restarts = 0;
  status: HelperStatus = 'starting';
  onStatus: (s: HelperStatus) => void = () => {};

  constructor(
    private readonly scriptDir: string,
    private readonly dryRun = false,
  ) {}

  start(): void {
    if (this.dryRun) return this.set('ready');
    if (process.platform !== 'win32') return this.set('unavailable'); // macOS/Linux: best effort later
    const file = join(this.scriptDir, 'crossboard-paste.ps1');
    writeFileSync(file, WINDOWS_SCRIPT);
    const p = spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', file], { windowsHide: true });
    this.proc = p;
    createInterface({ input: p.stdout }).on('line', (line) => {
      if (line === 'ready') return this.set('ready');
      const m = /^ok (\d+) (\d+)$/.exec(line);
      if (m) {
        this.pending.get(Number(m[1]))?.({ ok: true, waitedMs: Number(m[2]) });
        this.pending.delete(Number(m[1]));
      }
    });
    p.stderr.resume(); // never log: errors could echo nothing sensitive, but keep the log clean
    p.on('exit', () => {
      for (const r of this.pending.values()) r({ ok: false, waitedMs: 0 });
      this.pending.clear();
      this.proc = null;
      if (this.restarts++ < 1) this.start();
      else this.set('unavailable');
    });
  }

  /** Resolves when the keystroke was sent (ok) or the helper is unavailable (not ok). */
  paste(timeoutMs = 2000): Promise<{ ok: boolean; waitedMs: number }> {
    if (this.dryRun) return Promise.resolve({ ok: true, waitedMs: 0 });
    if (!this.proc || this.status !== 'ready') return Promise.resolve({ ok: false, waitedMs: 0 });
    const id = ++this.seq;
    return new Promise((resolve) => {
      const t = setTimeout(() => {
        this.pending.delete(id);
        resolve({ ok: false, waitedMs: 0 });
      }, timeoutMs);
      this.pending.set(id, (r) => {
        clearTimeout(t);
        resolve(r);
      });
      this.proc!.stdin.write(`paste ${id}\n`);
    });
  }

  stop(): void {
    this.restarts = 99;
    this.proc?.kill();
  }

  private set(s: HelperStatus): void {
    this.status = s;
    this.onStatus(s);
  }
}
