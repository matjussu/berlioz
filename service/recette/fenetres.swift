// Les fenetres d'un Mac, vues par le systeme : ni titre, ni image, donc aucune autorisation a demander.
//   fenetres liste          « programme largeur hauteur » de chaque fenetre a l'ecran
//   fenetres quitter PID    demande a l'application de quitter, comme son menu
//   fenetres temoin         ouvre une petite fenetre trois secondes
import AppKit

let args = CommandLine.arguments
switch args.count > 1 ? args[1] : "" {
case "liste":
    let vues = CGWindowListCopyWindowInfo([.optionOnScreenOnly, .excludeDesktopElements], kCGNullWindowID) as? [[String: Any]] ?? []
    for v in vues where v[kCGWindowLayer as String] as? Int == 0 {
        let cadre = v[kCGWindowBounds as String] as? [String: Any] ?? [:]
        print(v[kCGWindowOwnerPID as String] ?? 0, cadre["Width"] ?? 0, cadre["Height"] ?? 0)
    }
case "quitter":
    guard let app = NSRunningApplication(processIdentifier: Int32(args[2]) ?? 0) else { exit(1) }
    exit(app.terminate() ? 0 : 1)
case "temoin":
    let app = NSApplication.shared
    app.setActivationPolicy(.accessory)
    let f = NSWindow(contentRect: NSRect(x: 40, y: 40, width: 160, height: 60), styleMask: [.titled], backing: .buffered, defer: false)
    f.orderFrontRegardless()
    DispatchQueue.main.asyncAfter(deadline: .now() + 3) { exit(0) }
    app.run()
default: exit(2)
}
