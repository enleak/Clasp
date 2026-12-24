import Foundation
import Vision

// No filenames or image contents on the command line or disk.
struct Result: Encodable {
    let text: String
    let codes: [String]
}
let data = FileHandle.standardInput.readDataToEndOfFile()
let text = VNRecognizeTextRequest()
text.recognitionLevel = .accurate
text.usesLanguageCorrection = false
let codes = VNDetectBarcodesRequest()
codes.symbologies = [.qr]
do {
    try VNImageRequestHandler(data: data, options: [:]).perform([text, codes])
    let lines = (text.results ?? []).compactMap { $0.topCandidates(1).first?.string }
    let result = Result(text: String(lines.joined(separator: "\n").prefix(32768)),
                        codes: (codes.results ?? []).compactMap { $0.payloadStringValue })
    FileHandle.standardOutput.write(try JSONEncoder().encode(result))
} catch {
    exit(1)
}
