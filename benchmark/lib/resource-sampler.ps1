# Long-lived helper of benchmark/lib/resources.js (Windows only). Reads commands
# from stdin: "start <pid>" puts that process and everything it starts into a job
# object and samples it every 500 ms; "kill" ends them all; "stop" answers with
# one JSON line.
Add-Type -ReferencedAssemblies System.Core @'
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Globalization;
using System.Runtime.InteropServices;
using System.Threading;

public static class Sampler {
  [DllImport("kernel32.dll", CharSet = CharSet.Unicode, SetLastError = true)] static extern IntPtr CreateJobObject(IntPtr attributes, string name);
  [DllImport("kernel32.dll", SetLastError = true)] static extern bool AssignProcessToJobObject(IntPtr job, IntPtr process);
  [DllImport("kernel32.dll", SetLastError = true)] static extern bool QueryInformationJobObject(IntPtr job, int infoClass, IntPtr info, int length, IntPtr returned);
  [DllImport("kernel32.dll", SetLastError = true)] static extern IntPtr OpenProcess(uint access, bool inherit, int pid);
  [DllImport("kernel32.dll")] static extern bool TerminateJobObject(IntPtr job, uint exitCode);
  [DllImport("kernel32.dll")] static extern bool CloseHandle(IntPtr handle);
  [DllImport("psapi.dll")] static extern bool GetProcessMemoryInfo(IntPtr process, ref Memory counters, uint size);

  [StructLayout(LayoutKind.Sequential)] struct Memory {
    public uint Size, PageFaults;
    public UIntPtr PeakWorkingSet, WorkingSet, QuotaPeakPaged, QuotaPaged, QuotaPeakNonPaged, QuotaNonPaged, Pagefile, PeakPagefile, Private;
  }

  const int MaxPids = 1024;
  static readonly IntPtr buffer = Marshal.AllocHGlobal(8 + MaxPids * IntPtr.Size);

  // JobObjectBasicAccountingInformation: user and kernel time, exited processes included.
  static double CpuSeconds(IntPtr job) {
    if (!QueryInformationJobObject(job, 1, buffer, 48, IntPtr.Zero)) throw new Exception("accounting query failed: " + Marshal.GetLastWin32Error());
    return (Marshal.ReadInt64(buffer, 0) + Marshal.ReadInt64(buffer, 8)) / 1e7;
  }

  // JobObjectBasicProcessIdList, then each process's private memory (shared pages would count twice).
  static double PrivateMb(IntPtr job) {
    if (!QueryInformationJobObject(job, 3, buffer, 8 + MaxPids * IntPtr.Size, IntPtr.Zero)) throw new Exception("process list query failed: " + Marshal.GetLastWin32Error());
    int count = Marshal.ReadInt32(buffer, 4);
    double total = 0;
    for (int i = 0; i < count; i++) {
      IntPtr process = OpenProcess(0x1000, false, (int)Marshal.ReadIntPtr(buffer, 8 + i * IntPtr.Size));
      if (process == IntPtr.Zero) continue; // exited since the list was read
      Memory m = new Memory();
      m.Size = (uint)Marshal.SizeOf(typeof(Memory));
      if (GetProcessMemoryInfo(process, ref m, m.Size)) total += m.Private.ToUInt64();
      CloseHandle(process);
    }
    return total / 1048576.0;
  }

  public static void Run() {
    Console.Out.WriteLine("ready");
    IntPtr job = IntPtr.Zero;
    Thread thread = null;
    bool running = false;
    List<double> memory = null;
    double peakCores = 0;
    Exception error = null;
    Stopwatch clock = null;
    string line;
    while ((line = Console.In.ReadLine()) != null) {
      if (line.StartsWith("start ")) {
        job = CreateJobObject(IntPtr.Zero, null);
        error = null;
        try {
          using (Process p = Process.GetProcessById(int.Parse(line.Substring(6))))
            if (!AssignProcessToJobObject(job, p.Handle)) throw new Exception("assign failed: " + Marshal.GetLastWin32Error());
        } catch (Exception e) { error = e; }
        memory = new List<double>();
        peakCores = 0;
        running = true;
        clock = Stopwatch.StartNew();
        IntPtr current = job;
        thread = new Thread(delegate() {
          double cpu = 0, at = 0;
          while (Volatile.Read(ref running) && error == null) {
            try {
              memory.Add(PrivateMb(current));
              double nowCpu = CpuSeconds(current), now = clock.Elapsed.TotalSeconds;
              if (now - at > 0.4) { peakCores = Math.Max(peakCores, (nowCpu - cpu) / (now - at)); cpu = nowCpu; at = now; }
            } catch (Exception e) { error = e; }
            Thread.Sleep(500);
          }
        });
        thread.Start();
      } else if (line == "kill") {
        TerminateJobObject(job, 1);
      } else if (line == "stop") {
        double seconds = clock.Elapsed.TotalSeconds;
        Volatile.Write(ref running, false);
        thread.Join();
        if (error != null) Console.Out.WriteLine("{\"error\":\"" + error.Message.Replace("\\", "/").Replace("\"", "'") + "\"}");
        else {
          double cpu = CpuSeconds(job), sum = 0, peak = 0;
          foreach (double m in memory) { sum += m; peak = Math.Max(peak, m); }
          Console.Out.WriteLine(string.Format(CultureInfo.InvariantCulture,
            "{{\"cpuSeconds\":{0:F2},\"meanCores\":{1:F2},\"peakCores\":{2:F2},\"meanMemoryMb\":{3:F0},\"peakMemoryMb\":{4:F0},\"samples\":{5}}}",
            cpu, cpu / seconds, peakCores, sum / memory.Count, peak, memory.Count));
        }
        CloseHandle(job);
      }
    }
  }
}
'@
[Sampler]::Run()
