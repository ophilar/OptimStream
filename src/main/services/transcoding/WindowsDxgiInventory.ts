import { runOptimStreamMediaProcess } from './OptimStreamMediaProcess'
import { windowsPowerShellPath } from './FfmpegCpuBudget'

/** Native DXGI 1.1 enumeration. Only DXGI_ERROR_NOT_FOUND proves exhaustion.
 * https://learn.microsoft.com/windows/win32/api/dxgi/nf-dxgi-idxgifactory1-enumadapters1
 * The Windows SDK identifies software adapters via DXGI_ADAPTER_DESC1.Flags. */
const inventoryScript = String.raw`$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
[Console]::OutputEncoding = [Text.Encoding]::UTF8
Add-Type -TypeDefinition @'
using System;
using System.Collections.Generic;
using System.Runtime.InteropServices;

public static class OptimStreamDxgiInventory {
    // DXGI 1.1 COM ABI: IUnknown (3), IDXGIObject (4), IDXGIFactory (5),
    // IDXGIAdapter (3). Slots are defined by the Windows SDK interfaces.
    private const int EnumAdapters1Slot = 12;
    private const int IsCurrentSlot = 13;
    private const int GetDesc1Slot = 10;
    private const int NotFound = unchecked((int)0x887A0002);
    private const uint SoftwareAdapter = 2;

    [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
    private struct AdapterDesc1 {
        [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 128)]
        public string Description;
        public uint VendorId, DeviceId, SubSysId, Revision;
        public UIntPtr DedicatedVideoMemory, DedicatedSystemMemory, SharedSystemMemory;
        public uint LuidLow;
        public int LuidHigh;
        public uint Flags;
    }

    [DllImport("dxgi.dll", ExactSpelling = true)]
    private static extern int CreateDXGIFactory1(ref Guid iid, out IntPtr factory);
    [UnmanagedFunctionPointer(CallingConvention.StdCall)]
    private delegate int EnumAdapters1(IntPtr factory, uint index, out IntPtr adapter);
    [UnmanagedFunctionPointer(CallingConvention.StdCall)]
    private delegate int GetDesc1(IntPtr adapter, out AdapterDesc1 desc);
    [UnmanagedFunctionPointer(CallingConvention.StdCall)]
    private delegate int IsCurrent(IntPtr factory);

    private static Delegate Method(IntPtr instance, int slot, Type type) {
        return Marshal.GetDelegateForFunctionPointer(Marshal.ReadIntPtr(Marshal.ReadIntPtr(instance), slot * IntPtr.Size), type);
    }
    private static void RequireSuccess(int hr, string operation) {
        if (hr != 0) throw new InvalidOperationException(operation + " failed (HRESULT 0x" + hr.ToString("X8") + ")");
    }

    public sealed class Adapter {
        public uint Index { get; set; }
        public string Name { get; set; }
        public string VendorId { get; set; }
        public string DeviceId { get; set; }
        public bool Software { get; set; }
    }

    public static Adapter[] Read() {
        Guid iid = new Guid("770aae78-f26f-4dba-a829-253c83d1b387");
        IntPtr factory;
        RequireSuccess(CreateDXGIFactory1(ref iid, out factory), "CreateDXGIFactory1");
        try {
            var enumerate = (EnumAdapters1)Method(factory, EnumAdapters1Slot, typeof(EnumAdapters1));
            var rows = new List<Adapter>();
            for (uint index = 0; ; index++) {
                IntPtr adapter;
                int hr = enumerate(factory, index, out adapter);
                if (hr == NotFound) break;
                RequireSuccess(hr, "EnumAdapters1 at index " + index);
                try {
                    AdapterDesc1 desc;
                    var describe = (GetDesc1)Method(adapter, GetDesc1Slot, typeof(GetDesc1));
                    RequireSuccess(describe(adapter, out desc), "GetDesc1 at index " + index);
                    rows.Add(new Adapter { Index = index, Name = desc.Description,
                        VendorId = desc.VendorId.ToString("x4"), DeviceId = desc.DeviceId.ToString("x4"),
                        Software = (desc.Flags & SoftwareAdapter) != 0 });
                } finally { Marshal.Release(adapter); }
            }
            if (((IsCurrent)Method(factory, IsCurrentSlot, typeof(IsCurrent)))(factory) == 0)
                throw new InvalidOperationException("DXGI adapter inventory changed during enumeration");
            return rows.ToArray();
        } finally { Marshal.Release(factory); }
    }
}
'@
ConvertTo-Json -InputObject @([OptimStreamDxgiInventory]::Read()) -Compress`

export interface WindowsDxgiAdapter {
  Index: number
  Name: string
  VendorId: string
  DeviceId: string
  Software: boolean
}

export async function readWindowsDxgiAdapters(): Promise<WindowsDxgiAdapter[]> {
  if (process.platform !== 'win32') throw new Error('DXGI inventory requires Windows')
  const { stdout } = await runOptimStreamMediaProcess(windowsPowerShellPath(), [
    '-NoProfile', '-NonInteractive', '-EncodedCommand', Buffer.from(inventoryScript, 'utf16le').toString('base64'),
  ], AbortSignal.timeout(10_000))
  const rows: unknown = JSON.parse(stdout)
  if (!Array.isArray(rows) || rows.some((row, index) =>
    !row || row.Index !== index || typeof row.Name !== 'string' || !row.Name.trim() ||
    typeof row.VendorId !== 'string' || !/^[0-9a-f]{4,8}$/.test(row.VendorId) ||
    typeof row.DeviceId !== 'string' || !/^[0-9a-f]{4,8}$/.test(row.DeviceId) ||
    typeof row.Software !== 'boolean'))
    throw new Error('Invalid or incomplete DXGI adapter inventory')
  return rows as WindowsDxgiAdapter[]
}

