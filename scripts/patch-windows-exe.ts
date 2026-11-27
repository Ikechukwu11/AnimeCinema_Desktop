import { existsSync, mkdirSync, readdirSync } from "node:fs";
import { join } from "node:path";

/**
 * Native Windows PE VERSIONINFO Resource Patcher (Zero External Dependencies).
 *
 * Uses Windows' built-in Win32 UpdateResourceW API (via C# / csc.exe) to embed a
 * properly formatted RT_VERSION (VS_VERSIONINFO) resource into `bun.exe`,
 * `launcher.exe`, and `AnimeCinema.exe` so Windows Task Manager and File Explorer
 * display "AnimeCinema" instead of "Bun".
 */

const rootDir = process.cwd();
const artifactsDir = join(rootDir, "artifacts");
mkdirSync(artifactsDir, { recursive: true });

const PATCHER_CS = `
using System;
using System.Collections.Generic;
using System.IO;
using System.Runtime.InteropServices;
using System.Text;

public static class PeVersionPatcher
{
	private static readonly IntPtr RT_VERSION = new IntPtr(16);

	[DllImport("kernel32.dll", SetLastError = true, CharSet = CharSet.Unicode)]
	private static extern IntPtr BeginUpdateResourceW(string pFileName, bool bDeleteExistingResources);

	[DllImport("kernel32.dll", SetLastError = true, CharSet = CharSet.Unicode)]
	private static extern bool UpdateResourceW(
		IntPtr hUpdate,
		IntPtr lpType,
		IntPtr lpName,
		ushort wLanguage,
		byte[] lpData,
		uint cbData
	);

	[DllImport("kernel32.dll", SetLastError = true)]
	private static extern bool EndUpdateResourceW(IntPtr hUpdate, bool fDiscard);

	public static int Main(string[] args)
	{
		if (args.Length < 4)
		{
			Console.Error.WriteLine("Usage: PeVersionPatcher <exePath> <AppName> <Version> <OriginalFilename>");
			return 1;
		}

		string exePath = args[0];
		string appName = args[1];
		string versionStr = args[2];
		string origName = args[3];

		if (!File.Exists(exePath)) return 0;

		byte[] versionBlob = BuildVsVersionInfo(appName, versionStr, origName);

		IntPtr hUpdate = BeginUpdateResourceW(exePath, false);
		if (hUpdate == IntPtr.Zero)
		{
			Console.Error.WriteLine("BeginUpdateResourceW failed for " + exePath + ": " + Marshal.GetLastWin32Error());
			return 1;
		}

		// Update standard US English (1033 = 0x0409) and Neutral (0) language slots
		UpdateResourceW(hUpdate, RT_VERSION, new IntPtr(1), 1033, versionBlob, (uint)versionBlob.Length);

		if (!EndUpdateResourceW(hUpdate, false))
		{
			Console.Error.WriteLine("EndUpdateResourceW failed for " + exePath + ": " + Marshal.GetLastWin32Error());
			return 1;
		}

		return 0;
	}

	private static void Align4(MemoryStream ms)
	{
		while ((ms.Position % 4) != 0)
		{
			ms.WriteByte(0);
		}
	}

	private static void WriteUInt16(MemoryStream ms, ushort val)
	{
		byte[] b = BitConverter.GetBytes(val);
		ms.Write(b, 0, 2);
	}

	private static void WriteUInt32(MemoryStream ms, uint val)
	{
		byte[] b = BitConverter.GetBytes(val);
		ms.Write(b, 0, 4);
	}

	private static void WriteUtf16NullTerminated(MemoryStream ms, string str)
	{
		byte[] b = Encoding.Unicode.GetBytes(str + "\\0");
		ms.Write(b, 0, b.Length);
	}

	private static byte[] BuildStringStruct(string key, string value)
	{
		using (var ms = new MemoryStream())
		{
			long start = ms.Position;
			WriteUInt16(ms, 0); // wLength placeholder
			WriteUInt16(ms, (ushort)(value.Length + 1)); // wValueLength in WCHARs
			WriteUInt16(ms, 1); // wType = 1 (text)
			WriteUtf16NullTerminated(ms, key);
			Align4(ms);
			WriteUtf16NullTerminated(ms, value);
			ushort len = (ushort)(ms.Position - start);
			ms.Position = start;
			WriteUInt16(ms, len);
			return ms.ToArray();
		}
	}

	private static byte[] BuildContainer(string key, ushort wValueLength, ushort wType, byte[] valueBytes, List<byte[]> children)
	{
		using (var ms = new MemoryStream())
		{
			long start = ms.Position;
			WriteUInt16(ms, 0); // wLength placeholder
			WriteUInt16(ms, wValueLength);
			WriteUInt16(ms, wType);
			WriteUtf16NullTerminated(ms, key);
			Align4(ms);

			if (valueBytes != null && valueBytes.Length > 0)
			{
				ms.Write(valueBytes, 0, valueBytes.Length);
				Align4(ms);
			}

			if (children != null)
			{
				foreach (var child in children)
				{
					Align4(ms);
					ms.Write(child, 0, child.Length);
				}
			}

			ushort len = (ushort)(ms.Position - start);
			ms.Position = start;
			WriteUInt16(ms, len);
			return ms.ToArray();
		}
	}

	private static byte[] BuildVsVersionInfo(string appName, string versionStr, string origName)
	{
		string[] parts = versionStr.Split('.');
		ushort v1 = parts.Length > 0 ? ushort.Parse(parts[0]) : (ushort)1;
		ushort v2 = parts.Length > 1 ? ushort.Parse(parts[1]) : (ushort)0;
		ushort v3 = parts.Length > 2 ? ushort.Parse(parts[2]) : (ushort)0;
		ushort v4 = parts.Length > 3 ? ushort.Parse(parts[3]) : (ushort)0;

		uint msVer = ((uint)v1 << 16) | v2;
		uint lsVer = ((uint)v3 << 16) | v4;

		byte[] fixedInfo;
		using (var fms = new MemoryStream())
		{
			WriteUInt32(fms, 0xFEEF04BD); // dwSignature
			WriteUInt32(fms, 0x00010000); // dwStrucVersion
			WriteUInt32(fms, msVer);      // dwFileVersionMS
			WriteUInt32(fms, lsVer);      // dwFileVersionLS
			WriteUInt32(fms, msVer);      // dwProductVersionMS
			WriteUInt32(fms, lsVer);      // dwProductVersionLS
			WriteUInt32(fms, 0x3F);       // dwFileFlagsMask
			WriteUInt32(fms, 0);          // dwFileFlags
			WriteUInt32(fms, 0x00040004); // dwFileOS (VOS_NT_WINDOWS32)
			WriteUInt32(fms, 0x00000001); // dwFileType (VFT_APP)
			WriteUInt32(fms, 0);          // dwFileSubtype
			WriteUInt32(fms, 0);          // dwFileDateMS
			WriteUInt32(fms, 0);          // dwFileDateLS
			fixedInfo = fms.ToArray();
		}

		string fullVer = string.Format("{0}.{1}.{2}.{3}", v1, v2, v3, v4);
		var strings = new List<byte[]>
		{
			BuildStringStruct("CompanyName", appName),
			BuildStringStruct("FileDescription", appName),
			BuildStringStruct("FileVersion", fullVer),
			BuildStringStruct("InternalName", appName),
			BuildStringStruct("LegalCopyright", "Copyright (c) " + appName),
			BuildStringStruct("OriginalFilename", origName),
			BuildStringStruct("ProductName", appName),
			BuildStringStruct("ProductVersion", fullVer)
		};

		// 040904B0 = US English, Unicode
		byte[] stringTable = BuildContainer("040904B0", 0, 1, null, strings);
		byte[] stringFileInfo = BuildContainer("StringFileInfo", 0, 1, null, new List<byte[]> { stringTable });

		byte[] translationVal = new byte[] { 0x09, 0x04, 0xB0, 0x04 };
		byte[] varStruct = BuildContainer("Translation", 4, 0, translationVal, null);
		byte[] varFileInfo = BuildContainer("VarFileInfo", 0, 1, null, new List<byte[]> { varStruct });

		return BuildContainer(
			"VS_VERSION_INFO",
			(ushort)fixedInfo.Length,
			0,
			fixedInfo,
			new List<byte[]> { stringFileInfo, varFileInfo }
		);
	}
}
`;

export function patchWindowsExecutables(targetDirs?: string[]): void {
	if (process.platform !== "win32") return;

	const cscPath = "C:\\Windows\\Microsoft.NET\\Framework64\\v4.0.30319\\csc.exe";
	if (!existsSync(cscPath)) return;

	const cacheDir = join(rootDir, "node_modules", ".cache");
	mkdirSync(cacheDir, { recursive: true });
	const csFile = join(cacheDir, "PeVersionPatcher.cs");
	const patcherExe = join(cacheDir, "PeVersionPatcher.exe");

	if (!existsSync(patcherExe)) {
		Bun.write(csFile, PATCHER_CS);
		const compile = Bun.spawnSync(
			[cscPath, "/nologo", "/optimize+", `/out:${patcherExe}`, csFile],
			{ cwd: rootDir, stdout: "ignore", stderr: "inherit" },
		);
		if (compile.exitCode !== 0 || !existsSync(patcherExe)) {
			return;
		}
	}

	const appName = process.env["ELECTROBUN_APP_NAME"] || "AnimeCinema";
	const appVersion = process.env["ELECTROBUN_APP_VERSION"] || "1.0.0";

	const dirsToScan = new Set<string>(targetDirs ?? []);
	if (process.env["ELECTROBUN_BUILD_DIR"]) {
		dirsToScan.add(process.env["ELECTROBUN_BUILD_DIR"]);
	}
	const buildRoot = join(rootDir, "build");
	if (existsSync(buildRoot)) {
		for (const entry of readdirSync(buildRoot, { withFileTypes: true })) {
			if (entry.isDirectory()) {
				dirsToScan.add(join(buildRoot, entry.name));
			}
		}
	}

	const candidateExes: Array<{ path: string; orig: string }> = [];
	for (const dir of dirsToScan) {
		if (!existsSync(dir)) continue;
		// Check direct bin/ or nested <AppName>/bin/
		const directBin = join(dir, "bin");
		if (existsSync(directBin)) {
			for (const name of ["bun.exe", "launcher.exe", "AnimeCinema.exe"]) {
				const p = join(directBin, name);
				if (existsSync(p)) candidateExes.push({ path: p, orig: name });
			}
		}
		try {
			for (const sub of readdirSync(dir, { withFileTypes: true })) {
				if (!sub.isDirectory()) continue;
				const subBin = join(dir, sub.name, "bin");
				if (!existsSync(subBin)) continue;
				for (const name of ["bun.exe", "launcher.exe", "AnimeCinema.exe"]) {
					const p = join(subBin, name);
					if (existsSync(p)) candidateExes.push({ path: p, orig: name });
				}
			}
		} catch {
			// ignore unreadable folders
		}
	}

	for (const item of candidateExes) {
		Bun.spawnSync([patcherExe, item.path, appName, appVersion, item.orig], {
			cwd: rootDir,
			stdout: "ignore",
			stderr: "ignore",
		});
	}
}

if (import.meta.main) {
	patchWindowsExecutables();
}

