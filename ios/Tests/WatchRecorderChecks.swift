// Compiled by check-watch-recorder.py with the unmodified recorder and real WatchOutbox.
import Foundation
import Observation

enum Failure { case none, category, activate, create, prepare, record }
@MainActor enum AudioFixture {
    static var failure: Failure = .none
    static var allowed = true
    static var instances: [AVAudioRecorder] = []
    static func reset() { failure = .none; allowed = true; instances = [] }
}
struct Animation { static func easeInOut(duration: Double) -> Animation { Animation() } }
func withAnimation(_ animation: Animation, _ body: () -> Void) { body() }
@MainActor struct WKInterfaceDevice {
    enum Haptic { case start, success }
    static func current() -> Self { Self() }
    func play(_ haptic: Haptic) {}
}
let AVFormatIDKey = "format", AVSampleRateKey = "sampleRate", AVNumberOfChannelsKey = "channels", AVEncoderBitRateKey = "bitRate"
let kAudioFormatMPEG4AAC = 1633772320
let AVAudioSessionInterruptionTypeKey = "interruption"
@MainActor final class AVAudioApplication {
    enum RecordPermission { case undetermined, denied, granted }
    static let shared = AVAudioApplication()
    static var requests = 0
    var recordPermission: RecordPermission { AudioFixture.allowed ? .granted : .undetermined }
    static func requestRecordPermission() async -> Bool { requests += 1; return AudioFixture.allowed }
}
@MainActor final class AVAudioSession {
    enum Category { case record }
    enum Mode { case `default` }
    enum InterruptionType: UInt { case began = 1, ended = 0 }
    static let interruptionNotification = Notification.Name("FixtureInterruption")
    static let shared = AVAudioSession()
    static func sharedInstance() -> AVAudioSession { shared }
    var isInputAvailable = true
    var inputNumberOfChannels = 1
    var sampleRate = 16000.0
    var isActive = false
    func setCategory(_ category: Category, mode: Mode) throws {
        if AudioFixture.failure == .category { throw NSError(domain: "Fixture.Session", code: 1) }
    }
    func setActive(_ active: Bool) throws {
        if active && AudioFixture.failure == .activate { throw NSError(domain: "Fixture.Session", code: 2) }
        isActive = active
    }
}
protocol AVAudioRecorderDelegate: AnyObject {
    func audioRecorderDidFinishRecording(_ recorder: AVAudioRecorder, successfully flag: Bool)
    func audioRecorderEncodeErrorDidOccur(_ recorder: AVAudioRecorder, error: (any Error)?)
}
@MainActor final class AVAudioRecorder: NSObject, @unchecked Sendable {
    weak var delegate: (any AVAudioRecorderDelegate)?
    let url: URL
    var isMeteringEnabled = false
    var currentTime = 1.0
    var isRecording = false
    var stopped = false
    init(url: URL, settings: [String: Any]) throws {
        self.url = url
        super.init()
        // A failed initializer or preparation may already have written a nonempty container.
        try Data("header".utf8).write(to: url)
        if AudioFixture.failure == .create { throw NSError(domain: "Fixture.Encoder", code: -50) }
        AudioFixture.instances.append(self)
    }
    func prepareToRecord() -> Bool { AudioFixture.failure != .prepare }
    func record() -> Bool {
        guard AudioFixture.failure != .record else { return false }
        try! Data("frames:16000".utf8).write(to: url)
        isRecording = true
        return true
    }
    func pause() { isRecording = false }
    func stop() {
        stopped = true; isRecording = false
        delegate?.audioRecorderDidFinishRecording(self, successfully: true)
    }
    func updateMeters() {}
    func averagePower(forChannel channel: Int) -> Float { -30 }
}
struct AVAudioFile {
    struct Format { let sampleRate = 16000.0 }
    let length: Int64
    let processingFormat = Format()
    init(forReading url: URL) throws {
        let text = String(decoding: try Data(contentsOf: url), as: UTF8.self)
        if text.hasPrefix("header") { length = 0 }
        else if text.hasPrefix("frames:"), let frames = Int64(text.dropFirst(7)) { length = frames }
        else { throw NSError(domain: "Fixture.Unreadable", code: 3) }
    }
}

// PRODUCTION RECORDER

@main struct Checks {
    @MainActor static func settle(_ condition: () -> Bool) async {
        for _ in 0..<10_000 { if condition() { return }; await Task.yield() }
        fatalError("Recorder state did not settle")
    }
    @MainActor static func start(_ model: WatchRecorder) async {
        model.action(.start)
        await settle { model.starting || model.screen == .recording || model.notice != nil }
        await settle { !model.starting }
    }
    static func folder() throws -> URL {
        let root = FileManager.default.temporaryDirectory.appending(path: UUID().uuidString)
        try FileManager.default.createDirectory(at: root, withIntermediateDirectories: true)
        return root
    }
    static func seed(_ root: URL, content: String) throws -> URL {
        let id = UUID(), now = Date()
        let json: [String: Any] = ["id": id.uuidString, "startedAt": now.timeIntervalSinceReferenceDate]
        try JSONSerialization.data(withJSONObject: json).write(to: root.appending(path: "active.json"))
        let file = root.appending(path: id.uuidString.lowercased() + ".m4a")
        try Data(content.utf8).write(to: file)
        return file
    }
    @MainActor static func main() async throws {
        for bytes in [0, 6, 4096] {
            AudioFixture.reset()
            let root = try folder(); defer { try? FileManager.default.removeItem(at: root) }
            let queue = try WatchOutbox(folder: root), file = try seed(root, content: bytes == 0 ? "" : "header" + String(repeating: "x", count: bytes - 6))
            let other = root.appending(path: "unrelated.m4a")
            let preserved = Data("existing recording".utf8); try preserved.write(to: other)
            let model = WatchRecorder(outbox: queue)
            precondition(!model.needsRecovery, "Legacy header-only recording still blocks Start")
            precondition(model.screen == .home && queue.pending.isEmpty)
            precondition(!FileManager.default.fileExists(atPath: file.path))
            precondition(try! Data(contentsOf: other) == preserved)
            model.recover()
            model.notice = nil
            await start(model)
            precondition(model.screen == .recording, "Recovery left active state blocking Start")
            model.action(.stop); await settle { model.screen == .saved }
            precondition(queue.pending.count == 1 && !model.needsRecovery)
        }
        print("PASS: legacy header and journal cleared; Start records at 16 kHz / 32 kbps and saves")

        let header = Data([
            0x00, 0x00, 0x00, 0x1c, 0x66, 0x74, 0x79, 0x70,
            0x4d, 0x34, 0x41, 0x20, 0x00, 0x00, 0x00, 0x00,
            0x4d, 0x34, 0x41, 0x20, 0x6d, 0x70, 0x34, 0x32,
            0x69, 0x73, 0x6f, 0x6d
        ])
        for content in [header, Data(repeating: 0, count: 4096), nil] {
            AudioFixture.reset()
            let root = try folder(); defer { try? FileManager.default.removeItem(at: root) }
            let queue = try WatchOutbox(folder: root), file = try seed(root, content: "")
            if let content { try content.write(to: file) }
            else { try FileManager.default.removeItem(at: file) }
            let model = WatchRecorder(outbox: queue)
            precondition(!model.needsRecovery, "Unreadable small file or missing audio still blocks Start")
            precondition(model.screen == .home && queue.pending.isEmpty)
            precondition(!FileManager.default.fileExists(atPath: file.path))
            precondition(!FileManager.default.fileExists(atPath: root.appending(path: "active.json").path))
            model.recover()
            model.notice = nil
            await start(model)
            precondition(model.screen == .recording && AudioFixture.instances.last!.isRecording)
            model.action(.stop); await settle { model.screen == .saved }
            precondition(queue.pending.count == 1 && !model.needsRecovery)
        }
        print("PASS: exact 28-byte M4A header, 4096-byte unreadable file, and missing audio clear recovery; Start records and saves")

        for failure in [Failure.prepare, .record, .create, .category, .activate] {
            AudioFixture.reset(); AudioFixture.failure = failure
            let root = try folder(); defer { try? FileManager.default.removeItem(at: root) }
            let queue = try WatchOutbox(folder: root)
            let other = root.appending(path: "unrelated.m4a")
            let preserved = Data("existing recording".utf8); try preserved.write(to: other)
            let model = WatchRecorder(outbox: queue)
            await start(model)
            precondition(model.notice == "Couldn't start recording. Try again.")
            precondition(!model.needsRecovery, "Failed start retained its journal and offered Retry saving")
            precondition(model.screen == .home && !model.starting)
            precondition(!FileManager.default.fileExists(atPath: root.appending(path: "active.json").path))
            precondition(try! FileManager.default.contentsOfDirectory(atPath: root.path).filter { $0.hasSuffix("m4a") } == ["unrelated.m4a"])
            precondition(try! Data(contentsOf: other) == preserved)
            precondition(queue.pending.isEmpty && !AVAudioSession.shared.isActive)
            let failed = AudioFixture.instances.last
            if let failed { precondition(failed.stopped && failed.delegate == nil) }
            AudioFixture.failure = .none; model.notice = nil
            await start(model)
            precondition(model.screen == .recording && AudioFixture.instances.last!.isRecording)
            if let failed {
                model.audioRecorderDidFinishRecording(failed, successfully: false)
                model.audioRecorderEncodeErrorDidOccur(failed, error: NSError(domain: "Fixture.Late", code: 4))
                for _ in 0..<20 { await Task.yield() }
                precondition(model.screen == .recording && model.notice == nil)
            }
            model.action(.stop); await settle { model.screen == .saved }
            precondition(queue.pending.count == 1 && !model.needsRecovery)
        }
        print("PASS: failure at category/activation/init/prepare/record removes only its artifacts; retry works; stale delegates cannot finish a newer recording")

        for content in ["header" + String(repeating: "x", count: 4097 - 6), "header" + String(repeating: "x", count: 65_536), "frames:1", String(repeating: "x", count: 4097), String(repeating: "x", count: 65_536)] {
            AudioFixture.reset()
            let root = try folder(); defer { try? FileManager.default.removeItem(at: root) }
            let queue = try WatchOutbox(folder: root), file = try seed(root, content: content)
            let model = WatchRecorder(outbox: queue)
            if content == "frames:1" {
                precondition(model.screen == .saved && queue.pending.count == 1)
                precondition(try! String(contentsOf: file, encoding: .utf8) == content)
            } else {
                precondition(model.needsRecovery && model.screen == .home)
                let original = try Data(contentsOf: file)
                model.notice = nil; model.action(.start)
                for _ in 0..<20 { await Task.yield() }
                precondition(AudioFixture.instances.isEmpty && model.needsRecovery)
                precondition(try! Data(contentsOf: file) == original)
            }
        }
        print("PASS: one-frame recording is saved; zero-frame and unreadable files over 4096 bytes are retained and cannot be overwritten")

        do {
            let root = try folder(); defer { try? FileManager.default.removeItem(at: root) }
            let queue = try WatchOutbox(folder: root), file = try seed(root, content: "header")
            let hash = try WatchRecording.fingerprint(file), now = Date()
            let recording = try WatchRecording(id: UUID(uuidString: file.deletingPathExtension().lastPathComponent)!,
                startedAt: now, endedAt: now, duration: 1, bytes: hash.bytes, sha256: hash.sha256)
            try queue.enqueue(recording)
            let model = WatchRecorder(outbox: queue)
            precondition(model.screen == .saved && !model.needsRecovery && queue.pending.count == 1)
            precondition(try! String(contentsOf: file, encoding: .utf8) == "header")
        }
        print("PASS: an already queued file is never discarded by empty-recording recovery")

        do {
            AudioFixture.reset()
            let root = try folder(); defer { try? FileManager.default.removeItem(at: root) }
            let recoveredRoot = try folder(); defer { try? FileManager.default.removeItem(at: recoveredRoot) }
            _ = try seed(recoveredRoot, content: "frames:16000")
            let recovered = WatchRecorder(outbox: try WatchOutbox(folder: recoveredRoot))
            let model = WatchRecorder(outbox: try WatchOutbox(folder: root))
            await start(model)
            model.action(.stop); await settle { model.screen == .saved }
            precondition(recovered.screen == .saved)
            try await Task.sleep(for: .milliseconds(2200))
            precondition(model.screen == .home && recovered.screen == .home)
            precondition(model.outbox.pending.count == 1 && recovered.outbox.pending.count == 1)

            await start(model)
            model.action(.stop); await settle { model.screen == .saved }
            try await Task.sleep(for: .milliseconds(1100))
            await start(model)
            try await Task.sleep(for: .milliseconds(1100))
            precondition(model.screen == .recording, "Saved confirmation interrupted a new recording")
            model.action(.stop); await settle { model.screen == .saved }
            try await Task.sleep(for: .milliseconds(1100))
            await start(model)
            model.action(.stop); await settle { model.screen == .saved }
            try await Task.sleep(for: .milliseconds(1100))
            precondition(model.screen == .saved, "Earlier confirmation dismissed a newer one")
            try await Task.sleep(for: .milliseconds(1100))
            precondition(model.screen == .home)
        }
        print("PASS: saved and recovered confirmations return home after two seconds; old timers cannot interrupt recording or dismiss a newer confirmation")

        do {
            AudioFixture.reset()
            let root = try folder(); defer { try? FileManager.default.removeItem(at: root) }
            let queue = try WatchOutbox(folder: root), file = try seed(root, content: "header")
            try FileManager.default.setAttributes([.posixPermissions: 0o555], ofItemAtPath: root.path)
            defer { try? FileManager.default.setAttributes([.posixPermissions: 0o755], ofItemAtPath: root.path) }
            let model = WatchRecorder(outbox: queue)
            precondition(model.needsRecovery && FileManager.default.fileExists(atPath: file.path))
            try FileManager.default.setAttributes([.posixPermissions: 0o755], ofItemAtPath: root.path)
            model.recover()
            precondition(!model.needsRecovery && !FileManager.default.fileExists(atPath: file.path))
            model.notice = nil; await start(model)
            precondition(model.screen == .recording)
            model.action(.stop); await settle { model.screen == .saved }
        }
        print("PASS: failed journal deletion retains the header; recovery can be retried after the I/O error")

        AudioFixture.reset(); AudioFixture.allowed = false
        let root = try folder(); defer { try? FileManager.default.removeItem(at: root) }
        let queue = try WatchOutbox(folder: root), model = WatchRecorder(outbox: queue)
        await start(model)
        precondition(!model.needsRecovery && model.screen == .home && AudioFixture.instances.isEmpty)
        AudioFixture.allowed = true; model.notice = nil
        let asked = AVAudioApplication.requests
        model.action(.start); model.action(.start)
        await settle { model.screen == .recording }
        precondition(asked > 0 && AVAudioApplication.requests == asked, "Start waited on a permission prompt that was already granted")
        precondition(AudioFixture.instances.count == 1)
        let live = AudioFixture.instances[0]
        model.action(.pause); precondition(model.screen == .paused)
        AudioFixture.failure = .record; model.action(.resume)
        precondition(model.screen == .paused && FileManager.default.fileExists(atPath: live.url.path))
        precondition(FileManager.default.fileExists(atPath: root.appending(path: "active.json").path))
        AudioFixture.failure = .none; model.action(.resume); precondition(model.screen == .recording)
        try Data("unreadable real recording".utf8).write(to: live.url)
        model.action(.stop); await settle { model.screen == .home }
        precondition(model.needsRecovery && queue.pending.isEmpty)
        precondition(try! String(contentsOf: live.url, encoding: .utf8) == "unreadable real recording")
        print("PASS: denied permission, no prompt when already granted, and duplicate Start; failed Resume and failed save retain real recording and journal")
    }
}
