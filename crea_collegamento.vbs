' Crea sul Desktop un collegamento a Pills_Maker.bat con l'icona delle pillole.
' Creates a desktop shortcut to Pills_Maker.bat with the pills icon.
' Doppio clic per eseguirlo / double-click to run it.
Set sh = CreateObject("WScript.Shell")
Set fso = CreateObject("Scripting.FileSystemObject")
here = fso.GetParentFolderName(WScript.ScriptFullName)
Set lnk = sh.CreateShortcut(sh.SpecialFolders("Desktop") & "\Pills Maker.lnk")
lnk.TargetPath = here & "\Pills_Maker.bat"
lnk.WorkingDirectory = here
lnk.IconLocation = here & "\pills_maker.ico, 0"
lnk.WindowStyle = 7
lnk.Description = "Pills Maker"
lnk.Save
MsgBox "Pills Maker: collegamento creato sul Desktop / shortcut created on the Desktop", 64, "Pills Maker"
