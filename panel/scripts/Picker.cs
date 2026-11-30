using System;
using System.IO;
using System.Text;
using System.Windows.Forms;

internal static class Picker
{
    private static int WriteSelection(string path, bool supportPath)
    {
        if (supportPath)
        {
            var root = Path.GetPathRoot(path);
            if (String.IsNullOrEmpty(root) || root.StartsWith(@"\\") || new DriveInfo(root).DriveType == DriveType.Network)
                return 3;
        }
        Console.Write(Convert.ToBase64String(Encoding.UTF8.GetBytes(path)));
        return 0;
    }

    [STAThread]
    private static int Main(string[] args)
    {
        if (args.Length != 1) return 2;
        bool probe = args[0] == "probe";
        bool executable = args[0] == "executable";
        bool pdbFile = args[0] == "pdbFile";
        bool cacheFile = args[0] == "shaderCacheFile";
        bool folder = args[0] == "pdb" || args[0] == "shaderCache";
        if (!probe && !executable && !pdbFile && !cacheFile && !folder && args[0] != "capture") return 2;
        try
        {
            Application.EnableVisualStyles();
            using (var dialog = new OpenFileDialog())
            using (var owner = new Form())
            {
                if (probe) return 0;
                owner.ShowInTaskbar = false;
                owner.TopMost = true;
                var handle = owner.Handle;
                if (folder)
                {
                    using (var directory = new FolderBrowserDialog())
                    {
                        directory.Description = args[0] == "pdb" ? "Select PDB directory" : "Select Shader Cache directory";
                        directory.SelectedPath = Environment.GetEnvironmentVariable("DSH_RDC_PICK_START") ?? "";
                        directory.ShowNewFolderButton = false;
                        if (directory.ShowDialog(owner) == DialogResult.OK)
                            return WriteSelection(directory.SelectedPath, true);
                    }
                    return 0;
                }
                dialog.Title = executable ? "Select qrenderdoc.exe" : pdbFile ? "Select a PDB file" : cacheFile ? "Select a Shader Cache archive" : "Select a RenderDoc capture";
                dialog.Filter = executable ? "RenderDoc (qrenderdoc.exe)|qrenderdoc.exe" : pdbFile ? "PDB (*.pdb)|*.pdb" : cacheFile ? "Archives (*.7z;*.zip)|*.7z;*.zip" : "RenderDoc capture (*.rdc)|*.rdc";
                dialog.InitialDirectory = Environment.GetEnvironmentVariable("DSH_RDC_PICK_START") ?? "";
                dialog.CheckFileExists = true;
                dialog.CheckPathExists = true;
                dialog.Multiselect = false;
                dialog.RestoreDirectory = true;
                if (dialog.ShowDialog(owner) == DialogResult.OK)
                    return WriteSelection(dialog.FileName, pdbFile || cacheFile);
            }
            return 0;
        }
        catch (Exception error)
        {
            Console.Error.Write(error.Message);
            return 1;
        }
    }
}
