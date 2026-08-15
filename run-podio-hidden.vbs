' Lanza run-podio.cmd sin ventana de consola.
Set sh = CreateObject("WScript.Shell")
Set fso = CreateObject("Scripting.FileSystemObject")
carpeta = fso.GetParentFolderName(WScript.ScriptFullName)
sh.CurrentDirectory = carpeta
sh.Run """" & carpeta & "\run-podio.cmd""", 0, False
