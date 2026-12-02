import { iOS, type HybridObject } from "nitro-core"

export * from "#nitro/ShareSheet"

@iOS({ language: "swift", implementation: { className: "HybridShareSheet" } })
export declare class ShareSheet extends HybridObject {
  /** Presents the native share sheet for the given encoded image bytes. */
  static shareImage(data: ArrayBuffer, title?: string): Promise<void>
}
