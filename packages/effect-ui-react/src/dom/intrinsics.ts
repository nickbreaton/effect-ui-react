import type { JSX } from "react"

declare module "effect-ui-react/intrinsics" {
  interface IntrinsicProps {
    readonly [key: `data-${string}`]: unknown
  }

  interface IntrinsicElements extends JSX.IntrinsicElements {}

  interface VoidIntrinsicElements {
    area: true
    base: true
    br: true
    col: true
    embed: true
    hr: true
    img: true
    input: true
    link: true
    meta: true
    param: true
    source: true
    track: true
    wbr: true
  }
}
