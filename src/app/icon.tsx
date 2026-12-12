import { ImageResponse } from "next/og";

export const size = {
  width: 32,
  height: 32,
};
export const contentType = "image/png";

export default function Icon() {
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          backgroundColor: "#0B0F14",
          border: "2px solid #00E5A0",
          borderRadius: "6px",
          color: "#00E5A0",
          fontSize: "17px",
          fontWeight: 700,
        }}
      >
        A
      </div>
    ),
    {
      ...size,
    }
  );
}
