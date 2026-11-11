// 系统自带的「主体抠出」（Vision 的 VNGenerateForegroundInstanceMaskRequest，macOS 14 起；照片里长按抠图用的就是它）。
// kf-import 用它认「哪里是她」：和背景比颜色分不开她身上碰巧同色的地方、缝里带影子的地板、被照亮的墙，模型不看这些。
//
//   subject-mask <宽> <高>
//   标准输入：一帧接一帧的 rgb24；标准输出：每帧 宽×高 个字节，0 = 背景，n = 第 n 个主体（一帧里可能有好几个：她、鲸鱼抱枕、绿植……）
//
// 只在 macOS 上能编（swiftc -O subject-mask.swift）。room.mjs 第一次用时编到 tools/clips/work/bin/，源码改了会重编。
import Foundation
import Vision
import CoreGraphics
import CoreVideo

let args = CommandLine.arguments
guard args.count >= 3, let w = Int(args[1]), let h = Int(args[2]), w > 0, h > 0 else {
  FileHandle.standardError.write("usage: subject-mask <width> <height>  (rgb24 frames on stdin)\n".data(using: .utf8)!)
  exit(2)
}
let frameBytes = w * h * 3
let input = FileHandle.standardInput, output = FileHandle.standardOutput

func readFrame() -> Data? {
  var d = Data(capacity: frameBytes)
  while d.count < frameBytes {
    let chunk = input.readData(ofLength: frameBytes - d.count)
    if chunk.isEmpty { break }
    d.append(chunk)
  }
  return d.count == frameBytes ? d : nil
}

let space = CGColorSpaceCreateDeviceRGB()
var n = 0
while let data = readFrame() {
  autoreleasepool {
    var out = [UInt8](repeating: 0, count: w * h)
    if let provider = CGDataProvider(data: data as CFData),
       let image = CGImage(width: w, height: h, bitsPerComponent: 8, bitsPerPixel: 24, bytesPerRow: w * 3, space: space,
                           bitmapInfo: CGBitmapInfo(rawValue: CGImageAlphaInfo.none.rawValue), provider: provider,
                           decode: nil, shouldInterpolate: false, intent: .defaultIntent) {
      let handler = VNImageRequestHandler(cgImage: image, options: [:])
      let request = VNGenerateForegroundInstanceMaskRequest()
      do {
        try handler.perform([request])
        if let obs = request.results?.first {
          for i in obs.allInstances {
            let buf = try obs.generateScaledMaskForImage(forInstances: IndexSet(integer: i), from: handler)
            CVPixelBufferLockBaseAddress(buf, .readOnly)
            let bw = CVPixelBufferGetWidth(buf), bh = CVPixelBufferGetHeight(buf), stride = CVPixelBufferGetBytesPerRow(buf)
            let float = CVPixelBufferGetPixelFormatType(buf) == kCVPixelFormatType_OneComponent32Float
            if let base = CVPixelBufferGetBaseAddress(buf) {
              for y in 0..<h {
                let sy = min(bh - 1, y * bh / h)
                let row = base.advanced(by: sy * stride)
                for x in 0..<w {
                  let sx = min(bw - 1, x * bw / w)
                  let on = float ? row.assumingMemoryBound(to: Float32.self)[sx] > 0.5 : row.assumingMemoryBound(to: UInt8.self)[sx] > 127
                  if on { out[y * w + x] = UInt8(min(i, 255)) }
                }
              }
            }
            CVPixelBufferUnlockBaseAddress(buf, .readOnly)
          }
        }
      } catch {
        FileHandle.standardError.write("frame \(n): \(error)\n".data(using: .utf8)!)
      }
    }
    output.write(Data(out))
  }
  n += 1
}
