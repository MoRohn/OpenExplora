import AppKit
import ServiceManagement
import Foundation

class Launcher: NSObject, NSApplicationDelegate {
    let server = Process()
    let stopped = DispatchSemaphore(value: 0)
    var url: URL?
    var inbox: URL?
    var pending: String?
    func application(_ sender: NSApplication, openFiles filenames: [String]) {
        guard filenames.count == 1, pending == nil, let name = filenames.first, name.lowercased().hasSuffix(".openexplora") else {
            sender.reply(toOpenOrPrint: .failure)
            return
        }
        pending = name
        sender.reply(toOpenOrPrint: .success)
        if url != nil { present() }
    }
    func present() {
        guard let base = url else { return }
        guard let name = pending, let dir = inbox else { NSWorkspace.shared.open(base); return }
        pending = nil
        do {
            let src = URL(fileURLWithPath:name)
            let attrs = try src.resourceValues(forKeys:[.isRegularFileKey, .fileSizeKey])
            guard attrs.isRegularFile == true, (attrs.fileSize ?? Int.max) <= 5000000 else { throw CocoaError(.fileReadTooLarge) }
            let stream = try FileHandle(forReadingFrom:src)
            defer { stream.closeFile() }
            let bytes = stream.readData(ofLength:5000001)
            guard bytes.count <= 5000000 else { throw CocoaError(.fileReadTooLarge) }
            try FileManager.default.createDirectory(at:dir, withIntermediateDirectories:true, attributes:[.posixPermissions:0o700])
            let key = UUID().uuidString.lowercased()
            try bytes.write(to:dir.appendingPathComponent(key),options:.withoutOverwriting)
            NSWorkspace.shared.open(URL(string:"#open/"+key,relativeTo:base)!.absoluteURL)
        } catch { NSAlert(error:error).runModal() }
    }
    var stopSignal: DispatchSourceSignal?
    func applicationDidFinishLaunching(_ notification: Notification) {
        do {
            let base = Bundle.main.resourceURL!
            var data = FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask)[0].appendingPathComponent("OpenExplora")
            let env = ProcessInfo.processInfo.environment
            let isolated = env["OE_TEST_PROFILE"] != nil
            let port = isolated ? Int(env["OE_TEST_PORT"] ?? "") ?? 0 : 4333
            if isolated {
                guard let path = env["OE_TEST_PROFILE"], path.hasPrefix("/"), (48000...49999).contains(port),
                    FileManager.default.fileExists(atPath:path + "/.isolated-study") else { NSApp.terminate(nil); return }
                data = URL(fileURLWithPath:path, isDirectory:true)
                signal(SIGTERM,SIG_IGN)
                let stop = DispatchSource.makeSignalSource(signal: SIGTERM, queue: .main)
                stop.setEventHandler { NSApp.terminate(nil) }
                stop.resume()
                stopSignal = stop
            }
            inbox = data.appendingPathComponent("local/inbox",isDirectory:true)
            server.currentDirectoryURL = base
            server.executableURL = base.appendingPathComponent("node")
            server.arguments = ["server.mjs"]
            server.environment = ["OE_BUNDLE":"1","OE_DATA":data.path,"PORT":String(port),"HOME":NSHomeDirectory(),"PATH":"/usr/bin:/bin"]
            if isolated, let muse = env["OE_MUSE_HOME"] { server.environment?["OE_MUSE_HOME"] = muse }
            let pipe = Pipe()
            server.standardOutput = pipe
            pipe.fileHandleForReading.readabilityHandler = { handle in
                let bytes = handle.availableData
                if bytes.isEmpty { handle.readabilityHandler = nil; return }
                guard let line = String(data:bytes, encoding:.utf8), line.hasPrefix("OpenExplora http") else { return }
                DispatchQueue.main.async {
                    self.url = URL(string:"http://127.0.0.1:\(port)/")!
                    if !isolated { self.present() }
                }
            }
            server.terminationHandler = { task in
                self.stopped.signal()
                if task.terminationStatus != 0 && task.terminationReason == .exit {
                    DispatchQueue.main.async { self.failed("The workspace could not start. Close other instances and reopen OpenExplora.") }
                }
            }
            let menu = NSMenu()
            let item = NSMenuItem()
            menu.addItem(item)
            let submenu = NSMenu()
            submenu.addItem(withTitle:"Open workspace",action:#selector(openWorkspace),keyEquivalent:"o").target = self
            if !isolated, #available(macOS 13.0, *) {
                let login = submenu.addItem(withTitle:"Open at Login",action:#selector(changeLogin(_:)),keyEquivalent:"")
                login.target = self
                login.state = SMAppService.mainApp.status == .enabled ? .on : .off
            }
            submenu.addItem(withTitle:"Quit OpenExplora",action:#selector(NSApplication.terminate(_:)),keyEquivalent:"q")
            item.submenu = submenu
            NSApp.mainMenu = menu
            try server.run()
        } catch { failed(error.localizedDescription) }
    }
    func failed(_ message:String) {
        if ProcessInfo.processInfo.environment["OE_TEST_PROFILE"] != nil { NSApp.terminate(nil); return }
        let alert = NSAlert()
        alert.messageText = message
        alert.runModal()
        NSApp.terminate(nil)
    }
    @available(macOS 13.0, *)
    @objc func changeLogin(_ sender: NSMenuItem) {
        let login = SMAppService.mainApp
        do {
            if login.status == .enabled { try login.unregister() }
            else if login.status == .requiresApproval { SMAppService.openSystemSettingsLoginItems() }
            else { try login.register() }
            sender.state = login.status == .enabled ? .on : .off
            if login.status == .requiresApproval { SMAppService.openSystemSettingsLoginItems() }
        } catch {
            let alert = NSAlert(error: error)
            alert.runModal()
        }
    }
    @objc func openWorkspace() { if let u=url { NSWorkspace.shared.open(u) } }
    func applicationShouldHandleReopen(_ sender:NSApplication,hasVisibleWindows:Bool) -> Bool { openWorkspace(); return true }
    func applicationWillTerminate(_ notification:Notification) {
        guard server.isRunning else { return }
        // Keep ownership until the service has closed the reader and released the Library.
        server.terminate()
        _ = stopped.wait(timeout: .now() + 8)
    }
}
let app = NSApplication.shared
let launcher = Launcher()
app.delegate = launcher
app.setActivationPolicy(.regular)
app.run()
