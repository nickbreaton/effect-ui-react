internal import Dispatch
internal import Foundation
internal import LinkPresentation
internal import NitroModules
internal import UIKit

private final class ImageActivityItemSource: NSObject, UIActivityItemSource {
  private let image: UIImage
  private let title: String?

  init(image: UIImage, title: String?) {
    self.image = image
    self.title = title
  }

  func activityViewControllerPlaceholderItem(_ activityViewController: UIActivityViewController) -> Any {
    return image
  }

  func activityViewController(
    _ activityViewController: UIActivityViewController,
    itemForActivityType activityType: UIActivity.ActivityType?
  ) -> Any? {
    return image
  }

  func activityViewControllerLinkMetadata(_ activityViewController: UIActivityViewController) -> LPLinkMetadata? {
    let metadata = LPLinkMetadata()
    if let title, !title.isEmpty {
      metadata.title = title
    }
    metadata.imageProvider = NSItemProvider(object: image)
    return metadata
  }
}

final class HybridShareSheet: HybridShareSheetSpec {
  static func shareImage(data: ArrayBuffer, title: String?) throws -> any Promise<Void> {
    let bytes = data.toData(copyIfNeeded: true)
    guard let image = UIImage(data: bytes) else {
      throw RuntimeError("ShareSheet.shareImage received invalid image data.")
    }

    let promise: any Promise<Void> = .pending()
    DispatchQueue.main.async {
      guard let presenter = Self.topViewController() else {
        promise.reject(error: RuntimeError("No active view controller to present share sheet."))
        return
      }

      UIImpactFeedbackGenerator(style: .medium).impactOccurred()

      let itemSource = ImageActivityItemSource(image: image, title: title)
      let controller = UIActivityViewController(
        activityItems: [itemSource],
        applicationActivities: nil
      )
      if UIDevice.current.userInterfaceIdiom == .pad,
         let popover = controller.popoverPresentationController {
        popover.sourceView = presenter.view
        popover.sourceRect = CGRect(
          x: presenter.view.bounds.midX,
          y: presenter.view.bounds.midY,
          width: 0,
          height: 0
        )
        popover.permittedArrowDirections = []
      }
      controller.completionWithItemsHandler = { _, _, _, error in
        if let error {
          promise.reject(error: error)
        } else {
          promise.resolve()
        }
      }
      presenter.present(controller, animated: true)
    }
    return promise
  }

  @MainActor
  private static func topViewController() -> UIViewController? {
    let scenes = UIApplication.shared.connectedScenes.compactMap { $0 as? UIWindowScene }
    let activeScene = scenes.first { $0.activationState == .foregroundActive } ?? scenes.first
    let keyWindow = activeScene?.windows.first { $0.isKeyWindow } ?? activeScene?.windows.first
    var current = keyWindow?.rootViewController
    while let presented = current?.presentedViewController {
      current = presented
    }
    return current
  }
}
