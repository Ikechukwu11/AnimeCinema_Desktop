using System;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.IO.Compression;
using System.Reflection;
using System.Runtime.InteropServices;
using System.Threading.Tasks;
using System.Windows.Forms;
using Microsoft.Win32;

[assembly: AssemblyTitle("AnimeCinema Setup")]
[assembly: AssemblyDescription("AnimeCinema Desktop All-in-One Installer")]
[assembly: AssemblyProduct("AnimeCinema")]
[assembly: AssemblyVersion("1.0.3.0")]
[assembly: AssemblyFileVersion("1.0.3.0")]

namespace AnimeCinemaInstaller
{
	internal static class Program
	{
		public const string AppName = "AnimeCinema";
		public const string AppVersion = "1.0.3";
		public const string AppId = "com.animecinema.desktop";
		private static readonly byte[] MagicTrailer = System.Text.Encoding.ASCII.GetBytes("ACSETUP1");

		[STAThread]
		private static int Main(string[] args)
		{
			Application.EnableVisualStyles();
			Application.SetCompatibleTextRenderingDefault(false);

			string selfExeName = "";
			try
			{
				selfExeName = Path.GetFileName(Process.GetCurrentProcess().MainModule.FileName) ?? "";
			}
			catch { }

			bool isUninstallArg = args.Length > 0 && (
				string.Equals(args[0], "--uninstall", StringComparison.OrdinalIgnoreCase) ||
				string.Equals(args[0], "/uninstall", StringComparison.OrdinalIgnoreCase) ||
				string.Equals(args[0], "-uninstall", StringComparison.OrdinalIgnoreCase)
			);
			bool isUninstallExe = selfExeName.IndexOf("uninstall", StringComparison.OrdinalIgnoreCase) >= 0;

			if (isUninstallArg || isUninstallExe)
			{
				return RunUninstaller(args);
			}

			bool silent = false;
			string customDir = null;
			bool createDesktop = true;
			bool createStartMenu = true;
			bool portableExtract = false;

			for (int i = 0; i < args.Length; i++)
			{
				string a = args[i];
				if (string.Equals(a, "/S", StringComparison.OrdinalIgnoreCase) ||
				    string.Equals(a, "--silent", StringComparison.OrdinalIgnoreCase))
				{
					silent = true;
				}
				else if (a.StartsWith("--dir=", StringComparison.OrdinalIgnoreCase))
				{
					customDir = a.Substring(6).Trim('"');
				}
				else if (a.StartsWith("/D=", StringComparison.OrdinalIgnoreCase))
				{
					customDir = a.Substring(3).Trim('"');
				}
				else if (string.Equals(a, "--portable", StringComparison.OrdinalIgnoreCase))
				{
					portableExtract = true;
				}
				else if (string.Equals(a, "--no-desktop", StringComparison.OrdinalIgnoreCase))
				{
					createDesktop = false;
				}
				else if (string.Equals(a, "--no-startmenu", StringComparison.OrdinalIgnoreCase))
				{
					createStartMenu = false;
				}
			}

			string defaultDir = Path.Combine(
				Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),
				"Programs",
				AppName
			);

			if (silent)
			{
				try
				{
					string target = string.IsNullOrWhiteSpace(customDir) ? defaultDir : customDir;
					PerformInstallation(target, createDesktop && !portableExtract, createStartMenu && !portableExtract, portableExtract, null);
					return 0;
				}
				catch (Exception ex)
				{
					Console.Error.WriteLine("Install failed: " + ex.Message);
					return 1;
				}
			}

			using (var form = new InstallerForm(string.IsNullOrWhiteSpace(customDir) ? defaultDir : customDir))
			{
				Application.Run(form);
				return form.ExitCode;
			}
		}

		public static void PerformInstallation(
			string installDir,
			bool desktopShortcut,
			bool startMenuShortcut,
			bool portableMode,
			Action<int, string> onProgress)
		{
			string selfPath = Process.GetCurrentProcess().MainModule.FileName;
			if (onProgress != null) onProgress(5, "Stopping any running AnimeCinema processes...");
			StopRunningProcesses(installDir);

			if (onProgress != null) onProgress(12, "Preparing destination directory...");
			Directory.CreateDirectory(installDir);

			using (var fs = new FileStream(selfPath, FileMode.Open, FileAccess.Read, FileShare.Read))
			{
				if (fs.Length < 16)
				{
					throw new InvalidDataException("Installer payload trailer is missing.");
				}

				fs.Seek(-16, SeekOrigin.End);
				byte[] footer = new byte[16];
				int read = fs.Read(footer, 0, 16);
				if (read != 16)
				{
					throw new InvalidDataException("Could not read installer trailer.");
				}

				long zipSize = BitConverter.ToInt64(footer, 0);
				for (int i = 0; i < 8; i++)
				{
					if (footer[8 + i] != MagicTrailer[i])
					{
						throw new InvalidDataException("Installer payload signature mismatch.");
					}
				}

				long zipStart = fs.Length - 16 - zipSize;
				if (zipStart <= 0 || zipSize <= 0)
				{
					throw new InvalidDataException("Invalid embedded archive offset.");
				}

				fs.Seek(zipStart, SeekOrigin.Begin);
				using (var subStream = new SubReadStream(fs, zipStart, zipSize))
				using (var archive = new ZipArchive(subStream, ZipArchiveMode.Read))
				{
					int total = Math.Max(1, archive.Entries.Count);
					int index = 0;

					foreach (var entry in archive.Entries)
					{
						index++;
						string relPath = entry.FullName.Replace('/', Path.DirectorySeparatorChar);
						if (string.IsNullOrEmpty(relPath)) continue;

						string fullDest = Path.GetFullPath(Path.Combine(installDir, relPath));
						string rootFull = Path.GetFullPath(installDir);
						if (!fullDest.StartsWith(rootFull, StringComparison.OrdinalIgnoreCase))
						{
							continue;
						}

						if (string.IsNullOrEmpty(entry.Name))
						{
							Directory.CreateDirectory(fullDest);
							continue;
						}

						Directory.CreateDirectory(Path.GetDirectoryName(fullDest));
						using (var entryStream = entry.Open())
						using (var outStream = new FileStream(fullDest, FileMode.Create, FileAccess.Write, FileShare.None))
						{
							entryStream.CopyTo(outStream);
						}

						int pct = 15 + (int)Math.Round((index / (double)total) * 70.0);
						if (onProgress != null) onProgress(pct, "Extracting: " + entry.Name);
					}
				}
			}

			string launcherExe = Path.Combine(installDir, "bin", "launcher.exe");
			if (File.Exists(launcherExe))
			{
				try
				{
					File.Copy(launcherExe, Path.Combine(installDir, "bin", "AnimeCinema.exe"), true);
				}
				catch { }
			}

			string targetExe = File.Exists(Path.Combine(installDir, "bin", "AnimeCinema.exe"))
				? Path.Combine(installDir, "bin", "AnimeCinema.exe")
				: launcherExe;

			if (portableMode)
			{
				if (onProgress != null) onProgress(90, "Configuring Portable Mode (./data)...");
				File.WriteAllText(
					Path.Combine(installDir, "portable.txt"),
					"AnimeCinema Portable Mode enabled. All SQLite databases and preferences are stored in ./data.\r\n"
				);
				Directory.CreateDirectory(Path.Combine(installDir, "data"));
			}
			else
			{
				string portableMarker = Path.Combine(installDir, "portable.txt");
				if (File.Exists(portableMarker))
				{
					try { File.Delete(portableMarker); } catch { }
				}

				if (onProgress != null) onProgress(88, "Registering uninstaller & shortcuts...");
				string uninstallerPath = Path.Combine(installDir, "Uninstall-AnimeCinema.exe");
				CopyExecutableWithoutPayload(selfPath, uninstallerPath);

				if (desktopShortcut)
				{
					string desktopPath = Path.Combine(
						Environment.GetFolderPath(Environment.SpecialFolder.DesktopDirectory),
						AppName + ".lnk"
					);
					CreateShortcut(desktopPath, targetExe, Path.GetDirectoryName(targetExe), "AnimeCinema Desktop");
				}

				if (startMenuShortcut)
				{
					string startMenuDir = Path.Combine(
						Environment.GetFolderPath(Environment.SpecialFolder.ApplicationData),
						"Microsoft",
						"Windows",
						"Start Menu",
						"Programs"
					);
					Directory.CreateDirectory(startMenuDir);
					string startMenuLnk = Path.Combine(startMenuDir, AppName + ".lnk");
					CreateShortcut(startMenuLnk, targetExe, Path.GetDirectoryName(targetExe), "AnimeCinema Desktop");
				}

				RegisterUninstallEntry(installDir, targetExe, uninstallerPath);
			}

			if (onProgress != null) onProgress(100, "Installation complete!");
		}

		private static void CopyExecutableWithoutPayload(string selfPath, string destPath)
		{
			using (var fs = new FileStream(selfPath, FileMode.Open, FileAccess.Read, FileShare.Read))
			{
				fs.Seek(-16, SeekOrigin.End);
				byte[] footer = new byte[16];
				fs.Read(footer, 0, 16);
				long zipSize = BitConverter.ToInt64(footer, 0);
				long stubLength = fs.Length - 16 - zipSize;
				if (stubLength <= 0)
				{
					File.Copy(selfPath, destPath, true);
					return;
				}

				fs.Seek(0, SeekOrigin.Begin);
				using (var outFs = new FileStream(destPath, FileMode.Create, FileAccess.Write, FileShare.None))
				{
					byte[] buf = new byte[65536];
					long remaining = stubLength;
					while (remaining > 0)
					{
						int toRead = (int)Math.Min(buf.Length, remaining);
						int r = fs.Read(buf, 0, toRead);
						if (r <= 0) break;
						outFs.Write(buf, 0, r);
						remaining -= r;
					}
				}
			}
		}

		private static void RegisterUninstallEntry(string installDir, string mainExe, string uninstallerPath)
		{
			try
			{
				string keyPath = @"Software\Microsoft\Windows\CurrentVersion\Uninstall\" + AppId;
				using (RegistryKey key = Registry.CurrentUser.CreateSubKey(keyPath))
				{
					if (key == null) return;
					key.SetValue("DisplayName", AppName);
					key.SetValue("DisplayVersion", AppVersion);
					key.SetValue("Publisher", "AnimeCinema");
					key.SetValue("InstallLocation", installDir);
					key.SetValue("DisplayIcon", mainExe);
					key.SetValue("UninstallString", "\"" + uninstallerPath + "\" --uninstall");
					key.SetValue("NoModify", 1, RegistryValueKind.DWord);
					key.SetValue("NoRepair", 1, RegistryValueKind.DWord);
				}
			}
			catch { }
		}

		private static int RunUninstaller(string[] args)
		{
			string selfPath = Process.GetCurrentProcess().MainModule.FileName;
			string installDir = Path.GetDirectoryName(selfPath);

			var confirm = MessageBox.Show(
				"Are you sure you want to uninstall AnimeCinema from:\n" + installDir + "?",
				"Uninstall AnimeCinema",
				MessageBoxButtons.YesNo,
				MessageBoxIcon.Question
			);
			if (confirm != DialogResult.Yes) return 0;

			try
			{
				StopRunningProcesses(installDir);

				string desktopLnk = Path.Combine(
					Environment.GetFolderPath(Environment.SpecialFolder.DesktopDirectory),
					AppName + ".lnk"
				);
				if (File.Exists(desktopLnk)) File.Delete(desktopLnk);

				string startMenuLnk = Path.Combine(
					Environment.GetFolderPath(Environment.SpecialFolder.ApplicationData),
					"Microsoft",
					"Windows",
					"Start Menu",
					"Programs",
					AppName + ".lnk"
				);
				if (File.Exists(startMenuLnk)) File.Delete(startMenuLnk);

				try
				{
					Registry.CurrentUser.DeleteSubKeyTree(
						@"Software\Microsoft\Windows\CurrentVersion\Uninstall\" + AppId,
						false
					);
				}
				catch { }

				MessageBox.Show("AnimeCinema has been uninstalled.", "Uninstall Complete", MessageBoxButtons.OK, MessageBoxIcon.Information);

				// Spawn background cmd from %TEMP% AFTER user clicks OK so this process has already exited
				string tempDir = Path.GetTempPath();
				string cmdArgs = "/C ping 127.0.0.1 -n 3 > nul & rmdir /s /q \"" + installDir + "\"";
				Process.Start(new ProcessStartInfo("cmd.exe", cmdArgs)
				{
					WorkingDirectory = tempDir,
					WindowStyle = ProcessWindowStyle.Hidden,
					CreateNoWindow = true,
					UseShellExecute = false
				});

				return 0;
			}
			catch (Exception ex)
			{
				MessageBox.Show("Failed to uninstall: " + ex.Message, "Uninstall Error", MessageBoxButtons.OK, MessageBoxIcon.Error);
				return 1;
			}
		}

		public static void StopRunningProcesses(string installDir)
		{
			try
			{
				string normRoot = Path.GetFullPath(installDir).TrimEnd(Path.DirectorySeparatorChar) + Path.DirectorySeparatorChar;
				int currentPid = Process.GetCurrentProcess().Id;
				foreach (var proc in Process.GetProcesses())
				{
					if (proc.Id == currentPid) continue;
					try
					{
						string exe = proc.MainModule.FileName;
						if (!string.IsNullOrEmpty(exe) &&
						    Path.GetFullPath(exe).StartsWith(normRoot, StringComparison.OrdinalIgnoreCase))
						{
							proc.Kill();
							proc.WaitForExit(2000);
						}
					}
					catch { }
				}
			}
			catch { }
		}

		public static void CreateShortcut(string shortcutPath, string targetPath, string workingDir, string description)
		{
			try
			{
				Type shellType = Type.GetTypeFromProgID("WScript.Shell");
				if (shellType == null) return;
				dynamic shell = Activator.CreateInstance(shellType);
				dynamic shortcut = shell.CreateShortcut(shortcutPath);
				shortcut.TargetPath = targetPath;
				shortcut.WorkingDirectory = workingDir;
				shortcut.IconLocation = targetPath + ",0";
				shortcut.Description = description;
				shortcut.WindowStyle = 1;
				shortcut.Save();
			}
			catch { }
		}
	}

	internal sealed class SubReadStream : Stream
	{
		private readonly Stream _baseStream;
		private readonly long _start;
		private readonly long _length;
		private long _position;

		public SubReadStream(Stream baseStream, long start, long length)
		{
			_baseStream = baseStream;
			_start = start;
			_length = length;
			_position = 0;
		}

		public override bool CanRead { get { return true; } }
		public override bool CanSeek { get { return true; } }
		public override bool CanWrite { get { return false; } }
		public override long Length { get { return _length; } }

		public override long Position
		{
			get { return _position; }
			set { Seek(value, SeekOrigin.Begin); }
		}

		public override void Flush() { }

		public override int Read(byte[] buffer, int offset, int count)
		{
			long remaining = _length - _position;
			if (remaining <= 0) return 0;
			if (count > remaining) count = (int)remaining;
			_baseStream.Seek(_start + _position, SeekOrigin.Begin);
			int read = _baseStream.Read(buffer, offset, count);
			_position += read;
			return read;
		}

		public override long Seek(long offset, SeekOrigin origin)
		{
			long next = _position;
			if (origin == SeekOrigin.Begin) next = offset;
			else if (origin == SeekOrigin.Current) next = _position + offset;
			else if (origin == SeekOrigin.End) next = _length + offset;

			if (next < 0) next = 0;
			if (next > _length) next = _length;
			_position = next;
			return _position;
		}

		public override void SetLength(long value) { throw new NotSupportedException(); }
		public override void Write(byte[] buffer, int offset, int count) { throw new NotSupportedException(); }
	}

	internal sealed class InstallerForm : Form
	{
		public int ExitCode { get; private set; }
		private readonly TextBox _dirBox;
		private readonly Button _browseBtn;
		private readonly RadioButton _standardRadio;
		private readonly RadioButton _portableRadio;
		private readonly CheckBox _desktopCheck;
		private readonly CheckBox _startMenuCheck;
		private readonly CheckBox _launchCheck;
		private readonly ProgressBar _progressBar;
		private readonly Label _statusLabel;
		private readonly Button _installBtn;
		private readonly Button _cancelBtn;

		public InstallerForm(string initialDir)
		{
			ExitCode = 0;
			Text = "AnimeCinema v1.0.3 — Setup";
			ClientSize = new Size(560, 415);
			FormBorderStyle = FormBorderStyle.FixedDialog;
			MaximizeBox = false;
			StartPosition = FormStartPosition.CenterScreen;
			BackColor = Color.FromArgb(14, 15, 19);
			ForeColor = Color.FromArgb(244, 244, 245);
			Font = new Font("Segoe UI", 9.5f, FontStyle.Regular);
			try
			{
				Icon selfIcon = Icon.ExtractAssociatedIcon(Process.GetCurrentProcess().MainModule.FileName);
				if (selfIcon != null) Icon = selfIcon;
			}
			catch { }

			var accentStrip = new Panel
			{
				Dock = DockStyle.Top,
				Height = 4,
				BackColor = Color.FromArgb(229, 25, 46)
			};
			Controls.Add(accentStrip);

			var headerLabel = new Label
			{
				Text = "AnimeCinema Desktop",
				Font = new Font("Segoe UI", 16f, FontStyle.Bold),
				ForeColor = Color.FromArgb(244, 244, 245),
				Location = new Point(24, 20),
				AutoSize = true
			};
			Controls.Add(headerLabel);

			var subLabel = new Label
			{
				Text = "Choose your installation mode, destination folder, and shortcuts.",
				Font = new Font("Segoe UI", 9.5f, FontStyle.Regular),
				ForeColor = Color.FromArgb(161, 161, 170),
				Location = new Point(26, 52),
				AutoSize = true
			};
			Controls.Add(subLabel);

			var modeLabel = new Label
			{
				Text = "INSTALLATION MODE",
				Font = new Font("Segoe UI", 8.25f, FontStyle.Bold),
				ForeColor = Color.FromArgb(229, 25, 46),
				Location = new Point(26, 86),
				AutoSize = true
			};
			Controls.Add(modeLabel);

			_standardRadio = new RadioButton
			{
				Text = "Standard Desktop Install (Registers Shortcuts & Windows Uninstaller)",
				Location = new Point(28, 108),
				Size = new Size(500, 24),
				Checked = true,
				ForeColor = Color.FromArgb(244, 244, 245)
			};
			_portableRadio = new RadioButton
			{
				Text = "Portable Unpack (Self-contained folder; stores SQLite database in ./data)",
				Location = new Point(28, 134),
				Size = new Size(500, 24),
				ForeColor = Color.FromArgb(244, 244, 245)
			};
			_standardRadio.CheckedChanged += OnModeChanged;
			_portableRadio.CheckedChanged += OnModeChanged;
			Controls.Add(_standardRadio);
			Controls.Add(_portableRadio);

			var dirLabel = new Label
			{
				Text = "INSTALL LOCATION",
				Font = new Font("Segoe UI", 8.25f, FontStyle.Bold),
				ForeColor = Color.FromArgb(229, 25, 46),
				Location = new Point(26, 172),
				AutoSize = true
			};
			Controls.Add(dirLabel);

			_dirBox = new TextBox
			{
				Text = initialDir,
				Location = new Point(26, 194),
				Size = new Size(414, 26),
				BackColor = Color.FromArgb(24, 26, 32),
				ForeColor = Color.FromArgb(244, 244, 245),
				BorderStyle = BorderStyle.FixedSingle
			};
			Controls.Add(_dirBox);

			_browseBtn = new Button
			{
				Text = "Browse...",
				Location = new Point(448, 192),
				Size = new Size(86, 28),
				FlatStyle = FlatStyle.Flat,
				BackColor = Color.FromArgb(28, 30, 36),
				ForeColor = Color.FromArgb(244, 244, 245)
			};
			_browseBtn.FlatAppearance.BorderColor = Color.FromArgb(55, 60, 72);
			_browseBtn.Click += OnBrowseClicked;
			Controls.Add(_browseBtn);

			_desktopCheck = new CheckBox
			{
				Text = "Create Desktop Shortcut",
				Location = new Point(28, 234),
				Size = new Size(220, 24),
				Checked = true,
				ForeColor = Color.FromArgb(244, 244, 245)
			};
			Controls.Add(_desktopCheck);

			_startMenuCheck = new CheckBox
			{
				Text = "Create Start Menu Shortcut",
				Location = new Point(260, 234),
				Size = new Size(240, 24),
				Checked = true,
				ForeColor = Color.FromArgb(244, 244, 245)
			};
			Controls.Add(_startMenuCheck);

			_launchCheck = new CheckBox
			{
				Text = "Launch AnimeCinema when setup finishes",
				Location = new Point(28, 262),
				Size = new Size(340, 24),
				Checked = true,
				ForeColor = Color.FromArgb(244, 244, 245)
			};
			Controls.Add(_launchCheck);

			_statusLabel = new Label
			{
				Text = "Ready to install.",
				Location = new Point(26, 300),
				Size = new Size(508, 20),
				ForeColor = Color.FromArgb(161, 161, 170)
			};
			Controls.Add(_statusLabel);

			_progressBar = new ProgressBar
			{
				Location = new Point(26, 324),
				Size = new Size(508, 18),
				Minimum = 0,
				Maximum = 100,
				Value = 0
			};
			Controls.Add(_progressBar);

			_installBtn = new Button
			{
				Text = "Install Now",
				Location = new Point(316, 360),
				Size = new Size(116, 36),
				FlatStyle = FlatStyle.Flat,
				BackColor = Color.FromArgb(229, 25, 46),
				ForeColor = Color.White,
				Font = new Font("Segoe UI", 9.5f, FontStyle.Bold)
			};
			_installBtn.FlatAppearance.BorderSize = 0;
			_installBtn.Click += OnInstallClicked;
			Controls.Add(_installBtn);

			_cancelBtn = new Button
			{
				Text = "Cancel",
				Location = new Point(440, 360),
				Size = new Size(94, 36),
				FlatStyle = FlatStyle.Flat,
				BackColor = Color.FromArgb(28, 30, 36),
				ForeColor = Color.FromArgb(244, 244, 245)
			};
			_cancelBtn.FlatAppearance.BorderColor = Color.FromArgb(55, 60, 72);
			_cancelBtn.Click += (s, e) => { ExitCode = 1; Close(); };
			Controls.Add(_cancelBtn);
		}

		private void OnModeChanged(object sender, EventArgs e)
		{
			bool isPortable = _portableRadio.Checked;
			_desktopCheck.Enabled = !isPortable;
			_startMenuCheck.Enabled = !isPortable;
			_installBtn.Text = isPortable ? "Extract Portable" : "Install Now";
		}

		private void OnBrowseClicked(object sender, EventArgs e)
		{
			using (var dialog = new FolderBrowserDialog())
			{
				dialog.Description = "Choose the folder where AnimeCinema should be installed:";
				dialog.SelectedPath = _dirBox.Text;
				dialog.ShowNewFolderButton = true;
				if (dialog.ShowDialog(this) == DialogResult.OK && !string.IsNullOrWhiteSpace(dialog.SelectedPath))
				{
					string chosen = dialog.SelectedPath;
					if (!chosen.EndsWith("AnimeCinema", StringComparison.OrdinalIgnoreCase))
					{
						chosen = Path.Combine(chosen, "AnimeCinema");
					}
					_dirBox.Text = chosen;
				}
			}
		}

		private async void OnInstallClicked(object sender, EventArgs e)
		{
			string targetDir = _dirBox.Text.Trim();
			if (string.IsNullOrWhiteSpace(targetDir))
			{
				MessageBox.Show(this, "Please select a valid installation directory.", "Invalid Folder", MessageBoxButtons.OK, MessageBoxIcon.Warning);
				return;
			}

			bool desktop = _desktopCheck.Checked && _standardRadio.Checked;
			bool startMenu = _startMenuCheck.Checked && _standardRadio.Checked;
			bool portable = _portableRadio.Checked;
			bool launchAfter = _launchCheck.Checked;

			_dirBox.Enabled = false;
			_browseBtn.Enabled = false;
			_standardRadio.Enabled = false;
			_portableRadio.Enabled = false;
			_desktopCheck.Enabled = false;
			_startMenuCheck.Enabled = false;
			_launchCheck.Enabled = false;
			_installBtn.Enabled = false;
			_cancelBtn.Enabled = false;

			try
			{
				await Task.Run(() =>
				{
					Program.PerformInstallation(
						targetDir,
						desktop,
						startMenu,
						portable,
						(pct, msg) =>
						{
							if (IsHandleCreated)
							{
								BeginInvoke((Action)(() =>
								{
									_progressBar.Value = Math.Max(0, Math.Min(100, pct));
									_statusLabel.Text = msg;
								}));
							}
						}
					);
				});

				if (launchAfter)
				{
					string exePath = Path.Combine(targetDir, "bin", "AnimeCinema.exe");
					if (!File.Exists(exePath))
					{
						exePath = Path.Combine(targetDir, "bin", "launcher.exe");
					}
					if (File.Exists(exePath))
					{
						Process.Start(new ProcessStartInfo(exePath)
						{
							WorkingDirectory = Path.GetDirectoryName(exePath),
							UseShellExecute = true
						});
					}
				}

				ExitCode = 0;
				Close();
			}
			catch (Exception ex)
			{
				MessageBox.Show(this, "Installation failed:\n" + ex.Message, "Setup Error", MessageBoxButtons.OK, MessageBoxIcon.Error);
				_dirBox.Enabled = true;
				_browseBtn.Enabled = true;
				_standardRadio.Enabled = true;
				_portableRadio.Enabled = true;
				_desktopCheck.Enabled = _standardRadio.Checked;
				_startMenuCheck.Enabled = _standardRadio.Checked;
				_launchCheck.Enabled = true;
				_installBtn.Enabled = true;
				_cancelBtn.Enabled = true;
			}
		}
	}
}

