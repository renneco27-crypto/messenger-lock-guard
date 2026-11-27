' Launches launch_extension.py using pythonw.exe without flashing a console window.
' Optional argument: chrome | edge | both (defaults to both)

Option Explicit

Dim fso, shell, scriptDir, pyScript, targetArg, cmd
Set fso = CreateObject("Scripting.FileSystemObject")
Set shell = CreateObject("WScript.Shell")

scriptDir = fso.GetParentFolderName(WScript.ScriptFullName)
pyScript = fso.BuildPath(scriptDir, "launch_extension.py")

targetArg = "both"
If WScript.Arguments.Count > 0 Then
    targetArg = WScript.Arguments(0)
End If

cmd = "pythonw.exe """ & pyScript & """ " & targetArg
shell.Run cmd, 0, False
