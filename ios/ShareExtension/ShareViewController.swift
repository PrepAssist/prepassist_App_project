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
        view.backgroundColor = .clear
        handleSharedContent()
    }

    private func handleSharedContent() {
        guard let extensionItem = extensionContext?.inputItems.first as? NSExtensionItem,
              let attachments = extensionItem.attachments else {
            dismissExtension()
            return
        }

        for provider in attachments {
            // 1. First priority: Handle Web URLs and Links
            if provider.hasItemConformingToTypeIdentifier("public.url") {
                provider.loadItem(forTypeIdentifier: "public.url", options: nil) { [weak self] (item, error) in
                    guard let self = self else { return }
                    
                    var resolvedURL: URL? = item as? URL
                    if resolvedURL == nil, let wrapper = item as? NSObject,
                       wrapper.responds(to: NSSelectorFromString("url")),
                       let unwrapped = wrapper.value(forKey: "url") as? URL {
                        resolvedURL = unwrapped
                    }

                    if let url = resolvedURL {
                        if url.isFileURL {
                            let ext = url.pathExtension.lowercased()
                            let isImg = ["jpg", "jpeg", "png", "heic", "webp"].contains(ext)
                            let mime = isImg ? "image/\(ext == "jpg" ? "jpeg" : ext)" : (ext == "pdf" ? "application/pdf" : "application/octet-stream")
                            self.processSharedFileURL(fileURL: url, fallbackMime: mime, type: isImg ? "image" : "document")
                        } else {
                            self.saveAndOpen(type: "link", url: url.absoluteString, text: nil, files: [])
                        }
                    } else if let urlStr = item as? String {
                        if urlStr.hasPrefix("file://") {
                            if let fUrl = URL(string: urlStr) {
                                let ext = fUrl.pathExtension.lowercased()
                                let isImg = ["jpg", "jpeg", "png", "heic", "webp"].contains(ext)
                                let mime = isImg ? "image/\(ext == "jpg" ? "jpeg" : ext)" : (ext == "pdf" ? "application/pdf" : "application/octet-stream")
                                self.processSharedFileURL(fileURL: fUrl, fallbackMime: mime, type: isImg ? "image" : "document")
                            } else {
                                self.dismissExtension()
                            }
                        } else {
                            let clean = urlStr.lowercased().hasPrefix("www.") ? "https://\(urlStr)" : urlStr
                            self.saveAndOpen(type: "link", url: clean, text: nil, files: [])
                        }
                    } else {
                        self.dismissExtension()
                    }
                }
                return
            }

            // 2. Second priority: Handle Images
            if provider.hasItemConformingToTypeIdentifier("public.image") {
                provider.loadItem(forTypeIdentifier: "public.image", options: nil) { [weak self] (item, error) in
                    guard let self = self else { return }
                    
                    var resolvedURL: URL? = item as? URL
                    if resolvedURL == nil, let wrapper = item as? NSObject,
                       wrapper.responds(to: NSSelectorFromString("url")),
                       let unwrapped = wrapper.value(forKey: "url") as? URL {
                        resolvedURL = unwrapped
                    }

                    if let fileURL = resolvedURL {
                        if !fileURL.isFileURL || fileURL.scheme == "http" || fileURL.scheme == "https" {
                            self.saveAndOpen(type: "link", url: fileURL.absoluteString, text: nil, files: [])
                        } else {
                            self.processSharedFileURL(fileURL: fileURL, fallbackMime: "image/jpeg", type: "image")
                        }
                    } else if let image = item as? UIImage {
                        self.processSharedUIImage(image: image)
                    } else if let data = item as? Data {
                        self.processSharedData(data: data, fallbackName: "shared_image.jpg", fallbackMime: "image/jpeg", type: "image")
                    } else {
                        provider.loadDataRepresentation(forTypeIdentifier: "public.image") { [weak self] (data, error) in
                            guard let self = self else { return }
                            if let data = data {
                                self.processSharedData(data: data, fallbackName: "shared_image.jpg", fallbackMime: "image/jpeg", type: "image")
                            } else {
                                self.dismissExtension()
                            }
                        }
                    }
                }
                return
            }

            // 3. Third priority: Handle Plain Text & Links embedded in text
            if provider.hasItemConformingToTypeIdentifier("public.plain-text") {
                provider.loadItem(forTypeIdentifier: "public.plain-text", options: nil) { [weak self] (item, error) in
                    guard let self = self else { return }
                    if let text = item as? String {
                        let detector = try? NSDataDetector(types: NSTextCheckingResult.CheckingType.link.rawValue)
                        let matches = detector?.matches(in: text, options: [], range: NSRange(location: 0, length: text.utf16.count))
                        if let firstMatch = matches?.first, let range = Range(firstMatch.range, in: text) {
                            let urlString = String(text[range])
                            self.saveAndOpen(type: "link", url: urlString, text: text, files: [])
                        } else if text.lowercased().hasPrefix("http://") || text.lowercased().hasPrefix("https://") || text.lowercased().hasPrefix("www.") {
                            let clean = text.lowercased().hasPrefix("www.") ? "https://\(text)" : text
                            self.saveAndOpen(type: "link", url: clean, text: nil, files: [])
                        } else {
                            self.saveAndOpen(type: "text", url: nil, text: text, files: [])
                        }
                    } else {
                        self.dismissExtension()
                    }
                }
                return
            }

            // 4. Fourth priority: Handle PDF, Documents & Fallback Files
            let isPdf = provider.hasItemConformingToTypeIdentifier("com.adobe.pdf")
            let isDoc = provider.hasItemConformingToTypeIdentifier("org.openxmlformats.wordprocessingml.document") ||
                        provider.hasItemConformingToTypeIdentifier("com.microsoft.word.doc")
            let isData = provider.hasItemConformingToTypeIdentifier("public.data")
            let isContent = provider.hasItemConformingToTypeIdentifier("public.content")
            if isPdf || isDoc || isData || isContent {
                let targetIdentifier = isPdf ? "com.adobe.pdf" : (isDoc ? "public.data" : (isData ? "public.data" : "public.content"))
                provider.loadItem(forTypeIdentifier: targetIdentifier, options: nil) { [weak self] (item, error) in
                    guard let self = self else { return }
                    
                    var resolvedURL: URL? = item as? URL
                    if resolvedURL == nil, let wrapper = item as? NSObject,
                       wrapper.responds(to: NSSelectorFromString("url")),
                       let unwrapped = wrapper.value(forKey: "url") as? URL {
                        resolvedURL = unwrapped
                    }

                    if let fileURL = resolvedURL {
                        if !fileURL.isFileURL || fileURL.scheme == "http" || fileURL.scheme == "https" {
                            self.saveAndOpen(type: "link", url: fileURL.absoluteString, text: nil, files: [])
                            return
                        }

                        let ext = fileURL.pathExtension.lowercased()
                        let isPdfFile = ext == "pdf"
                        let isImageFile = ["jpg", "jpeg", "png", "heic", "webp"].contains(ext)
                        if isImageFile {
                            self.processSharedFileURL(fileURL: fileURL, fallbackMime: "image/\(ext == "jpg" ? "jpeg" : ext)", type: "image")
                        } else {
                            let mime = isPdfFile ? "application/pdf" : (["docx", "doc"].contains(ext) ? "application/vnd.openxmlformats-officedocument.wordprocessingml.document" : "application/octet-stream")
                            self.processSharedFileURL(fileURL: fileURL, fallbackMime: mime, type: "document")
                        }
                    } else if let urlStr = item as? String, (urlStr.lowercased().hasPrefix("http://") || urlStr.lowercased().hasPrefix("https://") || urlStr.lowercased().hasPrefix("www.")) {
                        let clean = urlStr.lowercased().hasPrefix("www.") ? "https://\(urlStr)" : urlStr
                        self.saveAndOpen(type: "link", url: clean, text: nil, files: [])
                    } else if let data = item as? Data {
                        self.processSharedData(data: data, fallbackName: isPdf ? "shared_document.pdf" : "shared_file.dat", fallbackMime: isPdf ? "application/pdf" : "application/octet-stream", type: "document")
                    } else {
                        self.dismissExtension()
                    }
                }
                return
            }
        }

        dismissExtension()
    }

    private func processSharedFileURL(fileURL: URL, fallbackMime: String, type: String) {
        if !fileURL.isFileURL || fileURL.scheme == "http" || fileURL.scheme == "https" {
            saveAndOpen(type: "link", url: fileURL.absoluteString, text: nil, files: [])
            return
        }

        let isSecScoped = fileURL.startAccessingSecurityScopedResource()
        defer {
            if isSecScoped {
                fileURL.stopAccessingSecurityScopedResource()
            }
        }

        let sharedContainer = FileManager.default.containerURL(forSecurityApplicationGroupIdentifier: appGroupId)
            ?? FileManager.default.temporaryDirectory

        let targetDir = sharedContainer.appendingPathComponent("shared_files", isDirectory: true)
        try? FileManager.default.createDirectory(at: targetDir, withIntermediateDirectories: true, attributes: nil)

        let ext = fileURL.pathExtension.lowercased()
        let isHeic = ["heic", "heif"].contains(ext)
        let isImg = type == "image" || ["jpg", "jpeg", "png", "heic", "heif", "webp"].contains(ext)

        // Convert HEIC to JPEG so that downstream React Native and Vision AI have standard JPEG format
        if isImg && isHeic {
            let uiImage = UIImage(contentsOfFile: fileURL.path) ?? (try? Data(contentsOf: fileURL)).flatMap { UIImage(data: $0) }
            if let image = uiImage, let jpegData = image.jpegData(compressionQuality: 0.9) {
                let jpgFileName = "\(Int(Date().timeIntervalSince1970))_shared_image.jpg"
                let destinationURL = targetDir.appendingPathComponent(jpgFileName)
                do {
                    try jpegData.write(to: destinationURL)
                    let fileInfo: [String: Any] = [
                        "uri": destinationURL.absoluteString,
                        "name": jpgFileName,
                        "mimeType": "image/jpeg",
                        "size": Double(jpegData.count)
                    ]
                    saveAndOpen(type: "image", url: nil, text: nil, files: [fileInfo])
                    return
                } catch {
                    // Fall back to standard file copy
                }
            }
        }

        let fileName = "\(Int(Date().timeIntervalSince1970))_\(fileURL.lastPathComponent)"
        let destinationURL = targetDir.appendingPathComponent(fileName)

        do {
            if FileManager.default.fileExists(atPath: destinationURL.path) {
                try FileManager.default.removeItem(at: destinationURL)
            }
            
            do {
                try FileManager.default.copyItem(at: fileURL, to: destinationURL)
            } catch {
                let data = try Data(contentsOf: fileURL)
                try data.write(to: destinationURL)
            }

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

    private func processSharedData(data: Data, fallbackName: String, fallbackMime: String, type: String) {
        let sharedContainer = FileManager.default.containerURL(forSecurityApplicationGroupIdentifier: appGroupId)
            ?? FileManager.default.temporaryDirectory

        let targetDir = sharedContainer.appendingPathComponent("shared_files", isDirectory: true)
        try? FileManager.default.createDirectory(at: targetDir, withIntermediateDirectories: true, attributes: nil)

        let fileName = "\(Int(Date().timeIntervalSince1970))_\(fallbackName)"
        let destinationURL = targetDir.appendingPathComponent(fileName)

        do {
            try data.write(to: destinationURL)
            let fileInfo: [String: Any] = [
                "uri": destinationURL.absoluteString,
                "name": fallbackName,
                "mimeType": fallbackMime,
                "size": Double(data.count)
            ]
            saveAndOpen(type: type, url: nil, text: nil, files: [fileInfo])
        } catch {
            dismissExtension()
        }
    }

    private func processSharedUIImage(image: UIImage) {
        let sharedContainer = FileManager.default.containerURL(forSecurityApplicationGroupIdentifier: appGroupId)
            ?? FileManager.default.temporaryDirectory
        guard let data = image.jpegData(compressionQuality: 0.9) else {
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
        UserDefaults.standard.set(payload, forKey: sharedDataKey)
        UserDefaults.standard.synchronize()

        var components = URLComponents(string: customScheme)
        var queryItems: [URLQueryItem] = [URLQueryItem(name: "type", value: type)]
        if let u = url { queryItems.append(URLQueryItem(name: "url", value: u)) }
        if let t = text { queryItems.append(URLQueryItem(name: "text", value: t)) }
        if let first = files.first, let uri = first["uri"] as? String {
            queryItems.append(URLQueryItem(name: "fileUri", value: uri))
            if let name = first["name"] as? String {
                queryItems.append(URLQueryItem(name: "fileName", value: name))
            }
            if let mime = first["mimeType"] as? String {
                queryItems.append(URLQueryItem(name: "mimeType", value: mime))
            }
            if let size = first["size"] as? Double {
                queryItems.append(URLQueryItem(name: "size", value: String(size)))
            }
        }
        components?.queryItems = queryItems

        let launchURL = components?.url ?? URL(string: customScheme)
        openMainApp(launchURL: launchURL)
    }

    private func openMainApp(launchURL: URL?) {
        DispatchQueue.main.async { [weak self] in
            guard let self = self, let appURL = launchURL ?? URL(string: self.customScheme) else {
                self?.dismissExtension()
                return
            }

            var didOpen = false
            let openURLSelector = NSSelectorFromString("openURL:")

            // 1. Dynamic invocation of UIApplication.sharedApplication openURL:
            if let uiAppClass = NSClassFromString("UIApplication") as? NSObject.Type {
                let sharedSelector = NSSelectorFromString("sharedApplication")
                if uiAppClass.responds(to: sharedSelector),
                   let sharedApp = uiAppClass.perform(sharedSelector)?.takeUnretainedValue() as? NSObject {
                    
                    let openOptSelector = NSSelectorFromString("openURL:options:completionHandler:")
                    if sharedApp.responds(to: openOptSelector) {
                        typealias OpenOptIMP = @convention(c) (NSObject, Selector, NSURL, NSDictionary, @convention(block) (Bool) -> Void) -> Void
                        let methodImp = sharedApp.method(for: openOptSelector)
                        let openOptFunc = unsafeBitCast(methodImp, to: OpenOptIMP.self)
                        openOptFunc(sharedApp, openOptSelector, appURL as NSURL, [:] as NSDictionary) { _ in }
                        didOpen = true
                    } else if sharedApp.responds(to: openURLSelector) {
                        _ = sharedApp.perform(openURLSelector, with: appURL)
                        didOpen = true
                    }
                }
            }

            // 2. Traversal of UIResponder chain looking for openURL:
            if !didOpen {
                var responder: UIResponder? = self
                while let r = responder {
                    if r.responds(to: openURLSelector) {
                        _ = r.perform(openURLSelector, with: appURL)
                        didOpen = true
                        break
                    }
                    responder = r.next
                }
            }

            // 3. NSExtensionContext openURL:completionHandler:
            if !didOpen {
                if let extContext = self.extensionContext {
                    let selector = NSSelectorFromString("openURL:completionHandler:")
                    if extContext.responds(to: selector) {
                        typealias OpenURLIMP = @convention(c) (AnyObject, Selector, NSURL, @convention(block) (Bool) -> Void) -> Void
                        let methodImp = extContext.method(for: selector)
                        let openURLFunc = unsafeBitCast(methodImp, to: OpenURLIMP.self)
                        openURLFunc(extContext, selector, appURL as NSURL) { _ in }
                        didOpen = true
                    }
                }
            }

            // Dismiss extension context smoothly after requesting scheme open
            DispatchQueue.main.asyncAfter(deadline: .now() + 0.3) { [weak self] in
                self?.dismissExtension()
            }
        }
    }

    private func dismissExtension() {
        DispatchQueue.main.async { [weak self] in
            self?.extensionContext?.completeRequest(returningItems: nil, completionHandler: nil)
        }
    }
}

