import { ImageResponse } from "next/og"

export const size = { width: 180, height: 180 }
export const contentType = "image/png"

// Same geometry as icon.svg scaled 180/32, with the fixed dark palette
const cell = (color: string) => ({ width: 53, height: 53, borderRadius: 11, background: color })

export default function AppleIcon() {
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          background: "#1B2440",
          borderRadius: 45,
          display: "flex",
          flexWrap: "wrap",
          alignContent: "center",
          justifyContent: "center",
          gap: 17,
          padding: 28,
        }}
      >
        <div style={cell("#818CF8")} />
        <div style={cell("#26355A")} />
        <div style={cell("#26355A")} />
        <div style={cell("#34D399")} />
      </div>
    ),
    size
  )
}
