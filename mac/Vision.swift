import Foundation
import Vision
let data = FileHandle.standardInput.readDataToEndOfFile()
let request = VNRecognizeTextRequest()
request.recognitionLevel = .accurate
request.usesLanguageCorrection = false
try VNImageRequestHandler(data: data, options: [:]).perform([request])
for observation in request.results ?? [] {
    if let first = observation.topCandidates(1).first { print(first.string) }
}
