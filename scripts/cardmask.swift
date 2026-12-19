// 영수증 이미지에서 카드번호 위치를 찾는다 (macOS Vision, 기기 안에서만 처리. 외부로 보내지 않음)
// cardmask <in>            → 찾은 칸을 [[x,y,w,h],...] JSON으로 출력 (왼쪽 위 기준 픽셀)
// cardmask <in> <out.jpg>  → 그 칸을 검게 칠한 사진을 저장
// 인식 서버(scripts/recognize-server.ts)가 처음 쓸 때 .cache/cardmask 로 컴파일한다.
import AppKit
import Foundation
import Vision

let args = CommandLine.arguments
guard args.count >= 2, let img = NSImage(contentsOfFile: args[1]),
      let cg = img.cgImage(forProposedRect: nil, context: nil, hints: nil) else { print("ERR"); exit(1) }
let W = CGFloat(cg.width), H = CGFloat(cg.height)

let req = VNRecognizeTextRequest()
req.recognitionLevel = .accurate
req.recognitionLanguages = ["ko-KR", "en-US"]
req.usesLanguageCorrection = false
try VNImageRequestHandler(cgImage: cg).perform([req])
let obs = (req.results ?? []).compactMap { o -> (String, CGRect)? in
  guard let t = o.topCandidates(1).first?.string else { return nil }
  let b = o.boundingBox // 0~1, 왼쪽 아래 기준
  return (t, CGRect(x: b.minX * W, y: b.minY * H, width: b.width * W, height: b.height * H))
}

func digits(_ s: String) -> Int { s.filter(\.isNumber).count }
// 가린 카드번호(숫자와 * 섞임) 또는 15~16자리 숫자 묶음
let masked = try! NSRegularExpression(pattern: "[0-9][0-9*xX#\\- ]{5,}\\*[0-9*xX#\\- ]*|\\*{3,}[0-9]{2,}")
let long = try! NSRegularExpression(pattern: "(?<![0-9])[0-9]{4}[- ]?[0-9]{4}[- ]?[0-9]{4}[- ]?[0-9]{3,4}(?![0-9])")
func isCard(_ s: String) -> Bool {
  let r = NSRange(s.startIndex..., in: s)
  if masked.firstMatch(in: s, range: r) != nil && digits(s) >= 4 { return true }
  return long.firstMatch(in: s, range: r) != nil
}
let label = try! NSRegularExpression(pattern: "카드\\s*번|card\\s*no|카드No", options: .caseInsensitive)

var boxes: [CGRect] = []
for (t, b) in obs {
  let r = NSRange(t.startIndex..., in: t)
  if isCard(t) { boxes.append(b); continue }
  if t.count <= 14 && label.firstMatch(in: t, range: r) != nil {
    // "카드번호" 라벨이면 같은 줄 오른쪽 값도 가린다
    boxes.append(b)
    for (t2, b2) in obs where b2.minX > b.minX && abs(b2.midY - b.midY) < max(b.height, b2.height) * 0.7 && digits(t2) >= 4 { boxes.append(b2) }
  }
}

// 카드사 이름 줄 바로 옆 줄의 숫자만 있는 줄 (편의점 영수증의 "IBK 비씨카드" 다음 줄). 사진이 누워 있어도 줄 방향을 보고 찾는다.
// 같은 줄에 승인번호 같은 라벨이 있으면 제외
let numOnly = try! NSRegularExpression(pattern: "^[0-9*\\- ]{6,19}$")
let otherLabel = try! NSRegularExpression(pattern: "승인|사업자|전화|TEL|주문|가맹|번호|REG|POS|합계|금액", options: .caseInsensitive)
for (t, b) in obs where (t.contains("카드") || t.contains("신용승인")) && !t.contains("번") {
  let vertical = b.height > b.width // 누운 사진: 글줄이 세로로 선다
  let thick = vertical ? b.width : b.height
  let perp = { (r: CGRect) in vertical ? r.midX : r.midY }
  for (t2, b2) in obs where abs(perp(b2) - perp(b)) > thick * 0.5 && abs(perp(b2) - perp(b)) < thick * 4.5 {
    guard numOnly.firstMatch(in: t2, range: NSRange(t2.startIndex..., in: t2)) != nil else { continue }
    let th2 = vertical ? b2.width : b2.height
    let row = obs.filter { abs(perp($0.1) - perp(b2)) < th2 * 0.7 }.map(\.0).joined(separator: " ")
    if otherLabel.firstMatch(in: row, range: NSRange(row.startIndex..., in: row)) == nil { boxes.append(b2) }
  }
}

// CU 영수증: 흐려서 카드번호 줄을 못 읽어도 "카드회사" 바로 윗줄이 카드번호다
for (t, b) in obs where t.contains("카드회사") && b.width > b.height {
  boxes.append(CGRect(x: b.minX, y: b.maxY, width: W * 0.97 - b.minX, height: b.height * 1.5))
}

let pad = boxes.map { $0.insetBy(dx: -4, dy: -3) }
if args.count == 2 {
  let js = pad.map { "[\(Int($0.minX)),\(Int(H - $0.maxY)),\(Int($0.width)),\(Int($0.height))]" }.joined(separator: ",")
  print("[\(js)]")
  exit(0)
}
let rep = NSBitmapImageRep(cgImage: cg)
NSGraphicsContext.saveGraphicsState()
NSGraphicsContext.current = NSGraphicsContext(bitmapImageRep: rep)
NSColor.black.setFill()
for b in pad { b.fill() }
NSGraphicsContext.restoreGraphicsState()
let data = rep.representation(using: .jpeg, properties: [.compressionFactor: 0.8])!
try data.write(to: URL(fileURLWithPath: args[2]))
print(boxes.count)
