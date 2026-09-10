import UIKit
import Social
import MobileCoreServices
import UniformTypeIdentifiers

class ShareViewController: UIViewController {

    private let appGroupId = "group.com.prepassist.mobile"
    private let sharedDataKey = "PREPASSIST_SHARED_INTENT_DATA"
    private let customScheme = "prepassist://share"

    override func viewDidLoad() {
        super.viewDidLoad()
        handleSharedContent()
    }

    private func handleSharedContent() {
        guard let extensionItem = extensionContext?.inputItems.first as? NSExtensionItem,
              let attachments = extensionItem.attachments else {
            self.extensionContext?.completeRequest(returningItems: nil, completionHandler: nil)
            return
        }

        for provider in attachments {
            // 1. Handle Web URLs
            if provider.hasItemConformingToTypeIdentifier("public.url") {
                provider.loadItem(forTypeIdentifier: "public.url", options: nil) { [weak self] (item, error) in
                    guard let self = self else { return }
                    if let url = item as? URL {
                        self.saveAndOpen(type: "link", url: url.absoluteString, text: nil, files: [])
                    } else if let urlStr = item as? String {
                        self.saveAndOpen(type: "link", url: urlStr, text: nil, files: [])
                    } else {
                        self.dismissExtension()
                    }
                }
                return
            }

            // 2. Handle Images
            if provider.hasItemConformingToTypeIdentifier("public.image") {
                provider.loadItem(forTypeIdentifier: "public.image", options: nil) { [weak self] (item, error) in
                    guard let self = self else { return }
                    if let fileURL = item as? URL {
                        self.processSharedFileURL(fileURL: fileURL, fallbackMime: "image/jpeg", type: "image")
                    } else if let image = item as? UIImage {
                        self.processSharedUIImage(image: image)
                    } else {
                        self.dismissExtension()
                    }
                }
                return
            }

            // 3. Handle PDF and Documents
            if provider.hasItemConformingToTypeIdentifier("com.adobe.pdf") ||
               provider.hasItemConformingToTypeIdentifier("public.data") ||
               provider.hasItemConformingToTypeIdentifier("public.content") {
                provider.loadItem(forTypeIdentifier: "public.data", options: nil) { [weak self] (item, error) in
                    guard let self = self else { return }
                    if let fileURL = item as? URL {
                        let isPdf = fileURL.pathExtension.lowercased() == "pdf"
                        let mime = isPdf ? "application/pdf" : "application/octet-stream"
                        self.processSharedFileURL(fileURL: fileURL, fallbackMime: mime, type: "document")
                    } else {
                        self.dismissExtension()
                    }
                }
                return
            }

            // 4. Handle Plain Text
            if provider.hasItemConformingToTypeIdentifier("public.plain-text") {
                provider.loadItem(forTypeIdentifier: "public.plain-text", options: nil) { [weak self] (item, error) in
                    guard let self = self else { return }
                    if let text = item as? String {
                        if text.lowercased().hasPrefix("http://") || text.lowercased().hasPrefix("https://") {
                            self.saveAndOpen(type: "link", url: text, text: nil, files: [])
                        } else {
                            self.saveAndOpen(type: "text", url: nil, text: text, files: [])
                        }
                    } else {
                        self.dismissExtension()
                    }
                }
                return
            }
        }

        self.dismissExtension()
    }

    private func processSharedFileURL(fileURL: URL, fallbackMime: String, type: String) {
        guard let sharedContainer = FileManager.default.containerURL(forSecurityApplicationGroupIdentifier: appGroupId) else {
            dismissExtension()
            return
        }

        let targetDir = sharedContainer.appendingPathComponent("shared_files", isDirectory: true)
        try? FileManager.default.createDirectory(at: targetDir, withIntermediateDirectories: true, attributes: nil)

        let fileName = "\(Int(Date().timeIntervalSince1970))_\(fileURL.lastPathComponent)"
        let destinationURL = targetDir.appendingPathComponent(fileName)

        do {
            if FileManager.default.fileExists(atPath: destinationURL.path) {
                try FileManager.default.removeItem(at: destinationURL)
            }
            try FileManager.default.copyItem(at: fileURL, to: destinationURL)

            let attr = try? FileManager.default.attributesOfItem(atPath: destinationURL.path)
            let fileSize = (attr?[.size] as? NSNumber)?.doubleValue ?? 0.0

            let fileInfo: [String: Any] = [
                "uri": destinationURL.absoluteString,
                "name": fileURL.lastPathComponent,
                "mimeType": fallbackMime,
                "size": fileSize
            ]

            saveAndOpen(type: type, url: nil, text: nil, files: [fileInfo])
        } catch {
            dismissExtension()
        }
    }

    private func processSharedUIImage(image: UIImage) {
        guard let sharedContainer = FileManager.default.containerURL(forSecurityApplicationGroupIdentifier: appGroupId),
              let data = image.jpegData(compressionQuality: 0.9) else {
            dismissExtension()
            return
        }

        let targetDir = sharedContainer.appendingPathComponent("shared_files", isDirectory: true)
        try? FileManager.default.createDirectory(at: targetDir, withIntermediateDirectories: true, attributes: nil)

        let fileName = "\(Int(Date().timeIntervalSince1970))_shared_image.jpg"
        let destinationURL = targetDir.appendingPathComponent(fileName)

        do {
            try data.write(to: destinationURL)
            let fileInfo: [String: Any] = [
                "uri": destinationURL.absoluteString,
                "name": "shared_image.jpg",
                "mimeType": "image/jpeg",
                "size": Double(data.count)
            ]
            saveAndOpen(type: "image", url: nil, text: nil, files: [fileInfo])
        } catch {
            dismissExtension()
        }
    }

    private func saveAndOpen(type: String, url: String?, text: String?, files: [[String: Any]]) {
        var payload: [String: Any] = ["type": type]
        if let u = url { payload["url"] = u }
        if let t = text { payload["text"] = t }
        payload["files"] = files

        if let defaults = UserDefaults(suiteName: appGroupId) {
            defaults.set(payload, forKey: sharedDataKey)
            defaults.synchronize()
        }

        openMainApp()
    }

    private func openMainApp() {
        guard let appURL = URL(string: customScheme) else {
            dismissExtension()
            return
        }

        var responder: UIResponder? = self
        while responder != nil {
            if let application = responder as? UIApplication {
                application.open(appURL, options: [:], completionHandler: { [weak self] _ in
                    self?.dismissExtension()
                })
                return
            }
            responder = responder?.next
        }

        // Alternative openURL selector on extension context
        let selector = NSSelectorFromString("openURL:completionHandler:")
        var contextResponder: UIResponder? = self
        while contextResponder != nil {
            if contextResponder?.responds(to: selector) == true {
                contextResponder?.perform(selector, with: appURL, with: nil)
                break
            }
            contextResponder = contextResponder?.next
        }

        dismissExtension()
    }

    private func dismissExtension() {
        extensionContext?.completeRequest(returningItems: nil, completionHandler: nil)
    }
}
