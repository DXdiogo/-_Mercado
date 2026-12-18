Set fso = CreateObject("Scripting.FileSystemObject")
Set shell = CreateObject("WScript.Shell")
dir = fso.GetParentFolderName(WScript.ScriptFullName)
shell.CurrentDirectory = dir
shell.Run "node """ & dir & "\server.js""", 0, False
WScript.Sleep 1200
shell.Run "http://localhost:8000", 1, False
